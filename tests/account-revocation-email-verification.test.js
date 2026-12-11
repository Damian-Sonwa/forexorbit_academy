/**
 * Global account deletion and immediate session revocation (every sign-in method), Google
 * identity binding, and mandatory email verification for email/password sign-up.
 *
 * Synthetic accounts only, with the Resend mailer replaced by a recorder, so no email is sent.
 * Routes run against the in-memory database helper (tests/helpers/payment-memory-db.js), which
 * is not real MongoDB. The real-MongoDB counterpart is
 * tests/integration/account-revocation-mongo.test.js.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { ObjectId } = require('mongodb');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule, mockResponse } = require('./helpers/ts-loader');
const { requestHeaders, seedSession } = require('./helpers/session-cookie');
const S = require('../lib/session-core');
const G = require('../lib/google-oauth');
const V = require('../lib/email-verification');
const { decideApprovalRequest } = require('../lib/account-approval');

const ENV = { NODE_ENV: 'test', MONGODB_DB_NAME: 'forexorbit_revocation_test', MONGO_URI: 'mongodb://127.0.0.1:27017', APP_ORIGIN: undefined, PORT: undefined, SHARED_RATE_LIMIT: undefined, RESEND_API_KEY: undefined };
const PASSWORD = 'Correct-horse-battery-1';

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

function world({ racy = false } = {}) {
  const db = paymentMemoryDb({ racy });
  const w = {};
  const hash = bcrypt.hashSync(PASSWORD, 4);
  const add = (key, role, extra = {}) => {
    const id = new ObjectId();
    w[key] = id.toHexString();
    db.rows('users').push({ _id: id, email: `${key}@example.test`, name: key, role, status: 'approved', sessionGeneration: 0, password: hash, ...extra });
  };
  add('student', 'student');
  add('googler', 'student', { password: undefined, authProviders: { google: { subject: 'g-1', email: 'googler@gmail.test' } }, emailVerified: true });
  add('both', 'instructor', { authProviders: { google: { subject: 'g-2', email: 'both@gmail.test' } } });
  add('admin', 'admin');
  add('superadmin', 'superadmin');
  add('onboarding', 'student', { onboardingRequired: true });
  db.rows('authIdentities').push({ _id: 'google:g-1', provider: 'google', subject: 'g-1', userId: w.googler });
  db.rows('authIdentities').push({ _id: 'google:g-2', provider: 'google', subject: 'g-2', userId: w.both });
  const mail = [];
  const notices = [];
  const stubs = {
    'lib/mongodb': { getDb: async () => db },
    'lib/socket-server': { getSocketServer: () => null },
    'lib/email': { sendEmailVerificationEmail: async (m) => { mail.push(m); return { ok: true }; }, sendExistingAccountNotice: async (m) => { notices.push(m); return { ok: true }; }, sendPasswordResetEmail: async () => ({ ok: true }), sendPasswordChangedEmail: async () => ({ ok: true }), passwordResetEmailReady: () => ({ ok: true }) },
    bcryptjs: { ...bcrypt, hash: (v) => bcrypt.hash(v, 4) },
  };
  const load = (p) => loadModule(p, stubs).default;
  const r = {
    me: load('pages/api/auth/me.ts'),
    login: load('pages/api/auth/login.ts'),
    signup: load('pages/api/auth/signup.ts'),
    verify: load('pages/api/auth/verify-email/index.ts'),
    resend: load('pages/api/auth/verify-email/resend.ts'),
    adminUser: load('pages/api/admin/users/[id].ts'),
    dashboard: load('pages/api/student/dashboard.ts'),
    onboardingComplete: load('pages/api/student/onboarding/complete.ts'),
    link: load('pages/api/auth/google/link.ts'),
  };
  return { db, w, r, mail, notices };
}

async function call(handler, { method = 'GET', token, body, query = {} } = {}) {
  const res = mockResponse();
  res.end = function end() { return this; };
  await handler({ method, url: '/api/test', headers: requestHeaders(token), body, query, socket: { remoteAddress: '10.0.0.30' } }, res);
  return res;
}
const sessionOf = (res) => {
  const c = [].concat(res.headers['set-cookie'] || []).find((v) => v.startsWith('__Host-fo_session=') && !/Max-Age=0/.test(v));
  return c ? c.split(';')[0].split('=')[1] : null;
};
const passwordSession = (x, key) => seedSession(x.db.rows('sessions'), { userId: x.w[key], generation: 0, now: new Date() });
const googleSession = async (x, key, sub) => (await S.createSession(x.db, { userId: x.w[key], generation: 0, auth: { method: 'google', identityId: `google:${sub}` } })).token;
const route = (fn, opts) => () => withEnv(ENV, () => fn(world(opts)));
const user = (x, key) => x.db.rows('users').find((u) => String(u._id) === x.w[key]);
const deleteAs = (x, actorToken, key) => call(x.r.adminUser, { method: 'DELETE', token: actorToken, query: { id: x.w[key] } });

/** Every protected surface an old session might try, after the fact. */
async function protectedStatuses(x, token) {
  return [
    (await call(x.r.me, { token })).statusCode,
    (await call(x.r.dashboard, { token })).statusCode,
    (await call(x.r.onboardingComplete, { method: 'POST', token, body: {} })).statusCode,
    (await call(x.r.link, { token })).statusCode,
  ];
}

