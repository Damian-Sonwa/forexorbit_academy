'use strict';

/**
 * Communication Centre: Support and Feedback email conversations handled in the Admin Dashboard.
 *
 * Inbound path: customer -> Resend (receiving on mail.forexorbit-academy.top) -> signed webhook
 * (pages/api/webhooks/resend.ts, Svix signature checked there) -> one of two entry points:
 *   inbox.email.received  Resend Inboxes (support@ / feedback@ created as Inboxes) -> ingestInboxReceived()
 *   email.received        classic domain Receiving                                 -> ingestReceived()
 * The webhook carries metadata only, so the email itself (body, headers, authentication results,
 * attachment sizes) is fetched from Resend's API with the server's key. The API copy is the source
 * of truth; the signed webhook metadata is only a fallback when the API is briefly unavailable
 * (content then shows as pending and is fetched again when the conversation is opened).
 *
 * Collections (app role: find/insert/update/remove; lib/app-database-role.js):
 *   inboxConversations  _id "cv_<first Resend email id>", inbox, subject, subjectKey, customer,
 *                       status open|pending|resolved, assignedTo, unreadCount, messageCount,
 *                       lastMessageAt, lastPreview, lastDirection, messageIds (thread headers),
 *                       messageKeys (ids of linked messages: makes linking idempotent), version
 *   inboxMessages       kind inbound|outbound|note. Inbound _id "in_<Resend email id>"; outbound
 *                       _id "out_<hash(conversation, client key)>"; notes "note_<random>".
 *
 * Idempotency without new unique indexes: deterministic _ids. A retried or concurrent webhook for
 * the same email hits the _id of the message (and of a new conversation) and changes nothing; the
 * conversation counters move only when the message id is not yet in messageKeys. A retried reply
 * reuses its stored payload and the same Resend Idempotency-Key, so Resend never sends it twice.
 *
 * Routing is decided here from the envelope recipients (`received_for`), falling back to To/Cc,
 * compared against the configured inbox addresses (lib/communication/inbox-config.js). Mail for
 * any other address on the receiving domain is not stored.
 *
 * Internal notes are kind "note": never part of an outbound payload (replies are built from the
 * administrator's text only) and only returned to staff by the admin API.
 */

const crypto = require('crypto');
const C = require('./inbox-config');
const { normaliseAttachment, typeForFilename } = require('./inbox-attachments');
const { CATEGORIES, classify, domainOf } = require('./inbox-classify');

const CONVERSATIONS = 'inboxConversations';
const MESSAGES = 'inboxMessages';
const STATUSES = Object.freeze(['open', 'pending', 'resolved']);
const STAFF_ROLES = Object.freeze(['admin', 'superadmin']);
const MAX_TEXT = 100_000;
const MAX_HTML = 300_000;
const MAX_REPLY = 10_000;
const MAX_NOTE = 4_000;
const PAGE_SIZE = 25;
const SEND_LEASE_MS = 2 * 60 * 1000;
const THREAD_IDS_KEPT = 100;
const SUBJECT_THREAD_DAYS = 30;

const EMAIL_ID = /^[A-Za-z0-9-]{8,64}$/;
const CONVERSATION_ID = /^cv_[A-Za-z0-9-]{8,64}$/;
const MESSAGE_ID = /^(in|out|note)_[A-Za-z0-9-]{8,80}$/;
const CLIENT_KEY = /^[A-Za-z0-9-]{8,64}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const refuse = (status, code, error, extra = {}) => ({ ok: false, status, code, error, ...extra });
const isConversationId = (v) => typeof v === 'string' && CONVERSATION_ID.test(v);
const isMessageDocId = (v) => typeof v === 'string' && MESSAGE_ID.test(v);
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const escapeHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Plain text from an HTML body, for previews and when no text part exists. */
function htmlToText(html) {
  if (typeof html !== 'string' || !html) return '';
  return html
    .slice(0, MAX_HTML)
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

// An account with no status is approved (lib/account-access.js accountStatus); anything else is not.
const isActiveStaff = (u) => Boolean(u && STAFF_ROLES.includes(u.role) && (u.status == null || u.status === '' || u.status === 'approved'));

const preview = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);

const actorOf = (actor) => ({ userId: String(actor.userId), email: typeof actor.email === 'string' ? actor.email : null, role: actor.role || null });

async function audit(db, actor, action, conversationId, extra = {}, now = new Date()) {
  try {
    await db.collection('adminAuditLog').insertOne({
      _id: `communication:${conversationId}:${action}:${now.getTime()}:${crypto.randomBytes(3).toString('hex')}`,
      entityType: 'communication',
      entityId: conversationId,
      action,
      actor: actorOf(actor),
      ...extra,
      createdAt: now,
    });
  } catch {
    console.error(JSON.stringify({ event: 'inbox_audit', result: 'write_failed', action }));
  }
}

// ---------------------------------------------------------------------------------------------
// Sender rules (block / unblock)
// ---------------------------------------------------------------------------------------------
//
// Stored in inboxMessages as kind "sender_rule" (no new collection, so no database-role change is
// needed): _id "rule_<scope>_<sha256(value)>", scope email | domain, value, active, reason, by.
// Every other inboxMessages query filters on kind, conversationId or providerId, so rules never
// appear in a conversation. A blocked sender's mail is still stored (evidence is never thrown
// away) but goes straight to Spam and raises no notification.

const SENDER_SCOPES = Object.freeze(['email', 'domain']);
// Whole-domain blocks are refused for large public mail providers: blocking gmail.com would cut
// off real students. Block the single address instead.
const PUBLIC_MAIL_DOMAINS = Object.freeze(['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'ymail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'mail.com', 'zoho.com', 'yandex.com', 'yandex.ru']);
const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ruleId = (scope, value) => `rule_${scope}_${sha(value).slice(0, 40)}`;
const OWN_DOMAIN = /(^|\.)forexorbit-academy\.top$/;

/** The active rule that blocks this sender (address first, then its domain), or null. */
async function senderRuleFor(db, email) {
  if (!email) return null;
  const domain = domainOf(email);
  const ids = [ruleId('email', email), ...(domain ? [ruleId('domain', domain)] : [])];
  const rules = await db.collection('inboxMessages').find({ _id: { $in: ids }, kind: 'sender_rule', active: true }, { projection: { scope: 1, value: 1 } }).toArray();
  const byEmail = rules.find((r) => r.scope === 'email');
  const rule = byEmail || rules[0] || null;
  return rule ? { scope: rule.scope, value: rule.value } : null;
}

const spamReason = (c) => c.reasons.find((r) => /^(blocked|volume|marketing)/.test(r)) || 'marketing';
/** Spam that comes from who sent it (blocked, flooding), as opposed to one email's content. */
const senderSpam = (c) => Boolean(c.spam && c.reasons.some((r) => /^(blocked|volume)/.test(r)));

function presentRule(r) {
  return { id: r._id, scope: r.scope, value: r.value, reason: r.reason || null, by: r.by ? { name: r.by.name || null, email: r.by.email || null } : null, createdAt: r.createdAt || null, updatedAt: r.updatedAt || null };
}

async function listSenderRules(db) {
  const rows = await db.collection('inboxMessages').find({ kind: 'sender_rule', active: true }).sort({ updatedAt: -1 }).limit(500).toArray();
  return { ok: true, rules: rows.map(presentRule) };
}

