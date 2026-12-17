/**
 * Communication Centre: inbound Resend webhooks, routing, threading, duplicate handling,
 * authorisation, replies (sender identity, threading headers, idempotency, failures), internal
 * notes, status and assignment, and attachments.
 *
 * Synthetic users, synthetic emails and a fake Resend provider. No real email is sent and no
 * network is used. The routes run against the in-memory database helper
 * (tests/helpers/payment-memory-db.js), which is not real MongoDB. The webhook signature is the
 * real Svix scheme, computed with a test secret.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule, mockResponse } = require('./helpers/ts-loader');
const { requestHeaders, seedSession } = require('./helpers/session-cookie');
const RW = require('../lib/communication/resend-webhook');
const C = require('../lib/communication/inbox-config');
const A = require('../lib/communication/inbox-attachments');
const I = require('../lib/communication/inbox');
const { createInboxProvider } = require('../lib/communication/inbox-provider');
const { decideApprovalRequest } = require('../lib/account-approval');
const role = require('../lib/app-database-role');
const { INBOX_INDEXES } = require('../lib/inbox-indexes');
const inboxIndexScript = require('../scripts/inbox-indexes');

const SECRET = `whsec_${Buffer.from('communication-centre-test-secret-0123456789').toString('base64')}`;
const SUPPORT = 'support@mail.forexorbit-academy.top';
const FEEDBACK = 'feedback@mail.forexorbit-academy.top';
const ROUTE_ENV = { NODE_ENV: 'test', MONGODB_DB_NAME: 'forexorbit_inbox_test', MONGO_URI: 'mongodb://127.0.0.1:27017', APP_ORIGIN: undefined, PORT: undefined, SHARED_RATE_LIMIT: undefined, RESEND_WEBHOOK_SECRET: SECRET, RESEND_API_KEY: undefined, INBOX_SUPPORT_ADDRESS: undefined, INBOX_FEEDBACK_ADDRESS: undefined };
const newId = () => new ObjectId().toHexString();

async function withEnv(env, fn) {
  const saved = {};
  for (const key of Object.keys(env)) {
    saved[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
const route = (fn, extra = {}) => () => withEnv({ ...ROUTE_ENV, ...extra }, fn);

/**
 * A fake Resend: stored received emails and attachments, and a send() that behaves like the real
 * Idempotency-Key (the same key returns the original result and sends nothing new).
 */
function fakeProvider() {
  const p = {
    emails: new Map(),
    attachments: new Map(),
    files: new Map(),
    sends: [],
    delivered: [],
    accepted: new Map(),
    sendResults: [],
    receivedFails: 0,
    inboxEmails: new Map(),
    inboxFails: 0,
    inboxCalls: [],
    configured: () => true,
    async getInboxEmail(inbox, threadId, emailId) {
      p.inboxCalls.push(inbox);
      if (p.inboxFails > 0) { p.inboxFails -= 1; return { ok: false, error: { name: 'timeout' } }; }
      const e = p.inboxEmails.get(`${inbox}/${threadId}/${emailId}`);
      return e ? { ok: true, data: JSON.parse(JSON.stringify(e)) } : { ok: false, error: { name: 'not_found', status: 404 } };
    },
    async getReceived(id) {
      if (p.receivedFails > 0) { p.receivedFails -= 1; return { ok: false, error: { name: 'timeout' } }; }
      const e = p.emails.get(id);
      return e ? { ok: true, data: JSON.parse(JSON.stringify(e)) } : { ok: false, error: { name: 'not_found', status: 404 } };
    },
    async getAttachment(emailId, id) {
      const a = p.attachments.get(`${emailId}/${id}`);
      return a ? { ok: true, data: a } : { ok: false, error: { name: 'not_found', status: 404 } };
    },
    async send(payload, key) {
      p.sends.push({ payload: JSON.parse(JSON.stringify(payload)), key });
      if (p.accepted.has(key)) {
        const before = p.accepted.get(key);
        if (before.body !== JSON.stringify(payload)) return { ok: false, error: { name: 'invalid_idempotent_request', status: 409 } };
        return { ok: true, data: { id: before.id } };
      }
      const r = p.sendResults.length ? p.sendResults.shift() : { ok: true };
      if (!r.ok) return r;
      const id = `re_${p.delivered.length + 1}`;
      p.accepted.set(key, { id, body: JSON.stringify(payload) });
      p.delivered.push({ id, payload, key });
      return { ok: true, data: { id } };
    },
    async download(url, max) {
      const f = p.files.get(url);
      if (!f) return { ok: false, error: { name: 'expired' } };
      if (f.length > max) return { ok: false, error: { name: 'too_large' } };
      return { ok: true, data: f };
    },
  };
  return p;
}

function world({ racy = false } = {}) {
  const db = paymentMemoryDb({ racy });
  const w = { student: newId(), instructor: newId(), admin: newId(), admin2: newId(), superadmin: newId(), pendingAdmin: newId() };
  const user = (id, r, extra = {}) => db.rows('users').push({ _id: new ObjectId(id), email: `${r}-${id.slice(-6)}@example.test`, name: `${r} ${id.slice(-4)}`, role: r, status: 'approved', sessionGeneration: 0, ...extra });
  user(w.student, 'student');
  user(w.instructor, 'instructor');
  user(w.admin, 'admin', { name: 'Grace Admin' });
  user(w.admin2, 'admin', { name: 'Alan Admin' });
  user(w.superadmin, 'superadmin');
  user(w.pendingAdmin, 'admin', { status: 'pending' });
  const provider = fakeProvider();
  const stubs = { 'lib/mongodb': { getDb: async () => db }, 'lib/socket-server': { getSocketServer: () => null }, 'lib/communication/inbox-provider': { createInboxProvider: () => provider } };
  const r = {
    webhook: loadModule('pages/api/webhooks/resend.ts', stubs).default,
    list: loadModule('pages/api/admin/inbox/index.ts', stubs).default,
    conversation: loadModule('pages/api/admin/inbox/conversations/[id]/index.ts', stubs).default,
    reply: loadModule('pages/api/admin/inbox/conversations/[id]/reply.ts', stubs).default,
    notes: loadModule('pages/api/admin/inbox/conversations/[id]/notes.ts', stubs).default,
    attachment: loadModule('pages/api/admin/inbox/attachment.ts', stubs).default,
    senders: loadModule('pages/api/admin/inbox/senders.ts', stubs).default,
  };
  const T = {};
  for (const key of ['student', 'instructor', 'admin', 'admin2', 'superadmin']) T[key] = seedSession(db.rows('sessions'), { userId: w[key], generation: 0, now: new Date() });
  return { db, w, r, T, provider };
}

async function call(handler, { method = 'GET', token, body, query = {} } = {}) {
  const res = mockResponse();
  res.send = function send(payload) { this.body = payload; return this; };
  await handler({ method, url: '/api/admin/inbox', headers: requestHeaders(token), body, query, socket: { remoteAddress: '10.0.0.21' } }, res);
  return res;
}

async function postRaw(handler, raw, headers) {
  const res = mockResponse();
  const req = { method: 'POST', headers, async *[Symbol.asyncIterator]() { yield Buffer.from(raw); } };
  await handler(req, res);
  return res;
}

let seq = 0;
/** A synthetic received email: the webhook event and the matching API record in the fake Resend. */
function inbound(x, over = {}) {
  seq += 1;
  const emailId = over.emailId || `0000${seq}aaa-bbbb-4ccc-8ddd-${String(seq).padStart(12, '0')}`;
  const to = over.to || [SUPPORT];
  const messageId = over.messageId || `<msg-${seq}@customer.test>`;
  const from = over.from || 'ada@customer.test';
  const subject = over.subject || 'Help with my course access';
  const headers = { from: over.fromHeader || `Ada Lovelace <${from}>`, ...(over.inReplyTo ? { 'in-reply-to': over.inReplyTo } : {}), ...(over.references ? { references: over.references } : {}), ...(over.headers || {}) };
  const attachments = over.attachments || [];
  if (!over.missingFromApi) {
    x.provider.emails.set(emailId, {
      object: 'email', id: emailId, to, from, created_at: new Date().toISOString(), subject,
      html: over.html === undefined ? '<p>Hello, I cannot open <b>lesson 3</b>.</p>' : over.html,
      text: over.text === undefined ? 'Hello, I cannot open lesson 3.' : over.text,
      headers, bcc: [], cc: over.cc || [], reply_to: over.replyTo || [], received_for: over.receivedFor || [],
      authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, message_id: messageId,
      raw: null, attachments,
    });
  }
  const event = {
    type: 'email.received',
    created_at: new Date().toISOString(),
    data: { email_id: emailId, created_at: new Date().toISOString(), from, to, cc: over.cc || [], bcc: [], received_for: over.receivedFor || [], message_id: messageId, subject, attachments: attachments.map(({ size, ...a }) => a) },
  };
  return { emailId, messageId, raw: JSON.stringify(event), svixId: over.svixId || `msg_evt_${seq}` };
}

const deliverWebhook = (x, mail, opts = {}) => postRaw(x.r.webhook, mail.raw, RW.sign(mail.raw, SECRET, { id: mail.svixId, ...opts }));
/**
 * A synthetic Resend Inboxes email: the `inbox.email.received` event in the documented shape, and
 * the matching Retrieve Thread Email record, stored under the inbox address Resend filed it in.
 */