// =============================================================================================
// Global deletion (1-14, 17-19)
// =============================================================================================

test('1, 3, 6, 8, 9: deleting an email/password account in the Admin Dashboard ends every session at once', route(async (x) => {
  const sessions = [passwordSession(x, 'student'), passwordSession(x, 'student')];
  for (const t of sessions) assert.equal((await call(x.r.me, { token: t })).statusCode, 200);
  const sa = passwordSession(x, 'superadmin');
  const res = await deleteAs(x, sa, 'student');
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(user(x, 'student'), undefined);
  // Old cookies, a refresh (the same cookie again), dashboard data and other protected APIs: refused.
  for (const t of sessions) {
    for (const status of await protectedStatuses(x, t)) assert.equal(status, 401);
    assert.equal((await call(x.r.me, { token: t })).statusCode, 401, 'a browser refresh does not bring it back');
  }
  assert.ok(x.db.rows('sessions').filter((s) => s.userId === x.w.student).every((s) => s.revokedAt), 'every stored session is marked revoked');
  assert.equal((await call(x.r.me, { token: sa })).statusCode, 200, 'the Super Admin is unaffected');
}));

test('2, 11: deleting a Google account ends its sessions and removes its identity; the old identity cannot sign back in', route(async (x) => {
  const g = await googleSession(x, 'googler', 'g-1');
  assert.equal((await call(x.r.me, { token: g })).statusCode, 200);
  const res = await deleteAs(x, passwordSession(x, 'superadmin'), 'googler');
  assert.equal(res.statusCode, 200);
  for (const status of await protectedStatuses(x, g)) assert.equal(status, 401);
  assert.equal(x.db.rows('authIdentities').some((i) => i.userId === x.w.googler), false, 'identity mapping removed with the account');
  // The same Google login afterwards finds no account: it can never reach the deleted one.
  const flow = { mode: 'login', role: null, next: null, userId: null };
  const r = await G.resolveGoogleAccount(x.db, { flow, claims: { sub: 'g-1', email: 'googler@gmail.test', emailVerified: true, name: 'G', givenName: null } });
  assert.deepEqual(r, { action: 'refused', code: 'no_account' });
}));

test('12: a deleted email/password account cannot sign in again', route(async (x) => {
  await deleteAs(x, passwordSession(x, 'superadmin'), 'student');
  const res = await call(x.r.login, { method: 'POST', body: { email: 'student@example.test', password: PASSWORD } });
  assert.equal(res.statusCode, 401);
  assert.equal(sessionOf(res), null);
}));