/**
 * { action: 'block' | 'unblock', scope: 'email' | 'domain', value, reason?, conversationId?, version? }
 * Blocking from a conversation also moves that conversation to Spam (with its version, like any
 * other change). Nothing is deleted. Every change is written to the audit log.
 */
async function setSenderRule(db, actor, body, { now = new Date() } = {}) {
  const input = body && typeof body === 'object' ? body : {};
  if (!['block', 'unblock'].includes(input.action)) return refuse(400, 'invalid_action', 'Choose block or unblock.');
  if (!SENDER_SCOPES.includes(input.scope)) return refuse(400, 'invalid_scope', 'Block an email address or a domain.');
  const raw = typeof input.value === 'string' ? input.value.trim().toLowerCase().slice(0, 254) : '';
  const value = input.scope === 'email' ? C.parseAddress(raw).email : (DOMAIN.test(raw) ? raw : null);
  if (!value) return refuse(400, 'invalid_value', input.scope === 'email' ? 'Enter a valid email address.' : 'Enter a valid domain, for example example.com.');
  const domain = input.scope === 'email' ? domainOf(value) : value;
  if (OWN_DOMAIN.test(domain) || C.isOwnAddress(value)) return refuse(400, 'own_address', 'ForexOrbit addresses cannot be blocked.');
  if (input.action === 'block' && input.scope === 'domain' && PUBLIC_MAIL_DOMAINS.includes(value)) {
    return refuse(400, 'public_domain', 'This is a public email provider used by real students. Block the single address instead.');
  }
  const reason = typeof input.reason === 'string' ? input.reason.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300) : '';
  const _id = ruleId(input.scope, value);
  const coll = db.collection('inboxMessages');
  const by = { userId: String(actor.userId), name: actor.name || null, email: actor.email || null };
  if (input.action === 'block') {
    await coll.updateOne({ _id }, { $set: { kind: 'sender_rule', scope: input.scope, value, active: true, reason: reason || null, by, updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true });
  } else {
    const res = await coll.updateOne({ _id, kind: 'sender_rule', active: true }, { $set: { active: false, unblockedBy: by, updatedAt: now } });
    if (!res.matchedCount) return refuse(404, 'not_blocked', 'That sender is not blocked.');
  }
  await audit(db, actor, input.action === 'block' ? 'inbox_sender_blocked' : 'inbox_sender_unblocked', `sender:${input.scope}:${value}`, { reason: reason || null }, now);

  let conversation = null;
  if (input.action === 'block' && isConversationId(input.conversationId) && Number.isInteger(input.version)) {
    const moved = await updateConversation(db, input.conversationId, actor, { action: 'spam', version: input.version, reason: `blocked:${input.scope}` }, { now });
    conversation = moved.ok ? moved.conversation : null;
  }
  const rule = await coll.findOne({ _id });
  return { ok: true, rule: presentRule(rule), conversation };
}

// ---------------------------------------------------------------------------------------------
// Inbound
// ---------------------------------------------------------------------------------------------

/**
 * One received email, from the API response (preferred) or the signed webhook metadata.
 * Everything is bounded and validated; nothing from the email is trusted as a path, id or header.
 */
function normaliseReceived(source, webhookData, { fromApi }) {
  const s = source && typeof source === 'object' ? source : {};
  const w = webhookData && typeof webhookData === 'object' ? webhookData : {};
  const headers = fromApi && s.headers && typeof s.headers === 'object' ? s.headers : null;
  const fromHeader = C.header(headers, 'from');
  const fromParsed = C.parseAddress(fromHeader || s.from);
  const fromBare = C.parseAddress(s.from);
  const from = { email: fromParsed.email || fromBare.email, name: fromParsed.name };
  const to = C.addressList(s.to);
  const cc = C.addressList(s.cc);
  const receivedFor = C.addressList(Array.isArray(s.received_for) && s.received_for.length ? s.received_for : w.received_for);
  const html = fromApi && typeof s.html === 'string' ? s.html : null;
  const text = fromApi && typeof s.text === 'string' ? s.text : null;
  const textBody = (text && text.trim() ? text : htmlToText(html)).slice(0, MAX_TEXT);
  const messageId = C.isMessageId(typeof s.message_id === 'string' ? s.message_id.trim() : '') ? s.message_id.trim() : null;
  const inReplyTo = C.messageIds(C.header(headers, 'in-reply-to'));
  const references = C.messageIds(C.header(headers, 'references'));
  const auth = fromApi && s.authentication && typeof s.authentication === 'object' ? s.authentication : null;
  const authValue = (v) => (['pass', 'fail', 'gray', 'processing_failed', 'unknown'].includes(v) ? v : null);
  const attachments = (Array.isArray(s.attachments) ? s.attachments : Array.isArray(w.attachments) ? w.attachments : [])
    .slice(0, 50)
    .map(normaliseAttachment)
    .filter(Boolean);
  const autoSubmitted = C.header(headers, 'auto-submitted');
  return {
    from,
    to,
    cc,
    receivedFor,
    replyTo: C.addressList(fromApi ? s.reply_to : null),
    subject: C.cleanSubject(s.subject),
    messageId,
    inReplyTo,
    references,
    text: textBody,
    html: html && html.length <= MAX_HTML ? html : null,
    htmlOmitted: Boolean(html && html.length > MAX_HTML),
    textTruncated: Boolean((text && text.length > MAX_TEXT) || (!text && html && htmlToText(html).length > MAX_TEXT)),
    authentication: auth ? { spf: authValue(auth.spf), dkim: authValue(auth.dkim), dmarc: authValue(auth.dmarc) } : null,
    automated: Boolean(autoSubmitted && autoSubmitted.toLowerCase() !== 'no'),
    listUnsubscribe: Boolean(C.header(headers, 'list-unsubscribe')),
    attachments,
    receivedAt: (() => {
      const d = new Date(typeof s.created_at === 'string' ? s.created_at : w.created_at);
      return Number.isNaN(d.getTime()) ? null : d;
    })(),
  };
}

/** Recipients used for routing: the envelope (received_for) when known, else To and Cc. */
const routingAddresses = (n) => (n.receivedFor.length ? n.receivedFor : [...n.to, ...n.cc]);

async function findThread(db, { inbox, customerEmail, refs, subject, now }) {
  const coll = db.collection('inboxConversations');
  if (!customerEmail) return null;
  if (refs.length) {
    const byHeaders = await coll.findOne({ inbox, 'customer.email': customerEmail, messageIds: { $in: refs } });
    if (byHeaders) return byHeaders;
  }
  // Fallback for mail clients that drop References: a "Re:" from the same address with the same
  // subject in the same inbox within 30 days.
  if (/^\s*(re|aw|sv)\s*:/i.test(subject)) {
    const since = new Date(now.getTime() - SUBJECT_THREAD_DAYS * 86400e3);
    return coll.findOne({ inbox, 'customer.email': customerEmail, subjectKey: C.subjectKey(subject), lastMessageAt: { $gte: since } });
  }
  return null;
}

/**
 * Stores one received email. Returns { outcome } where outcome is created | appended | duplicate |
 * unrouted | ignored_loop | malformed. Never throws for bad input; database errors propagate so the
 * webhook answers 500 and Resend retries.
 */
