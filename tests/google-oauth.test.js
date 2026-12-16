/**
 * Sign in with Google: ID token validation, state/PKCE/nonce, the callback's account rules
 * (registration, login, linking, unlinking), role and approval preservation, sessions, redirects,
 * and the UI wiring.
 *
 * Synthetic users and a locally generated RSA key stand in for Google. Google's token and JWKS
 * endpoints are replaced by a stubbed fetch, so no network is used. The routes run against the
 * in-memory database helper (tests/helpers/payment-memory-db.js), which is not real MongoDB.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { ObjectId } = require('mongodb');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule, mockResponse } = require('./helpers/ts-loader');
const { requestHeaders, seedSession } = require('./helpers/session-cookie');
const G = require('../lib/google-oauth');
const { decideRequestOrigin } = require('../lib/request-guard');
const { decideApprovalRequest } = require('../lib/account-approval');
const role = require('../lib/app-database-role');

const CLIENT_ID = '1234567890-testclient.apps.googleusercontent.com';
const CLIENT_SECRET = 'GOCSPX-test-secret-not-real-0123456789';
const ORIGIN = 'https://forexorbit-academy.top';
const ENV = { NODE_ENV: 'production', APP_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET };
const ROUTE_ENV = { ...ENV, NODE_ENV: 'test', MONGODB_DB_NAME: 'forexorbit_google_test', MONGO_URI: 'mongodb://127.0.0.1:27017', PORT: undefined, SHARED_RATE_LIMIT: undefined };
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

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

// ---- A stand-in for Google: one signing key, a JWKS document and an ID token minter ----------

const signer = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KID = 'test-kid-1';
const jwks = { keys: [{ ...signer.publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' }] };
const keyStore = { get: async (kid) => (kid === KID ? signer.publicKey : null) };

function idToken(claims = {}, { key = signer.privateKey, header = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = { alg: 'RS256', kid: KID, typ: 'JWT', ...header };
  const p = { iss: 'https://accounts.google.com', aud: CLIENT_ID, azp: CLIENT_ID, sub: '109876543210987654321', email: 'ada@gmail.test', email_verified: true, name: 'Ada Lovelace', given_name: 'Ada', iat: now, exp: now + 3600, nonce: 'n-1', ...claims };
  for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k];
  const data = `${Buffer.from(JSON.stringify(h)).toString('base64url')}.${Buffer.from(JSON.stringify(p)).toString('base64url')}`;
  const sig = h.alg === 'RS256' ? crypto.sign('RSA-SHA256', Buffer.from(data), key).toString('base64url') : 'x';
  return `${data}.${sig}`;
}

// ---- World: users, sessions, routes, and a stubbed Google behind fetch ----------------------

function world() {
  const db = paymentMemoryDb();
  const w = {};
  const user = (key, r, extra = {}) => {
    const id = new ObjectId();
    w[key] = id.toHexString();
    db.rows('users').push({ _id: id, email: `${key}@example.test`, name: `User ${key}`, role: r, status: 'approved', sessionGeneration: 0, ...extra });
    return id;
  };
  user('student', 'student', { password: bcrypt.hashSync('Correct-horse-1', 4) });
  user('instructor', 'instructor', { password: bcrypt.hashSync('Correct-horse-1', 4) });
  user('admin', 'admin', { password: bcrypt.hashSync('Correct-horse-1', 4) });
  user('superadmin', 'superadmin', { password: bcrypt.hashSync('Correct-horse-1', 4) });
  const stubs = { 'lib/mongodb': { getDb: async () => db }, 'lib/socket-server': { getSocketServer: () => null } };
  const r = {
    start: loadModule('pages/api/auth/google/start.ts', stubs).default,
    callback: loadModule('pages/api/auth/google/callback.ts', stubs).default,
    link: loadModule('pages/api/auth/google/link.ts', stubs).default,
    config: loadModule('pages/api/auth/google/config.ts', stubs).default,
    me: loadModule('pages/api/auth/me.ts', stubs).default,
  };
  const google = { claims: {}, tokenCalls: [], usedCodes: new Set(), failToken: false };
  return { db, w, r, google };
}

function stubGoogleFetch(x) {
  return async (url, init = {}) => {
    if (url === G.JWKS_URI) return new Response(JSON.stringify(jwks), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
    if (url === G.TOKEN_ENDPOINT) {
      const form = new URLSearchParams(init.body);
      x.google.tokenCalls.push(Object.fromEntries(form));
      const code = form.get('code');
      // Google's codes are single-use and bound to the PKCE challenge sent at /auth.
      if (x.google.failToken || x.google.usedCodes.has(code)) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      const expected = x.google.challenges.get(code);
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') || '').digest('base64url');
      if (!expected || expected !== challenge) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      x.google.usedCodes.add(code);
      return new Response(JSON.stringify({ access_token: 'ya29.secret-access-token', id_token: idToken({ nonce: x.google.nonces.get(code), ...x.google.claims }), token_type: 'Bearer' }), { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

const call = async (handler, { method = 'GET', headers = {}, body, query = {}, url = '/api/test' } = {}) => {
  const res = mockResponse();
  res.end = function end() { return this; };
  await handler({ method, url, headers, body, query, socket: { remoteAddress: '10.0.0.9' } }, res);
  return res;
};
const cookiesOf = (res) => [].concat(res.headers['set-cookie'] || []);
const sealedFrom = (res) => (cookiesOf(res).find((c) => c.startsWith(`${G.STATE_COOKIE}=`)) || '').split(';')[0].split('=').slice(1).join('=');
const sessionSet = (res) => cookiesOf(res).some((c) => c.startsWith('__Host-fo_session=') && !/Max-Age=0/.test(c));

/** Runs a complete flow: start (as the browser), Google consent (simulated), then the callback. */
async function googleLogin(x, { mode = 'login', roleName, next, claims = {}, sessionToken, alterCallback } = {}) {
  const startHeaders = requestHeaders(sessionToken);
  const started = await call(x.r.start, { method: 'POST', headers: startHeaders, body: { mode, ...(roleName !== undefined ? { role: roleName } : {}), ...(next !== undefined ? { next } : {}) } });
  if (started.statusCode !== 200) return { started };
  const auth = new URL(started.body.url);
  const sealed = sealedFrom(started);
  const code = `4/0Ab-${crypto.randomBytes(6).toString('hex')}`;
  x.google.challenges = x.google.challenges || new Map();
  x.google.nonces = x.google.nonces || new Map();
  x.google.challenges.set(code, auth.searchParams.get('code_challenge'));
  x.google.nonces.set(code, auth.searchParams.get('nonce'));
  x.google.claims = claims;
  let query = { code, state: auth.searchParams.get('state'), iss: 'https://accounts.google.com' };
  let cookie = `${G.STATE_COOKIE}=${sealed}${sessionToken ? `; __Host-fo_session=${sessionToken}` : ''}`;
  if (alterCallback) ({ query, cookie } = alterCallback({ query, cookie, sealed }));
  const res = await call(x.r.callback, { headers: { cookie }, query, url: '/api/auth/google/callback' });
  return { started, res, location: res.headers.location, auth, query, cookie };
}