test('4: a users document deleted directly (outside the app) leaves no usable session', route(async (x) => {
  const t = passwordSession(x, 'student');
  const g = await googleSession(x, 'googler', 'g-1');
  x.db.rows('users').splice(x.db.rows('users').findIndex((u) => String(u._id) === x.w.student), 1);
  x.db.rows('users').splice(x.db.rows('users').findIndex((u) => String(u._id) === x.w.googler), 1);
  for (const token of [t, g]) for (const status of await protectedStatuses(x, token)) assert.equal(status, 401);
  // The orphaned Google mapping is cleaned up on next use and never signs anyone in.
  const r = await G.resolveGoogleAccount(x.db, { flow: { mode: 'login' }, claims: { sub: 'g-1', email: 'googler@gmail.test', emailVerified: true, name: 'G', givenName: null } });
  assert.equal(r.action, 'refused');
  assert.equal(x.db.rows('authIdentities').some((i) => i._id === 'google:g-1'), false);
}));

test('5, 15: removing a Google identity (in the app or directly) ends the sessions it created, not password sessions or the account', route(async (x) => {
  // Direct removal of the authIdentities row: the original production issue.
  const g = await googleSession(x, 'googler', 'g-1');
  assert.equal((await call(x.r.me, { token: g })).statusCode, 200);
  x.db.rows('authIdentities').splice(x.db.rows('authIdentities').findIndex((i) => i._id === 'google:g-1'), 1);
  for (const status of await protectedStatuses(x, g)) assert.equal(status, 401);
  assert.ok(user(x, 'googler'), 'the account itself is not deleted');
  // Unlinking in the app (account with a password): Google sessions end, password sessions stay.
  const gs = await googleSession(x, 'both', 'g-2');
  const ps = passwordSession(x, 'both');
  const res = await call(x.r.link, { method: 'DELETE', token: ps });
  assert.equal(res.statusCode, 200);
  assert.equal((await call(x.r.me, { token: gs })).statusCode, 401, 'the Google-created session ended');
  assert.equal((await call(x.r.me, { token: ps })).statusCode, 200, 'the password session continues');
  assert.equal(user(x, 'both').role, 'instructor', 'the account and its role remain');
  // Unlinking outside the app (the user record no longer names the identity) also ends it.
  const g2 = await googleSession(x, 'googler', 'g-1');
  assert.equal((await call(x.r.me, { token: g2 })).statusCode, 401, 'no identity row: still refused');
}));

test('Google-only recovery: after its identity was removed, reset password, sign in, and reconnect (repair, no lock-out)', route(async (x) => {
  x.db.rows('authIdentities').splice(x.db.rows('authIdentities').findIndex((i) => i._id === 'google:g-1'), 1);
  const flow = { mode: 'login' };
  const claims = { sub: 'g-1', email: 'googler@example.test', emailVerified: true, name: 'G', givenName: null };
  assert.deepEqual(await G.resolveGoogleAccount(x.db, { flow, claims }), { action: 'refused', code: 'link_required' });
  // After a password reset the person is signed in with a password session, then links again.
  user(x, 'googler').password = bcrypt.hashSync(PASSWORD, 4);
  const linked = await G.resolveGoogleAccount(x.db, { flow: { mode: 'link', userId: x.w.googler }, claims, sessionUserId: x.w.googler });
  assert.equal(linked.action, 'linked');
  assert.equal(x.db.rows('authIdentities').find((i) => i._id === 'google:g-1').userId, x.w.googler);
  const g = await googleSession(x, 'googler', 'g-1');
  assert.equal((await call(x.r.me, { token: g })).statusCode, 200);
  // A live, different Google identity is never silently replaced.
  const other = await G.resolveGoogleAccount(x.db, { flow: { mode: 'link', userId: x.w.googler }, claims: { ...claims, sub: 'g-other' }, sessionUserId: x.w.googler });
  assert.deepEqual(other, { action: 'refused', code: 'already_linked' });
}));