async function ingestReceived(db, data, { provider, config = C.inboxConfig(), now = new Date(), notify = null, eventId = null } = {}) {
  const w = data && typeof data === 'object' ? data : {};
  const emailId = typeof w.email_id === 'string' && EMAIL_ID.test(w.email_id) ? w.email_id : null;
  if (!emailId) return { outcome: 'malformed' };

  // Cheap first check on the signed metadata: mail for other addresses is not fetched or stored.
  const hinted = C.routeInbox([...C.addressList(w.received_for), ...C.addressList(w.to), ...C.addressList(w.cc)], config);
  if (!hinted) return { outcome: 'unrouted' };

  const messages = db.collection('inboxMessages');
  const messageDocId = `in_${emailId}`;
  const existing = await messages.findOne({ _id: messageDocId });
  if (existing && existing.linked) return { outcome: 'duplicate', conversationId: existing.conversationId };

  let fetched = null;
  if (provider) {
    const got = await provider.getReceived(emailId);
    if (got.ok && got.data && typeof got.data === 'object' && got.data.id === emailId) fetched = got.data;
  }
  const n = normaliseReceived(fetched || w, w, { fromApi: Boolean(fetched) });
  const inbox = C.routeInbox(routingAddresses(n), config) || (fetched ? null : hinted);
  if (!inbox) return { outcome: 'unrouted' };
  if (n.from.email && C.isOwnAddress(n.from.email, config)) return { outcome: 'ignored_loop' };
  return storeInbound(db, { emailId, inbox, n, ready: Boolean(fetched), existing, thread: null }, { config, now, notify, eventId });
}

/** An Inboxes API email (or the inbox.email.received metadata) in the Receiving shape normaliseReceived reads. */
function inboxEmailAsReceived(e) {
  const x = e && typeof e === 'object' ? e : {};
  return {
    id: x.id,
    from: x.from,
    to: x.to,
    cc: x.cc,
    reply_to: x.reply_to,
    // For a received message Resend documents `to` as the addresses it was delivered to.
    received_for: x.to,
    subject: x.subject,
    message_id: x.message_id,
    html: x.html,
    text: x.text,
    created_at: x.received_at,
    attachments: (Array.isArray(x.attachments) ? x.attachments : []).map((a) => (a && typeof a === 'object'
      ? { id: a.id, filename: a.filename, size: a.size, content_type: a.content_type || typeForFilename(a.filename), content_disposition: a.content_disposition ?? null, content_id: a.content_id ?? null }
      : a)),
  };
}

/**
 * Stores one email delivered to a Resend Inbox (webhook `inbox.email.received`). The payload
 * carries inbox_id, thread_id, email_id and the email's metadata (no body). The email is fetched
 * with GET /inboxes/{inbox}/threads/{thread}/emails/{id}, using the configured inbox *address* as
 * {inbox}. A successful fetch therefore also proves, on Resend's side, which ForexOrbit inbox
 * the email belongs to. Routing never rests on the payload alone. Returns the same outcomes as
 * ingestReceived, plus ignored_outbound.
 */
async function ingestInboxReceived(db, data, { provider, config = C.inboxConfig(), now = new Date(), notify = null, eventId = null } = {}) {
  const w = data && typeof data === 'object' ? data : {};
  const id = (k) => (typeof w[k] === 'string' && EMAIL_ID.test(w[k]) ? w[k] : null);
  const inboxId = id('inbox_id');
  const threadId = id('thread_id');
  const emailId = id('email_id');
  if (!threadId || !emailId) return { outcome: 'malformed' };
  const meta = w.email && typeof w.email === 'object' ? w.email : null;
  if (meta && typeof meta.id === 'string' && meta.id !== emailId) return { outcome: 'malformed' };
  if (meta && meta.direction && meta.direction !== 'inbound') return { outcome: 'ignored_outbound' };

  // Candidates from the signed metadata (the addresses the email was delivered to); without
  // metadata both inboxes are asked. Mail for any other inbox on the account is not fetched.
  const delivered = meta ? [...C.addressList(meta.to), ...C.addressList(meta.cc)] : [];
  const candidates = meta ? C.INBOXES.filter((name) => delivered.includes(config[name].address)) : [...C.INBOXES];
  if (!candidates.length) return { outcome: 'unrouted' };

  const existing = await db.collection('inboxMessages').findOne({ _id: `in_${emailId}` });
  if (existing && existing.linked) return { outcome: 'duplicate', conversationId: existing.conversationId };

  let fetched = null;
  let inbox = null;
  let transient = !provider || typeof provider.getInboxEmail !== 'function';
  if (!transient) {
    for (const name of candidates) {
      const got = await provider.getInboxEmail(config[name].address, threadId, emailId);
      if (got.ok && got.data && got.data.id === emailId && (got.data.direction == null || got.data.direction === 'inbound')) {
        fetched = got.data;
        inbox = name;
        break;
      }
      if (!got.ok && !(got.error && (got.error.name === 'not_found' || got.error.status === 404))) transient = true;
    }
  }
  if (!fetched) {
    // Resend answered that the email is in none of our inboxes: not ours to store.
    if (!transient || !meta) return { outcome: 'unrouted' };
    // Resend was unreachable: keep the signed metadata now and fetch the content when it is opened.
    inbox = candidates[0];
  }
  const n = normaliseReceived(inboxEmailAsReceived(fetched || meta), null, { fromApi: Boolean(fetched) });
  if (n.from.email && C.isOwnAddress(n.from.email, config)) return { outcome: 'ignored_loop' };
  return storeInbound(db, { emailId, inbox, n, ready: Boolean(fetched), existing, thread: { threadId, inboxId } }, { config, now, notify, eventId });
}