function inboxMail(x, over = {}) {
  seq += 1;
  const emailId = over.emailId || `1111${seq}aaa-bbbb-4ccc-8ddd-${String(seq).padStart(12, '0')}`;
  const threadId = over.threadId || `7c1f${seq}aaa-5d3b-4e8a-9f61-${String(seq).padStart(12, '0')}`;
  const inboxAddress = over.inboxAddress || SUPPORT;
  const to = over.to || [inboxAddress];
  const email = {
    id: emailId, direction: over.direction || 'inbound', from: over.from || 'Ada Lovelace <ada@customer.test>', to, cc: [], bcc: [], reply_to: [],
    subject: over.subject || 'Question about my invoice', message_id: over.messageId || `<inbox-${seq}@customer.test>`,
    attachments: over.attachments || [], read: false, received_at: new Date().toISOString(),
  };
  if (!over.missingFromApi) x.provider.inboxEmails.set(`${inboxAddress}/${threadId}/${emailId}`, { ...email, html: '<p>Could I get a copy of my invoice?</p>', text: over.text || 'Could I get a copy of my invoice?' });
  const data = { source: 'system', inbox_id: 'b3e2b2b6-3f0e-4c8e-9ad3-2f43a1e2c7f1', thread_id: threadId, email_id: emailId, thread: { object: 'inbox_thread', id: threadId, subject: email.subject, folder: 'inbox', labels: [], read: false }, email, ...(over.data || {}) };
  const raw = JSON.stringify({ type: over.type || 'inbox.email.received', created_at: new Date().toISOString(), data });
  return { emailId, threadId, raw, svixId: over.svixId || `msg_inbox_${seq}` };
}

const conversations = (x) => x.db.rows('inboxConversations');
const messages = (x, kind) => x.db.rows('inboxMessages').filter((m) => !kind || m.kind === kind);

// ---------------------------------------------------------------------------------------------
// Inbound processing
// ---------------------------------------------------------------------------------------------

test('inbound: a valid signed email.received is fetched from Resend, stored and shown in Support', route(async () => {
  const x = world();
  const mail = inbound(x);
  const res = await deliverWebhook(x, mail);
  assert.equal(res.statusCode, 200);
  assert.equal(conversations(x).length, 1);
  const c = conversations(x)[0];
  assert.equal(c.inbox, 'support');
  assert.equal(c._id, `cv_${mail.emailId}`);
  assert.deepEqual(c.customer, { email: 'ada@customer.test', name: 'Ada Lovelace' });
  assert.equal(c.status, 'open');
  assert.equal(c.unreadCount, 1);
  const m = messages(x, 'inbound')[0];
  assert.equal(m.contentState, 'ready');
  assert.equal(m.text, 'Hello, I cannot open lesson 3.');
  assert.equal(m.messageId, mail.messageId);
  assert.deepEqual(m.authentication, { spf: 'pass', dkim: 'pass', dmarc: 'pass' });
  // Staff are notified in-app once; students and instructors are not.
  const notes = x.db.rows('notifications');
  assert.deepEqual(notes.map((n) => n.userId).sort(), [x.w.admin, x.w.admin2, x.w.superadmin].sort());
  assert.ok(notes.every((n) => !JSON.stringify(n).includes('lesson 3') && !JSON.stringify(n).includes('ada@customer.test')));
  const page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support' } });
  assert.equal(page.statusCode, 200);
  assert.equal(page.body.rows.length, 1);
  assert.deepEqual(page.body.stats, { total: 1, open: 1, pending: 0, resolved: 0, unreadMessages: 1, unreadConversations: 1, spam: 0, review: 0, welfare: 0 });
  assert.equal((await call(x.r.list, { token: x.T.admin, query: { inbox: 'feedback' } })).body.rows.length, 0);
}));

test('inbound: invalid, unsigned, stale and tampered webhooks are rejected and store nothing', route(async () => {
  const x = world();
  const mail = inbound(x);
  assert.equal((await postRaw(x.r.webhook, mail.raw, { ...RW.sign(mail.raw, SECRET, { id: mail.svixId }), 'svix-signature': 'v1,AAAA' })).statusCode, 401);
  assert.equal((await postRaw(x.r.webhook, mail.raw, {})).statusCode, 400);
  assert.equal((await deliverWebhook(x, mail, { timestamp: Math.floor(Date.now() / 1000) - 3600 })).statusCode, 400);
  const tampered = mail.raw.replace(SUPPORT, FEEDBACK);
  assert.equal((await postRaw(x.r.webhook, tampered, RW.sign(mail.raw, SECRET, { id: mail.svixId }))).statusCode, 401);
  const otherSecret = `whsec_${Buffer.from('another-secret-another-secret-12').toString('base64')}`;
  assert.equal((await postRaw(x.r.webhook, mail.raw, RW.sign(mail.raw, otherSecret, { id: mail.svixId }))).statusCode, 401);
  await withEnv({ RESEND_WEBHOOK_SECRET: undefined }, async () => {
    assert.equal((await deliverWebhook(x, mail)).statusCode, 503);
  });
  assert.equal(conversations(x).length, 0);
  assert.equal(messages(x).length, 0);
}));

test('inbound: duplicate and retried deliveries create one message, one conversation, one notification', route(async () => {
  const x = world();
  const mail = inbound(x);
  for (let i = 0; i < 3; i += 1) assert.equal((await deliverWebhook(x, mail)).statusCode, 200);
  // A replay of the same email under a different Svix id (dashboard replay) is also absorbed.
  assert.equal((await deliverWebhook(x, { ...mail, svixId: 'msg_replayed' })).statusCode, 200);
  assert.equal(messages(x).length, 1);
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].messageCount, 1);
  assert.equal(conversations(x)[0].unreadCount, 1);
  assert.equal(x.db.rows('notifications').length, 3);
}));

test('inbound: concurrent duplicate deliveries interleaved still produce one message', route(async () => {
  const x = world({ racy: true });
  const mail = inbound(x);
  const results = await Promise.all([deliverWebhook(x, mail), deliverWebhook(x, mail), deliverWebhook(x, mail)]);
  assert.ok(results.every((r) => r.statusCode === 200));
  assert.equal(messages(x).length, 1);
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].messageCount, 1);
}));

test('inbound: Feedback mail reaches Feedback; the envelope decides over a forged To header', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { to: [FEEDBACK], subject: 'Loving the course' }));
  // Sent to feedback@ (envelope) with a header claiming support@: it belongs to Feedback.
  await deliverWebhook(x, inbound(x, { to: [SUPPORT], receivedFor: [FEEDBACK], subject: 'Header says support' }));
  const byInbox = (inbox) => conversations(x).filter((c) => c.inbox === inbox).map((c) => c.subject).sort();
  assert.deepEqual(byInbox('feedback'), ['Header says support', 'Loving the course']);
  assert.deepEqual(byInbox('support'), []);
  const support = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support' } });
  assert.equal(support.body.stats.total, 0);
}));

test('inbound: unknown recipients, malformed events and loops are handled safely and not stored', route(async () => {
  const x = world();
  assert.equal((await deliverWebhook(x, inbound(x, { to: ['random@mail.forexorbit-academy.top'] }))).statusCode, 200);
  assert.equal((await deliverWebhook(x, inbound(x, { to: ['support@elsewhere.test'] }))).statusCode, 200);
  const bad = JSON.stringify({ type: 'email.received', data: { email_id: '../../etc/passwd', to: [SUPPORT] } });
  assert.equal((await postRaw(x.r.webhook, bad, RW.sign(bad, SECRET, { id: 'evt_bad' }))).statusCode, 200);
  const empty = JSON.stringify({ type: 'email.received' });
  assert.equal((await postRaw(x.r.webhook, empty, RW.sign(empty, SECRET, { id: 'evt_empty' }))).statusCode, 200);
  const notJson = 'not json';
  assert.equal((await postRaw(x.r.webhook, notJson, RW.sign(notJson, SECRET, { id: 'evt_nj' }))).statusCode, 400);
  // Mail "from" our own inbox address (a loop or spoof) is ignored.
  assert.equal((await deliverWebhook(x, inbound(x, { from: SUPPORT, fromHeader: `Support <${SUPPORT}>` }))).statusCode, 200);
  assert.equal(messages(x).length, 0);
  assert.equal(conversations(x).length, 0);
  // Unknown sender (no valid address) is stored, but cannot be replied to.
  await deliverWebhook(x, inbound(x, { from: 'not-an-address', fromHeader: 'Mystery' }));
  const c = conversations(x)[0];
  assert.equal(c.customer.email, null);
  const res = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id: c._id }, body: { text: 'Hi', clientKey: 'key-unknown-1' } });
  assert.equal(res.statusCode, 422);
  assert.equal(x.provider.sends.length, 0);
}));

test('inbound: the API copy is trusted, not the webhook; content is fetched later when Resend was unavailable', route(async () => {
  const x = world();
  x.provider.receivedFails = 1;
  const mail = inbound(x, { attachments: [{ id: 'att-0000-1111', filename: 'statement.pdf', content_type: 'application/pdf', content_disposition: 'attachment', content_id: null, size: 2048 }] });
  await deliverWebhook(x, mail);
  const m = messages(x, 'inbound')[0];
  assert.equal(m.contentState, 'pending');
  assert.equal(m.text, '');
  assert.equal(m.attachments[0].size, null);
  const detail = await call(x.r.conversation, { token: x.T.admin, query: { id: conversations(x)[0]._id } });
  assert.equal(detail.statusCode, 200);
  const shown = detail.body.messages[0];
  assert.equal(shown.contentState, 'ready');
  assert.equal(shown.text, 'Hello, I cannot open lesson 3.');
  assert.equal(shown.attachments[0].size, 2048);
  assert.equal(messages(x, 'inbound')[0].contentState, 'ready');
}));

test('inbound: replies thread by References and reopen resolved conversations; other senders cannot join a thread', route(async () => {
  const x = world();
  const first = inbound(x, { subject: 'Refund question' });
  await deliverWebhook(x, first);
  const id = conversations(x)[0]._id;
  await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'status', status: 'resolved', version: 1 } });
  assert.equal(conversations(x)[0].status, 'resolved');
  await deliverWebhook(x, inbound(x, { subject: 'Re: Refund question', inReplyTo: first.messageId, references: first.messageId }));
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].status, 'open');
  assert.equal(conversations(x)[0].messageCount, 2);
  assert.equal(conversations(x)[0].resolvedAt, undefined);
  // Reopen notification once more for staff (3 new + 3 reopen).
  assert.equal(x.db.rows('notifications').length, 6);
  // Someone else quoting the same message id starts their own conversation.
  await deliverWebhook(x, inbound(x, { from: 'mallory@attacker.test', fromHeader: 'Mallory <mallory@attacker.test>', subject: 'Re: Refund question', references: first.messageId }));
  assert.equal(conversations(x).length, 2);
  // A client that drops References still threads by "Re:" subject from the same sender.
  await deliverWebhook(x, inbound(x, { subject: 'RE: Refund question' }));
  assert.equal(conversations(x).find((c) => c._id === id).messageCount, 3);
}));