test('10, 14: rotated session ids (the refresh mechanism) cannot revive a deleted or revoked account', route(async (x) => {
  const { token, session } = await S.createSession(x.db, { userId: x.w.student, generation: 0 });
  const rotated = await S.rotateSession(x.db, session);
  assert.ok(rotated);
  await deleteAs(x, passwordSession(x, 'superadmin'), 'student');
  for (const t of [token, rotated.token]) assert.equal((await call(x.r.me, { token: t })).statusCode, 401);
  // Restoring a revoked session row's flags in storage does not help: the account is gone.
  for (const s of x.db.rows('sessions').filter((r) => r.userId === x.w.student)) { s.revokedAt = null; s.revokeReason = null; }
  assert.equal((await call(x.r.me, { token: rotated.token })).statusCode, 401);
}));

test('7: an old session cannot complete onboarding after deletion', route(async (x) => {
  const t = passwordSession(x, 'onboarding');
  await deleteAs(x, passwordSession(x, 'superadmin'), 'onboarding');
  const res = await call(x.r.onboardingComplete, { method: 'POST', token: t, body: { experienceLevel: 'beginner' } });
  assert.equal(res.statusCode, 401);
}));

test('13: concurrent requests during deletion: nothing succeeds once the deletion has taken effect', route(async (x) => {
  const t = passwordSession(x, 'student');
  const sa = passwordSession(x, 'superadmin');
  const before = call(x.r.me, { token: t });
  const deleting = deleteAs(x, sa, 'student');
  const during = Array.from({ length: 6 }, () => call(x.r.me, { token: t }));
  const results = await Promise.all([before, deleting, ...during]);
  assert.equal(results[1].statusCode, 200);
  // Requests authorised before the delete committed may finish; every request after it is refused.
  const afterwards = await Promise.all(Array.from({ length: 6 }, () => call(x.r.me, { token: t })));
  assert.ok(afterwards.every((r) => r.statusCode === 401));
}, { racy: true }));

test('race: a Google callback that resolves an account just before it is deleted creates no usable session', route(async (x) => {
  const flow = { mode: 'login', role: null, next: null, userId: null };
  const r = await G.resolveGoogleAccount(x.db, { flow, claims: { sub: 'g-1', email: 'googler@gmail.test', emailVerified: true, name: 'G', givenName: null } });
  assert.equal(r.action, 'signed_in');
  await deleteAs(x, passwordSession(x, 'superadmin'), 'googler');
  // The callback then issues its session for the already-deleted account: it is refused on use.
  const late = await S.createSession(x.db, { userId: x.w.googler, generation: 0, auth: { method: 'google', identityId: 'google:g-1' } });
  assert.equal((await call(x.r.me, { token: late.token })).statusCode, 401);
}));

test('16: suspended accounts are refused on every protected route and cannot sign in', route(async (x) => {
  const t = passwordSession(x, 'student');
  user(x, 'student').status = 'suspended';
  // The first refusal (403 not active) also revokes the session, so later attempts get 401.
  const statuses = await protectedStatuses(x, t);
  assert.equal(statuses[0], 403);
  assert.ok(statuses.every((st) => st === 401 || st === 403));
  assert.equal((await call(x.r.login, { method: 'POST', body: { email: 'student@example.test', password: PASSWORD } })).statusCode, 403);
}));

test('17, 18: only the Super Admin can delete accounts; nobody deletes themselves or the Super Admin', route(async (x) => {
  for (const key of ['student', 'admin', 'both']) {
    const res = await deleteAs(x, passwordSession(x, key), 'googler');
    assert.equal(res.statusCode, 403, key);
  }
  assert.ok(user(x, 'googler'), 'nothing was deleted');
  const sa = passwordSession(x, 'superadmin');
  assert.equal((await call(x.r.adminUser, { method: 'DELETE', token: sa, query: { id: x.w.superadmin } })).statusCode, 400);
  assert.equal((await call(x.r.adminUser, { method: 'DELETE', token: passwordSession(x, 'student'), query: { id: x.w.student } })).statusCode, 403);
  // An ordinary user cannot unlink someone else's Google identity: the route only acts on its caller.
  await call(x.r.link, { method: 'DELETE', token: passwordSession(x, 'student') });
  assert.ok(x.db.rows('authIdentities').some((i) => i._id === 'google:g-2'));
}));