/** Shared by both inbound paths: dedupe, thread, insert, link, notify. */
async function storeInbound(db, { emailId, inbox, n, ready, existing, thread }, { config, now, notify, eventId = null }) {
  const messages = db.collection('inboxMessages');
  const messageDocId = `in_${emailId}`;
  const textHash = n.text ? sha(n.text.replace(/\s+/g, ' ').trim().toLowerCase()) : null;
  // The same email can arrive through both Receiving (email.received) and Inboxes
  // (inbox.email.received) if both events are subscribed, possibly under different ids. The same
  // Message-ID from the same sender in the same inbox is the same email.
  if (!existing && n.messageId) {
    const twin = await messages.findOne({ kind: 'inbound', inbox, messageId: n.messageId, 'from.email': n.from.email, linked: true });
    if (twin && twin._id !== messageDocId) return { outcome: 'duplicate', conversationId: twin.conversationId };
  }

  // Classification (lib/communication/inbox-classify.js): a blocked sender, the volume from this
  // sender in the last hour, the same text from the same sender in the last day, and the content.
  const classification = existing && existing.classification ? existing.classification : classify(n, {
    inbox,
    blocked: await senderRuleFor(db, n.from.email),
    recentFromSender: n.from.email ? await messages.countDocuments({ kind: 'inbound', 'from.email': n.from.email, receivedAt: { $gte: new Date(now.getTime() - 3600e3) }, _id: { $ne: messageDocId } }) : 0,
    repeatedContent: Boolean(textHash && n.from.email && await messages.findOne({ kind: 'inbound', 'from.email': n.from.email, textHash, receivedAt: { $gte: new Date(now.getTime() - 86400e3) }, _id: { $ne: messageDocId } }, { projection: { _id: 1 } })),
  });
  // Where the email came from, for investigation. Never proof of identity (see the reasons list).
  const origin = {
    channel: 'email',
    via: thread ? 'resend_inbox' : 'resend_receiving',
    inbox,
    address: config[inbox].address,
    providerEmailId: emailId,
    ...(thread ? { resendThreadId: thread.threadId, resendInboxId: thread.inboxId || null } : {}),
    webhookEventId: typeof eventId === 'string' ? eventId.slice(0, 120) : null,
    messageId: n.messageId,
    receivedAt: n.receivedAt || now,
  };

  const refs = [...new Set([...n.inReplyTo, ...n.references])];
  let conversation = existing ? await db.collection('inboxConversations').findOne({ _id: existing.conversationId }) : null;
  // Resend Inboxes thread messages itself: the same Resend thread from the same customer continues it.
  if (!conversation && thread && n.from.email) conversation = await db.collection('inboxConversations').findOne({ inbox, resendThreadId: thread.threadId, 'customer.email': n.from.email });
  if (!conversation) conversation = await findThread(db, { inbox, customerEmail: n.from.email, refs, subject: n.subject, now });
  const conversationId = conversation ? conversation._id : `cv_${emailId}`;
  const receivedAt = n.receivedAt || now;

  if (!existing) {
    const doc = {
      _id: messageDocId,
      kind: 'inbound',
      conversationId,
      inbox,
      providerEmailId: emailId,
      messageId: n.messageId,
      inReplyTo: n.inReplyTo,
      references: n.references,
      from: n.from,
      to: n.to,
      cc: n.cc,
      replyTo: n.replyTo,
      subject: n.subject,
      text: n.text,
      html: n.html,
      htmlOmitted: n.htmlOmitted,
      textTruncated: n.textTruncated,
      authentication: n.authentication,
      automated: n.automated,
      attachments: n.attachments,
      source: thread ? 'inbox' : 'receiving',
      origin,
      textHash,
      classification,
      ...(thread ? { resendInbox: { address: config[inbox].address, threadId: thread.threadId, inboxId: thread.inboxId } } : {}),
      contentState: ready ? 'ready' : 'pending',
      receivedAt,
      createdAt: now,
      linked: false,
    };
    try {
      await messages.insertOne(doc);
    } catch (error) {
      if (!error || error.code !== 11000) throw error;
      const again = await messages.findOne({ _id: messageDocId });
      if (again && again.linked) return { outcome: 'duplicate', conversationId: again.conversationId };
    }
  }

  const threadIds = [...new Set([...(conversation ? conversation.messageIds || [] : []), ...(n.messageId ? [n.messageId] : []), ...refs])].slice(-THREAD_IDS_KEPT);
  const lastPreview = preview(n.text) || (n.attachments.length ? `${n.attachments.length} attachment${n.attachments.length === 1 ? '' : 's'}` : '');
  let created = false;
  let reopened = false;
  if (!conversation) {
    try {
      await db.collection('inboxConversations').insertOne({
        _id: conversationId,
        inbox,
        subject: n.subject,
        subjectKey: C.subjectKey(n.subject),
        customer: { email: n.from.email, name: n.from.name },
        status: 'open',
        assignedTo: null,
        unreadCount: 1,
        messageCount: 1,
        attachmentCount: n.attachments.length,
        lastMessageAt: receivedAt,
        lastInboundAt: receivedAt,
        lastPreview,
        lastDirection: 'inbound',
        messageIds: threadIds,
        messageKeys: [messageDocId],
        ...(thread ? { resendThreadId: thread.threadId } : {}),
        category: classification.category,
        reasons: classification.reasons,
        spam: classification.spam ? { state: 'spam', by: 'auto', reason: spamReason(classification), at: now } : { state: 'none' },
        welfare: classification.welfare ? { state: 'needs_review', at: now } : { state: 'none' },
        origin,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      created = true;
    } catch (error) {
      if (!error || error.code !== 11000) throw error;
      // A concurrent delivery of the same email created it first: that one also linked the message.
    }
  } else {
    const wasResolved = conversation.status === 'resolved';
    const linked = await db.collection('inboxConversations').updateOne(
      { _id: conversationId, messageKeys: { $ne: messageDocId } },
      {
        $push: { messageKeys: messageDocId },
        $inc: { unreadCount: 1, messageCount: 1, attachmentCount: n.attachments.length, version: 1 },
        $set: {
          status: 'open',
          lastMessageAt: receivedAt,
          lastInboundAt: receivedAt,
          lastPreview,
          lastDirection: 'inbound',
          messageIds: threadIds,
          updatedAt: now,
          ...(n.from.name && !conversation.customer?.name ? { 'customer.name': n.from.name } : {}),
          ...(thread && !conversation.resendThreadId ? { resendThreadId: thread.threadId } : {}),
          ...(classification.welfare ? { welfare: { state: 'needs_review', at: now }, spam: { state: 'none', restoredBy: 'welfare', at: now } } : {}),
          ...(!classification.welfare && senderSpam(classification) && !(conversation.spam && conversation.spam.state === 'spam')
            ? { spam: { state: 'spam', by: 'auto', reason: spamReason(classification), at: now } }
            : {}),
        },
        ...(wasResolved ? { $unset: { resolvedAt: '' } } : {}),
      },
    );
    reopened = wasResolved && linked.modifiedCount > 0;
  }
  await messages.updateOne({ _id: messageDocId }, { $set: { linked: true } });

  const isSpamNow = !classification.welfare && (created ? classification.spam : (senderSpam(classification) || Boolean(conversation && conversation.spam && conversation.spam.state === 'spam')));
  if ((created || reopened || classification.welfare) && !isSpamNow && typeof notify === 'function') {
    try {
      await notify({ inbox, conversationId, reopened, welfare: classification.welfare, label: config[inbox].label, messageKey: messageDocId });
    } catch {
      console.error(JSON.stringify({ event: 'inboxNotify', result: 'failed' }));
    }
  }
  return { outcome: created ? 'created' : 'appended', conversationId, inbox, category: classification.category, spam: isSpamNow, welfare: classification.welfare };
}

/** Notifies active staff in-app (one per conversation; retries are deduplicated by key). */
function staffNotifier(db, deliverToRecipients) {
  return async ({ inbox, conversationId, reopened, welfare = false, label, messageKey }) => {
    const staff = (await db.collection('users').find({ role: { $in: [...STAFF_ROLES] } }, { projection: { _id: 1, status: 1 } }).limit(200).toArray()).filter(isActiveStaff);
    if (!staff.length) return;
    await deliverToRecipients(db, {
      type: 'inbox_conversation',
      category: 'messages',
      roleTarget: 'admin',
      title: welfare ? `${label} email needs a person to read it` : reopened ? `${label} conversation reopened` : `New ${label.toLowerCase()} email`,
      message: welfare ? `An email in the ${label} inbox may describe someone at risk. Please read it yourself.` : reopened ? `A customer replied to a resolved ${label.toLowerCase()} conversation.` : `A new email arrived in the ${label} inbox.`,
      relatedId: conversationId,
      metadata: { href: `/admin/inbox?inbox=${inbox}&c=${conversationId}` },
      dedupeKey: `inbox:${conversationId}:${welfare ? `welfare:${messageKey}` : reopened ? `reopen:${messageKey}` : 'new'}`,
    }, staff.map((u) => String(u._id)));
  };
}

/** Fetches the content of an inbound message stored while the API was unavailable. */
async function refreshContent(db, message, provider, { now = new Date() } = {}) {
  if (!provider || message.kind !== 'inbound' || message.contentState !== 'pending') return message;
  const fromInbox = Boolean(message.resendInbox && message.resendInbox.address && message.resendInbox.threadId);
  if (fromInbox && typeof provider.getInboxEmail !== 'function') return message;
  const got = fromInbox
    ? await provider.getInboxEmail(message.resendInbox.address, message.resendInbox.threadId, message.providerEmailId)
    : await provider.getReceived(message.providerEmailId);
  if (!got.ok || !got.data || got.data.id !== message.providerEmailId) {
    if (got.error && (got.error.name === 'not_found' || got.error.status === 404)) {
      await db.collection('inboxMessages').updateOne({ _id: message._id, contentState: 'pending' }, { $set: { contentState: 'unavailable', updatedAt: now } });
      return { ...message, contentState: 'unavailable' };
    }
    return message;
  }
  const n = normaliseReceived(fromInbox ? inboxEmailAsReceived(got.data) : got.data, null, { fromApi: true });
  const set = {
    text: n.text,
    html: n.html,
    htmlOmitted: n.htmlOmitted,
    textTruncated: n.textTruncated,
    authentication: n.authentication,
    attachments: n.attachments,
    inReplyTo: n.inReplyTo,
    references: n.references,
    replyTo: n.replyTo,
    contentState: 'ready',
    updatedAt: now,
    ...(n.from.name ? { 'from.name': n.from.name } : {}),
  };
  await db.collection('inboxMessages').updateOne({ _id: message._id, contentState: 'pending' }, { $set: set });
  return { ...message, ...set, from: { ...message.from, ...(n.from.name ? { name: n.from.name } : {}) } };
}

// ---------------------------------------------------------------------------------------------
// Read models
// ---------------------------------------------------------------------------------------------

function presentConversation(c) {
  return {
    id: c._id,
    inbox: c.inbox,
    subject: c.subject,
    customer: { email: c.customer?.email || null, name: c.customer?.name || null },
    status: c.status,
    assignedTo: c.assignedTo ? { userId: c.assignedTo.userId, name: c.assignedTo.name || null, email: c.assignedTo.email || null } : null,
    unreadCount: c.unreadCount || 0,
    messageCount: c.messageCount || 0,
    attachmentCount: c.attachmentCount || 0,
    lastMessageAt: c.lastMessageAt,
    lastPreview: c.lastPreview || '',
    lastDirection: c.lastDirection || 'inbound',
    createdAt: c.createdAt,
    resolvedAt: c.resolvedAt || null,
    category: CATEGORIES.includes(c.category) ? c.category : null,
    reasons: Array.isArray(c.reasons) ? c.reasons.slice(0, 30) : [],
    spam: { state: c.spam && c.spam.state === 'spam' ? 'spam' : 'none', by: c.spam && c.spam.state === 'spam' ? (c.spam.by === 'auto' ? 'auto' : 'staff') : null, reason: c.spam && c.spam.state === 'spam' ? c.spam.reason || null : null, at: c.spam && c.spam.at ? c.spam.at : null },
    welfare: { state: c.welfare && ['needs_review', 'reviewed'].includes(c.welfare.state) ? c.welfare.state : 'none', at: c.welfare && c.welfare.at ? c.welfare.at : null },
    reported: c.reported ? { at: c.reported.at || null } : null,
    origin: c.origin ? { channel: c.origin.channel || 'email', via: c.origin.via || null, address: c.origin.address || null, receivedAt: c.origin.receivedAt || null } : null,
    version: c.version || 1,
  };
}

function presentMessage(m) {
  const base = { id: m._id, kind: m.kind, createdAt: m.createdAt };
  if (m.kind === 'note') return { ...base, author: m.author || null, text: m.text };
  if (m.kind === 'outbound') {
    return {
      ...base,
      author: m.author || null,
      from: m.from,
      to: m.to,
      subject: m.subject,
      text: m.text,
      state: m.state,
      error: m.state === 'failed' ? m.error || 'unknown' : null,
      attempts: m.attempts || 1,
      sentAt: m.sentAt || null,
      delivery: m.delivery || null,
    };
  }
  return {
    ...base,
    from: m.from,
    to: m.to,
    cc: m.cc || [],
    replyTo: m.replyTo || [],
    subject: m.subject,
    text: m.text || '',
    html: m.html || null,
    htmlOmitted: Boolean(m.htmlOmitted),
    textTruncated: Boolean(m.textTruncated),
    authentication: m.authentication || null,
    automated: Boolean(m.automated),
    contentState: m.contentState || 'ready',
    receivedAt: m.receivedAt || m.createdAt,
    classification: m.classification ? { category: m.classification.category || null, spam: Boolean(m.classification.spam), welfare: Boolean(m.classification.welfare), reasons: (m.classification.reasons || []).slice(0, 30) } : null,
    origin: m.origin ? { channel: m.origin.channel || 'email', via: m.origin.via || null, inbox: m.origin.inbox || null, address: m.origin.address || null, providerEmailId: m.origin.providerEmailId || null, resendThreadId: m.origin.resendThreadId || null, webhookEventId: m.origin.webhookEventId || null, messageId: m.origin.messageId || null, receivedAt: m.origin.receivedAt || null } : null,
    attachments: (m.attachments || []).map((a) => ({ id: a.id, filename: a.filename, contentType: a.contentType, size: a.size, inline: Boolean(a.inline), allowed: Boolean(a.allowed), refusedReason: a.refusedReason || null })),
  };
}

// Spam is counted separately; the inbox counts (open, pending, resolved, unread) leave it out.
const NOT_SPAM = { 'spam.state': { $ne: 'spam' } };
const NEEDS_REVIEW = { $or: [{ 'welfare.state': 'needs_review' }, { category: { $in: ['suspicious', 'uncertain'] } }] };
const VIEWS = Object.freeze(['inbox', 'review', 'spam', 'all']);

async function inboxStats(db, inbox) {
  const coll = db.collection('inboxConversations');
  const live = { inbox, ...NOT_SPAM };
  const [total, open, pending, resolved, unread, spam, review, welfare] = await Promise.all([
    coll.countDocuments(live),
    coll.countDocuments({ ...live, status: 'open' }),
    coll.countDocuments({ ...live, status: 'pending' }),
    coll.countDocuments({ ...live, status: 'resolved' }),
    coll.aggregate([{ $match: { ...live, unreadCount: { $gt: 0 } } }, { $group: { _id: null, messages: { $sum: '$unreadCount' }, conversations: { $sum: 1 } } }]).toArray(),
    coll.countDocuments({ inbox, 'spam.state': 'spam' }),
    coll.countDocuments({ $and: [live, NEEDS_REVIEW] }),
    coll.countDocuments({ ...live, 'welfare.state': 'needs_review' }),
  ]);
  return { total, open, pending, resolved, unreadMessages: unread[0] ? unread[0].messages : 0, unreadConversations: unread[0] ? unread[0].conversations : 0, spam, review, welfare };
}

/**
 * One page of an inbox. Filters: status, assigned (me | unassigned | <userId>), unread, q (subject,
 * customer email or name; literal text, never a pattern), sort newest | oldest | unread.
 */
async function listConversations(db, query, member) {
  const inbox = C.isInbox(query.inbox) ? query.inbox : null;
  if (!inbox) return refuse(400, 'invalid_inbox', 'Choose the Support or Feedback inbox.');
  const view = VIEWS.includes(query.view) ? query.view : 'inbox';
  const filter = { inbox };
  const and = [];
  if (view === 'inbox') and.push(NOT_SPAM);
  else if (view === 'spam') filter['spam.state'] = 'spam';
  else if (view === 'review') and.push(NOT_SPAM, NEEDS_REVIEW);
  if (CATEGORIES.includes(query.category)) filter.category = query.category;
  if (['resend_inbox', 'resend_receiving'].includes(query.source)) filter['origin.via'] = query.source;
  if (STATUSES.includes(query.status)) filter.status = query.status;
  if (query.assigned === 'me') filter['assignedTo.userId'] = String(member.userId);
  else if (query.assigned === 'unassigned') filter.assignedTo = null;
  else if (typeof query.assigned === 'string' && OBJECT_ID.test(query.assigned)) filter['assignedTo.userId'] = query.assigned;
  if (query.unread === '1') filter.unreadCount = { $gt: 0 };
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '';
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    and.push({ $or: [{ subject: re }, { 'customer.email': re }, { 'customer.name': re }] });
  }
  if (and.length) filter.$and = and;
  // In Needs review, possible welfare concerns come first ('needs_review' sorts before 'none').
  const sort = query.sort === 'oldest' ? { lastMessageAt: 1, _id: 1 } : query.sort === 'unread' ? { unreadCount: -1, lastMessageAt: -1, _id: -1 } : view === 'review' ? { 'welfare.state': 1, lastMessageAt: -1, _id: -1 } : { lastMessageAt: -1, _id: -1 };
  const page = /^[1-9]\d{0,4}$/.test(String(query.page || '')) ? Number(query.page) : 1;
  const coll = db.collection('inboxConversations');
  const [total, rows, stats] = await Promise.all([
    coll.countDocuments(filter),
    coll.find(filter, { projection: { messageIds: 0, messageKeys: 0 } }).sort(sort).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
    inboxStats(db, inbox),
  ]);
  return { ok: true, inbox, view, stats, rows: rows.map(presentConversation), pagination: { page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, pageSize: PAGE_SIZE } };
}

async function assignees(db) {
  const staff = (await db.collection('users').find({ role: { $in: [...STAFF_ROLES] } }, { projection: { _id: 1, name: 1, email: 1, role: 1, status: 1 } }).limit(200).toArray()).filter(isActiveStaff);
  return staff.map((u) => ({ userId: String(u._id), name: u.name || null, email: u.email || null, role: u.role })).sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email)));
}