test('inbound: header injection in subjects and names is neutralised', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { subject: 'Hi\r\nBcc: victim@example.test', fromHeader: '"Eve\r\nX-Evil: 1" <eve@customer.test>', from: 'eve@customer.test' }));
  const c = conversations(x)[0];
  assert.equal(/[\r\n]/.test(c.subject), false);
  assert.equal(/[\r\n]/.test(c.customer.name), false);
  await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id: c._id }, body: { text: 'Thanks', clientKey: 'key-inject-001' } });
  const sent = x.provider.sends[0].payload;
  assert.equal(/[\r\n]/.test(sent.subject), false);
  assert.deepEqual(Object.keys(sent.headers).sort(), ['In-Reply-To', 'References']);
  assert.deepEqual(sent.to, ['eve@customer.test']);
}));

// ---------------------------------------------------------------------------------------------
// Resend Inboxes: inbox.email.received
// ---------------------------------------------------------------------------------------------

test('signatures: our Svix verifier and Resend\'s official SDK verifier agree', () => {
  const { Resend } = require('resend');
  const official = new Resend('re_test_not_a_real_key').webhooks;
  const body = JSON.stringify({ type: 'inbox.email.received', data: { email_id: 'x' } });
  const headers = RW.sign(body, SECRET, { id: 'msg_agree_1' });
  const sdk = (h, payload = body) => official.verify({ payload, headers: { id: h['svix-id'], timestamp: h['svix-timestamp'], signature: h['svix-signature'] }, webhookSecret: SECRET });
  assert.equal(sdk(headers).type, 'inbox.email.received');
  assert.equal(RW.verify(body, headers, SECRET).ok, true);
  for (const [h, payload] of [[{ ...headers, 'svix-signature': 'v1,AAAA' }, body], [headers, body.replace('x', 'y')], [{ ...headers, 'svix-id': 'msg_other' }, body]]) {
    assert.throws(() => sdk(h, payload));
    assert.equal(RW.verify(payload, h, SECRET).ok, false);
  }
});

test('inbox.email.received: valid event is fetched from the Support inbox on Resend and stored in Support', route(async () => {
  const x = world();
  const mail = inboxMail(x);
  const res = await deliverWebhook(x, mail);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(x.provider.inboxCalls, [SUPPORT], 'fetched with the configured inbox address, so Resend confirms the inbox');
  const c = conversations(x)[0];
  assert.equal(c.inbox, 'support');
  assert.equal(c.resendThreadId, mail.threadId);
  assert.deepEqual(c.customer, { email: 'ada@customer.test', name: 'Ada Lovelace' });
  const m = messages(x, 'inbound')[0];
  assert.equal(m._id, `in_${mail.emailId}`);
  assert.equal(m.source, 'inbox');
  assert.equal(m.contentState, 'ready');
  assert.equal(m.text, 'Could I get a copy of my invoice?');
  assert.deepEqual(m.resendInbox, { address: SUPPORT, threadId: mail.threadId, inboxId: 'b3e2b2b6-3f0e-4c8e-9ad3-2f43a1e2c7f1' });
  const page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support' } });
  assert.equal(page.body.stats.total, 1);
  assert.equal(x.db.rows('notifications').length, 3);
  // A wrong signature on an inbox event is refused like any other.
  const forged = inboxMail(x);
  assert.equal((await postRaw(x.r.webhook, forged.raw, { ...RW.sign(forged.raw, SECRET, { id: forged.svixId }), 'svix-signature': 'v1,AAAA' })).statusCode, 401);
  assert.equal(messages(x).length, 1);
}));

test('inbox.email.received: Feedback routing is confirmed by Resend, not taken from the payload', route(async () => {
  const x = world();
  await deliverWebhook(x, inboxMail(x, { inboxAddress: FEEDBACK, subject: 'Great course' }));
  // Delivered to both addresses, but Resend filed it in Feedback only.
  await deliverWebhook(x, inboxMail(x, { inboxAddress: FEEDBACK, to: [SUPPORT, FEEDBACK], subject: 'Both' }));
  // The payload claims support@, but Resend has no such email in the Support inbox: not stored.
  await deliverWebhook(x, inboxMail(x, { inboxAddress: 'other@mail.forexorbit-academy.top', to: [SUPPORT], subject: 'Claims support' }));
  assert.deepEqual(conversations(x).map((c) => [c.inbox, c.subject]).sort(), [['feedback', 'Both'], ['feedback', 'Great course']]);
  // Another inbox on the account is ignored without calling Resend.
  const calls = x.provider.inboxCalls.length;
  await deliverWebhook(x, inboxMail(x, { inboxAddress: 'sales@mail.forexorbit-academy.top' }));
  assert.equal(x.provider.inboxCalls.length, calls);
  assert.equal(conversations(x).length, 2);
}));

test('inbox.email.received: retries, replays and the same email via email.received are stored once', route(async () => {
  const x = world();
  const mail = inboxMail(x, { messageId: '<same-email@customer.test>' });
  for (let i = 0; i < 3; i += 1) assert.equal((await deliverWebhook(x, mail)).statusCode, 200);
  await deliverWebhook(x, { ...mail, svixId: 'msg_replayed_inbox' });
  // Both events subscribed: the classic event for the same message under another id adds nothing.
  await deliverWebhook(x, inbound(x, { messageId: '<same-email@customer.test>' }));
  assert.equal(messages(x).length, 1);
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].messageCount, 1);
  assert.equal(x.db.rows('notifications').length, 3);
}));

test('inbox.email.received: later emails in the same Resend thread continue the conversation', route(async () => {
  const x = world();
  const first = inboxMail(x, { subject: 'Invoice' });
  await deliverWebhook(x, first);
  const id = conversations(x)[0]._id;
  await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'status', status: 'resolved', version: 1 } });
  await deliverWebhook(x, inboxMail(x, { threadId: first.threadId, subject: 'Invoice (one more thing)' }));
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].messageCount, 2);
  assert.equal(conversations(x)[0].status, 'open');
  // Someone else in the same Resend thread does not join the customer's conversation.
  await deliverWebhook(x, inboxMail(x, { threadId: first.threadId, from: 'Mallory <mallory@attacker.test>', subject: 'Invoice' }));
  assert.equal(conversations(x).length, 2);
}));

test('inbox.email.received: malformed, outbound and other inbox events are acknowledged and not stored', route(async () => {
  const x = world();
  const cases = [
    inboxMail(x, { data: { thread_id: undefined } }),
    inboxMail(x, { data: { email_id: '../../etc/passwd' } }),
    inboxMail(x, { direction: 'outbound' }),
    inboxMail(x, { data: { email: { id: 'different-email-id-0000', to: [SUPPORT] } } }),
    inboxMail(x, { type: 'inbox.thread.created' }),
    inboxMail(x, { type: 'inbox.email.sent' }),
    inboxMail(x, { from: `Support <${SUPPORT}>` }),
  ];
  for (const mail of cases) assert.equal((await deliverWebhook(x, mail)).statusCode, 200);
  const empty = JSON.stringify({ type: 'inbox.email.received' });
  assert.equal((await postRaw(x.r.webhook, empty, RW.sign(empty, SECRET, { id: 'evt_inbox_empty' }))).statusCode, 200);
  assert.equal(messages(x).length, 0);
  assert.equal(conversations(x).length, 0);
}));

test('inbox.email.received: Resend unavailable -> metadata kept, content fetched from the inbox when opened', route(async () => {
  const x = world();
  x.provider.inboxFails = 1;
  const mail = inboxMail(x, { attachments: [{ id: 'att-inbox-00001', filename: 'receipt.pdf', size: 20841 }] });
  await deliverWebhook(x, mail);
  const stored = messages(x, 'inbound')[0];
  assert.equal(stored.contentState, 'pending');
  assert.equal(stored.inbox, 'support');
  assert.equal(stored.attachments[0].contentType, 'application/pdf', 'type inferred from an allowlisted extension');
  const detail = await call(x.r.conversation, { token: x.T.admin, query: { id: conversations(x)[0]._id } });
  assert.equal(detail.body.messages[0].contentState, 'ready');
  assert.equal(detail.body.messages[0].text, 'Could I get a copy of my invoice?');
  // Resend documents no attachment download for Inbox emails: the admin is told where to get it.
  const res = await call(x.r.attachment, { token: x.T.admin, query: { m: stored._id, a: 'att-inbox-00001' } });
  assert.equal(res.statusCode, 410);
  assert.match(res.body.error, /Open the email in Resend \(Inboxes\)/);
}));

test('inbox provider: Retrieve Thread Email path with the inbox address, through the SDK', async () => {
  let seen;
  const p = createInboxProvider({ client: { get: async (pathName) => { seen = pathName; return { data: { id: 'e1' }, error: null }; } } });
  assert.deepEqual(await p.getInboxEmail(SUPPORT, 'thread-1', 'email-1'), { ok: true, data: { id: 'e1' } });
  assert.equal(seen, '/inboxes/support%40mail.forexorbit-academy.top/threads/thread-1/emails/email-1');
});

// ---------------------------------------------------------------------------------------------
// Authorisation
// ---------------------------------------------------------------------------------------------