test('19: Super Admin-only approval is unchanged', () => {
  const id = new ObjectId().toHexString();
  assert.equal(decideApprovalRequest({ actor: { role: 'admin', userId: id }, userId: new ObjectId().toHexString(), action: 'approve' }).ok, false);
  assert.equal(decideApprovalRequest({ actor: { role: 'superadmin', userId: id }, userId: new ObjectId().toHexString(), action: 'approve' }).ok, true);
});

test('retention: deleting an account keeps business records and the audit entry', route(async (x) => {
  x.db.rows('coursePurchases').push({ _id: new ObjectId(), userId: x.w.student, courseId: 'c1', amount: '100.00' });
  x.db.rows('progress').push({ _id: new ObjectId(), userId: x.w.student, courseId: 'c1', progress: 40 });
  await deleteAs(x, passwordSession(x, 'superadmin'), 'student');
  assert.equal(x.db.rows('coursePurchases').length, 1);
  assert.equal(x.db.rows('progress').length, 1);
  assert.ok(x.db.rows('adminAuditLog').some((a) => a.action === 'account_deleted' && a.entityId === x.w.student));
}));

// =============================================================================================
// Email verification
// =============================================================================================

test('verification: sign-up creates an unverified account with no session; the email carries a single-use link; only its hash is stored', route(async (x) => {
  const res = await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'Ada@Example.test', password: PASSWORD, role: 'student' } });
  assert.equal(res.statusCode, 201);
  assert.deepEqual([res.body.signedIn, res.body.verificationRequired], [false, true]);
  assert.equal(sessionOf(res), null);
  const u = x.db.rows('users').find((r) => r.email === 'ada@example.test');
  assert.equal(u.emailVerified, false);
  assert.equal(x.mail.length, 1);
  const token = x.mail[0].token;
  assert.match(token, /^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(JSON.stringify(u).includes(token.split('.')[1]), false, 'the raw secret is not stored');
  assert.match(u.emailVerification.tokenHash, /^[a-f0-9]{64}$/);
  assert.ok(u.emailVerification.expiresAt.getTime() - Date.now() > 23 * 3600e3);
}));

test('verification: unverified accounts cannot sign in or use a session anywhere; verifying lets them in, to onboarding', route(async (x) => {
  await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  const login = await call(x.r.login, { method: 'POST', body: { email: 'ada@example.test', password: PASSWORD } });
  assert.equal(login.statusCode, 403);
  assert.equal(login.body.code, 'email_verification_required');
  assert.equal(sessionOf(login), null);
  // A session that somehow exists for an unverified account is refused by the session layer.
  const u = x.db.rows('users').find((r) => r.email === 'ada@example.test');
  const forged = seedSession(x.db.rows('sessions'), { userId: String(u._id), generation: 0, now: new Date() });
  const me = await call(x.r.me, { token: forged });
  assert.equal(me.statusCode, 403);
  assert.equal(me.body.code, 'email_verification_required');
  // Refused again (the session was revoked by the first refusal).
  assert.ok([401, 403].includes((await call(x.r.onboardingComplete, { method: 'POST', token: forged, body: {} })).statusCode));
  // Verify, then sign in: allowed, and the student is still held for onboarding.
  const v = await call(x.r.verify, { method: 'POST', body: { token: x.mail[0].token } });
  assert.deepEqual(v.body, { outcome: 'verified', pendingApproval: false });
  const ok = await call(x.r.login, { method: 'POST', body: { email: 'ada@example.test', password: PASSWORD } });
  assert.equal(ok.statusCode, 200);
  const profile = await call(x.r.me, { token: sessionOf(ok) });
  assert.equal(profile.body.onboardingPending, true);
}));