async function conversationDetail(db, id, { provider = null, now = new Date() } = {}) {
  if (!isConversationId(id)) return refuse(404, 'not_found', 'Conversation not found.');
  const conversation = await db.collection('inboxConversations').findOne({ _id: id });
  if (!conversation) return refuse(404, 'not_found', 'Conversation not found.');
  let messages = await db.collection('inboxMessages').find({ conversationId: id }).sort({ createdAt: 1, _id: 1 }).limit(500).toArray();
  // Pending content (stored while the API was unavailable) is fetched now; at most three per view.
  let refreshed = 0;
  messages = await Promise.all(messages.map(async (m) => {
    if (m.kind === 'inbound' && m.contentState === 'pending' && refreshed < 3) {
      refreshed += 1;
      return refreshContent(db, m, provider, { now });
    }
    return m;
  }));
  messages.sort((a, b) => new Date(a.kind === 'inbound' ? a.receivedAt || a.createdAt : a.createdAt) - new Date(b.kind === 'inbound' ? b.receivedAt || b.createdAt : b.createdAt));
  return { ok: true, conversation: presentConversation(conversation), messages: messages.map(presentMessage), assignees: await assignees(db) };
}

// ---------------------------------------------------------------------------------------------
// Management
// ---------------------------------------------------------------------------------------------

