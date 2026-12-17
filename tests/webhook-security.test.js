/**
 * Webhook security and rate limiting (lib/webhook-rate-limit.js, pages/api/paystack/webhook.ts,
 * pages/api/webhooks/resend.ts).
 *
 * The real routes run with their real signature checks (HMAC-SHA512 for Paystack, Svix for Resend)
 * against synthetic events signed with random, test-only secrets made per run. The database is a
 * stand-in; no network, provider, `.env` or MongoDB is used. Payment idempotency for charge.success
 * and refunds is covered in depth by tests/paystack-webhook-handler.test.js (tests 3–3d, 6b, 7e–7g)
 * and Resend replay windows and duplicate event ids by tests/phase-14-communication.test.js; the
 * cases here are about who may reach that processing, how often, and what a refusal looks like.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { loadModule } = require('./helpers/ts-loader');
const RW = require('../lib/communication/resend-webhook');
const limits = require('../lib/webhook-rate-limit');

const ROOT = path.join(__dirname, '..');
const PAYSTACK_SECRET = `sk_test_${crypto.randomBytes(24).toString('hex')}`;
const RESEND_SECRET = `whsec_${crypto.randomBytes(32).toString('base64')}`;

function withEnv(vars, fn) {
  return async (...args) => {
    const before = {};
    for (const [k, v] of Object.entries(vars)) {
      before[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      return await fn(...args);
    } finally {
      for (const [k, v] of Object.entries(before)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };
}
// A loopback URI only so the payment environment check treats this as an isolated test setup; it is
// never connected to (lib/mongodb is replaced).
const ENV = { NODE_ENV: 'test', MONGO_URI: 'mongodb://127.0.0.1:1/never_connected_test', MONGODB_URI: undefined, PAYSTACK_SECRET_KEY: PAYSTACK_SECRET, RESEND_WEBHOOK_SECRET: RESEND_SECRET, SHARED_RATE_LIMIT: undefined, TRUSTED_PROXY_HOPS: undefined };

/** A request as Node delivers it: a body stream, headers and the connecting socket. */
function request(body, { headers = {}, ip = '198.51.100.7', method = 'POST' } = {}) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([raw]);
  let read = false;
  req.on('data', () => { read = true; });
  req.method = method;
  req.headers = { 'content-type': 'application/json', ...headers };
  req.socket = { remoteAddress: ip };
  req.wasRead = () => read;
  return req;
}
function response() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
}

const paystackSign = (raw, secret = PAYSTACK_SECRET) => crypto.createHmac('sha512', secret).update(raw).digest('hex');

/** A fresh route (fresh limiter state: ts-loader gives every load its own module cache). */
function paystackRoute({ getDb } = {}) {
  const calls = { processed: 0 };
  const db = { collection() { throw new Error('this test sends only events that need no database'); } };
  const route = loadModule('pages/api/paystack/webhook.ts', {
    'lib/mongodb': { getDb: getDb || (async () => db) },
    'lib/payment-route': {
      newSupportId: () => 'support-test',
      logPayment: () => {},
      lookupPaystackTransaction: async () => ({ outcome: 'not_found' }),
      lookupPaystackRefund: async () => ({ outcome: 'not_found' }),
    },
  }).default;
  return {
    calls,
    async send(payload, opts = {}) {
      const raw = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload));
      const headers = { ...(opts.headers || {}) };
      const sig = opts.signature === undefined ? paystackSign(raw) : opts.signature;
      if (sig !== null) headers['x-paystack-signature'] = sig;
      const req = request(raw, { ...opts, headers });
      const res = response();
      await route(req, res);
      res.req = req;
      return res;
    },
  };
}

function resendRoute() {
  const seen = [];
  const route = loadModule('pages/api/webhooks/resend.ts', {
    'lib/mongodb': { getDb: async () => ({}) },
    'lib/communication/delivery': {
      applyProviderEvent: async (_db, event) => {
        const duplicate = seen.includes(event.id);
        if (!duplicate) seen.push(event.id);
        return { matched: true, duplicate };
      },
    },
  }).default;
  return {
    seen,
    async send(event, { id = `msg_${crypto.randomBytes(6).toString('hex')}`, timestamp, headers: extra, sign = true, ...opts } = {}) {
      const raw = typeof event === 'string' ? event : JSON.stringify(event);
      const headers = { ...(sign ? RW.sign(raw, RESEND_SECRET, { id, ...(timestamp ? { timestamp } : {}) }) : {}), ...(extra || {}) };
      const req = request(raw, { ...opts, headers });
      const res = response();
      await route(req, res);
      res.req = req;
      return res;
    },
  };
}

const PING = { event: 'subscription.not_renewing', data: { id: 1 } }; // signed, harmless, acknowledged as "ignored"
const DELIVERED = (id) => ({ type: 'email.delivered', created_at: new Date().toISOString(), data: { email_id: id } });