test('authorisation: only Admin and Super Admin reach any Communication Centre route', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  const m = messages(x, 'inbound')[0];
  const attempts = (token) => [
    call(x.r.list, { token, query: { inbox: 'support' } }),
    call(x.r.conversation, { token, query: { id } }),
    call(x.r.conversation, { method: 'PATCH', token, query: { id }, body: { action: 'status', status: 'resolved', version: 1 } }),
    call(x.r.reply, { method: 'POST', token, query: { id }, body: { text: 'x', clientKey: 'key-auth-0001' } }),
    call(x.r.notes, { method: 'POST', token, query: { id }, body: { text: 'x' } }),
    call(x.r.attachment, { token, query: { m: m._id, a: 'att-0000-1111' } }),
  ];
  for (const res of await Promise.all(attempts(undefined))) assert.equal(res.statusCode, 401);
  for (const who of ['student', 'instructor']) {
    for (const res of await Promise.all(attempts(x.T[who]))) {
      assert.equal(res.statusCode, 403, who);
      assert.equal(JSON.stringify(res.body || {}).includes('lesson 3'), false);
    }
  }
  assert.equal(x.provider.sends.length, 0);
  assert.equal(conversations(x)[0].status, 'open');
  assert.equal(messages(x, 'note').length, 0);
  for (const who of ['admin', 'superadmin']) assert.equal((await call(x.r.conversation, { token: x.T[who], query: { id } })).statusCode, 200);
  // A pending administrator account has no session access at all (refused before any route logic).
  const pendingToken = seedSession(x.db.rows('sessions'), { userId: x.w.pendingAdmin, generation: 0, now: new Date() });
  assert.ok([401, 403].includes((await call(x.r.list, { token: pendingToken, query: { inbox: 'support' } })).statusCode));
}));

test('authorisation: ids are validated server-side; forged or unknown ids reveal nothing', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  for (const id of ['../x', 'cv_', 'cv_$where', { $ne: null }, 'in_0000aaaa-bbbb']) {
    const res = await call(x.r.conversation, { token: x.T.admin, query: { id } });
    assert.equal(res.statusCode, 404);
  }
  assert.equal((await call(x.r.list, { token: x.T.admin, query: { inbox: 'everything' } })).statusCode, 400);
  // Search text is literal, never a pattern.
  const res = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', q: '.*' } });
  assert.equal(res.body.rows.length, 0);
  assert.equal((await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', q: 'ADA@customer' } })).body.rows.length, 1);
}));

test('authorisation: account approval stays Super Admin only; inbox routes are staff only', () => {
  assert.equal(decideApprovalRequest({ actor: { role: 'admin', userId: newId() }, userId: newId(), action: 'approve' }).ok, false);
  assert.equal(decideApprovalRequest({ actor: { role: 'superadmin', userId: newId() }, userId: newId(), action: 'approve' }).ok, true);
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['pages/api/admin/inbox/index.ts', 'pages/api/admin/inbox/conversations/[id]/index.ts', 'pages/api/admin/inbox/conversations/[id]/reply.ts', 'pages/api/admin/inbox/conversations/[id]/notes.ts']) {
    assert.match(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), /INBOX_ROLES\);\s*$/);
  }
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib/inbox-route.ts'), 'utf8'), /INBOX_ROLES: Array<'admin' \| 'superadmin'> = \['admin', 'superadmin'\]/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'pages/api/admin/inbox/attachment.ts'), 'utf8'), /\}, \['admin', 'superadmin'\]\);/);
  const inboxSource = fs.readFileSync(path.join(__dirname, '..', 'lib/communication/inbox.js'), 'utf8');
  assert.equal(/updateOne\(\s*\{[^}]*\}\s*,\s*\{\s*\$set:\s*\{\s*status/.test(inboxSource.split("collection('users')").slice(1).join('')), false);
});

// ---------------------------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------------------------

test('replies: sent from the Support identity to the customer, threaded, recorded only after Resend accepts', route(async () => {
  const x = world();
  const mail = inbound(x);
  await deliverWebhook(x, mail);
  const id = conversations(x)[0]._id;
  const res = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'Hello Ada,\n\nTry signing out and in again.', clientKey: 'key-reply-0001', after: 'pending' } });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.message.state, 'sent');
  assert.equal(x.provider.delivered.length, 1);
  const { payload, key } = x.provider.sends[0];
  assert.equal(payload.from, `ForexOrbit Support <${SUPPORT}>`);
  assert.deepEqual(payload.to, ['ada@customer.test']);
  assert.equal(payload.subject, 'Re: Help with my course access');
  assert.equal(payload.headers['In-Reply-To'], mail.messageId);
  assert.ok(payload.headers.References.endsWith(mail.messageId));
  assert.match(key, /^inbox-reply\/out_[a-f0-9]{40}$/);
  assert.ok(payload.text.includes('Try signing out'));
  assert.ok(payload.html.includes('Try signing out'));
  const c = conversations(x)[0];
  assert.equal(c.status, 'pending');
  assert.equal(c.messageCount, 2);
  assert.equal(c.lastDirection, 'outbound');
  const out = messages(x, 'outbound')[0];
  assert.equal(out.providerId, 're_1');
  assert.equal(out.author.name, 'Grace Admin');
  const audit = x.db.rows('adminAuditLog').find((a) => a.action === 'inbox_reply_sent');
  assert.equal(audit.entityType, 'communication');
  assert.equal(JSON.stringify(audit).includes('Try signing out'), false);
  const detail = await call(x.r.conversation, { token: x.T.admin, query: { id } });
  assert.deepEqual(detail.body.messages.map((m) => m.kind), ['inbound', 'outbound']);
  // A threaded customer answer to the reply lands in the same conversation and reopens it.
  await deliverWebhook(x, inbound(x, { subject: 'Re: Help with my course access', inReplyTo: '<resend-generated@mail.forexorbit-academy.top>', references: `${mail.messageId} <resend-generated@mail.forexorbit-academy.top>` }));
  assert.equal(conversations(x).length, 1);
  assert.equal(conversations(x)[0].status, 'open');
}));

test('replies: Feedback replies use the Feedback identity; the identities never mix', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { to: [FEEDBACK], from: 'lin@customer.test', fromHeader: 'Lin <lin@customer.test>', subject: 'Idea' }));
  await deliverWebhook(x, inbound(x, { to: [SUPPORT], subject: 'Help' }));
  const fb = conversations(x).find((c) => c.inbox === 'feedback');
  const sp = conversations(x).find((c) => c.inbox === 'support');
  await call(x.r.reply, { method: 'POST', token: x.T.superadmin, query: { id: fb._id }, body: { text: 'Thank you', clientKey: 'key-fb-000001' } });
  await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id: sp._id }, body: { text: 'On it', clientKey: 'key-sp-000001' } });
  assert.equal(x.provider.sends[0].payload.from, `ForexOrbit Feedback <${FEEDBACK}>`);
  assert.deepEqual(x.provider.sends[0].payload.to, ['lin@customer.test']);
  assert.equal(x.provider.sends[1].payload.from, `ForexOrbit Support <${SUPPORT}>`);
  // Without `after`, the status is left as it was.
  assert.equal(conversations(x).find((c) => c.inbox === 'support').status, 'open');
  // The request cannot choose a sender, recipient or headers.
  await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id: sp._id }, body: { text: 'Again', clientKey: 'key-sp-000002', from: `x <${FEEDBACK}>`, to: 'victim@example.test', headers: { Bcc: 'victim@example.test' } } });
  const third = x.provider.sends[2].payload;
  assert.equal(third.from, `ForexOrbit Support <${SUPPORT}>`);
  assert.deepEqual(third.to, ['ada@customer.test']);
  assert.equal(third.headers.Bcc, undefined);
}));

test('replies: a failed send is not marked sent; retry resends the same payload with the same key', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  x.provider.sendResults.push({ ok: false, error: { name: 'validation_error', status: 422 } });
  const failed = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'First try', clientKey: 'key-fail-0001' } });
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.body.message.state, 'failed');
  assert.equal(x.provider.delivered.length, 0);
  assert.equal(conversations(x)[0].messageCount, 1);
  assert.equal(conversations(x)[0].status, 'open');
  assert.equal(messages(x, 'outbound')[0].state, 'failed');
  // Retry by id (after a page reload) and by resubmitting the same key both reuse the payload.
  const retry = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { retry: messages(x, 'outbound')[0]._id } });
  assert.equal(retry.statusCode, 201);
  assert.equal(x.provider.sends.length, 2);
  assert.equal(x.provider.sends[0].key, x.provider.sends[1].key);
  assert.deepEqual(x.provider.sends[0].payload, x.provider.sends[1].payload);
  assert.equal(x.provider.delivered.length, 1);
  assert.equal(messages(x, 'outbound')[0].attempts, 2);
  assert.equal(conversations(x)[0].messageCount, 2);
  // Retrying something already sent does nothing.
  const again = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { retry: messages(x, 'outbound')[0]._id } });
  assert.equal(again.statusCode, 200);
  assert.equal(again.body.duplicate, true);
  assert.equal(x.provider.sends.length, 2);
}));

test('replies: a timeout is reported as not sent; the retry cannot produce a second email', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  // Resend accepted it, but the answer never arrived in time.
  const original = x.provider.send;
  x.provider.send = async (payload, key) => { await original(payload, key); return { ok: false, error: { name: 'timeout' } }; };
  const first = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'Hello', clientKey: 'key-time-0001' } });
  assert.equal(first.statusCode, 502);
  assert.match(first.body.error, /never sent twice/);
  x.provider.send = original;
  const second = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'Hello', clientKey: 'key-time-0001' } });
  assert.equal(second.statusCode, 201);
  assert.equal(x.provider.delivered.length, 1);
}));

test('replies: duplicate submissions (double click, concurrent, resubmit) send exactly one email', route(async () => {
  const x = world({ racy: true });
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  const body = { text: 'Only once please', clientKey: 'key-dupe-0001' };
  const results = await Promise.all([1, 2, 3].map(() => call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body })));
  assert.equal(results.filter((r) => r.statusCode === 201).length, 1);
  assert.ok(results.every((r) => [201, 200, 409].includes(r.statusCode)));
  const later = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body });
  assert.equal(later.statusCode, 200);
  assert.equal(later.body.duplicate, true);
  assert.equal(x.provider.delivered.length, 1);
  assert.equal(messages(x, 'outbound').length, 1);
  assert.equal(conversations(x)[0].messageCount, 2);
  // The same key with different text is refused rather than sent.
  const changed = await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { ...body, text: 'Different' } });
  assert.equal(changed.statusCode, 409);
  assert.equal(x.provider.delivered.length, 1);
}));