async function markRead(db, id, now = new Date()) {
  if (!isConversationId(id)) return refuse(404, 'not_found', 'Conversation not found.');
  const updated = await db.collection('inboxConversations').findOneAndUpdate({ _id: id }, { $set: { unreadCount: 0, readAt: now } }, { returnDocument: 'after' });
  if (!updated) return refuse(404, 'not_found', 'Conversation not found.');
  return { ok: true, conversation: presentConversation(updated) };
}

/**
 * Status and assignment changes, with optimistic concurrency: the caller sends the version it saw,
 * so two administrators changing the same conversation cannot silently overwrite each other.
 */
async function updateConversation(db, id, actor, body, { now = new Date() } = {}) {
  if (!isConversationId(id)) return refuse(404, 'not_found', 'Conversation not found.');
  const input = body && typeof body === 'object' ? body : {};
  const version = Number.isInteger(input.version) ? input.version : null;
  if (version === null) return refuse(400, 'version_required', 'Reload the conversation and try again.');
  const coll = db.collection('inboxConversations');
  const current = await coll.findOne({ _id: id });
  if (!current) return refuse(404, 'not_found', 'Conversation not found.');
  const set = { updatedAt: now };
  const unset = {};
  let action;
  let detail = {};
  if (input.action === 'status') {
    if (!STATUSES.includes(input.status)) return refuse(400, 'invalid_status', 'Status must be open, pending or resolved.');
    if (input.status === current.status) return { ok: true, conversation: presentConversation(current), unchanged: true };
    set.status = input.status;
    if (input.status === 'resolved') set.resolvedAt = now;
    else unset.resolvedAt = '';
    action = current.status === 'resolved' && input.status !== 'resolved' ? 'inbox_conversation_reopened' : `inbox_conversation_${input.status}`;
    detail = { before: { status: current.status }, after: { status: input.status } };
  } else if (input.action === 'assign') {
    if (input.userId === null || input.userId === '') {
      set.assignedTo = null;
    } else {
      if (typeof input.userId !== 'string' || !OBJECT_ID.test(input.userId)) return refuse(400, 'invalid_assignee', 'Choose an administrator.');
      const { ObjectId } = require('mongodb');
      const target = await db.collection('users').findOne({ _id: new ObjectId(input.userId) }, { projection: { _id: 1, name: 1, email: 1, role: 1, status: 1 } });
      if (!target || !isActiveStaff(target)) return refuse(400, 'invalid_assignee', 'Conversations can only be assigned to an active administrator.');
      set.assignedTo = { userId: String(target._id), name: target.name || null, email: target.email || null, at: now, by: String(actor.userId) };
    }
    action = 'inbox_conversation_assigned';
    detail = { before: { assignedTo: current.assignedTo ? current.assignedTo.userId : null }, after: { assignedTo: set.assignedTo ? set.assignedTo.userId : null } };
  } else if (input.action === 'spam') {
    if (current.spam && current.spam.state === 'spam') return { ok: true, conversation: presentConversation(current), unchanged: true };
    const reason = typeof input.reason === 'string' && /^[a-z_:]{1,40}$/.test(input.reason) ? input.reason : 'manual';
    set.spam = { state: 'spam', by: String(actor.userId), reason, at: now };
    action = 'inbox_marked_spam';
    detail = { reason };
  } else if (input.action === 'not_spam') {
    if (!current.spam || current.spam.state !== 'spam') return { ok: true, conversation: presentConversation(current), unchanged: true };
    set.spam = { state: 'none', restoredBy: String(actor.userId), at: now };
    action = 'inbox_restored_from_spam';
    detail = { before: { reason: current.spam.reason || null } };
  } else if (input.action === 'category') {
    if (!CATEGORIES.includes(input.category)) return refuse(400, 'invalid_category', 'Choose a category.');
    if (input.category === current.category) return { ok: true, conversation: presentConversation(current), unchanged: true };
    set.category = input.category;
    action = 'inbox_category_changed';
    detail = { before: { category: current.category || null }, after: { category: input.category } };
  } else if (input.action === 'welfare_reviewed') {
    if (!current.welfare || current.welfare.state !== 'needs_review') return { ok: true, conversation: presentConversation(current), unchanged: true };
    set.welfare = { state: 'reviewed', by: String(actor.userId), at: now };
    action = 'inbox_welfare_reviewed';
  } else if (input.action === 'report') {
    const note = typeof input.note === 'string' ? input.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500) : '';
    set.reported = { by: String(actor.userId), at: now, note: note || null };
    set.category = 'suspicious';
    action = 'inbox_reported_suspicious';
    detail = { reason: note || null, before: { category: current.category || null } };
  } else {
    return refuse(400, 'invalid_action', 'Unknown action.');
  }
  const update = { $set: set, $inc: { version: 1 } };
  if (Object.keys(unset).length) update.$unset = unset;
  const updated = await coll.findOneAndUpdate({ _id: id, version }, update, { returnDocument: 'after' });
  if (!updated) {
    const fresh = await coll.findOne({ _id: id });
    return refuse(409, 'conflict', 'Another administrator changed this conversation. The latest version is shown.', { conversation: fresh ? presentConversation(fresh) : null });
  }
  await audit(db, actor, action, id, detail, now);
  if (action === 'inbox_reported_suspicious') {
    const supers = (await db.collection('users').find({ role: 'superadmin' }, { projection: { _id: 1, status: 1 } }).limit(50).toArray()).filter(isActiveStaff).map((u) => String(u._id)).filter((uid) => uid !== String(actor.userId));
    if (supers.length) {
      return {
        ok: true,
        conversation: presentConversation(updated),
        notify: { userIds: supers, type: 'inbox_report', category: 'messages', roleTarget: 'admin', title: 'Suspicious email reported', message: 'An administrator reported an email in the Communication Centre as suspicious.', relatedId: id, metadata: { href: `/admin/inbox?inbox=${updated.inbox}&c=${id}` }, dedupeKey: `inbox:${id}:report:${now.getTime()}` },
      };
    }
  }
  return { ok: true, conversation: presentConversation(updated) };
}