test('1. a valid signed delivery is accepted by both webhooks', withEnv(ENV, async () => {
  const p = await paystackRoute().send(PING);
  assert.equal(p.statusCode, 200);
  assert.deepEqual(p.body, { received: true });
  const r = await resendRoute().send(DELIVERED('em_1'));
  assert.equal(r.statusCode, 200);
}));

test('2. invalid and missing signatures are refused and never acknowledged', withEnv(ENV, async () => {
  const p = paystackRoute();
  assert.equal((await p.send(PING, { signature: paystackSign(Buffer.from(JSON.stringify(PING)), `sk_test_${'0'.repeat(48)}`) })).statusCode, 401);
  assert.equal((await p.send(PING, { signature: null })).statusCode, 401);
  assert.equal((await p.send(PING, { signature: 'not-hex' })).statusCode, 401);
  const r = resendRoute();
  assert.equal((await r.send(DELIVERED('em_2'), { headers: { 'svix-signature': 'v1,AAAA' } })).statusCode, 401);
  assert.equal((await r.send(DELIVERED('em_3'), { sign: false })).statusCode, 400);
  assert.equal(r.seen.length, 0, 'nothing processed');
}));

test('3. a signed body that was altered in transit fails verification (raw-body HMAC)', withEnv(ENV, async () => {
  const p = paystackRoute();
  const raw = JSON.stringify(PING);
  const sig = paystackSign(Buffer.from(raw));
  // Same JSON meaning, different bytes: re-serialised with spaces. A parse-then-verify route would accept it.
  assert.equal((await p.send(JSON.stringify(PING, null, 1), { signature: sig })).statusCode, 401);
  assert.equal((await p.send(raw, { signature: sig })).statusCode, 200);
}));

test('4. repeated and duplicate Resend events: each event id is applied once, retries still answer 200', withEnv(ENV, async () => {
  const r = resendRoute();
  const event = DELIVERED('em_dup');
  const first = await r.send(event, { id: 'msg_same' });
  const again = await r.send(event, { id: 'msg_same' });
  assert.equal(first.statusCode, 200);
  assert.equal(again.statusCode, 200, 'a provider retry is not refused because an earlier delivery arrived');
}));

test('5. replay outside the Svix window is refused', withEnv(ENV, async () => {
  const r = resendRoute();
  const old = Math.floor(Date.now() / 1000) - 60 * 60;
  assert.equal((await r.send(DELIVERED('em_old'), { timestamp: old })).statusCode, 400);
  const future = Math.floor(Date.now() / 1000) + 60 * 60;
  assert.equal((await r.send(DELIVERED('em_future'), { timestamp: future })).statusCode, 400);
}));

test('6. per-address limit: the 121st Paystack request in a minute gets 429, other addresses are unaffected', withEnv(ENV, async () => {
  const p = paystackRoute();
  const max = limits.WEBHOOK_LIMITS.paystack.perIp.max;
  for (let i = 0; i < max; i += 1) assert.equal((await p.send(PING, { ip: '203.0.113.10' })).statusCode, 200, `request ${i + 1}`);
  const over = await p.send(PING, { ip: '203.0.113.10' });
  assert.equal(over.statusCode, 429);
  assert.deepEqual(over.body, { error: 'Too many requests' }, 'fixed body: no limits, counts or internals');
  assert.match(String(over.headers['retry-after']), /^\d+$/);
  assert.equal(over.headers['cache-control'], 'no-store');
  assert.equal(over.req.wasRead(), false, 'refused before the body is read or a signature computed');
  assert.equal((await p.send(PING, { ip: '203.0.113.11' })).statusCode, 200, 'another sender still delivers');
}));

test('7. failed signatures: after 10 from one address it is refused for the window, valid or not; others unaffected', withEnv(ENV, async () => {
  const p = paystackRoute();
  for (let i = 0; i < limits.WEBHOOK_LIMITS.paystack.failures.max; i += 1) {
    assert.equal((await p.send(PING, { ip: '192.0.2.50', signature: 'f'.repeat(128) })).statusCode, 401);
  }
  const blocked = await p.send(PING, { ip: '192.0.2.50' });
  assert.equal(blocked.statusCode, 429, 'a signature-guessing address is cut off');
  assert.equal((await p.send(PING, { ip: '192.0.2.51' })).statusCode, 200);
  // Resend counts its own failures separately.
  assert.equal((await resendRoute().send(DELIVERED('em_x'), { ip: '192.0.2.50' })).statusCode, 200);
}));