test('replies: validation and delivery events; bounced replies are shown', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  for (const body of [{ text: '', clientKey: 'key-valid-001' }, { text: 'x'.repeat(10001), clientKey: 'key-valid-002' }, { text: 'ok', clientKey: 'bad key!' }, { text: 'ok' }, { retry: 'out_../../x' }]) {
    assert.equal((await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body })).statusCode, 400);
  }
  assert.equal(x.provider.sends.length, 0);
  await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'Hello', clientKey: 'key-valid-003' } });
  const event = (type, svix) => {
    const raw = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: 're_1', to: ['ada@customer.test'], bounce: { type: 'Permanent' } } });
    return postRaw(x.r.webhook, raw, RW.sign(raw, SECRET, { id: svix }));
  };
  await event('email.delivered', 'evt_d1');
  await event('email.delivered', 'evt_d1');
  assert.equal(messages(x, 'outbound')[0].delivery.state, 'delivered');
  assert.equal(messages(x, 'outbound')[0].deliveryEventIds.length, 1);
  await event('email.sent', 'evt_s1');
  assert.equal(messages(x, 'outbound')[0].delivery.state, 'delivered');
  await event('email.bounced', 'evt_b1');
  const detail = await call(x.r.conversation, { token: x.T.admin, query: { id } });
  assert.equal(detail.body.messages[1].delivery.state, 'bounced');
}));

test('replies: the real provider refuses to send without RESEND_API_KEY and never throws', async () => {
  const p = createInboxProvider({ env: {} });
  assert.equal(p.configured(), false);
  assert.deepEqual(await p.send({}, 'k'), { ok: false, error: { name: 'missing_api_key' } });
  const client = { emails: { send: async () => ({ data: null, error: { name: 'rate_limit_exceeded', statusCode: 429 } }), receiving: { get: async () => { throw new Error('boom'); }, attachments: { get: async () => new Promise(() => {}) } } } };
  const q = createInboxProvider({ client, timeoutMs: 20 });
  assert.deepEqual(await q.send({}, 'k'), { ok: false, error: { name: 'rate_limit_exceeded', status: 429 } });
  assert.deepEqual(await q.getReceived('x'), { ok: false, error: { name: 'exception' } });
  assert.deepEqual(await q.getAttachment('x', 'y'), { ok: false, error: { name: 'timeout' } });
  let seen;
  const r = createInboxProvider({ client: { emails: { send: async (payload, opts) => { seen = opts; return { data: { id: 'e1' }, error: null }; } } } });
  assert.deepEqual(await r.send({ to: ['a@b.test'] }, 'inbox-reply/out_1'), { ok: true, data: { id: 'e1' } });
  assert.deepEqual(seen, { idempotencyKey: 'inbox-reply/out_1' });
});

// ---------------------------------------------------------------------------------------------
// Notes, status and assignment
// ---------------------------------------------------------------------------------------------

test('notes: internal notes are staff only, stored apart and never part of any outbound email', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  const note = await call(x.r.notes, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'SECRET NOTE: customer paid twice, check refunds' } });
  assert.equal(note.statusCode, 201);
  assert.equal(note.body.message.kind, 'note');
  assert.equal((await call(x.r.notes, { method: 'POST', token: x.T.admin, query: { id }, body: { text: '   ' } })).statusCode, 400);
  assert.equal((await call(x.r.notes, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'n'.repeat(4001) } })).statusCode, 400);
  await call(x.r.reply, { method: 'POST', token: x.T.admin, query: { id }, body: { text: 'We are checking.', clientKey: 'key-note-0001' } });
  assert.equal(JSON.stringify(x.provider.sends).includes('SECRET NOTE'), false);
  assert.equal(conversations(x)[0].messageCount, 2, 'notes do not count as messages');
  assert.equal(conversations(x)[0].lastPreview.includes('SECRET'), false);
  const detail = await call(x.r.conversation, { token: x.T.admin, query: { id } });
  assert.deepEqual(detail.body.messages.map((m) => m.kind), ['inbound', 'note', 'outbound']);
  assert.equal((await call(x.r.conversation, { token: x.T.student, query: { id } })).statusCode, 403);
  // Notifications staff receive do not carry note text either.
  assert.equal(JSON.stringify(x.db.rows('notifications')).includes('SECRET'), false);
}));

test('management: status transitions, reopen, assignment to active staff only, version conflicts, audit', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x));
  const id = conversations(x)[0]._id;
  const patch = (token, body) => call(x.r.conversation, { method: 'PATCH', token, query: { id }, body });
  let res = await patch(x.T.admin, { action: 'status', status: 'pending', version: 1 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.conversation.status, 'pending');
  assert.equal(res.body.conversation.version, 2);
  // A second administrator acting on the stale version is told, not silently overwritten.
  res = await patch(x.T.admin2, { action: 'status', status: 'resolved', version: 1 });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.conversation.status, 'pending');
  res = await patch(x.T.admin2, { action: 'status', status: 'resolved', version: 2 });
  assert.equal(res.body.conversation.status, 'resolved');
  assert.ok(res.body.conversation.resolvedAt);
  res = await patch(x.T.admin, { action: 'status', status: 'open', version: 3 });
  assert.equal(res.body.conversation.status, 'open');
  assert.equal(res.body.conversation.resolvedAt, null);
  assert.equal((await patch(x.T.admin, { action: 'status', status: 'closed', version: 4 })).statusCode, 400);
  assert.equal((await patch(x.T.admin, { action: 'status', status: 'pending' })).statusCode, 400);
  // Assignment: students, instructors, pending admins and unknown ids are refused.
  for (const userId of [x.w.student, x.w.instructor, x.w.pendingAdmin, newId(), 'nope']) {
    assert.equal((await patch(x.T.admin, { action: 'assign', userId, version: 4 })).statusCode, 400);
  }
  res = await patch(x.T.admin, { action: 'assign', userId: x.w.admin2, version: 4 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.conversation.assignedTo.userId, x.w.admin2);
  assert.equal(res.body.conversation.assignedTo.name, 'Alan Admin');
  const mine = await call(x.r.list, { token: x.T.admin2, query: { inbox: 'support', assigned: 'me' } });
  assert.equal(mine.body.rows.length, 1);
  assert.equal((await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', assigned: 'me' } })).body.rows.length, 0);
  assert.equal((await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', assigned: 'unassigned' } })).body.rows.length, 0);
  res = await patch(x.T.admin, { action: 'assign', userId: null, version: 5 });
  assert.equal(res.body.conversation.assignedTo, null);
  // Read marks unread messages as seen.
  assert.equal(conversations(x)[0].unreadCount, 1);
  await patch(x.T.admin, { action: 'read' });
  assert.equal(conversations(x)[0].unreadCount, 0);
  const actions = x.db.rows('adminAuditLog').map((a) => a.action);
  assert.deepEqual(actions, ['inbox_conversation_pending', 'inbox_conversation_resolved', 'inbox_conversation_reopened', 'inbox_conversation_assigned', 'inbox_conversation_assigned']);
}));

test('list: filters, search, sorting and pagination over stored data', route(async () => {
  const x = world();
  for (let i = 0; i < 27; i += 1) await deliverWebhook(x, inbound(x, { from: `c${i}@customer.test`, fromHeader: `Customer ${i} <c${i}@customer.test>`, subject: `Question ${i}` }));
  let page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support' } });
  assert.equal(page.body.rows.length, 25);
  assert.deepEqual(page.body.pagination, { page: 1, pages: 2, total: 27, pageSize: 25 });
  page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', page: '2' } });
  assert.equal(page.body.rows.length, 2);
  const id = conversations(x)[0]._id;
  await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'status', status: 'resolved', version: 1 } });
  await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'read' } });
  page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', status: 'resolved' } });
  assert.deepEqual(page.body.rows.map((r) => r.id), [id]);
  page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', unread: '1' } });
  assert.equal(page.body.pagination.total, 26);
  assert.equal(page.body.stats.unreadMessages, 26);
  assert.equal(page.body.stats.resolved, 1);
  page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', q: 'Customer 13' } });
  assert.deepEqual(page.body.rows.map((r) => r.subject), ['Question 13']);
  page = await call(x.r.list, { token: x.T.admin, query: { inbox: 'support', sort: 'oldest' } });
  assert.equal(page.body.rows[0].subject, 'Question 0');
  // Rows carry no thread bookkeeping or message bodies.
  assert.equal('messageIds' in page.body.rows[0], false);
}));

// ---------------------------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------------------------

test('attachments: policy allows common documents and images; blocks executables, mismatches and oversize', () => {
  assert.equal(A.attachmentPolicy({ filename: 'statement.pdf', contentType: 'application/pdf', size: 1000 }).allowed, true);
  assert.equal(A.attachmentPolicy({ filename: 'photo.JPG', contentType: 'image/jpeg' }).allowed, true);
  assert.deepEqual(A.attachmentPolicy({ filename: 'setup.exe', contentType: 'application/x-msdownload' }), { allowed: false, reason: 'type_not_allowed' });
  assert.deepEqual(A.attachmentPolicy({ filename: 'invoice.pdf.exe', contentType: 'application/pdf' }), { allowed: false, reason: 'extension_mismatch' });
  assert.deepEqual(A.attachmentPolicy({ filename: 'page.html', contentType: 'text/html' }), { allowed: false, reason: 'type_not_allowed' });
  assert.deepEqual(A.attachmentPolicy({ filename: 'logo.svg', contentType: 'image/svg+xml' }), { allowed: false, reason: 'type_not_allowed' });
  assert.deepEqual(A.attachmentPolicy({ filename: 'big.pdf', contentType: 'application/pdf', size: A.MAX_ATTACHMENT_BYTES + 1 }), { allowed: false, reason: 'too_large' });
  assert.equal(A.safeFilename('../../etc/passwd'), 'passwd');
  assert.equal(A.safeFilename('..\\..\\windows\\win.ini'), 'win.ini');
  assert.equal(A.safeFilename('a\r\nb".pdf'), 'ab.pdf');
  assert.equal(A.safeFilename(''), 'attachment');
  assert.equal(A.safeFilename('.hidden'), 'hidden');
  assert.match(A.dispositionHeader('résumé "final".pdf'), /^attachment; filename="r_sum_ _final_.pdf"; filename\*=UTF-8''r%C3%A9sum%C3%A9%20_final_.pdf$|^attachment; filename="r_sum_ final.pdf"; filename\*=UTF-8''/);
  assert.equal(A.safeDownloadUrl('http://cdn.example.test/x'), null);
  assert.equal(A.safeDownloadUrl('https://127.0.0.1/x'), null);
  assert.equal(A.safeDownloadUrl('https://localhost/x'), null);
  assert.equal(A.safeDownloadUrl('https://user:pw@cdn.example.test/x'), null);
  assert.equal(A.safeDownloadUrl('https://cdn.example.test/x?Signature=1'), 'https://cdn.example.test/x?Signature=1');
  assert.equal(A.normaliseAttachment({ id: '../../x', filename: 'a.pdf', content_type: 'application/pdf' }), null);
});