async function addNote(db, id, actor, body, { now = new Date() } = {}) {
  if (!isConversationId(id)) return refuse(404, 'not_found', 'Conversation not found.');
  const text = typeof body?.text === 'string' ? body.text.replace(/\r\n/g, '\n').trim() : '';
  if (!text) return refuse(400, 'note_required', 'Write a note first.');
  if (text.length > MAX_NOTE) return refuse(400, 'note_too_long', `Notes can be up to ${MAX_NOTE} characters.`);
  const conversation = await db.collection('inboxConversations').findOne({ _id: id }, { projection: { _id: 1, inbox: 1 } });
  if (!conversation) return refuse(404, 'not_found', 'Conversation not found.');
  const doc = { _id: `note_${crypto.randomBytes(12).toString('hex')}`, kind: 'note', conversationId: id, inbox: conversation.inbox, author: { userId: String(actor.userId), name: actor.name || null, email: actor.email || null }, text, createdAt: now };
  await db.collection('inboxMessages').insertOne(doc);
  await db.collection('inboxConversations').updateOne({ _id: id }, { $set: { updatedAt: now } });
  await audit(db, actor, 'inbox_note_added', id, {}, now);
  return { ok: true, status: 201, message: presentMessage(doc) };
}

// ---------------------------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------------------------

function renderReply({ text, signature }) {
  const paragraphs = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0F1012;">${paragraphs}<p style="margin:18px 0 0;color:#4A4A4C;">${escapeHtml(signature)}<br>ForexOrbit Academy</p></body></html>`;
  return { html, text: `${text}\n\n${signature}\nForexOrbit Academy\n` };
}

/** The References chain for a reply: earlier ids, ending with the message replied to (bounded). */
function referencesFor(conversation, inReplyTo) {
  const ids = (conversation.messageIds || []).filter((v) => v !== inReplyTo);
  const chain = [...ids.slice(-19), ...(inReplyTo ? [inReplyTo] : [])];
  let out = chain.join(' ');
  while (out.length > 900 && chain.length > 1) {
    chain.shift();
    out = chain.join(' ');
  }
  return out;
}

async function finishSend(db, doc, conversation, result, { actor, after, now }) {
  const messages = db.collection('inboxMessages');
  if (result.ok) {
    const providerId = result.data && typeof result.data.id === 'string' ? result.data.id : null;
    await messages.updateOne({ _id: doc._id }, { $set: { state: 'sent', providerId, sentAt: now, updatedAt: now }, $unset: { error: '', leaseUntil: '' } });
    const set = { lastMessageAt: now, lastOutboundAt: now, lastPreview: preview(doc.text), lastDirection: 'outbound', updatedAt: now };
    if (STATUSES.includes(after) && after !== conversation.status) {
      set.status = after;
      if (after === 'resolved') set.resolvedAt = now;
    }
    await db.collection('inboxConversations').updateOne({ _id: conversation._id, messageKeys: { $ne: doc._id } }, { $push: { messageKeys: doc._id }, $inc: { messageCount: 1, version: 1 }, $set: { ...set, unreadCount: 0 } });
    await audit(db, actor, 'inbox_reply_sent', conversation._id, { reference: providerId, outcome: 'sent' }, now);
    const saved = await messages.findOne({ _id: doc._id });
    return { ok: true, status: 201, message: presentMessage(saved) };
  }
  const name = result.error && result.error.name ? result.error.name : 'unknown';
  await messages.updateOne({ _id: doc._id }, { $set: { state: 'failed', error: name, updatedAt: now }, $unset: { leaseUntil: '' } });
  await audit(db, actor, 'inbox_reply_failed', conversation._id, { outcome: name }, now);
  const saved = await messages.findOne({ _id: doc._id });
  const hint = name === 'missing_api_key'
    ? 'Email sending is not configured on the server (RESEND_API_KEY).'
    : name === 'timeout'
      ? 'The email provider did not answer in time. Retrying is safe: the same reply is never sent twice.'
      : 'The email provider did not accept the reply, so it was not sent. You can retry.';
  return refuse(502, 'send_failed', hint, { message: presentMessage(saved) });
}

/**
 * Sends a reply from the conversation's inbox identity to the customer. `clientKey` (made once per
 * composed reply in the browser) makes double clicks and network retries safe; `retry` resends a
 * failed reply by its id with exactly the stored payload and the same Resend Idempotency-Key.
 */