const route = (fn) => () => withEnv(ROUTE_ENV, async () => {
  const x = world();
  const saved = globalThis.fetch;
  globalThis.fetch = stubGoogleFetch(x);
  try {
    await fn(x);
  } finally {
    globalThis.fetch = saved;
  }
});
const userBy = (x, q) => x.db.rows('users').find((u) => Object.entries(q).every(([k, v]) => u[k] === v));

// =============================================================================================
// ID token validation
// =============================================================================================

test('id token: a valid Google token is accepted and yields sub, verified email and name', async () => {
  const r = await G.verifyIdToken(idToken(), { nonce: 'n-1', env: ENV, keyStore });
  assert.equal(r.ok, true);
  assert.deepEqual(r.claims, { sub: '109876543210987654321', email: 'ada@gmail.test', emailVerified: true, name: 'Ada Lovelace', givenName: 'Ada' });
  assert.equal((await G.verifyIdToken(idToken({ iss: 'accounts.google.com' }), { nonce: 'n-1', env: ENV, keyStore })).ok, true, 'both documented issuers');
  assert.equal((await G.verifyIdToken(idToken({ email_verified: 'true' }), { nonce: 'n-1', env: ENV, keyStore })).ok, true, 'string "true" as in Google examples');
});

test('id token: forged, tampered, expired, wrong audience/issuer/azp, no sub, unverified email, wrong nonce are refused', async () => {
  const v = (token, nonce = 'n-1') => G.verifyIdToken(token, { nonce, env: ENV, keyStore }).then((r) => r.ok ? 'ok' : r.code);
  assert.equal(await v(idToken({}, { key: stranger.privateKey })), 'token_invalid');
  const good = idToken().split('.');
  const evil = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(good[1], 'base64url')), sub: 'someone-else' })).toString('base64url');
  assert.equal(await v(`${good[0]}.${evil}.${good[2]}`), 'token_invalid');
  assert.equal(await v(idToken({ exp: Math.floor(Date.now() / 1000) - 3600 })), 'token_expired');
  assert.equal(await v(idToken({ aud: 'other-client.apps.googleusercontent.com', azp: undefined })), 'wrong_audience');
  assert.equal(await v(idToken({ aud: [CLIENT_ID, 'other'], azp: 'other' })), 'wrong_audience');
  assert.equal(await v(idToken({ azp: 'other-client' })), 'wrong_audience');
  assert.equal(await v(idToken({ iss: 'https://evil.example' })), 'wrong_issuer');
  assert.equal(await v(idToken({ sub: undefined })), 'no_subject');
  assert.equal(await v(idToken({ sub: '' })), 'no_subject');
  assert.equal(await v(idToken({ email_verified: false })), 'email_unverified');
  assert.equal(await v(idToken({ email_verified: undefined })), 'email_unverified');
  assert.equal(await v(idToken({ email: undefined })), 'email_unverified');
  assert.equal(await v(idToken(), 'another-nonce'), 'nonce_mismatch');
  assert.equal(await v(idToken({ nonce: undefined })), 'nonce_mismatch');
  assert.equal(await v(idToken({ iat: Math.floor(Date.now() / 1000) + 3600 })), 'token_invalid');
  assert.equal(await v(idToken({}, { header: { alg: 'none' } })), 'token_invalid');
  assert.equal(await v(idToken({}, { header: { alg: 'HS256' } })), 'token_invalid');
  assert.equal(await v(idToken({}, { header: { kid: 'unknown-kid' } })), 'token_invalid');
  assert.equal(await v('not.a.jwt'), 'token_invalid');
  assert.equal(await v('garbage'), 'token_invalid');
});

test('id token: Google keys are fetched from the JWKS endpoint and cached', async () => {
  let fetches = 0;
  const store = G.createKeyStore({ fetchImpl: async (url) => { fetches += 1; assert.equal(url, G.JWKS_URI); return new Response(JSON.stringify(jwks), { headers: { 'cache-control': 'max-age=600' } }); } });
  assert.equal((await G.verifyIdToken(idToken(), { nonce: 'n-1', env: ENV, keyStore: store })).ok, true);
  assert.equal((await G.verifyIdToken(idToken(), { nonce: 'n-1', env: ENV, keyStore: store })).ok, true);
  assert.equal(fetches, 1);
  const down = G.createKeyStore({ fetchImpl: async () => new Response('', { status: 503 }) });
  assert.equal((await G.verifyIdToken(idToken(), { nonce: 'n-1', env: ENV, keyStore: down })).code, 'keys_unavailable');
});

// =============================================================================================
// Configuration, start, state
// =============================================================================================