test('attachments: downloads only listed, allowed files after re-checking size and content, as private downloads', route(async () => {
  const x = world();
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100, 1)]);
  const atts = [
    { id: 'att-pdf-000001', filename: 'statement.pdf', content_type: 'application/pdf', content_disposition: 'attachment', content_id: null, size: pdf.length },
    { id: 'att-exe-000001', filename: 'tool.exe', content_type: 'application/x-msdownload', content_disposition: 'attachment', content_id: null, size: 10 },
    { id: 'att-fake-00001', filename: 'fake.png', content_type: 'image/png', content_disposition: 'attachment', content_id: null, size: 20 },
    { id: 'att-big-000001', filename: 'huge.pdf', content_type: 'application/pdf', content_disposition: 'attachment', content_id: null, size: 100 },
    { id: 'att-gone-00001', filename: 'old.pdf', content_type: 'application/pdf', content_disposition: 'attachment', content_id: null, size: 100 },
  ];
  const mail = inbound(x, { attachments: atts });
  await deliverWebhook(x, mail);
  const m = messages(x, 'inbound')[0];
  const url = (n) => `https://cdn.resend.test/${n}?Signature=abc`;
  x.provider.attachments.set(`${mail.emailId}/att-pdf-000001`, { id: 'att-pdf-000001', size: pdf.length, download_url: url('pdf') });
  x.provider.attachments.set(`${mail.emailId}/att-fake-00001`, { id: 'att-fake-00001', size: 20, download_url: url('fake') });
  x.provider.attachments.set(`${mail.emailId}/att-big-000001`, { id: 'att-big-000001', size: 100, download_url: url('big') });
  x.provider.files.set(url('pdf'), pdf);
  x.provider.files.set(url('fake'), Buffer.from('<script>alert(1)</script>'));
  x.provider.files.set(url('big'), Buffer.alloc(A.MAX_ATTACHMENT_BYTES + 5));
  const get = (a, token = x.T.admin, mid = m._id) => call(x.r.attachment, { token: token === null ? undefined : token, query: { m: mid, a } });

  const ok = await get('att-pdf-000001');
  assert.equal(ok.statusCode, 200);
  assert.ok(Buffer.isBuffer(ok.body) && ok.body.equals(pdf));
  assert.equal(ok.headers['content-type'], 'application/pdf');
  assert.equal(ok.headers['x-content-type-options'], 'nosniff');
  assert.match(ok.headers['content-disposition'], /^attachment; filename="statement.pdf"/);
  assert.match(ok.headers['content-security-policy'], /sandbox/);
  assert.match(String(ok.headers['cache-control']), /no-store/);
  assert.equal(JSON.stringify(ok.headers).includes('cdn.resend.test'), false);

  assert.equal((await get('att-exe-000001')).statusCode, 415);
  assert.equal((await get('att-fake-00001')).statusCode, 415);
  assert.equal((await get('att-big-000001')).statusCode, 413);
  assert.equal((await get('att-gone-00001')).statusCode, 410);
  // Not on this message (or malformed): refused without asking Resend.
  assert.equal((await get('att-unlisted-01')).statusCode, 404);
  assert.equal((await get('att-pdf-000001', x.T.admin, 'in_not-a-real-message')).statusCode, 404);
  assert.equal((await get('../../etc', x.T.admin)).statusCode, 404);
  assert.equal((await get('att-pdf-000001', x.T.student)).statusCode, 403);
  assert.equal((await get('att-pdf-000001', null)).statusCode, 401);
  const shown = (await call(x.r.conversation, { token: x.T.admin, query: { id: conversations(x)[0]._id } })).body.messages[0].attachments;
  assert.deepEqual(shown.map((a) => [a.filename, a.allowed]), [['statement.pdf', true], ['tool.exe', false], ['fake.png', true], ['huge.pdf', true], ['old.pdf', true]]);
  assert.equal(JSON.stringify(shown).includes('download_url'), false);
}));

// ---------------------------------------------------------------------------------------------
// Configuration, database role and indexes
// ---------------------------------------------------------------------------------------------

test('config: inbox addresses and identities are server-side, overridable and header-safe', () => {
  const def = C.inboxConfig({});
  assert.equal(def.support.address, SUPPORT);
  assert.equal(def.feedback.address, FEEDBACK);
  assert.equal(C.senderOf('support', def), `ForexOrbit Support <${SUPPORT}>`);
  const custom = C.inboxConfig({ INBOX_SUPPORT_ADDRESS: 'Help@Example.test', INBOX_FEEDBACK_ADDRESS: 'not an address', INBOX_SUPPORT_FROM_NAME: 'Desk\r\nBcc: x <y>' });
  assert.equal(custom.support.address, 'help@example.test');
  assert.equal(custom.feedback.address, FEEDBACK);
  assert.equal(/[\r\n<>]/.test(custom.support.name), false);
  assert.equal(C.routeInbox([`"Support" <${SUPPORT.toUpperCase()}>`], def), 'support');
  assert.equal(C.routeInbox([FEEDBACK, SUPPORT], def), 'support');
  assert.equal(C.routeInbox(['nobody@mail.forexorbit-academy.top'], def), null);
  assert.deepEqual(C.parseAddress('=?UTF-8?B?w4lsb2RpZQ==?= <elodie@example.test>'), { email: 'elodie@example.test', name: 'Élodie' });
  assert.deepEqual(C.messageIds('<a@b> junk <c@d>\r\nBcc: <e f>'), ['<a@b>', '<c@d>']);
  assert.equal(C.replySubject('Re: Hello'), 'Re: Hello');
  assert.equal(C.replySubject('Hello'), 'Re: Hello');
  assert.equal(I.referencesFor({ messageIds: Array.from({ length: 60 }, (_, i) => `<id-${i}-${'x'.repeat(40)}@example.test>`) }, '<last@example.test>').length <= 900, true);
});

test('database: the app role and index plan cover the new collections', () => {
  assert.ok(role.READ_WRITE_COLLECTIONS.includes('inboxConversations'));
  assert.ok(role.READ_WRITE_COLLECTIONS.includes('inboxMessages'));
  assert.equal(role.APPEND_ONLY_COLLECTIONS.includes('adminAuditLog'), true);
  assert.deepEqual(INBOX_INDEXES.map((i) => [i.id, i.collection]), [['I1', 'inboxConversations'], ['I2', 'inboxConversations'], ['I3', 'inboxMessages'], ['I4', 'inboxMessages'], ['I5', 'inboxMessages'], ['I6', 'inboxConversations']]);
  assert.ok(INBOX_INDEXES.every((i) => i.options.name && i.serves && !i.options.unique), 'named, explained, and never unique: ids are deterministic');
  assert.deepEqual(inboxIndexScript.parseArgs(['node', 's', '--database', 'x']), { database: 'x', mode: 'plan' });
  assert.ok(inboxIndexScript.parseArgs(['node', 's']).error);
});

// ---------------------------------------------------------------------------------------------
// Spam and abuse protection (December 2026): classification, spam view, sender blocking, welfare
// ---------------------------------------------------------------------------------------------

const K = require('../lib/communication/inbox-classify');
const readSrc = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8');

const SEO_PITCH = 'Hi,\n\nI came across your website and noticed it is not on the first page of Google. Our digital marketing agency offers SEO and link building packages at affordable pricing. Reply STOP to opt out.\n\nAlexandra Morrison';
const SEARCH_INDEX = 'SEARCH INDEX REGISTRATION\n\nSubmit your site to 300+ search engines. This is a search engine registration offer for forexorbit-academy.top. Domain listing service: https://a.example/1 https://b.example/2 https://c.example/3\n\nTo stop receiving these notices, unsubscribe here.';
const MY_WILL = 'Subject: My will\n\nI have been thinking a lot. By the time you read this I may not be here. I do not want to go on. I wanted to write my will and say goodbye.';
const FEEDBACK_TEXT = 'I really like the new lesson layout. The quiz at the end of Technical Basics helped me a lot. Could you add more practice charts?';
const list = (x, query = {}, token = x.T.admin) => call(x.r.list, { token, query: { inbox: 'support', ...query } });

test('classify: genuine support and feedback stay in their inbox category', () => {
  assert.deepEqual(K.classify({ subject: 'Cannot open lesson 3', text: 'Hello, I paid for the course but lesson 3 will not open.', from: { email: 'ada@customer.test' } }, { inbox: 'support' }).category, 'support');
  const fb = K.classify({ subject: 'Feedback', text: FEEDBACK_TEXT, from: { email: 'mike@customer.test', name: 'Mikedeeson Sonwa' } }, { inbox: 'feedback' });
  assert.equal(fb.category, 'feedback');
  assert.equal(fb.spam, false);
  // One marketing-looking phrase from a real student is not enough to filter them.
  const student = K.classify({ subject: 'Question', text: 'Does ranking higher on the leaderboard give a certificate?', from: { email: 'sam@customer.test' } }, { inbox: 'support' });
  assert.equal(student.spam, false);
});