test('verification: links are single use, expire, and cannot be forged, tampered or replayed', route(async (x) => {
  await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  const token = x.mail[0].token;
  const [id, secret] = token.split('.');
  for (const bad of [`${id}.${'A'.repeat(43)}`, `${new ObjectId().toHexString()}.${secret}`, 'garbage', '', null, `${id}.${secret}x`]) {
    assert.equal((await call(x.r.verify, { method: 'POST', body: { token: bad } })).statusCode, 400);
  }
  const u = x.db.rows('users').find((r) => r.email === 'ada@example.test');
  u.emailVerification.expiresAt = new Date(Date.now() - 1000);
  assert.equal((await call(x.r.verify, { method: 'POST', body: { token } })).statusCode, 410);
  u.emailVerification.expiresAt = new Date(Date.now() + 3600e3);
  assert.equal((await call(x.r.verify, { method: 'POST', body: { token } })).body.outcome, 'verified');
  const replay = await call(x.r.verify, { method: 'POST', body: { token } });
  assert.equal(replay.body.outcome, 'already_verified', 'consumed: nothing changes the second time');
  assert.equal(u.emailVerification, undefined);
}));

test('verification: resend is generic, rate-limited, replaces the old link and never reveals accounts', route(async (x) => {
  await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  const answers = [];
  for (const email of ['ada@example.test', 'nobody@example.test', 'student@example.test']) answers.push((await call(x.r.resend, { method: 'POST', body: { email } })).body);
  assert.equal(new Set(answers.map((a) => JSON.stringify(a))).size, 1, 'same answer for unverified, unknown and verified addresses');
  assert.equal(x.mail.length, 1, 'cooling down: no second email within a minute');
  const u = x.db.rows('users').find((r) => r.email === 'ada@example.test');
  u.emailVerification.sentAt = new Date(Date.now() - 120e3);
  await call(x.r.resend, { method: 'POST', body: { email: 'ada@example.test' } });
  assert.equal(x.mail.length, 2);
  assert.equal((await call(x.r.verify, { method: 'POST', body: { token: x.mail[0].token } })).statusCode, 400, 'the old link was replaced');
  assert.equal((await call(x.r.verify, { method: 'POST', body: { token: x.mail[1].token } })).body.outcome, 'verified');
  // The per-address limit refuses floods.
  let refused = 0;
  for (let i = 0; i < 6; i += 1) if ((await call(x.r.resend, { method: 'POST', body: { email: 'flood@example.test' } })).statusCode === 429) refused += 1;
  assert.ok(refused >= 1);
}));

test('verification: approval stays separate; a verified instructor still waits for the Super Admin, who alone is told', route(async (x) => {
  await call(x.r.signup, { method: 'POST', body: { name: 'Teach', email: 'teach@example.test', password: PASSWORD, role: 'instructor' } });
  const v = await call(x.r.verify, { method: 'POST', body: { token: x.mail[0].token } });
  assert.equal(v.body.pendingApproval, true);
  const login = await call(x.r.login, { method: 'POST', body: { email: 'teach@example.test', password: PASSWORD } });
  assert.equal(login.statusCode, 403);
  assert.match(login.body.error, /pending approval/);
  const notes = x.db.rows('notifications').filter((n) => n.title === 'Account waiting for approval');
  assert.deepEqual([...new Set(notes.map((n) => n.userId))], [x.w.superadmin]);
}));

test('verification: existing accounts (no flag) and Google accounts are not locked out; a reset link verifies too', route(async (x) => {
  for (const key of ['student', 'admin', 'superadmin']) {
    assert.equal(user(x, key).emailVerified, undefined);
    assert.equal((await call(x.r.login, { method: 'POST', body: { email: `${key}@example.test`, password: PASSWORD } })).statusCode, 200, key);
  }
  assert.equal((await call(x.r.me, { token: await googleSession(x, 'googler', 'g-1') })).statusCode, 200);
  // Google sign-up records the address as verified by Google.
  const created = await G.resolveGoogleAccount(x.db, { flow: { mode: 'signup', role: 'student' }, claims: { sub: 'g-new', email: 'new@gmail.test', emailVerified: true, name: 'New', givenName: null } });
  assert.equal(created.user.emailVerified, true);
  assert.equal(created.user.emailVerifiedVia, 'google');
}));

