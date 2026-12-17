#!/usr/bin/env node
'use strict';

/**
 * Classifies Communication Centre conversations stored before classification existed
 * (lib/communication/inbox-classify.js). New mail is classified on arrival; this is a one-off.
 *
 *   INBOX_CLASSIFY_MONGO_URI=<connection string> INBOX_CLASSIFY_DB=Forex_elearning node scripts/inbox-classify.js
 *       dry run (default): for each unclassified conversation, the category, spam and welfare it
 *       would get, from its first received email. No writes.
 *   ... node scripts/inbox-classify.js --apply
 *       writes category, reasons, spam, welfare and origin on those conversations only, guarded by
 *       { category: { $exists: false } }, and classification + origin on their received messages.
 *       Never deletes. Never moves a conversation an administrator has replied to into Spam, and
 *       never moves a possible welfare concern into Spam. Prints the ids written.
 *   ... node scripts/inbox-classify.js --rollback <id,id,...>
 *       removes those fields again from the listed conversations (and their messages).
 *
 * The connection string is never printed. Subjects are shown cut to 60 characters; bodies never.
 */

const { MongoClient } = require('mongodb');
const { classify } = require('../lib/communication/inbox-classify');

const CONVERSATION_ID = /^cv_[A-Za-z0-9-]{8,64}$/;

/** The origin of a stored message, from the fields it was stored with. */
function originOf(m) {
  return {
    channel: 'email',
    via: m.source === 'inbox' ? 'resend_inbox' : 'resend_receiving',
    inbox: m.inbox || null,
    address: m.resendInbox && m.resendInbox.address ? m.resendInbox.address : null,
    providerEmailId: m.providerEmailId || null,
    ...(m.resendInbox && m.resendInbox.threadId ? { resendThreadId: m.resendInbox.threadId, resendInboxId: m.resendInbox.inboxId || null } : {}),
    webhookEventId: null,
    messageId: m.messageId || null,
    receivedAt: m.receivedAt || m.createdAt || null,
  };
}

async function plan(db) {
  const conversations = await db.collection('inboxConversations').find({ category: { $exists: false } }).limit(5000).toArray();
  const rows = [];
  for (const c of conversations) {
    const msgs = await db.collection('inboxMessages').find({ conversationId: c._id, kind: { $in: ['inbound', 'outbound'] } }).sort({ createdAt: 1 }).limit(200).toArray();
    const first = msgs.find((m) => m.kind === 'inbound');
    if (!first) continue;
    const replied = msgs.some((m) => m.kind === 'outbound' && m.state === 'sent');
    const result = classify({ from: first.from || {}, subject: first.subject, text: first.text, html: first.html, authentication: first.authentication, automated: first.automated }, { inbox: c.inbox });
    // Welfare can appear in any message of the thread.
    const welfare = result.welfare || msgs.some((m) => m.kind === 'inbound' && m !== first && classify({ from: m.from || {}, subject: m.subject, text: m.text }, { inbox: c.inbox }).welfare);
    const spam = result.spam && !welfare && !replied;
    rows.push({ id: c._id, inbox: c.inbox, subject: String(c.subject || '').slice(0, 60), category: result.category, reasons: result.reasons, spam, welfare, replied, origin: originOf(first), messages: msgs.filter((m) => m.kind === 'inbound').map((m) => ({ id: m._id, origin: originOf(m) })), classification: { ...result, spam, welfare } });
  }
  return rows;
}

async function apply(db, rows, now = new Date()) {
  const written = [];
  for (const r of rows) {
    const set = {
      category: r.category,
      reasons: r.reasons,
      spam: r.spam ? { state: 'spam', by: 'auto', reason: r.reasons.find((x) => /^(marketing|volume)/.test(x)) || 'marketing', at: now, backfill: true } : { state: 'none' },
      welfare: r.welfare ? { state: 'needs_review', at: now } : { state: 'none' },
      origin: r.origin,
    };
    const res = await db.collection('inboxConversations').updateOne({ _id: r.id, category: { $exists: false } }, { $set: set });
    if (!res.modifiedCount) continue;
    for (const m of r.messages) {
      await db.collection('inboxMessages').updateOne({ _id: m.id, classification: { $exists: false } }, { $set: { classification: r.classification, origin: m.origin } });
    }
    written.push(r.id);
  }
  return written;
}

async function rollback(db, ids) {
  const valid = ids.filter((id) => CONVERSATION_ID.test(id));
  const conv = await db.collection('inboxConversations').updateMany({ _id: { $in: valid } }, { $unset: { category: '', reasons: '', spam: '', welfare: '', origin: '' } });
  await db.collection('inboxMessages').updateMany({ conversationId: { $in: valid }, kind: 'inbound' }, { $unset: { classification: '', origin: '' } });
  return conv.modifiedCount;
}

async function main() {
  const uri = process.env.INBOX_CLASSIFY_MONGO_URI;
  const dbName = process.env.INBOX_CLASSIFY_DB;
  if (!uri || !dbName) {
    console.error('Set INBOX_CLASSIFY_MONGO_URI and INBOX_CLASSIFY_DB.');
    process.exit(2);
  }
  const args = process.argv.slice(2);
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000 }).connect();
  try {
    const db = client.db(dbName);
    if (args[0] === '--rollback') {
      console.log(`Removed classification from ${await rollback(db, String(args[1] || '').split(','))} conversation(s).`);
      return;
    }
    const rows = await plan(db);
    console.table(rows.map((r) => ({ inbox: r.inbox, subject: r.subject, category: r.category, spam: r.spam ? 'yes' : '', needsPerson: r.welfare ? 'YES' : '', replied: r.replied ? 'yes' : '' })));
    if (!rows.length) console.log('Every conversation is already classified.');
    if (args[0] !== '--apply') {
      console.log('Dry run: nothing written. Re-run with --apply to classify these conversations.');
      return;
    }
    const written = await apply(db, rows);
    console.log(`Classified ${written.length} conversation(s). Rollback ids: ${written.join(',') || '(none)'}`);
  } finally {
    await client.close();
  }
}

module.exports = { apply, originOf, plan, rollback };

if (require.main === module) main().catch((e) => { console.error(e && e.name ? e.name : 'Error', e && e.message ? String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : ''); process.exit(1); });