test('classify: SEO and search-registration solicitations are marketing spam, with reasons', () => {
  const seo = K.classify({ subject: 'Website SEO', text: SEO_PITCH, from: { email: 'alexandra@seo-agency.test', name: 'Alexandra Morrison' } }, { inbox: 'support' });
  assert.equal(seo.category, 'marketing');
  assert.equal(seo.spam, true);
  assert.ok(seo.reasons.includes('marketing:seo') && seo.reasons.includes('marketing:pitch'));
  const reg = K.classify({ subject: 'Search Index Registration', text: SEARCH_INDEX, from: { email: 'notice@registration.test', name: 'Search Index Registration' } }, { inbox: 'support' });
  assert.equal(reg.category, 'marketing');
  assert.equal(reg.spam, true);
  assert.ok(reg.reasons.includes('marketing:search_registration'));
});

test('classify: phishing signs are suspicious (kept visible), never silently filtered', () => {
  const p = K.classify({ subject: 'Account notice', text: 'Your account will be suspended. Verify your account here: https://bit.ly/x1', from: { email: 'security@forexorbit-support.test', name: 'ForexOrbit Security' }, authentication: { spf: 'fail', dkim: 'fail', dmarc: 'fail' } }, { inbox: 'support' });
  assert.equal(p.category, 'suspicious');
  assert.equal(p.spam, false, 'suspicious mail is reviewed by a person, not hidden');
  for (const r of ['suspicious:credentials', 'links:shortener', 'auth:dmarc_fail', 'identity:claims_forexorbit']) assert.ok(p.reasons.includes(r), r);
});

test('classify: a possible welfare concern is never spam, even from a blocked or flooding sender', () => {
  const w = K.classify({ subject: 'My will', text: MY_WILL, from: { email: 'paul@customer.test', name: 'Paul Sanders' } }, { inbox: 'support', blocked: { scope: 'email', value: 'paul@customer.test' }, recentFromSender: 50 });
  assert.equal(w.welfare, true);
  assert.equal(w.spam, false);
  assert.ok(w.reasons.includes('welfare:possible_risk'));
  // Inheritance-scam wording with "my will" stays suspicious, and still goes to a person.
  const scam = K.classify({ subject: 'My will', text: 'I am writing my will and wish to leave my inheritance of 5 million dollars to you as beneficiary. Send your bank details by wire transfer.', from: { email: 'x@scam.test' } }, { inbox: 'support' });
  assert.equal(scam.welfare, true);
  assert.equal(scam.spam, false);
  assert.equal(scam.category, 'uncertain');
});

test('spam: marketing is stored, filed in Spam with its origin, and raises no notification', route(async () => {
  const x = world();
  const mail = inbound(x, { from: 'alexandra@seo-agency.test', fromHeader: 'Alexandra Morrison <alexandra@seo-agency.test>', subject: 'Website SEO proposal', text: SEO_PITCH, html: '' });
  assert.equal((await deliverWebhook(x, mail)).statusCode, 200);
  const [conv] = conversations(x);
  assert.equal(conv.spam.state, 'spam');
  assert.equal(conv.spam.by, 'auto');
  assert.equal(conv.category, 'marketing');
  assert.equal(x.db.rows('notifications').length, 0, 'spam notifies nobody');
  // Kept with its ingestion metadata, never deleted.
  const [msg] = messages(x, 'inbound');
  assert.equal(msg.origin.channel, 'email');
  assert.equal(msg.origin.via, 'resend_receiving');
  assert.equal(msg.origin.address, SUPPORT);
  assert.equal(msg.origin.providerEmailId, mail.emailId);
  assert.equal(msg.origin.webhookEventId, mail.svixId);
  assert.equal(msg.classification.spam, true);
  // Not in the inbox view; in Spam; counted apart.
  const inboxView = await list(x);
  assert.equal(inboxView.body.rows.length, 0);
  assert.equal(inboxView.body.stats.total, 0);
  assert.equal(inboxView.body.stats.spam, 1);
  const spamView = await list(x, { view: 'spam' });
  assert.equal(spamView.body.rows.length, 1);
  assert.equal(spamView.body.rows[0].spam.state, 'spam');
  assert.equal(spamView.body.rows[0].origin.via, 'resend_receiving');
}));

test('spam: restore with Not spam, mark again; every action is audited and versioned', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { from: 'promo@seo-agency.test', subject: 'SEO', text: SEO_PITCH, html: '' }));
  const id = conversations(x)[0]._id;
  const v = conversations(x)[0].version;
  const restored = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'not_spam', version: v } });
  assert.equal(restored.statusCode, 200);
  assert.equal(restored.body.conversation.spam.state, 'none');
  assert.equal((await list(x)).body.rows.length, 1, 'back in the inbox');
  const again = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin2, query: { id }, body: { action: 'spam', version: restored.body.conversation.version } });
  assert.equal(again.body.conversation.spam.state, 'spam');
  assert.equal(again.body.conversation.spam.by, 'staff');
  const stale = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id }, body: { action: 'not_spam', version: v } });
  assert.equal(stale.statusCode, 409, 'a stale version cannot overwrite another administrator');
  const actions = x.db.rows('adminAuditLog').map((a) => a.action);
  assert.ok(actions.includes('inbox_restored_from_spam') && actions.includes('inbox_marked_spam'));
  assert.equal(messages(x, 'inbound').length, 1, 'nothing deleted');
}));

test('spam: repeated text and a flood from one sender are caught; other senders are unaffected', route(async () => {
  const x = world();
  for (let i = 0; i < 11; i += 1) await deliverWebhook(x, inbound(x, { from: 'flood@bulk.test', subject: `Offer ${i}`, text: `Special offer number ${i} for you.`, html: '' }));
  const flood = conversations(x).filter((c) => c.customer.email === 'flood@bulk.test');
  assert.equal(flood.length, 11, 'every email is kept');
  assert.equal(flood.filter((c) => c.spam.state === 'spam').length, 1, 'the 11th email in an hour is spam');
  assert.ok(flood.find((c) => c.spam.state === 'spam').reasons.includes('volume:sender_flood'));
  // The same text twice from one sender is noted.
  await deliverWebhook(x, inbound(x, { from: 'twice@customer.test', subject: 'A', text: 'Exactly the same words.', html: '' }));
  await deliverWebhook(x, inbound(x, { from: 'twice@customer.test', subject: 'B', text: 'Exactly   the same words.', html: '' }));
  assert.ok(conversations(x).filter((c) => c.customer.email === 'twice@customer.test')[1].reasons.includes('volume:repeated_content'));
  // A different, genuine sender is untouched.
  await deliverWebhook(x, inbound(x, { from: 'ada@customer.test', subject: 'Login', text: 'I cannot sign in.', html: '' }));
  assert.equal(conversations(x).find((c) => c.customer.email === 'ada@customer.test').spam.state, 'none');
}));

test('block: blocked senders are kept in Spam without notifications; unblock restores delivery', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { from: 'pest@agency.test', subject: 'Hello', text: 'Just checking in.', html: '' }));
  const conv = conversations(x)[0];
  assert.equal(x.db.rows('notifications').length, 3);
  const blocked = await call(x.r.senders, { method: 'POST', token: x.T.admin, body: { action: 'block', scope: 'email', value: 'Pest@Agency.test', reason: 'repeated sales email', conversationId: conv._id, version: conv.version } });
  assert.equal(blocked.statusCode, 200);
  assert.equal(blocked.body.rule.value, 'pest@agency.test');
  assert.equal(blocked.body.conversation.spam.state, 'spam', 'the conversation it came from moves to Spam');
  await deliverWebhook(x, inbound(x, { from: 'pest@agency.test', subject: 'Second', text: 'Another note.', html: '' }));
  const second = conversations(x).find((c) => c.subject === 'Second');
  assert.equal(second.spam.state, 'spam');
  assert.ok(second.reasons.includes('blocked:email'));
  assert.equal(x.db.rows('notifications').length, 3, 'no notification for blocked mail');
  const rules = await call(x.r.senders, { token: x.T.admin });
  assert.deepEqual(rules.body.rules.map((r) => r.value), ['pest@agency.test']);
  const unblocked = await call(x.r.senders, { method: 'POST', token: x.T.admin2, body: { action: 'unblock', scope: 'email', value: 'pest@agency.test' } });
  assert.equal(unblocked.statusCode, 200);
  await deliverWebhook(x, inbound(x, { from: 'pest@agency.test', subject: 'Third', text: 'Back again.', html: '' }));
  assert.equal(conversations(x).find((c) => c.subject === 'Third').spam.state, 'none');
  const actions = x.db.rows('adminAuditLog').map((a) => a.action);
  assert.ok(actions.includes('inbox_sender_blocked') && actions.includes('inbox_sender_unblocked'));
  assert.equal(messages(x, 'inbound').length, 3, 'blocked mail was kept');
  // A domain block covers every address there.
  await call(x.r.senders, { method: 'POST', token: x.T.admin, body: { action: 'block', scope: 'domain', value: 'spamco.test' } });
  await deliverWebhook(x, inbound(x, { from: 'anyone@spamco.test', subject: 'Domain', text: 'Hi.', html: '' }));
  assert.ok(conversations(x).find((c) => c.subject === 'Domain').reasons.includes('blocked:domain'));
}));

test('block: public mail domains, ForexOrbit addresses and bad values are refused; staff only', route(async () => {
  const x = world();
  const post = (body, token = x.T.admin) => call(x.r.senders, { method: 'POST', token, body });
  assert.equal((await post({ action: 'block', scope: 'domain', value: 'gmail.com' })).statusCode, 400, 'blocking gmail.com would cut off real students');
  assert.equal((await post({ action: 'block', scope: 'email', value: SUPPORT })).statusCode, 400);
  assert.equal((await post({ action: 'block', scope: 'domain', value: 'forexorbit-academy.top' })).statusCode, 400);
  assert.equal((await post({ action: 'block', scope: 'email', value: 'not an email' })).statusCode, 400);
  assert.equal((await post({ action: 'block', scope: 'domain', value: 'bad domain!' })).statusCode, 400);
  assert.equal((await post({ action: 'block', scope: 'ip', value: '1.2.3.4' })).statusCode, 400);
  assert.equal((await post({ action: 'unblock', scope: 'email', value: 'never@blocked.test' })).statusCode, 404);
  for (const token of [x.T.student, x.T.instructor]) {
    assert.equal((await post({ action: 'block', scope: 'email', value: 'x@y.test' }, token)).statusCode, 403);
    assert.equal((await call(x.r.senders, { token })).statusCode, 403);
  }
  assert.equal(x.db.rows('inboxMessages').filter((m) => m.kind === 'sender_rule').length, 0);
}));