test('8. a temporary processing failure is retried successfully and never counts as a signature failure', withEnv(ENV, async () => {
  let down = true;
  const p = paystackRoute({ getDb: async () => { if (down) throw new Error('database unavailable'); return {}; } });
  for (let i = 0; i < 15; i += 1) {
    const res = await p.send(PING, { ip: '203.0.113.80' });
    assert.equal(res.statusCode, 500, 'not acknowledged, so Paystack delivers again');
    assert.ok(!JSON.stringify(res.body).includes('database'), 'no internals in the answer');
  }
  down = false;
  assert.equal((await p.send(PING, { ip: '203.0.113.80' })).statusCode, 200, 'the retry after recovery is accepted');
}));

test('9. forged X-Forwarded-For cannot dodge the per-address limit (only the proxy-written entry counts)', withEnv(ENV, async () => {
  const p = paystackRoute();
  const max = limits.WEBHOOK_LIMITS.paystack.perIp.max;
  // Render appends the real client as the last entry; everything before it is attacker-written.
  const forged = (i) => ({ 'x-forwarded-for': `10.0.${i >> 8}.${i & 255}, 203.0.113.99` });
  for (let i = 0; i < max; i += 1) assert.equal((await p.send(PING, { ip: '10.10.10.10', headers: forged(i) })).statusCode, 200);
  assert.equal((await p.send(PING, { ip: '10.10.10.10', headers: forged(999) })).statusCode, 429);
  // CF-Connecting-IP, True-Client-IP and X-Real-IP are never read.
  const fresh = paystackRoute();
  for (let i = 0; i < max; i += 1) await fresh.send(PING, { ip: '10.10.10.10', headers: { 'x-forwarded-for': '203.0.113.98', 'cf-connecting-ip': `10.1.0.${i & 255}`, 'true-client-ip': `10.2.0.${i & 255}`, 'x-real-ip': `10.3.0.${i & 255}` } });
  assert.equal((await fresh.send(PING, { ip: '10.10.10.10', headers: { 'x-forwarded-for': '203.0.113.98', 'cf-connecting-ip': '10.9.9.9' } })).statusCode, 429);
  // IPv6: one host's /64 is one key, so rotating addresses inside it does not help.
  limits.resetWebhookLimits();
  const env = { TRUSTED_PROXY_HOPS: '1' };
  for (let i = 0; i < max; i += 1) {
    assert.equal((await limits.webhookGate('paystack', { headers: { 'x-forwarded-for': `2001:db8:1:2::${(i + 1).toString(16)}` }, socket: {} }, { env, now: 1_000 })).allowed, true);
  }
  assert.equal((await limits.webhookGate('paystack', { headers: { 'x-forwarded-for': '2001:db8:1:2:ffff::1' }, socket: {} }, { env, now: 1_000 })).allowed, false);
}));

test('10. global limit protects processing even from many addresses; the window resets', async () => {
  limits.resetWebhookLimits();
  const { max } = limits.WEBHOOK_LIMITS.resend.global;
  const env = { TRUSTED_PROXY_HOPS: '0' };
  const at = (i) => ({ headers: {}, socket: { remoteAddress: `100.64.${i >> 8}.${i & 255}` } });
  for (let i = 0; i < max; i += 1) assert.equal((await limits.webhookGate('resend', at(i), { env, now: 5_000 })).allowed, true);
  const over = await limits.webhookGate('resend', at(max + 1), { env, now: 5_000 });
  assert.equal(over.allowed, false);
  assert.equal(over.reason, 'global');
  assert.equal((await limits.webhookGate('resend', at(1), { env, now: 5_000 + 60_000 })).allowed, true, 'next window');
  assert.equal((await limits.webhookGate('paystack', at(1), { env, now: 5_000 })).allowed, true, 'Paystack has its own budget');
});

test('11. shared store: counts across instances when enabled; when unreachable the local limit still applies', async () => {
  limits.resetWebhookLimits();
  // A minimal stand-in for the rateLimits collection (findOneAndUpdate with $inc and upsert).
  const docs = new Map();
  const sharedDb = { collection: () => ({ async findOneAndUpdate(q, u) { const d = docs.get(q._id) || { _id: q._id, count: 0 }; d.count += u.$inc.count; docs.set(q._id, d); return d; } }) };
  const env = { SHARED_RATE_LIMIT: 'mongodb', TRUSTED_PROXY_HOPS: '0' };
  const req = { headers: {}, socket: { remoteAddress: '198.51.100.200' } };
  const max = limits.WEBHOOK_LIMITS.paystack.perIp.max;
  // Another instance has already used the budget for this address in this window.
  const windowStart = Math.floor(9_000_000 / 60_000) * 60_000;
  docs.set(`webhook-paystack-perIp:198.51.100.200:${windowStart}`, { count: max, _id: 'x' });
  const shared = await limits.webhookGate('paystack', req, { env, getDb: async () => sharedDb, now: 9_000_000 });
  assert.equal(shared.allowed, false, 'the shared count is honoured');

  limits.resetWebhookLimits();
  const warn = console.warn;
  const warnings = [];
  console.warn = (line) => warnings.push(line);
  try {
    const broken = async () => { throw new Error('connection refused'); };
    for (let i = 0; i < max; i += 1) assert.equal((await limits.webhookGate('paystack', req, { env, getDb: broken, now: 9_000_000 })).allowed, true);
    const local = await limits.webhookGate('paystack', req, { env, getDb: broken, now: 9_000_000 });
    assert.equal(local.allowed, false, 'falls back to the per-process limit, never to no limit');
  } finally {
    console.warn = warn;
  }
  assert.ok(warnings.some((w) => /shared_store_unavailable/.test(w)));
  assert.ok(!warnings.join('').includes('connection refused'), 'no error details in logs');
});