test('config: needs client id, secret and (in production) APP_ORIGIN; redirect URI is fixed from APP_ORIGIN', () => {
  assert.deepEqual(G.googleConfig(ENV), { ok: true, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, redirectUri: 'https://forexorbit-academy.top/api/auth/google/callback' });
  assert.equal(G.googleConfig({ ...ENV, GOOGLE_CLIENT_SECRET: '' }).ok, false);
  assert.equal(G.googleConfig({ ...ENV, GOOGLE_CLIENT_ID: 'not-a-client-id' }).ok, false);
  assert.equal(G.googleConfig({ ...ENV, APP_ORIGIN: undefined }).ok, false);
  assert.equal(G.googleConfig({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET, NODE_ENV: 'development', PORT: '3000' }).redirectUri, 'http://localhost:3000/api/auth/google/callback');
});

test('start: authorization URL with state, nonce and S256 PKCE; sealed __Host- cookie; no secret', () => {
  const s = G.startFlow({ mode: 'signup', role: 'student', next: '/courses' }, { env: ENV });
  assert.equal(s.ok, true);
  const u = new URL(s.url);
  assert.equal(`${u.origin}${u.pathname}`, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(u.searchParams.get('redirect_uri'), 'https://forexorbit-academy.top/api/auth/google/callback');
  assert.equal(u.searchParams.get('response_type'), 'code');
  assert.equal(u.searchParams.get('scope'), 'openid email profile');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.match(u.searchParams.get('state'), /^[A-Za-z0-9_-]{43}$/);
  assert.match(u.searchParams.get('nonce'), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(s.url.includes(CLIENT_SECRET), false);
  assert.match(s.cookie, /^__Host-fo_oauth=[A-Za-z0-9_-]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  const sealed = s.cookie.split(';')[0].split('=')[1];
  const flow = G.unseal(sealed, CLIENT_SECRET);
  assert.equal(crypto.createHash('sha256').update(flow.v).digest('base64url'), u.searchParams.get('code_challenge'));
  assert.equal(sealed.includes(flow.v), false, 'the verifier is encrypted, not readable in the cookie');
  // Privileged roles cannot be requested; link needs an account.
  for (const r of ['admin', 'superadmin', 'owner']) assert.equal(G.startFlow({ mode: 'signup', role: r, next: null }, { env: ENV }).code, 'invalid_role');
  assert.equal(G.startFlow({ mode: 'link', next: null }, { env: ENV }).code, 'login_required');
  assert.equal(G.startFlow({ mode: 'other', next: null }, { env: ENV }).code, 'invalid_mode');
  assert.equal(G.startFlow({ mode: 'login', next: null }, { env: {} }).status, 503);
});

test('state: wrong, missing, tampered, foreign, expired and mix-up (iss) callbacks are refused', () => {
  const s = G.startFlow({ mode: 'login', next: null }, { env: ENV, now: 1_000_000 });
  const sealed = s.cookie.split(';')[0].split('=')[1];
  const state = new URL(s.url).searchParams.get('state');
  const check = (o, now = 1_000_000 + 1000) => G.checkCallbackState(o, { env: ENV, now });
  assert.equal(check({ cookieValue: sealed, state }).ok, true);
  assert.equal(check({ cookieValue: sealed, state: `${state.slice(0, -1)}x` }).code, 'state_invalid');
  assert.equal(check({ cookieValue: null, state }).code, 'state_invalid');
  assert.equal(check({ cookieValue: `${sealed.slice(0, -2)}AA`, state }).code, 'state_invalid');
  const foreign = G.startFlow({ mode: 'login', next: null }, { env: { ...ENV, GOOGLE_CLIENT_SECRET: 'GOCSPX-another-secret-000000000' } }).cookie.split(';')[0].split('=')[1];
  assert.equal(check({ cookieValue: foreign, state }).code, 'state_invalid');
  assert.equal(check({ cookieValue: sealed, state }, 1_000_000 + G.STATE_TTL_MS + 1).code, 'state_expired');
  assert.equal(check({ cookieValue: sealed, state, iss: 'https://evil.example' }).code, 'state_invalid');
});

test('routes: config says only whether Google is enabled; start needs the CSRF header; callback is a plain GET', () => withEnv(ROUTE_ENV, async () => {
  const x = world();
  const res = await call(x.r.config);
  assert.deepEqual(res.body, { enabled: true });
  await withEnv({ GOOGLE_CLIENT_SECRET: undefined }, async () => assert.deepEqual((await call(x.r.config)).body, { enabled: false }));
  const env = { NODE_ENV: 'production', APP_ORIGIN: ORIGIN };
  const h = (o) => (n) => o[n];
  assert.equal(decideRequestOrigin({ method: 'POST', pathname: '/api/auth/google/start', header: h({ origin: ORIGIN }), env }).code, 'csrf_header_missing');
  assert.equal(decideRequestOrigin({ method: 'POST', pathname: '/api/auth/google/start', header: h({ origin: 'https://evil.example', 'x-fo-csrf': '1' }), env }).code, 'origin_not_allowed');
  assert.equal(decideRequestOrigin({ method: 'POST', pathname: '/api/auth/google/start', header: h({ origin: ORIGIN, 'x-fo-csrf': '1' }), env }).ok, true);
  assert.equal(decideRequestOrigin({ method: 'GET', pathname: '/api/auth/google/callback', header: h({}), env }).ok, true);
  assert.equal(decideRequestOrigin({ method: 'DELETE', pathname: '/api/auth/google/link', header: h({ origin: ORIGIN }), env }).ok, false);
}));

// =============================================================================================
// Registration
// =============================================================================================

test('signup: a new Google student gets an approved student account, a normal session and onboarding', route(async (x) => {
  const { res, location } = await googleLogin(x, { mode: 'signup', roleName: 'student', next: '/courses', claims: { sub: 'g-new-student', email: 'New.Student@Gmail.test', name: 'New Student' } });
  assert.equal(res.statusCode, 302);
  assert.equal(location, '/onboarding?next=%2Fcourses');
  assert.equal(sessionSet(res), true);
  assert.ok(cookiesOf(res).some((c) => c.startsWith('__Host-fo_session=') && /HttpOnly; Secure; SameSite=Lax/.test(c)));
  assert.ok(cookiesOf(res).some((c) => c === G.clearedStateCookie()), 'state cookie cleared');
  const u = userBy(x, { email: 'new.student@gmail.test' });
  assert.equal(u.role, 'student');
  assert.equal(u.status, 'approved');
  assert.equal(u.onboardingRequired, true);
  assert.equal(u.name, 'New Student');
  assert.equal('password' in u, false);
  assert.equal(u.authProviders.google.subject, 'g-new-student');
  assert.deepEqual(x.db.rows('authIdentities').map((i) => [i._id, i.userId]), [['google:g-new-student', String(u._id)]]);
  // The token exchange carried the PKCE verifier and the fixed redirect URI.
  const t = x.google.tokenCalls[0];
  assert.equal(t.redirect_uri, 'https://forexorbit-academy.top/api/auth/google/callback');
  assert.equal(t.grant_type, 'authorization_code');
  assert.ok(t.code_verifier && t.code_verifier.length >= 43);
  // The session is a real one: /api/auth/me answers for the new account.
  const token = cookiesOf(res).find((c) => c.startsWith('__Host-fo_session=')).split(';')[0].split('=')[1];
  const me = await call(x.r.me, { headers: requestHeaders(token) });
  assert.equal(me.statusCode, 200);
  assert.equal(me.body.role, 'student');
}));

test('signup: a Google instructor account is pending, gets no session, and only the Super Admin is notified', route(async (x) => {
  const { res, location } = await googleLogin(x, { mode: 'signup', roleName: 'instructor', claims: { sub: 'g-new-teacher', email: 'teacher@gmail.test', name: 'New Teacher' } });
  assert.equal(location, '/signup?google=pending_approval');
  assert.equal(sessionSet(res), false);
  const u = userBy(x, { email: 'teacher@gmail.test' });
  assert.equal(u.role, 'instructor');
  assert.equal(u.status, 'pending');
  const notes = x.db.rows('notifications');
  assert.deepEqual([...new Set(notes.map((n) => n.userId))], [x.w.superadmin]);
  // Signing in again while pending: refused, no session.
  const again = await googleLogin(x, { mode: 'login', claims: { sub: 'g-new-teacher', email: 'teacher@gmail.test' } });
  assert.equal(again.location, '/login?google=pending');
  assert.equal(sessionSet(again.res), false);
  // An Admin cannot approve it; the Super Admin can (policy unchanged).
  assert.equal(decideApprovalRequest({ actor: { role: 'admin', userId: x.w.admin }, userId: String(u._id), action: 'approve' }).ok, false);
  assert.equal(decideApprovalRequest({ actor: { role: 'superadmin', userId: x.w.superadmin }, userId: String(u._id), action: 'approve' }).ok, true);
}));

test('signup: privileged roles are refused at start; no account is created', route(async (x) => {
  for (const r of ['admin', 'superadmin']) {
    const { started } = await googleLogin(x, { mode: 'signup', roleName: r, claims: { sub: `g-${r}` } });
    assert.equal(started.statusCode, 400);
  }
  assert.equal(x.db.rows('users').length, 4);
  assert.equal(x.google.tokenCalls.length, 0);
}));

test('signup/login: an existing email is never linked or taken over; the account is unchanged', route(async (x) => {
  const before = JSON.stringify(userBy(x, { email: 'student@example.test' }));
  for (const mode of ['signup', 'login']) {
    const { res, location } = await googleLogin(x, { mode, roleName: mode === 'signup' ? 'instructor' : undefined, claims: { sub: 'g-attacker', email: 'student@example.test' } });
    assert.equal(location, '/login?google=link_required');
    assert.equal(sessionSet(res), false);
  }
  assert.equal(JSON.stringify(userBy(x, { email: 'student@example.test' })), before);
  assert.equal(x.db.rows('authIdentities').length, 0);
  assert.equal(x.db.rows('users').length, 4);
}));

test('login: an unknown Google identity with no account is sent to sign up; nothing is created', route(async (x) => {
  const { res, location } = await googleLogin(x, { mode: 'login', claims: { sub: 'g-nobody', email: 'nobody@gmail.test' } });
  assert.equal(location, '/signup?google=no_account');
  assert.equal(sessionSet(res), false);
  assert.equal(x.db.rows('users').length, 4);
}));

test('signup: missing profile name falls back safely; an unusable one is refused; unverified email is refused', route(async (x) => {
  let r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-noname', email: 'noname@gmail.test', name: undefined, given_name: undefined } });
  assert.equal(userBy(x, { email: 'noname@gmail.test' }).name, 'noname');
  r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-unverified', email: 'u@gmail.test', email_verified: false } });
  assert.equal(r.location, '/signup?google=unverified');
  assert.equal(userBy(x, { email: 'u@gmail.test' }), undefined);
}));

test('signup: a repeated Google identity signs into the same account, never a duplicate', route(async (x) => {
  await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-dupe', email: 'dupe@gmail.test' } });
  const second = await googleLogin(x, { mode: 'signup', roleName: 'instructor', claims: { sub: 'g-dupe', email: 'dupe@gmail.test' } });
  assert.equal(sessionSet(second.res), true);
  assert.equal(x.db.rows('users').filter((u) => u.email === 'dupe@gmail.test').length, 1);
  assert.equal(userBy(x, { email: 'dupe@gmail.test' }).role, 'student', 'the second attempt does not change the role');
  assert.equal(x.db.rows('authIdentities').length, 1);
}));

test('signup: a concurrent first login that loses the identity race undoes its own user', route(async (x) => {
  // Another request created the identity between our check and insert.
  const flow = { mode: 'signup', role: 'student', next: null, userId: null };
  const realInsert = x.db.collection('authIdentities').insertOne.bind(x.db.collection('authIdentities'));
  x.db.collection('authIdentities').insertOne = async () => { throw Object.assign(new Error('E11000'), { code: 11000 }); };
  const r = await G.resolveGoogleAccount(x.db, { flow, claims: { sub: 'g-race', email: 'race@gmail.test', emailVerified: true, name: 'Race', givenName: null } });
  x.db.collection('authIdentities').insertOne = realInsert;
  assert.deepEqual(r, { action: 'refused', code: 'retry' });
  assert.equal(userBy(x, { email: 'race@gmail.test' }), undefined);
}));

// =============================================================================================
// Login
// =============================================================================================

async function linkFor(x, key, sub) {
  const u = x.db.rows('users').find((r) => String(r._id) === x.w[key]);
  u.authProviders = { google: { subject: sub, email: `${key}@gmail.test`, linkedAt: new Date() } };
  x.db.rows('authIdentities').push({ _id: `google:${sub}`, provider: 'google', subject: sub, userId: x.w[key], email: `${key}@gmail.test`, linkedAt: new Date() });
  return u;
}

test('login: linked accounts sign in with their own role; roles, status and passwords never change', route(async (x) => {
  // Each role lands on its own dashboard directly (lib/login-redirect.ts roleHome; deep performance audit).
  const expectations = { student: '/dashboard', instructor: '/instructor/dashboard', admin: '/admin', superadmin: '/admin' };
  for (const key of Object.keys(expectations)) {
    const u = await linkFor(x, key, `g-${key}`);
    const before = { role: u.role, status: u.status, password: u.password };
    const { res, location } = await googleLogin(x, { mode: 'login', claims: { sub: `g-${key}`, email: `different-${key}@gmail.test` } });
    assert.equal(location, expectations[key], key);
    assert.equal(sessionSet(res), true, key);
    const token = cookiesOf(res).find((c) => c.startsWith('__Host-fo_session=')).split(';')[0].split('=')[1];
    assert.equal((await call(x.r.me, { headers: requestHeaders(token) })).body.role, key, 'no escalation, no demotion');
    const after = x.db.rows('users').find((r) => String(r._id) === x.w[key]);
    assert.deepEqual({ role: after.role, status: after.status, password: after.password }, before);
    // Password login is untouched.
    assert.equal(bcrypt.compareSync('Correct-horse-1', after.password), true);
  }
}));

test('login: a student who has not finished onboarding resumes it; internal next paths only', route(async (x) => {
  const u = await linkFor(x, 'student', 'g-onb');
  u.onboardingRequired = true;
  let r = await googleLogin(x, { mode: 'login', next: '/courses/abc', claims: { sub: 'g-onb' } });
  assert.equal(r.location, '/onboarding?next=%2Fcourses%2Fabc');
  u.onboardingCompleted = true;
  for (const next of ['https://evil.example/x', '//evil.example', '/\\evil', 'javascript:alert(1)']) {
    r = await googleLogin(x, { mode: 'login', next, claims: { sub: 'g-onb' } });
    assert.equal(r.location, '/dashboard', next);
  }
  r = await googleLogin(x, { mode: 'login', next: '/courses/abc', claims: { sub: 'g-onb' } });
  assert.equal(r.location, '/courses/abc');
}));

test('login: suspended, rejected and pending accounts are refused without a session', route(async (x) => {
  const cases = [['suspended', '/login?google=inactive'], ['rejected', '/login?google=rejected'], ['pending', '/login?google=pending'], ['deleted', '/login?google=inactive']];
  for (const [status, where] of cases) {
    const u = await linkFor(x, 'instructor', `g-${status}`);
    u.status = status;
    const { res, location } = await googleLogin(x, { mode: 'login', claims: { sub: `g-${status}` } });
    assert.equal(location, where, status);
    assert.equal(sessionSet(res), false, status);
    x.db.rows('authIdentities').splice(0);
  }
}));

test('login: an identity row whose user does not confirm it never signs anyone in', route(async (x) => {
  x.db.rows('authIdentities').push({ _id: 'google:g-forged', provider: 'google', subject: 'g-forged', userId: x.w.superadmin });
  const { res, location } = await googleLogin(x, { mode: 'login', claims: { sub: 'g-forged' } });
  assert.equal(location, '/login?google=identity_revoked');
  assert.equal(sessionSet(res), false);
}));

test('login: invalid state, cancellation, replay and a failed exchange end without a session', route(async (x) => {
  await linkFor(x, 'student', 'g-replay');
  // Wrong state.
  let r = await googleLogin(x, { mode: 'login', claims: { sub: 'g-replay' }, alterCallback: ({ query, cookie }) => ({ query: { ...query, state: 'forged-state' }, cookie }) });
  assert.equal(r.location, '/login?google=expired');
  assert.equal(sessionSet(r.res), false);
  // No state cookie (another browser, or a replayed URL after the cookie was cleared).
  r = await googleLogin(x, { mode: 'login', claims: { sub: 'g-replay' }, alterCallback: ({ query }) => ({ query, cookie: '' }) });
  assert.equal(r.location, '/login?google=expired');
  // Cancellation at Google: no token request at all.
  const calls = x.google.tokenCalls.length;
  r = await googleLogin(x, { mode: 'login', alterCallback: ({ query, cookie }) => ({ query: { state: query.state, error: 'access_denied' }, cookie }) });
  assert.equal(r.location, '/login?google=cancelled');
  assert.equal(x.google.tokenCalls.length, calls);
  // A replayed authorization response: the code is single-use at Google.
  const first = await googleLogin(x, { mode: 'login', claims: { sub: 'g-replay' } });
  assert.equal(sessionSet(first.res), true);
  const replay = await call(x.r.callback, { headers: { cookie: first.cookie }, query: first.query, url: '/api/auth/google/callback' });
  assert.equal(replay.headers.location, '/login?google=failed');
  assert.equal(sessionSet(replay), false);
  // Token endpoint failure.
  x.google.failToken = true;
  r = await googleLogin(x, { mode: 'login', claims: { sub: 'g-replay' } });
  assert.equal(r.location, '/login?google=failed');
}));

test('session: Google login replaces any session this browser had (fixation) and logout still works', route(async (x) => {
  await linkFor(x, 'admin', 'g-fix');
  const old = seedSession(x.db.rows('sessions'), { userId: x.w.student, generation: 0, now: new Date() });
  assert.equal((await call(x.r.me, { headers: requestHeaders(old) })).statusCode, 200);
  const { res } = await googleLogin(x, { mode: 'login', claims: { sub: 'g-fix' }, alterCallback: ({ query, cookie }) => ({ query, cookie: `${cookie}; __Host-fo_session=${old}` }) });
  assert.equal(sessionSet(res), true);
  assert.equal((await call(x.r.me, { headers: requestHeaders(old) })).statusCode, 401, 'the previous session is revoked');
  const fresh = cookiesOf(res).find((c) => c.startsWith('__Host-fo_session=')).split(';')[0].split('=')[1];
  assert.notEqual(fresh, old);
  const logout = loadModule('pages/api/auth/logout.ts', { 'lib/mongodb': { getDb: async () => x.db }, 'lib/socket-server': { getSocketServer: () => null } }).default;
  await call(logout, { method: 'POST', headers: requestHeaders(fresh) });
  assert.equal((await call(x.r.me, { headers: requestHeaders(fresh) })).statusCode, 401);
}));

test('secrets: no client secret, Google token or subject reaches the browser or the logs', route(async (x) => {
  const logs = [];
  const saved = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(' '));
  let r;
  try {
    r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-secret-sub', email: 'secret@gmail.test' } });
  } finally {
    [console.log, console.warn, console.error] = saved;
  }
  const visible = JSON.stringify([r.started.body, r.res.headers, logs]);
  for (const secret of [CLIENT_SECRET, 'ya29.secret-access-token', 'g-secret-sub', 'secret@gmail.test', 'eyJ']) assert.equal(visible.includes(secret), false, secret);
  assert.ok(logs.some((l) => /"event":"google_oauth","outcome":"created"/.test(l)));
}));

// =============================================================================================
// Linking and unlinking
// =============================================================================================

test('link: a signed-in user connects Google; nothing else about the account changes; then Google login works', route(async (x) => {
  const token = seedSession(x.db.rows('sessions'), { userId: x.w.instructor, generation: 0, now: new Date() });
  const before = { ...x.db.rows('users').find((u) => String(u._id) === x.w.instructor) };
  const { location } = await googleLogin(x, { mode: 'link', sessionToken: token, claims: { sub: 'g-link-1', email: 'any-other-address@gmail.test' } });
  assert.equal(location, '/profile?section=security&google=linked');
  const after = x.db.rows('users').find((u) => String(u._id) === x.w.instructor);
  for (const k of ['role', 'status', 'password', 'email', 'name']) assert.equal(after[k], before[k], k);
  assert.equal(after.authProviders.google.subject, 'g-link-1');
  const status = await call(x.r.link, { headers: requestHeaders(token) });
  assert.deepEqual(status.body, { linked: true, email: 'any-other-address@gmail.test', hasPassword: true });
  const login = await googleLogin(x, { mode: 'login', claims: { sub: 'g-link-1' } });
  assert.equal(sessionSet(login.res), true);
}));

test('link: an identity owned by another user, a second Google account, a changed session and no session are refused', route(async (x) => {
  await linkFor(x, 'admin', 'g-owned');
  const token = seedSession(x.db.rows('sessions'), { userId: x.w.student, generation: 0, now: new Date() });
  let r = await googleLogin(x, { mode: 'link', sessionToken: token, claims: { sub: 'g-owned' } });
  assert.equal(r.location, '/profile?section=security&google=in_use');
  assert.equal(x.db.rows('users').find((u) => String(u._id) === x.w.student).authProviders, undefined);
  await linkFor(x, 'student', 'g-first');
  r = await googleLogin(x, { mode: 'link', sessionToken: token, claims: { sub: 'g-second' } });
  assert.equal(r.location, '/profile?section=security&google=already_linked');
  assert.equal(x.db.rows('authIdentities').some((i) => i._id === 'google:g-second'), false);
  // The flow started as the student but the browser's session is now the superadmin's.
  const other = seedSession(x.db.rows('sessions'), { userId: x.w.superadmin, generation: 0, now: new Date() });
  r = await googleLogin(x, { mode: 'link', sessionToken: token, claims: { sub: 'g-third' }, alterCallback: ({ query, sealed }) => ({ query, cookie: `${G.STATE_COOKIE}=${sealed}; __Host-fo_session=${other}` }) });
  assert.equal(r.location, '/profile?section=security&google=link_session_changed');
  // Without a session, link cannot even start.
  const started = await call(x.r.start, { method: 'POST', headers: requestHeaders(), body: { mode: 'link' } });
  assert.equal(started.statusCode, 401);
}));

test('unlink: allowed with a password, refused for a Google-only account, staff-or-not alike; own account only', route(async (x) => {
  await linkFor(x, 'instructor', 'g-un');
  const token = seedSession(x.db.rows('sessions'), { userId: x.w.instructor, generation: 0, now: new Date() });
  const res = await call(x.r.link, { method: 'DELETE', headers: requestHeaders(token) });
  assert.equal(res.statusCode, 200);
  assert.equal(x.db.rows('users').find((u) => String(u._id) === x.w.instructor).authProviders.google, undefined);
  assert.equal(x.db.rows('authIdentities').length, 0);
  // Google-only account (created through Google, no password): refused, stays linked.
  await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-only', email: 'only@gmail.test' } });
  const only = userBy(x, { email: 'only@gmail.test' });
  const t2 = seedSession(x.db.rows('sessions'), { userId: String(only._id), generation: 0, now: new Date() });
  const refused = await call(x.r.link, { method: 'DELETE', headers: requestHeaders(t2) });
  assert.equal(refused.statusCode, 409);
  assert.equal(userBy(x, { email: 'only@gmail.test' }).authProviders.google.subject, 'g-only');
  assert.equal((await call(x.r.link, { method: 'DELETE', headers: requestHeaders() })).statusCode, 401);
}));

test('database: authIdentities is in the app role; identities are keyed by provider and subject', () => {
  assert.ok(role.READ_WRITE_COLLECTIONS.includes('authIdentities'));
  assert.equal(G.identityId('123'), 'google:123');
});

// =============================================================================================
// Frontend
// =============================================================================================

test('frontend: Google button on sign-in and sign-up, branded, guarded against repeat clicks; outcomes mapped', () => {
  const button = read('components/auth/GoogleButton.tsx');
  assert.match(button, /Continue with Google/);
  assert.match(button, /#747775/);
  assert.match(button, /#1F1F1F/);
  assert.match(button, /if \(busy \|\| disabled\) return;/);
  assert.match(button, /disabled=\{busy \|\| disabled\}/);
  assert.match(button, /url\.startsWith\('https:\/\/accounts\.google\.com\/'\)/);
  assert.equal(/GOOGLE_CLIENT_SECRET|NEXT_PUBLIC_GOOGLE/.test(button + read('pages/login.tsx') + read('pages/signup.tsx')), false);
  assert.match(read('pages/login.tsx'), /<GoogleButton mode="login" next=\{nextPath\}/);
  // Sign-up: Google cannot start until an account type is chosen.
  assert.match(read('pages/signup.tsx'), /<GoogleButton mode="signup" role=\{role \|\| undefined\}[^>]*disabled=\{!role\}/);
  assert.match(read('pages/profile.tsx'), /<ConnectedGoogle \/>/);
  const { googleOutcome } = require('./helpers/ts-loader').loadModule('lib/google-outcome.ts');
  assert.equal(googleOutcome('cancelled').tone, 'info');
  assert.equal(googleOutcome('in_use').tone, 'error');
  assert.equal(googleOutcome('<script>'), null);
  assert.equal(googleOutcome(['linked']).tone, 'success');
});

test('frontend: the button renders the label and Google mark with no secrets', () => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const ts = require('typescript');
  const src = ts.transpileModule(read('components/auth/GoogleButton.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const stubs = { '@/lib/api-client': { apiClient: { get: async () => ({ enabled: true }), post: async () => ({}) } }, '@/lib/referral-capture': { pendingReferralCode: () => null } };
  new Function('exports', 'require', 'module', src)(mod.exports, (id) => (id in stubs ? stubs[id] : require(id)), mod);
  const html = renderToStaticMarkup(React.createElement(mod.exports.default, { mode: 'signup', label: 'Sign up with Google' }));
  assert.match(html, /data-testid="google-signup"/);
  assert.match(html, /Sign up with Google/);
  assert.match(html, /#4285F4/);
  assert.match(html, /min-h-\[44px\] w-full/, 'full width, 44px touch target on phones');
});

// =============================================================================================
// Mandatory role selection (sign-up)
// =============================================================================================

test('role: Google sign-up cannot start without a chosen role; invalid or privileged roles are refused; nothing is created', route(async (x) => {
  for (const [roleName, code] of [[undefined, 'role_required'], ['', 'role_required'], [null, 'role_required'], ['admin', 'invalid_role'], ['superadmin', 'invalid_role'], ['Student', 'invalid_role'], [' student', 'invalid_role'], [['student'], 'invalid_role'], [{ role: 'student' }, 'invalid_role']]) {
    const res = await call(x.r.start, { method: 'POST', headers: requestHeaders(), body: { mode: 'signup', ...(roleName !== undefined ? { role: roleName } : {}) } });
    assert.equal(res.statusCode, 400, JSON.stringify(roleName));
    assert.equal(res.body.code, code, JSON.stringify(roleName));
    assert.equal(sealedFrom(res), '', 'no state cookie: the flow never starts');
  }
  assert.equal(x.google.tokenCalls.length, 0);
  assert.equal(x.db.rows('users').length, 4);
  assert.equal(x.db.rows('authIdentities').length, 0);
  // Sign-in (not sign-up) needs no role.
  assert.equal((await call(x.r.start, { method: 'POST', headers: requestHeaders(), body: { mode: 'login' } })).statusCode, 200);
}));

test('role: the chosen role is sealed in the encrypted state and used as chosen (Student; Instructor pending)', route(async (x) => {
  const s = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-role-s', email: 'role-s@gmail.test' } });
  assert.equal(new URL(s.started.body.url).searchParams.get('role'), null, 'the role is not in the Google URL');
  assert.equal(G.unseal(sealedFrom(s.started), CLIENT_SECRET).r, 'student');
  assert.deepEqual([userBy(x, { email: 'role-s@gmail.test' }).role, userBy(x, { email: 'role-s@gmail.test' }).status], ['student', 'approved']);
  const i = await googleLogin(x, { mode: 'signup', roleName: 'instructor', claims: { sub: 'g-role-i', email: 'role-i@gmail.test' } });
  assert.equal(i.location, '/signup?google=pending_approval');
  assert.deepEqual([userBy(x, { email: 'role-i@gmail.test' }).role, userBy(x, { email: 'role-i@gmail.test' }).status], ['instructor', 'pending']);
  assert.equal(sessionSet(i.res), false, 'no approval bypass: no session');
}));

test('role: tampered or forged state cannot change the role; a state without a role creates nothing', route(async (x) => {
  // Tampered ciphertext: refused (AES-GCM authenticates the whole state).
  let r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-t1', email: 't1@gmail.test' }, alterCallback: ({ query, sealed }) => ({ query, cookie: `${G.STATE_COOKIE}=${sealed.slice(0, 30)}${sealed[30] === 'A' ? 'B' : 'A'}${sealed.slice(31)}` }) });
  assert.match(r.location, /google=expired$/);
  // A state forged with another key, claiming "admin": refused.
  r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-t2', email: 't2@gmail.test' }, alterCallback: ({ query, sealed }) => {
    const flow = G.unseal(sealed, CLIENT_SECRET);
    return { query, cookie: `${G.STATE_COOKIE}=${G.seal({ ...flow, r: 'admin' }, 'GOCSPX-attacker-key-000000000000')}` };
  } });
  assert.match(r.location, /google=expired$/);
  // A validly sealed state with no role (for example an older flow): refused, nothing created.
  r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-t3', email: 't3@gmail.test' }, alterCallback: ({ query, sealed }) => {
    const flow = G.unseal(sealed, CLIENT_SECRET);
    return { query, cookie: `${G.STATE_COOKIE}=${G.seal({ ...flow, r: null }, CLIENT_SECRET)}` };
  } });
  assert.equal(r.location, '/signup?google=role_required');
  assert.equal(sessionSet(r.res), false);
  for (const email of ['t1@gmail.test', 't2@gmail.test', 't3@gmail.test']) assert.equal(userBy(x, { email }), undefined, email);
  assert.equal(x.db.rows('authIdentities').length, 0);
  assert.deepEqual(await G.resolveGoogleAccount(x.db, { flow: { mode: 'signup', role: 'admin' }, claims: { sub: 'g-t4', email: 't4@gmail.test', emailVerified: true, name: 'T', givenName: null } }), { action: 'refused', code: 'role_required' });
}));