test('source: the verification email uses Resend through the shared mailer, the canonical base URL and a fragment token', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const email = fs.readFileSync(path.join(__dirname, '..', 'lib/email.ts'), 'utf8');
  // The token stays in the fragment (never sent to a server); an optional course path may follow it.
  assert.match(email, /export function buildEmailVerificationUrl\(appBaseUrl: string, token: string, next\?: string \| null\): string \{/);
  assert.match(email, /return `\$\{appBaseUrl\}\/verify-email#token=\$\{encodeURIComponent\(token\)\}\$\{safe \? `&next=\$\{encodeURIComponent\(safe\)\}` : ''\}`;/);
  assert.match(email, /kind: 'email_verification'/);
  const { loadModule: lm } = require('./helpers/ts-loader');
  const T = lm('lib/email-templates.ts');
  const m = T.emailVerificationEmail({ name: '<b>Ada</b>', verifyUrl: 'https://forexorbit-academy.top/verify-email#token=x', resendUrl: 'https://forexorbit-academy.top/verify-email', expiresInHours: 24 });
  assert.match(m.subject, /Verify your email for ForexOrbit Academy/);
  assert.match(m.html, /expires in 24 hours/);
  assert.match(m.html, /Request a new verification email/);
  assert.equal(m.html.includes('<b>Ada</b>'), false, 'names are escaped');
  const routes = ['pages/api/auth/verify-email/index.ts', 'pages/api/auth/verify-email/resend.ts', 'pages/api/auth/signup.ts'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  assert.equal(/console\.(log|warn|error)\([^)]*token/i.test(routes), false, 'tokens are never logged');
});

test('enumeration: signing up with a registered address gets the same answer as a new one; the owner is emailed instead', route(async (x) => {
  const fresh = await call(x.r.signup, { method: 'POST', body: { name: 'Same Name', email: 'brand-new@example.test', password: PASSWORD, role: 'student' } });
  const taken = await call(x.r.signup, { method: 'POST', body: { name: 'Same Name', email: 'student@example.test', password: PASSWORD, role: 'student' } });
  assert.equal(taken.statusCode, fresh.statusCode);
  const shape = (b) => ({ ...b, user: { ...b.user, email: '<email>' } });
  assert.deepEqual(shape(taken.body), shape(fresh.body), 'identical apart from echoing the typed address');
  assert.equal(sessionOf(taken), null);
  assert.equal(x.db.rows('users').filter((u) => u.email === 'student@example.test').length, 1, 'no second account');
  assert.equal(user(x, 'student').password !== undefined && user(x, 'student').name, 'student', 'the existing account is unchanged');
  assert.deepEqual(x.notices.map((n) => n.to), ['student@example.test'], 'the owner is told someone tried to register');
  assert.match(x.notices[0].idempotencyKey, /^signup-existing\/[a-f0-9]{24}\/\d+$/);
}));

test('enumeration: an unverified owner gets a fresh verification link instead of a notice (cool-down respected)', route(async (x) => {
  await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  assert.equal(x.mail.length, 1);
  await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  assert.equal(x.mail.length, 1, 'within a minute: no second email');
  x.db.rows('users').find((u) => u.email === 'ada@example.test').emailVerification.sentAt = new Date(Date.now() - 120e3);
  const again = await call(x.r.signup, { method: 'POST', body: { name: 'Ada', email: 'ada@example.test', password: PASSWORD, role: 'student' } });
  assert.equal(again.statusCode, 201);
  assert.equal(x.mail.length, 2);
  assert.equal(x.notices.length, 0);
  assert.equal(x.db.rows('users').filter((u) => u.email === 'ada@example.test').length, 1);
  assert.equal((await call(x.r.verify, { method: 'POST', body: { token: x.mail[1].token } })).body.outcome, 'verified');
}));

test('enumeration: the password is hashed whether or not the address exists (no timing shortcut)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'pages/api/auth/signup.ts'), 'utf8');
  assert.ok(src.indexOf('await bcrypt.hash(password, 10)') < src.indexOf('if (existingUser) {'));
});