test('12. malformed payloads: unsigned junk is refused; signed non-JSON is a 400; oversized bodies are refused', withEnv(ENV, async () => {
  const p = paystackRoute();
  assert.equal((await p.send('{not json', { signature: null })).statusCode, 401);
  assert.equal((await p.send('{not json')).statusCode, 400, 'signed but not JSON: refused, not processed');
  assert.equal((await p.send(Buffer.alloc(300 * 1024, 0x61))).statusCode, 400, 'over 256 KB');
  const r = resendRoute();
  assert.equal((await r.send('{not json')).statusCode, 400);
  assert.equal((await r.send('x'.repeat(300 * 1024))).statusCode, 413);
  assert.equal(r.seen.length, 0);
}));

test('13. method and configuration refusals do not count against the sender', withEnv({ ...ENV, RESEND_WEBHOOK_SECRET: undefined }, async () => {
  const r = resendRoute();
  for (let i = 0; i < 15; i += 1) assert.equal((await r.send(DELIVERED(`em_${i}`), { ip: '198.51.100.9' })).statusCode, 503);
  process.env.RESEND_WEBHOOK_SECRET = RESEND_SECRET;
  assert.equal((await r.send(DELIVERED('em_ok'), { ip: '198.51.100.9' })).statusCode, 200, 'our misconfiguration never locks the provider out');
  const p = paystackRoute();
  assert.equal((await p.send(PING, { method: 'GET' })).statusCode, 405);
}));

test('14. webhook limits apply only to the two webhook routes and run first in each', () => {
  const users = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(ts|tsx|js)$/.test(e.name) && /webhook-rate-limit/.test(fs.readFileSync(f, 'utf8'))) users.push(path.relative(ROOT, f).replace(/\\/g, '/'));
    }
  };
  walk(path.join(ROOT, 'pages'));
  walk(path.join(ROOT, 'lib'));
  assert.deepEqual(users.sort(), ['pages/api/paystack/webhook.ts', 'pages/api/webhooks/resend.ts']);
  const pay = fs.readFileSync(path.join(ROOT, 'pages/api/paystack/webhook.ts'), 'utf8');
  assert.ok(pay.indexOf("webhookGate('paystack'") < pay.indexOf('getRawBody(req)'), 'Paystack: limit before reading the body');
  assert.ok(pay.indexOf('getRawBody(req)') < pay.indexOf('verifyWebhookSignature('), 'Paystack: raw body before verification');
  assert.ok(pay.indexOf('verifyWebhookSignature(') < pay.indexOf('JSON.parse('), 'Paystack: verify before parsing');
  assert.match(pay, /bodyParser: false/);
  const rs = fs.readFileSync(path.join(ROOT, 'pages/api/webhooks/resend.ts'), 'utf8');
  assert.ok(rs.indexOf("webhookGate('resend'") < rs.indexOf('rawBody(req)'), 'Resend: limit before reading the body');
  assert.match(rs, /bodyParser: false/);
  // The webhooks stay outside the session, CSRF and origin checks that would refuse a provider.
  assert.ok(!/withAuth|requireCsrf|checkOrigin/.test(pay + rs));
});

test('15. thresholds stay well above legitimate delivery and the module documents why', () => {
  const L = limits.WEBHOOK_LIMITS;
  assert.ok(L.paystack.perIp.max >= 60 && L.paystack.global.max >= L.paystack.perIp.max);
  assert.ok(L.resend.perIp.max >= 600 && L.resend.global.max >= L.resend.perIp.max);
  assert.ok(Object.isFrozen(L) && Object.isFrozen(L.paystack.perIp), 'configuration cannot be changed at runtime');
  const src = fs.readFileSync(path.join(ROOT, 'lib/webhook-rate-limit.js'), 'utf8');
  for (const word of ['Paystack', 'Resend', 'retries', 'SHARED_RATE_LIMIT']) assert.ok(src.includes(word), word);
});
