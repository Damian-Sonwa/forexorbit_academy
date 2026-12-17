'use strict';

/**
 * Cloudflare in front of Render (docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md): the client
 * address behind our zone (lib/client-ip.js), the optional origin lock (lib/edge-lock.js), the
 * server wiring (server.js), the /api/edge-check route, and what this means for the existing
 * login limits. Synthetic requests only: no network, no DNS, no Cloudflare, no database.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const C = require('../lib/client-ip');
const L = require('../lib/edge-lock');
const { createAuthLimiter, LOGIN_RULES } = require('../lib/auth-rate-limit');
const { loadModule, mockResponse } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SECRET = 'edge-secret-for-tests-0123456789abcdef'; // gitleaks:allow (synthetic test value)
const ENV = { EDGE_PROXY_SECRET: SECRET };
const CF_EDGE = '172.70.1.1'; // a Cloudflare edge address, as Render's proxy would see it
const req = (headers = {}, extra = {}) => ({ headers, socket: { remoteAddress: '10.0.0.5' }, ...extra });
const viaEdge = (clientIp, extra = {}) => req({ 'x-forwarded-for': `${clientIp}, ${CF_EDGE}`, 'x-fo-edge-auth': SECRET, 'x-fo-client-ip': clientIp, ...extra });

test('client address: without Cloudflare nothing changes (platform proxy entry, spoofed entries ignored)', () => {
  assert.deepEqual(C.clientAddressInfo(req({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' }), {}), { address: '203.0.113.9', source: 'forwarded' });
  assert.deepEqual(C.clientAddressInfo(req({}), {}), { address: '10.0.0.5', source: 'socket' });
  // Headers a client can write are never read.
  const spoof = req({ 'x-forwarded-for': '203.0.113.9', 'cf-connecting-ip': '1.2.3.4', 'true-client-ip': '1.2.3.4', 'x-real-ip': '1.2.3.4', 'x-fo-client-ip': '1.2.3.4' });
  assert.equal(C.clientAddress(spoof, ENV), '203.0.113.9');
});

test('client address: through our zone the verified edge header gives each visitor their own address', () => {
  assert.deepEqual(C.clientAddressInfo(viaEdge('198.51.100.7'), ENV), { address: '198.51.100.7', source: 'edge' });
  assert.equal(C.clientAddress(viaEdge('2001:db8:abcd:12:1::5'), ENV), '2001:db8:abcd:12::/64', 'IPv6 still grouped by /64');
  // Header arrays (repeated headers) are handled.
  assert.equal(C.clientAddress(req({ 'x-fo-edge-auth': [SECRET], 'x-fo-client-ip': ['198.51.100.8'] }), ENV), '198.51.100.8');
});

test('client address: a wrong, short or missing secret never unlocks the edge header', () => {
  const wrong = viaEdge('1.2.3.4', { 'x-fo-edge-auth': `${SECRET}x` });
  assert.deepEqual(C.clientAddressInfo(wrong, ENV), { address: CF_EDGE, source: 'forwarded' });
  // A secret under 32 characters is treated as not configured.
  assert.equal(C.edgeSecret({ EDGE_PROXY_SECRET: 'short' }), null);
  assert.equal(C.clientAddressInfo(viaEdge('1.2.3.4', { 'x-fo-edge-auth': 'short' }), { EDGE_PROXY_SECRET: 'short' }).source, 'forwarded');
  // No secret on the server: the header is ignored even if a request carries one.
  assert.equal(C.clientAddressInfo(viaEdge('1.2.3.4'), {}).source, 'forwarded');
  // Correct secret but no usable client address: fall back, never a shared empty key.
  assert.deepEqual(C.clientAddressInfo(req({ 'x-forwarded-for': '203.0.113.9', 'x-fo-edge-auth': SECRET, 'x-fo-client-ip': 'not-an-ip' }), ENV), { address: '203.0.113.9', source: 'forwarded' });
  assert.equal(C.isEdgeRequest({ 'x-fo-edge-auth': 'a'.repeat(300) }, ENV), false, 'oversized values refused');
});

test('login limits: visitors behind one Cloudflare edge are not throttled together; one abuser still is', async () => {
  const limiter = createAuthLimiter(LOGIN_RULES);
  const perIp = LOGIN_RULES.find((r) => r.id === 'login-ip').max;
  // Without the edge header, every visitor would share the edge address and the per-address
  // limit would become a site-wide limit (the risk of proxying without the Transform Rule).
  const shared = createAuthLimiter(LOGIN_RULES);
  let blocked = 0;
  for (let i = 0; i < perIp + 5; i += 1) {
    const d = await shared.consume({ ip: C.clientAddress(req({ 'x-forwarded-for': `198.51.100.${i}, ${CF_EDGE}` }), ENV), email: `user${i}@example.test`, env: {} });
    if (!d.allowed) blocked += 1;
  }
  assert.equal(blocked, 5, 'shared edge address: innocent visitors get blocked');
  // With the edge header: each visitor has their own address; nobody is blocked.
  for (let i = 0; i < perIp + 5; i += 1) {
    const d = await limiter.consume({ ip: C.clientAddress(viaEdge(`198.51.100.${i}`), ENV), email: `user${i}@example.test`, env: {} });
    assert.equal(d.allowed, true, `visitor ${i}`);
  }
  // One address guessing passwords for one account is still stopped.
  const one = createAuthLimiter(LOGIN_RULES);
  const results = [];
  for (let i = 0; i < 12; i += 1) results.push((await one.consume({ ip: C.clientAddress(viaEdge('203.0.113.50'), ENV), email: 'victim@example.test', env: {} })).allowed);
  assert.equal(results.filter((ok) => !ok).length, 2, 'brute force on one account still throttled after 10');
});

test('origin lock: off by default; when on, only our zone and the health check get in', () => {
  const direct = { url: '/dashboard', headers: { 'x-forwarded-for': '203.0.113.9' } };
  assert.deepEqual(L.decideEdgeLock(direct, {}), { ok: true, reason: 'disabled' });
  assert.equal(L.decideEdgeLock(direct, { EDGE_PROXY_REQUIRED: '1' }).ok, true, 'needs the secret too');
  const on = { ...ENV, EDGE_PROXY_REQUIRED: '1' };
  assert.deepEqual(L.decideEdgeLock(direct, on), { ok: false, status: 403, reason: 'direct_origin' });
  assert.equal(L.decideEdgeLock({ url: '/api/socket/?EIO=4&transport=polling', headers: {} }, on).ok, false, 'sockets must come through Cloudflare too');
  assert.equal(L.decideEdgeLock({ url: '/dashboard', headers: { 'x-fo-edge-auth': SECRET } }, on).reason, 'edge');
  // Only Render's health check (made to the service directly) is exempt.
  for (const url of ['/api/health', '/api/health?x=1', '/api/health/']) assert.equal(L.decideEdgeLock({ url, headers: {} }, on).reason, 'exempt', url);
  // Path tricks do not reach the exempt path.
  for (const url of ['/api/health/../admin', '/API/health', '/api/healthz', '//api/health', '/api/health%2F..%2Fadmin']) {
    assert.equal(L.decideEdgeLock({ url, headers: {} }, on).ok, false, url);
  }
});

test('origin lock: webhooks are not exempt; through the zone they carry the edge headers and get in', () => {
  const on = { ...ENV, EDGE_PROXY_REQUIRED: '1' };
  assert.deepEqual([...L.EXEMPT_PATHS], ['/api/health']);
  for (const url of ['/api/paystack/webhook', '/api/webhooks/resend', '/api/paystack/webhook/', '/api/webhooks/resend?x=1']) {
    // Straight to Render's edge, around Cloudflare: refused even with a valid-looking signature header.
    const direct = { url, headers: { 'x-paystack-signature': 'f'.repeat(128), 'svix-signature': 'v1,AAAA' } };
    assert.deepEqual(L.decideEdgeLock(direct, on), { ok: false, status: 403, reason: 'direct_origin' }, url);
    // Paystack and Resend call https://forexorbit-academy.top/..., so the Transform Rule (matching on
    // host, not path) adds the edge headers: accepted, and counted under the provider's own address.
    const viaZone = { url, headers: { ...viaEdge('52.31.139.75').headers } };
    assert.deepEqual(L.decideEdgeLock(viaZone, on), { ok: true, reason: 'edge' }, url);
    assert.equal(C.clientAddress(viaZone, on), '52.31.139.75');
  }
  // The guide's Transform Rule matches the host only, so webhook paths are not left out.
  const guide = read('docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md');
  assert.match(guide, /`\(http\.host eq "forexorbit-academy\.top"\) or \(http\.host eq "www\.forexorbit-academy\.top"\)`/);
});

test('secret rotation: the previous secret is accepted only while a current one is set, so no step causes an outage', () => {
  const OLD = SECRET;
  const NEW = 'edge-secret-rotated-value-abcdef0123456789';
  const both = { EDGE_PROXY_SECRET: NEW, EDGE_PROXY_SECRET_PREVIOUS: OLD, EDGE_PROXY_REQUIRED: '1' };
  const withOld = { url: '/dashboard', headers: viaEdge('198.51.100.7', { 'x-fo-edge-auth': OLD }).headers };
  const withNew = { url: '/dashboard', headers: viaEdge('198.51.100.7', { 'x-fo-edge-auth': NEW }).headers };
  // Step 1 (Render has both, Cloudflare still sends the old one): accepted, real address kept.
  assert.equal(C.edgeSecretMatch(withOld.headers, both), 'previous');
  assert.equal(L.decideEdgeLock(withOld, both).ok, true);
  assert.deepEqual(C.clientAddressInfo(withOld, both), { address: '198.51.100.7', source: 'edge' });
  // Step 2 (Cloudflare switched to the new one): accepted.
  assert.equal(C.edgeSecretMatch(withNew.headers, both), 'current');
  assert.equal(L.decideEdgeLock(withNew, both).ok, true);
  // Step 3 (previous removed): only the new one works.
  const after = { EDGE_PROXY_SECRET: NEW, EDGE_PROXY_REQUIRED: '1' };
  assert.equal(L.decideEdgeLock(withOld, after).ok, false);
  assert.equal(L.decideEdgeLock(withNew, after).ok, true);
  // The unsafe order the old procedure allowed (Render switched alone) would refuse Cloudflare's traffic.
  assert.equal(L.decideEdgeLock(withOld, { EDGE_PROXY_SECRET: NEW, EDGE_PROXY_REQUIRED: '1' }).ok, false);
  // A previous secret alone, a short one, or one equal to the current one adds nothing.
  assert.equal(C.previousEdgeSecret({ EDGE_PROXY_SECRET_PREVIOUS: OLD }), null);
  assert.equal(L.lockEnabled({ EDGE_PROXY_SECRET_PREVIOUS: OLD, EDGE_PROXY_REQUIRED: '1' }), false);
  assert.equal(C.previousEdgeSecret({ EDGE_PROXY_SECRET: NEW, EDGE_PROXY_SECRET_PREVIOUS: 'short' }), null);
  assert.equal(C.previousEdgeSecret({ EDGE_PROXY_SECRET: NEW, EDGE_PROXY_SECRET_PREVIOUS: NEW }), null);
  assert.equal(C.edgeSecretMatch({ 'x-fo-edge-auth': 'wrong-secret-value-0000000000000000' }, both), null);
});

test('server wiring: lock before any work, header timeout, socket handshake limit by real address', () => {
  const src = read('server.js');
  // The lock is applied to the whole server (pages, API, Socket.IO polling and upgrades) once
  // Socket.IO is attached and before listen(); see the live-server test below.
  const attach = src.indexOf('const io = new Server(server');
  const enforce = src.indexOf('enforceEdgeLockOnServer(server');
  const listen = src.indexOf('server.listen(');
  assert.ok(attach > 0 && enforce > attach && listen > enforce, 'enforceEdgeLockOnServer runs after Socket.IO attaches and before listen()');
  assert.equal(src.match(/enforceEdgeLockOnServer\(server/g).length, 1);
  assert.equal(src.slice(listen).includes(".on('request'") || src.slice(enforce).includes(".on('upgrade'"), false, 'no listeners added after the lock wraps them');
  // Socket.IO handshakes also check the lock and log how they arrived (no values).
  const allow = src.slice(src.indexOf('allowRequest: (req, callback) => {'), src.indexOf('callback(null, true);'));
  assert.ok(allow.indexOf('decideEdgeLock(req)') >= 0 && allow.indexOf('decideEdgeLock(req)') < allow.indexOf('decideSocketOrigin'), 'handshake lock check first');
  assert.match(allow, /event: 'socketEdge', via: clientAddressInfo\(req\)\.source, secret: edgeSecretMatch\(req\.headers\), lock: lockEnabled\(\)/);
  assert.match(src, /server\.headersTimeout = [^;]*30_000;/);
  assert.match(src, /server\.requestTimeout = [^;]*300_000;/);
  assert.match(src, /createRateLimiter\(\{ windowMs: 60_000, max: 120, maxKeys: 50_000 \}\)/);
  assert.match(src, /const address = clientAddress\(req\);\s*if \(address && !socketHandshakes\.check\(`socket:\$\{address\}`\)\.allowed\)/);
  // The origin check still runs first and still refuses foreign pages.
  assert.ok(src.indexOf('decideSocketOrigin({ header') < src.indexOf('socketHandshakes.check'));
  // WebSocket and long-polling both stay available (Cloudflare proxies both).
  assert.match(src, /transports: \['polling', 'websocket'\]/);
});

test('edge-check: says how the request arrived, never the address or the secret; GET only; not cached', async () => {
  const route = loadModule('pages/api/edge-check.ts').default;
  const call = async (method, headers) => {
    const res = mockResponse();
    const saved = process.env.EDGE_PROXY_SECRET;
    process.env.EDGE_PROXY_SECRET = SECRET;
    try {
      route({ method, headers, socket: { remoteAddress: '10.0.0.5' } }, res);
    } finally {
      if (saved === undefined) delete process.env.EDGE_PROXY_SECRET; else process.env.EDGE_PROXY_SECRET = saved;
    }
    return res;
  };
  const logs = [];
  const log = console.log;
  console.log = (line) => logs.push(String(line));
  let edge; let direct; let badIp; let forged;
  try {
    edge = await call('GET', viaEdge('198.51.100.7').headers);
    direct = await call('GET', { 'x-forwarded-for': '203.0.113.9' });
    badIp = await call('GET', { 'x-fo-edge-auth': SECRET, 'x-fo-client-ip': 'not-an-ip', 'x-forwarded-for': '203.0.113.9' });
    forged = await call('GET', { 'x-fo-edge-auth': 'forged-value-0000000000000000000000000', 'x-fo-client-ip': '198.51.100.7' });
  } finally {
    console.log = log;
  }
  assert.equal(edge.statusCode, 200);
  const { clientIpCheck, ...rest } = edge.body;
  assert.deepEqual(rest, { via: 'edge', edgeConfigured: true, lock: false, secret: 'current', rotating: false, clientIpHeader: 'valid' });
  // The caller can confirm x-fo-client-ip is their address without the address being returned.
  assert.match(clientIpCheck.salt, /^[0-9a-f]{32}$/);
  assert.equal(clientIpCheck.sha256, crypto.createHash('sha256').update(`${clientIpCheck.salt}:198.51.100.7`).digest('hex'));
  assert.notEqual(clientIpCheck.sha256, crypto.createHash('sha256').update(`${clientIpCheck.salt}:198.51.100.8`).digest('hex'));
  assert.doesNotMatch(JSON.stringify(edge.body), /198\.51|edge-secret/);
  assert.equal(direct.body.via, 'forwarded');
  assert.equal(direct.body.clientIpHeader, 'absent');
  assert.equal(direct.body.clientIpCheck, null, 'no hash without the secret');
  assert.equal(badIp.body.clientIpHeader, 'invalid');
  assert.equal(forged.body.secret, null);
  assert.equal(forged.body.clientIpCheck, null, 'a forged secret gets no hash');
  // Each call is logged once, findable, and never with an address, a hash or a secret.
  assert.equal(logs.filter((l) => l.includes('"event":"edgeCheck"')).length, 4);
  for (const l of logs) assert.doesNotMatch(l, /198\.51|203\.0|edge-secret|sha256|salt/);
  assert.equal((await call('POST', {})).statusCode, 405);
  assert.equal(edge.headers['cache-control'] || edge.getHeader?.('cache-control'), 'no-store');
});

test('edge-check: the probe label is logged only when it is a safe short label', () => {
  const route = loadModule('pages/api/edge-check.ts').default;
  const logs = [];
  const log = console.log;
  console.log = (line) => logs.push(JSON.parse(line));
  try {
    for (const probe of ['fo-verify-123', 'x'.repeat(41), 'bad label', '<script>', ['a', 'b']]) {
      route({ method: 'GET', headers: {}, query: { probe }, socket: { remoteAddress: '10.0.0.5' } }, mockResponse());
    }
  } finally {
    console.log = log;
  }
  assert.deepEqual(logs.map((l) => l.probe), ['fo-verify-123', null, null, null, null]);
});

test('live server: the origin lock covers pages, Socket.IO polling and WebSocket upgrades; legitimate edge traffic still connects', async () => {
  const http = require('http');
  const { Server } = require('socket.io');
  const WebSocket = require('ws');
  const env = { EDGE_PROXY_SECRET: SECRET };
  const seen = [];
  const server = http.createServer((q, s) => { seen.push(q.url); s.end('page'); });
  const io = new Server(server, { path: '/api/socket', transports: ['polling', 'websocket'], allowRequest: (q, cb) => cb(null, L.decideEdgeLock(q, env).ok) });
  const refused = [];
  L.enforceEdgeLockOnServer(server, { env, onRefuse: (kind, q) => refused.push(`${kind} ${q.url.split('?')[0]}`) });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `127.0.0.1:${server.address().port}`;
  const edgeHeaders = { 'x-fo-edge-auth': SECRET, 'x-fo-client-ip': '198.51.100.7' };
  const get = async (p, headers = {}) => (await fetch(`http://${base}${p}`, { headers })).status;
  const ws = (headers = {}) => new Promise((ok) => {
    const s = new WebSocket(`ws://${base}/api/socket/?EIO=4&transport=websocket`, { headers });
    s.on('open', () => { s.close(); ok('open'); });
    s.on('unexpected-response', (_q, r) => ok(r.statusCode));
    s.on('error', () => ok('error'));
  });
  try {
    // Lock off: nothing changes.
    assert.equal(await get('/dashboard'), 200);
    assert.equal(await get('/api/socket/?EIO=4&transport=polling'), 200);
    assert.equal(await ws(), 'open');
    // Lock on.
    env.EDGE_PROXY_REQUIRED = '1';
    assert.equal(await get('/dashboard'), 403, 'page without the edge header');
    assert.equal(await get('/api/socket/?EIO=4&transport=polling'), 403, 'Socket.IO polling without the edge header');
    assert.equal(await ws(), 403, 'WebSocket upgrade without the edge header');
    assert.equal(await ws({ 'x-fo-edge-auth': 'forged-value-0000000000000000000000000' }), 403, 'forged header');
    assert.equal(await get('/api/socket/?EIO=4&transport=polling&sid=stolen'), 403, 'an existing session id does not skip the lock');
    assert.equal(await get('/api/health'), 200, 'health check exempt');
    // Through the zone: pages, polling and WebSocket all work.
    assert.equal(await get('/dashboard', edgeHeaders), 200);
    assert.equal(await get('/api/socket/?EIO=4&transport=polling', edgeHeaders), 200);
    assert.equal(await ws(edgeHeaders), 'open');
    // During a rotation the previous secret still connects.
    env.EDGE_PROXY_SECRET_PREVIOUS = SECRET;
    env.EDGE_PROXY_SECRET = 'edge-secret-rotated-value-abcdef0123456789'; // gitleaks:allow (synthetic test value)
    assert.equal(await ws(edgeHeaders), 'open', 'previous secret accepted during rotation');
    assert.ok(refused.includes('upgrade /api/socket/') && refused.includes('http /api/socket/') && refused.includes('http /dashboard'));
    assert.ok(!seen.includes('/dashboard') || seen.filter((u) => u === '/dashboard').length === 2, 'refused page requests never reached the handler');
  } finally {
    io.close();
    await new Promise((ok) => server.close(ok));
  }
});

test('caching: pages and API responses stay private and no-store, so Cloudflare never caches them', () => {
  const next = read('next.config.js');
  assert.match(next, /const PAGE_CACHE_CONTROL = 'private, no-cache, no-store, must-revalidate';/);
  const mw = read('middleware.ts');
  assert.match(mw, /res\.headers\.set\('Cache-Control', 'private, no-cache, no-store, must-revalidate'\);/);
  // Security headers come from the app (one source), so Cloudflare must not add duplicates.
  for (const h of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) assert.ok(next.includes(`key: '${h}'`), h);
});

test('webhooks keep their own signatures and get endpoint-specific limits, counted per real sender behind the zone', async () => {
  assert.match(read('pages/api/paystack/webhook.ts'), /x-paystack-signature/);
  assert.match(read('pages/api/webhooks/resend.ts'), /verify\(body, req\.headers/);
  const W = require('../lib/webhook-rate-limit');
  W.resetWebhookLimits();
  const max = W.WEBHOOK_LIMITS.paystack.perIp.max;
  // Two senders arrive through the same Cloudflare edge: each keeps its own budget.
  for (let i = 0; i < max; i += 1) assert.equal((await W.webhookGate('paystack', viaEdge('52.31.139.75'), { env: ENV, now: 1000 })).allowed, true);
  assert.equal((await W.webhookGate('paystack', viaEdge('52.31.139.75'), { env: ENV, now: 1000 })).allowed, false, 'the flooding sender is limited');
  assert.equal((await W.webhookGate('paystack', viaEdge('52.49.173.169'), { env: ENV, now: 1000 })).allowed, true, 'another sender behind the same edge is not');
  W.resetWebhookLimits();
});

test('vercel redirect: points at the canonical domain, so it keeps working behind Cloudflare and the origin lock', () => {
  const v = JSON.parse(read('vercel.json'));
  assert.deepEqual(v.redirects.map((r) => r.destination), ['https://forexorbit-academy.top/', 'https://forexorbit-academy.top/:path*']);
});