test('role: an existing linked account keeps its role whatever role is chosen at sign-up; email matches still need linking', route(async (x) => {
  await linkFor(x, 'instructor', 'g-keep');
  const r = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-keep' } });
  assert.equal(sessionSet(r.res), true);
  const u = x.db.rows('users').find((row) => String(row._id) === x.w.instructor);
  assert.deepEqual([u.role, u.status], ['instructor', 'approved']);
  const token = cookiesOf(r.res).find((c) => c.startsWith('__Host-fo_session=')).split(';')[0].split('=')[1];
  assert.equal((await call(x.r.me, { headers: requestHeaders(token) })).body.role, 'instructor');
  // Existing password account with the same email: never created or changed, linking required.
  const before = JSON.stringify(userBy(x, { email: 'admin@example.test' }));
  const l = await googleLogin(x, { mode: 'signup', roleName: 'student', claims: { sub: 'g-new-x', email: 'admin@example.test' } });
  assert.equal(l.location, '/login?google=link_required');
  assert.equal(JSON.stringify(userBy(x, { email: 'admin@example.test' })), before);
}));

test('role: email/password sign-up needs the same explicit role; admin roles never; instructors stay pending', () => withEnv(ROUTE_ENV, async () => {
  const x = world();
  const signup = loadModule('pages/api/auth/signup.ts', { 'lib/mongodb': { getDb: async () => x.db }, 'lib/socket-server': { getSocketServer: () => null }, 'lib/email': { sendEmailVerificationEmail: async () => ({ ok: true }), sendExistingAccountNotice: async () => ({ ok: true }) } }).default;
  const body = (email, extra) => ({ name: 'New Person', email, password: 'Correct-horse-1', ...extra });
  for (const extra of [{}, { role: '' }, { role: null }]) {
    const res = await call(signup, { method: 'POST', headers: requestHeaders(), body: body('none@example.test', extra) });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'role_required');
  }
  for (const role of ['admin', 'superadmin', 'Student', ['student']]) {
    assert.equal((await call(signup, { method: 'POST', headers: requestHeaders(), body: body('bad@example.test', { role }) })).statusCode, 400, JSON.stringify(role));
  }
  assert.equal(x.db.rows('users').length, 4, 'nothing created');
  assert.equal((await call(signup, { method: 'POST', headers: requestHeaders(), body: body('s@example.test', { role: 'student' }) })).statusCode, 201);
  assert.equal((await call(signup, { method: 'POST', headers: requestHeaders(), body: body('i@example.test', { role: 'instructor' }) })).statusCode, 201);
  assert.deepEqual([userBy(x, { email: 's@example.test' }).role, userBy(x, { email: 's@example.test' }).status], ['student', 'approved']);
  assert.deepEqual([userBy(x, { email: 'i@example.test' }).role, userBy(x, { email: 'i@example.test' }).status], ['instructor', 'pending']);
  assert.equal(decideApprovalRequest({ actor: { role: 'admin', userId: x.w.admin }, userId: String(userBy(x, { email: 'i@example.test' })._id), action: 'approve' }).ok, false, 'only the Super Admin approves');
  const { decideSignupRole } = require('../lib/account-approval');
  assert.equal(decideSignupRole('instructor').ok, true);
  assert.equal(decideSignupRole(undefined).code, 'role_required');
  assert.equal(decideSignupRole('admin').code, 'invalid_role');
}));