async function sendReply(db, id, actor, body, { provider, config = C.inboxConfig(), now = new Date() } = {}) {
  if (!isConversationId(id)) return refuse(404, 'not_found', 'Conversation not found.');
  if (!provider) return refuse(503, 'provider_unavailable', 'Email sending is not available.');
  const input = body && typeof body === 'object' ? body : {};
  const after = STATUSES.includes(input.after) ? input.after : null;
  const conversation = await db.collection('inboxConversations').findOne({ _id: id });
  if (!conversation) return refuse(404, 'not_found', 'Conversation not found.');
  const messages = db.collection('inboxMessages');

  let doc;
  if (typeof input.retry === 'string') {
    if (!isMessageDocId(input.retry) || !input.retry.startsWith('out_')) return refuse(400, 'invalid_retry', 'That reply cannot be retried.');
    const existing = await messages.findOne({ _id: input.retry, conversationId: id, kind: 'outbound' });
    if (!existing) return refuse(404, 'not_found', 'Reply not found.');
    if (existing.state === 'sent') return { ok: true, status: 200, duplicate: true, message: presentMessage(existing) };
    doc = await messages.findOneAndUpdate(
      { _id: existing._id, $or: [{ state: 'failed' }, { state: 'sending', leaseUntil: { $lt: now } }] },
      { $set: { state: 'sending', leaseUntil: new Date(now.getTime() + SEND_LEASE_MS), updatedAt: now }, $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );
    if (!doc) return refuse(409, 'in_progress', 'This reply is already being sent.');
  } else {
    const text = typeof input.text === 'string' ? input.text.replace(/\r\n/g, '\n').trim() : '';
    if (!text) return refuse(400, 'reply_required', 'Write a reply first.');
    if (text.length > MAX_REPLY) return refuse(400, 'reply_too_long', `Replies can be up to ${MAX_REPLY} characters.`);
    if (typeof input.clientKey !== 'string' || !CLIENT_KEY.test(input.clientKey)) return refuse(400, 'invalid_client_key', 'Reload the page and try again.');
    const to = conversation.customer && conversation.customer.email;
    if (!to || !C.parseAddress(to).email || C.isOwnAddress(to, config)) return refuse(422, 'no_reply_address', 'This conversation has no valid sender address to reply to.');
    const lastInbound = (await messages.find({ conversationId: id, kind: 'inbound' }).sort({ receivedAt: -1, createdAt: -1 }).limit(1).toArray())[0] || null;
    const inReplyTo = lastInbound && C.isMessageId(lastInbound.messageId) ? lastInbound.messageId : null;
    const outId = `out_${sha(`${id}:${input.clientKey}`).slice(0, 40)}`;
    const textHash = sha(text);
    const candidate = {
      _id: outId,
      kind: 'outbound',
      conversationId: id,
      inbox: conversation.inbox,
      author: { userId: String(actor.userId), name: actor.name || null, email: actor.email || null },
      from: C.senderOf(conversation.inbox, config),
      signature: config[conversation.inbox].name,
      to,
      subject: C.replySubject(conversation.subject),
      text,
      textHash,
      inReplyTo,
      references: referencesFor(conversation, inReplyTo),
      state: 'sending',
      attempts: 1,
      leaseUntil: new Date(now.getTime() + SEND_LEASE_MS),
      createdAt: now,
    };
    try {
      await messages.insertOne(candidate);
      doc = candidate;
    } catch (error) {
      if (!error || error.code !== 11000) throw error;
      const existing = await messages.findOne({ _id: outId });
      if (!existing || existing.conversationId !== id) return refuse(409, 'key_reused', 'Reload the page and try again.');
      if (existing.textHash !== textHash) return refuse(409, 'key_reused', 'This reply was already submitted with different text. Reload and try again.');
      if (existing.state === 'sent') return { ok: true, status: 200, duplicate: true, message: presentMessage(existing) };
      doc = await messages.findOneAndUpdate(
        { _id: outId, $or: [{ state: 'failed' }, { state: 'sending', leaseUntil: { $lt: now } }] },
        { $set: { state: 'sending', leaseUntil: new Date(now.getTime() + SEND_LEASE_MS), updatedAt: now }, $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      );
      if (!doc) return refuse(409, 'in_progress', 'This reply is already being sent.');
    }
  }

  // Header values were validated when stored: the subject has no line breaks, the ids match the
  // message-id grammar, the address is validated, and the From identity comes from server config.
  const headers = {};
  if (C.isMessageId(doc.inReplyTo)) headers['In-Reply-To'] = doc.inReplyTo;
  const refs = C.messageIds(doc.references).join(' ');
  if (refs) headers.References = refs;
  const rendered = renderReply({ text: doc.text, signature: doc.signature || config[doc.inbox].name });
  const result = await provider.send({ from: doc.from, to: [doc.to], subject: doc.subject, html: rendered.html, text: rendered.text, headers }, `inbox-reply/${doc._id}`);
  return finishSend(db, doc, conversation, result, { actor, after, now });
}

// ---------------------------------------------------------------------------------------------
// Delivery events for replies (email.delivered / bounced / complained / failed / delivery_delayed)
// ---------------------------------------------------------------------------------------------

const DELIVERY = { 'email.sent': 'sent', 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed', 'email.bounced': 'bounced', 'email.complained': 'complained', 'email.failed': 'failed' };
const DELIVERY_RANK = { sent: 0, delayed: 1, delivered: 2, failed: 3, bounced: 3, complained: 4 };

async function applyOutboundEvent(db, { eventId, type, providerId, at = new Date() }) {
  if (!providerId || !Object.prototype.hasOwnProperty.call(DELIVERY, type)) return { matched: false };
  const messages = db.collection('inboxMessages');
  const doc = await messages.findOne({ kind: 'outbound', providerId }, { projection: { _id: 1, delivery: 1, deliveryEventIds: 1 } });
  if (!doc) return { matched: false };
  if ((doc.deliveryEventIds || []).includes(eventId)) return { matched: true, duplicate: true };
  const next = DELIVERY[type];
  const current = doc.delivery && doc.delivery.state;
  const set = { 'delivery.updatedAt': at };
  if (!current || DELIVERY_RANK[next] >= DELIVERY_RANK[current]) set['delivery.state'] = next;
  const won = await messages.updateOne({ _id: doc._id, deliveryEventIds: { $ne: eventId } }, { $set: set, $push: { deliveryEventIds: eventId } });
  return { matched: true, duplicate: !won.modifiedCount };
}

module.exports = {
  CONVERSATIONS,
  MESSAGES,
  MAX_NOTE,
  MAX_REPLY,
  PAGE_SIZE,
  STATUSES,
  PUBLIC_MAIL_DOMAINS,
  addNote,
  applyOutboundEvent,
  conversationDetail,
  htmlToText,
  inboxStats,
  ingestInboxReceived,
  ingestReceived,
  isConversationId,
  isMessageDocId,
  listConversations,
  listSenderRules,
  senderRuleFor,
  setSenderRule,
  markRead,
  normaliseReceived,
  presentMessage,
  referencesFor,
  renderReply,
  sendReply,
  staffNotifier,
  updateConversation,
};