test('welfare: a possible risk is kept in the inbox, flagged for a person and notified plainly', route(async () => {
  const x = world();
  // Even a blocked sender's welfare message reaches a person.
  await call(x.r.senders, { method: 'POST', token: x.T.admin, body: { action: 'block', scope: 'email', value: 'paul@customer.test' } });
  await deliverWebhook(x, inbound(x, { from: 'paul@customer.test', fromHeader: 'Paul Sanders <paul@customer.test>', subject: 'My will', text: MY_WILL, html: '' }));
  const [conv] = conversations(x);
  assert.equal(conv.spam.state, 'none');
  assert.equal(conv.welfare.state, 'needs_review');
  const notes = x.db.rows('notifications');
  assert.equal(notes.length, 3);
  assert.match(notes[0].title, /needs a person to read it/);
  assert.doesNotMatch(JSON.stringify(notes), /emergency|we will help|crisis/i, 'no promise of help is made automatically');
  assert.equal(x.provider.sends.length, 0, 'nothing is sent to the person automatically');
  // Listed first under Needs review, counted.
  await deliverWebhook(x, inbound(x, { from: 'sam@customer.test', subject: 'Odd', text: 'Your account will be suspended, verify your account', html: '' }));
  const review = await list(x, { view: 'review' });
  assert.equal(review.body.rows[0].welfare.state, 'needs_review');
  assert.equal(review.body.stats.welfare, 1);
  // A person marks it reviewed (audited); it is not moved or deleted.
  const done = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id: conv._id }, body: { action: 'welfare_reviewed', version: conv.version } });
  assert.equal(done.body.conversation.welfare.state, 'reviewed');
  assert.ok(x.db.rows('adminAuditLog').some((a) => a.action === 'inbox_welfare_reviewed'));
  // A welfare reply in a thread that was in Spam brings it back.
  await deliverWebhook(x, inbound(x, { from: 'promo@seo-agency.test', subject: 'SEO', text: SEO_PITCH, html: '' }));
  const spamConv = conversations(x).find((c) => c.customer.email === 'promo@seo-agency.test');
  const spamMsg = messages(x, 'inbound').find((m) => m.conversationId === spamConv._id);
  assert.equal(spamConv.spam.state, 'spam');
  await deliverWebhook(x, inbound(x, { from: 'promo@seo-agency.test', subject: 'Re: SEO', text: 'I want to end my life.', html: '', inReplyTo: spamMsg.messageId }));
  const back = conversations(x).find((c) => c._id === spamConv._id);
  assert.equal(back.spam.state, 'none');
  assert.equal(back.welfare.state, 'needs_review');
}));

test('report and category: staff can report or re-file; Super Admins are told in the app', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { from: 'odd@unknown.test', subject: 'Invoice', text: 'Please see the invoice.', html: '' }));
  const conv = conversations(x)[0];
  const before = x.db.rows('notifications').length;
  const reported = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id: conv._id }, body: { action: 'report', note: 'Looks like a fake invoice', version: conv.version } });
  assert.equal(reported.statusCode, 200);
  assert.equal(reported.body.conversation.category, 'suspicious');
  assert.ok(reported.body.conversation.reported);
  assert.equal(x.db.rows('notifications').length, before + 1, 'the Super Admin is told');
  const refiled = await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id: conv._id }, body: { action: 'category', category: 'genuine', version: reported.body.conversation.version } });
  assert.equal(refiled.body.conversation.category, 'genuine');
  assert.equal((await call(x.r.conversation, { method: 'PATCH', token: x.T.admin, query: { id: conv._id }, body: { action: 'category', category: 'nonsense', version: refiled.body.conversation.version } })).statusCode, 400);
  for (const token of [x.T.student, x.T.instructor]) {
    assert.equal((await call(x.r.conversation, { method: 'PATCH', token, query: { id: conv._id }, body: { action: 'not_spam', version: 1 } })).statusCode, 403);
  }
  const actions = x.db.rows('adminAuditLog').map((a) => a.action);
  assert.ok(actions.includes('inbox_reported_suspicious') && actions.includes('inbox_category_changed'));
}));

test('filters: view, category and source; search still works inside a view', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { from: 'ada@customer.test', subject: 'Login help', text: 'I cannot sign in.', html: '' }));
  await deliverWebhook(x, inbound(x, { from: 'promo@seo-agency.test', subject: 'SEO', text: SEO_PITCH, html: '' }));
  await deliverWebhook(x, inboxMail(x, { text: 'Where is my invoice?' }));
  assert.equal((await list(x, { view: 'all' })).body.rows.length, 3);
  assert.equal((await list(x, { category: 'marketing', view: 'all' })).body.rows.length, 1);
  assert.equal((await list(x, { source: 'resend_inbox' })).body.rows.length, 1);
  assert.equal((await list(x, { source: 'resend_receiving' })).body.rows.length, 1, 'spam is left out of the inbox view');
  assert.equal((await list(x, { view: 'spam', q: 'seo' })).body.rows.length, 1);
  assert.equal((await list(x, { view: 'nonsense' })).body.view, 'inbox', 'unknown values fall back safely');
}));

test('injection: script and HTML in an email never reach previews or the plain text', route(async () => {
  const x = world();
  await deliverWebhook(x, inbound(x, { from: 'xss@attack.test', subject: '<img src=x onerror=alert(1)>', text: '', html: '<script>alert(document.cookie)</script><p onclick="steal()">Hello <a href="javascript:alert(1)">click</a></p><style>body{display:none}</style>' }));
  const [conv] = conversations(x);
  const [msg] = messages(x, 'inbound');
  assert.doesNotMatch(msg.text, /<script|alert\(document|onclick|<style/);
  assert.doesNotMatch(conv.lastPreview, /</);
  // The HTML is stored for the sandboxed viewer only (components/admin/inbox/EmailBody.tsx: sandbox="" iframe, CSP default-src 'none', DOMPurify).
  const body = readSrc('components/admin/inbox/EmailBody.tsx');
  assert.match(body, /sandbox=""/);
  assert.match(body, /default-src 'none'/);
  assert.match(body, /DOMPurify\.sanitize/);
  assert.doesNotMatch(readSrc('components/admin/inbox/ConversationPane.tsx'), /dangerouslySetInnerHTML/);
  assert.doesNotMatch(readSrc('pages/admin/inbox.tsx'), /dangerouslySetInnerHTML/);
}));

test('webhook: a signed body that is not JSON, and an unsigned flood, store nothing', route(async () => {
  const x = world();
  const raw = 'not json';
  assert.equal((await postRaw(x.r.webhook, raw, RW.sign(raw, SECRET, { id: 'msg_bad' }))).statusCode, 400);
  for (let i = 0; i < 20; i += 1) assert.equal((await postRaw(x.r.webhook, JSON.stringify({ type: 'email.received', data: { email_id: `f${i}aaaaaaaaa` } }), {})).statusCode, 400);
  assert.equal(conversations(x).length, 0);

}));

test('backfill: existing conversations are classified once, never deleted; replied and welfare threads stay out of Spam', async () => {
  const S = require('../scripts/inbox-classify');
  const { paymentMemoryDb } = require('./helpers/payment-memory-db');
  const db = paymentMemoryDb();
  const conv = (id, subject) => db.rows('inboxConversations').push({ _id: id, inbox: 'support', subject, customer: { email: `${id}@x.test` }, status: 'open', createdAt: new Date() });
  const msg = (id, cid, text, extra = {}) => db.rows('inboxMessages').push({ _id: id, kind: 'inbound', conversationId: cid, inbox: 'support', from: { email: `${cid}@x.test`, name: null }, subject: 'S', text, providerEmailId: id.slice(3), source: 'receiving', createdAt: new Date(), ...extra });
  conv('cv_seo00000001', 'SEO'); msg('in_seo00000001', 'cv_seo00000001', SEO_PITCH);
  conv('cv_seo00000002', 'SEO answered'); msg('in_seo00000002', 'cv_seo00000002', SEO_PITCH);
  db.rows('inboxMessages').push({ _id: 'out_seo00000002', kind: 'outbound', conversationId: 'cv_seo00000002', state: 'sent', createdAt: new Date(Date.now() + 1000) });
  conv('cv_will0000001', 'My will'); msg('in_will0000001', 'cv_will0000001', MY_WILL);
  conv('cv_fb000000001', 'Feedback'); msg('in_fb000000001', 'cv_fb000000001', FEEDBACK_TEXT);
  const rows = await S.plan(db);
  assert.equal(rows.length, 4);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.cv_seo00000001.spam, true);
  assert.equal(by.cv_seo00000002.spam, false, 'a conversation an administrator replied to is never moved to Spam');
  assert.equal(by.cv_will0000001.welfare, true);
  assert.equal(by.cv_will0000001.spam, false);
  assert.equal(db.rows('inboxConversations').filter((c) => c.category).length, 0, 'the dry run writes nothing');
  const written = await S.apply(db, rows);
  assert.equal(written.length, 4);
  assert.equal((await S.apply(db, rows)).length, 0, 'a second run changes nothing');
  assert.equal(db.rows('inboxConversations').find((c) => c._id === 'cv_seo00000001').spam.state, 'spam');
  assert.equal(db.rows('inboxMessages').find((m) => m._id === 'in_fb000000001').origin.via, 'resend_receiving');
  assert.equal(await S.rollback(db, written), 4);
  assert.equal(db.rows('inboxConversations').filter((c) => c.category).length, 0);
  assert.equal(db.rows('inboxConversations').length, 4, 'nothing deleted');
  assert.equal(db.rows('inboxMessages').length, 5, 'nothing deleted');
});