test('role: the sign-up page starts with nothing chosen; both buttons wait for a choice; the cards are real radio inputs', () => {
  const page = read('pages/signup.tsx');
  assert.match(page, /useState<SignupRole \| ''>\(''\)/, 'no default role');
  assert.match(page, /disabled=\{loading \|\| !role \|\|/);
  assert.match(page, /disabled=\{!role\}/);
  assert.match(page, /if \(!role\) \{\s*setError\('Choose Student or Instructor first\.'\);/);
  assert.match(page, /router\.query\.role === 'instructor'\) setRole\('instructor'\)/, 'Apply to teach still preselects Instructor');
  assert.equal(page.includes('<select'), false, 'the old dropdown is gone');
  // `next` (optional): the course a visitor previewed, carried through email verification.
  assert.match(read('hooks/useAuth.tsx'), /signup = async \(email: string, password: string, name: string, role: string, next\?: string \| null\)/);
  const tsc = require('typescript');
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const src = tsc.transpileModule(read('components/auth/RoleChoice.tsx'), { compilerOptions: { module: tsc.ModuleKind.CommonJS, target: tsc.ScriptTarget.ES2020, jsx: tsc.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', src)(mod.exports, require, mod);
  const none = renderToStaticMarkup(React.createElement(mod.exports.default, { value: '', onChange: () => {} }));
  assert.equal((none.match(/type="radio"/g) || []).length, 2);
  assert.equal(/checked=""/.test(none), false, 'nothing preselected');
  assert.match(none, /I want to join as/);
  assert.match(none, /Only the Super Admin can change it later/);
  assert.match(none, /Student[\s\S]*Instructor/);
  assert.match(none, /Super Admin approval/);
  const chosen = renderToStaticMarkup(React.createElement(mod.exports.default, { value: 'instructor', onChange: () => {} }));
  assert.equal((chosen.match(/checked=""/g) || []).length, 1);
  assert.match(chosen, /border-primary-500[^"]*"[^>]*data-testid="role-instructor"/);
  assert.match(read('lib/google-outcome.ts'), /role_required: \{ tone: 'error'/);
});
