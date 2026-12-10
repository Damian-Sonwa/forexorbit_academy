/**
 * Signup-to-onboarding audit (docs/audits/FOREXORBIT_SIGNUP_ONBOARDING_AUDIT.md).
 *
 * Product decision: onboarding is required for students who sign up from now on; accounts created
 * earlier are never held. Real route handlers run against an in-memory database that honours
 * projections (so a field missing from the session's user projection is caught). Nothing leaves
 * the process; no email is sent.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const realBcrypt = require('bcryptjs');
const { ObjectId } = require('mongodb');

const { loadModule, mockResponse } = require('./helpers/ts-loader');
const { requestHeaders, seedSession, sessionFromResponse } = require('./helpers/session-cookie');
const gate = require('../lib/onboarding-gate');
const { decideSession } = require('../lib/session-core');

const ROOT = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const ENV = { JWT_SECRET: 'test-only-onboarding-secret', SHARED_RATE_LIMIT: undefined, TRUSTED_PROXY_HOPS: undefined, RESEND_API_KEY: undefined, NODE_ENV: 'test' };

// ---------------------------------------------------------------------------
// In-memory database (projection-aware)
// ---------------------------------------------------------------------------

const tick = () => new Promise((resolve) => setImmediate(resolve));
const same = (a, b) => (a instanceof ObjectId || b instanceof ObjectId ? String(a) === String(b) : a === b);

function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    const value = doc[key];
    if (cond === null) return value === null || value === undefined;
    if (cond && typeof cond === 'object' && !(cond instanceof ObjectId) && !(cond instanceof Date)) {
      if ('$ne' in cond) return !same(value, cond.$ne);
      if ('$in' in cond) return cond.$in.some((v) => same(value, v));
      throw new Error(`unsupported filter on ${key}`);
    }
    return same(value, cond);
  });
}

function project(row, projection) {
  if (!projection) return { ...row };
  const entries = Object.entries(projection);
  if (entries.every(([, v]) => !v)) {
    const out = { ...row };
    for (const [k] of entries) delete out[k];
    return out;
  }
  const out = { _id: row._id };
  for (const [k, v] of entries) if (v && k in row) out[k] = row[k];
  return out;
}

function memoryDb() {
  const data = { users: [], sessions: [], rateLimits: [] };
  return {
    data,
    collection(name) {
      data[name] = data[name] || [];
      const rows = data[name];
      return {
        find(filter, options = {}) {
          let list = rows.filter((r) => matches(r, filter));
          const cursor = {
            sort() { return cursor; },
            limit(n) { list = list.slice(0, n); return cursor; },
            async toArray() { await tick(); return list.map((r) => project(r, options.projection)); },
          };
          return cursor;
        },
        async findOne(filter, options = {}) {
          await tick();
          const doc = rows.find((r) => matches(r, filter));
          return doc ? project(doc, options.projection) : null;
        },
        async insertOne(doc) {
          await tick();
          const r = { _id: doc._id || new ObjectId(), ...doc };
          rows.push(r);
          return { insertedId: r._id };
        },
        async insertMany(docs) { for (const d of docs) await this.insertOne(d); return { insertedCount: docs.length }; },
        async updateOne(filter, update) {
          await tick();
          const doc = rows.find((r) => matches(r, filter));
          if (!doc) return { matchedCount: 0, modifiedCount: 0 };
          Object.assign(doc, update.$set || {});
          for (const [k, n] of Object.entries(update.$inc || {})) doc[k] = (doc[k] || 0) + n;
          for (const k of Object.keys(update.$unset || {})) delete doc[k];
          return { matchedCount: 1, modifiedCount: 1 };
        },
        async updateMany(filter, update) {
          await tick();
          const docs = rows.filter((r) => matches(r, filter));
          for (const doc of docs) Object.assign(doc, update.$set || {});
          return { matchedCount: docs.length, modifiedCount: docs.length };
        },
        async findOneAndUpdate(filter, update) {
          await tick();
          let doc = rows.find((r) => r._id === filter._id);
          if (!doc) { doc = { _id: filter._id, count: 0, ...update.$setOnInsert }; rows.push(doc); }
          doc.count += (update.$inc && update.$inc.count) || 0;
          return { ...doc };
        },
        async deleteMany() { return { deletedCount: 0 }; },
        async countDocuments(filter = {}) { return rows.filter((r) => matches(r, filter)).length; },
      };
    },
  };
}

async function withEnv(env, fn) {
  const saved = {};
  for (const key of Object.keys(env)) {
    saved[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try { return await fn(); } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function loadRoute(route, db, extra = {}) {
  return loadModule(route, {
    'lib/mongodb': { getDb: async () => db },
    'lib/socket-server': { getSocketServer: () => null },
    bcryptjs: { ...realBcrypt, hash: (v) => realBcrypt.hash(v, 4) },
    ...extra,
  }).default;
}

async function call(handler, { method = 'POST', body, token, ip = '203.0.113.20', query = {} } = {}) {
  const res = mockResponse();
  await handler({ method, url: '/api/test', headers: requestHeaders(token, { 'x-forwarded-for': ip }), body, query, socket: { remoteAddress: '10.0.0.2' } }, res);
  res.session = sessionFromResponse(res);
  return res;
}

async function addUser(db, extra = {}) {
  const user = {
    _id: new ObjectId(),
    email: `person${db.data.users.length + 1}@example.com`,
    password: await realBcrypt.hash('current-pass-1', 4),
    name: 'Person',
    role: 'student',
    status: 'approved',
    sessionGeneration: 0,
    createdAt: new Date('2026-06-01T00:00:00Z'),
    ...extra,
  };
  db.data.users.push(user);
  return user;
}
const signIn = (db, user) => seedSession(db.data.sessions, { userId: user._id, generation: user.sessionGeneration || 0 });
const row = (db, id) => db.data.users.find((r) => same(r._id, id));

const answers = (extra = {}) => ({
  fullName: 'Ada Learner',
  dateOfBirth: '2000-01-01',
  gender: 'female',
  contactNumber: '+447700900123',
  tradingLevel: 'beginner',
  yearsOfExperience: '0',
  preferredTopics: ['forex basics'],
  notificationPreferences: { email: true, sms: false, push: true },
  ...extra,
});

/** A protected handler behind the real withAuth, recording whether it ran. */
function probe(db, roles, options) {
  const { withAuth } = loadModule('lib/auth-middleware.ts', {
    'lib/mongodb': { getDb: async () => db },
    'lib/socket-server': { getSocketServer: () => null },
  });
  const state = { ran: 0 };
  const handler = withAuth(async (req, res) => { state.ran += 1; res.status(200).json({ ok: true, user: req.user }); }, roles, options);
  return { handler, state };
}

const routes = (db) => ({
  signup: loadRoute('pages/api/auth/signup.ts', db),
  login: loadRoute('pages/api/auth/login.ts', db),
  me: loadRoute('pages/api/auth/me.ts', db),
  save: loadRoute('pages/api/student/onboarding.ts', db),
  complete: loadRoute('pages/api/student/onboarding/complete.ts', db),
  logoutAll: loadRoute('pages/api/auth/logout-all.ts', db),
});

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------

test('gate rule: only new student accounts that have not finished are held', () => {
  const p = gate.onboardingPending;
  assert.equal(p({ role: 'student', onboardingRequired: true }), true);
  assert.equal(p({ role: 'student', onboardingRequired: true, onboardingCompleted: false }), true);
  assert.equal(p({ role: 'student', onboardingRequired: true, onboardingCompleted: true }), false);
  // Existing accounts (no flag) are never held, finished or not.
  assert.equal(p({ role: 'student' }), false);
  assert.equal(p({ role: 'student', onboardingCompleted: false }), false);
  // Only a literal true counts; a string or truthy value written by mistake does not hold anyone.
  assert.equal(p({ role: 'student', onboardingRequired: 'true' }), false);
  for (const role of ['instructor', 'admin', 'superadmin']) assert.equal(p({ role, onboardingRequired: true }), false, role);
  assert.equal(p(null), false);

  assert.deepEqual(gate.decideOnboardingGate({ pending: false }), { ok: true });
  assert.deepEqual(gate.decideOnboardingGate({ pending: true, duringOnboarding: true }), { ok: true });
  const refused = gate.decideOnboardingGate({ pending: true });
  assert.deepEqual([refused.ok, refused.status, refused.code], [false, 403, 'onboarding_required']);
});

test('session decision carries the onboarding state; the user projection includes its fields', () => {
  const now = new Date();
  const session = { userId: String(new ObjectId()), generation: 0, createdAt: now, lastSeenAt: now, absoluteExpiresAt: new Date(now.getTime() + 3600e3), revokedAt: null, rotatedAt: null };
  const held = decideSession({ session, user: { role: 'student', status: 'approved', email: 'a@x.com', onboardingRequired: true }, now });
  assert.equal(held.ok, true);
  assert.equal(held.user.onboardingPending, true);
  const free = decideSession({ session, user: { role: 'student', status: 'approved', email: 'a@x.com' }, now });
  assert.equal(free.user.onboardingPending, false);
  assert.match(read('lib/session-core.js'), /USER_PROJECTION = Object\.freeze\(\{[^}]*onboardingRequired: 1[^}]*onboardingCompleted: 1/);
});

test('browser route rules: what a held student may open, and where they go next', () => {
  const r = loadModule('lib/onboarding-route.ts');
  assert.equal(r.mustFinishOnboarding({ role: 'student', onboardingRequired: true }), true);
  assert.equal(r.mustFinishOnboarding({ role: 'student', onboardingRequired: true, onboardingCompleted: true }), false);
  assert.equal(r.mustFinishOnboarding({ role: 'student' }), false);
  assert.equal(r.mustFinishOnboarding({ role: 'instructor', onboardingRequired: true }), false);
  assert.equal(r.mustFinishOnboarding(null), false);

  for (const open of ['/', '/onboarding', '/login', '/signup', '/forgot-password', '/reset-password', '/terms', '/privacy', '/help', '/legal/[slug]']) {
    assert.equal(r.openDuringOnboarding(open), true, open);
  }
  for (const closed of ['/dashboard', '/courses', '/courses/[id]', '/courses/[id]/lessons/[lessonId]', '/community', '/profile', '/student-dashboard', '/admin', '/instructor/dashboard', '/settings/communication', '/onboarding-x']) {
    assert.equal(r.openDuringOnboarding(closed), false, closed);
  }

  assert.equal(r.onboardingHref('/courses/abc?tab=1'), '/onboarding?next=%2Fcourses%2Fabc%3Ftab%3D1');
  assert.equal(r.onboardingHref('/dashboard'), '/onboarding');
  assert.equal(r.onboardingHref(undefined), '/onboarding');
  for (const unsafe of ['https://evil.example', '//evil.example', '/onboarding', '/onboarding?next=/x', '/login', '\\evil']) {
    assert.equal(r.afterOnboardingPath(unsafe), null, unsafe);
    assert.equal(r.onboardingHref(unsafe), '/onboarding', unsafe);
  }
  assert.equal(r.afterOnboardingPath('/courses/abc'), '/courses/abc');
});

// ---------------------------------------------------------------------------
// Signup, per role
// ---------------------------------------------------------------------------

test('signup: a new student verifies their email, then signs in, is required to onboard, and cannot set their own onboarding state', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const { signup, login, me } = routes(db);
    const res = await call(signup, { body: { email: 'new@example.com', password: 'a-good-password', name: 'New Student', role: 'student', onboardingRequired: false, onboardingCompleted: true, status: 'approved', emailVerified: true } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.signedIn, false);
    assert.equal(res.session, null, 'no session before the address is verified');

    const stored = db.data.users[0];
    assert.equal(stored.onboardingRequired, true, 'the server sets the flag, whatever the body says');
    assert.equal(stored.onboardingCompleted, undefined, 'not marked complete at signup');
    assert.equal(stored.emailVerified, false, 'the body cannot mark the address verified');

    const early = await call(login, { body: { email: 'new@example.com', password: 'a-good-password' } });
    assert.equal(early.statusCode, 403);
    assert.equal(early.body.code, 'email_verification_required');
    assert.equal(early.session, null);

    stored.emailVerified = true; // the emailed link was opened
    const signedIn = await call(login, { body: { email: 'new@example.com', password: 'a-good-password' } });
    assert.ok(signedIn.session, 'a session cookie was set after verification');
    const profile = await call(me, { method: 'GET', token: signedIn.session });
    assert.equal(profile.statusCode, 200);
    assert.deepEqual([profile.body.onboardingRequired, profile.body.onboardingCompleted, profile.body.onboardingPending], [true, false, true]);
  });
});

test('signup: an instructor waits for Super Admin approval with no session and no onboarding flag', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const { signup, login } = routes(db);
    const res = await call(signup, { body: { email: 'teach@example.com', password: 'a-good-password', name: 'New Teacher', role: 'instructor' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.signedIn, false);
    assert.equal(res.session, null, 'no session cookie');
    const stored = db.data.users[0];
    assert.deepEqual([stored.status, stored.onboardingRequired], ['pending', undefined]);

    stored.emailVerified = true; // verification never replaces approval
    const attempt = await call(login, { body: { email: 'teach@example.com', password: 'a-good-password' } });
    assert.equal(attempt.statusCode, 403);
    assert.match(attempt.body.error, /pending approval/);
    assert.equal(attempt.session, null);
  });
});

test('signup: admin and super admin cannot be requested; duplicates and invalid input create nothing', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const { signup } = routes(db);
    for (const role of ['admin', 'superadmin', 'Student', '']) {
      const res = await call(signup, { body: { email: `${role || 'x'}@example.com`, password: 'a-good-password', name: 'X', role } });
      assert.equal(res.statusCode, 400, role);
    }
    assert.equal((await call(signup, { body: { email: 'bad', password: 'a-good-password', name: 'X', role: 'student' } })).statusCode, 400);
    assert.equal((await call(signup, { body: { email: 'a@example.com', password: 'short', name: 'X' } })).statusCode, 400);
    assert.equal(db.data.users.length, 0);
    assert.equal((await call(signup, { body: { email: 'dup@example.com', password: 'a-good-password', name: 'X', role: 'student' } })).statusCode, 201);
    const again = await call(signup, { body: { email: 'dup@example.com', password: 'a-good-password', name: 'Y', role: 'student' }, ip: '203.0.113.21' });
    assert.equal(again.statusCode, 201, 'same answer as a new address: no enumeration');
    assert.equal(again.body.verificationRequired, true);
    assert.equal(db.data.users.length, 1);
  });
});

// ---------------------------------------------------------------------------
// Backend enforcement
// ---------------------------------------------------------------------------

test('a held student is refused by every protected API, and allowed the routes onboarding needs', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const student = await addUser(db, { onboardingRequired: true });
    const token = signIn(db, student);

    // Any route behind withAuth, with or without a role list.
    for (const roles of [undefined, ['student'], ['student', 'instructor']]) {
      const { handler, state } = probe(db, roles);
      const res = await call(handler, { method: 'GET', token });
      assert.deepEqual([res.statusCode, res.body.code, state.ran], [403, 'onboarding_required', 0], String(roles));
    }

    // Real routes: the student dashboard API, notifications, a course enrollment and the practice desk.
    for (const route of ['pages/api/student/dashboard.ts', 'pages/api/notifications/index.ts', 'pages/api/courses/[id]/enroll.ts', 'pages/api/trading/account.ts']) {
      const res = await call(loadRoute(route, db), { method: 'GET', token, query: { id: String(new ObjectId()) } });
      assert.deepEqual([res.statusCode, res.body.code], [403, 'onboarding_required'], route);
    }

    // What the onboarding page needs still works.
    const { me, logoutAll } = routes(db);
    assert.equal((await call(me, { method: 'GET', token })).statusCode, 200);
    const { handler, state } = probe(db, ['student'], { duringOnboarding: true });
    assert.equal((await call(handler, { method: 'GET', token })).statusCode, 200);
    assert.equal(state.ran, 1);
    assert.match(read('pages/api/upload/profile.ts'), /withAuth\(handler, undefined, \{ duringOnboarding: true \}\)/);
    assert.equal((await call(logoutAll, { token })).statusCode, 200);
  });
});

test('forged completion is refused; completing the questions releases the gate', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const student = await addUser(db, { onboardingRequired: true });
    const token = signIn(db, student);
    const { save, complete, me } = routes(db);
    const { handler, state } = probe(db, ['student']);

    // Straight to the completion endpoint, nothing answered.
    const forged = await call(complete, { method: 'PUT', token });
    assert.deepEqual([forged.statusCode, forged.body.code], [409, 'onboarding_incomplete']);
    assert.equal(row(db, student._id).onboardingCompleted, undefined);

    // Answers edited in the database to something incomplete are not accepted either.
    row(db, student._id).studentDetails = { fullName: 'Ada', tradingLevel: 'beginner' };
    assert.equal((await call(complete, { method: 'PUT', token })).statusCode, 409);

    // Completion flags in the answers body are ignored.
    const saved = await call(save, { token, body: answers({ onboardingCompleted: true, onboardingRequired: false, role: 'admin' }) });
    assert.equal(saved.statusCode, 200);
    assert.deepEqual([row(db, student._id).onboardingCompleted, row(db, student._id).onboardingRequired, row(db, student._id).role], [undefined, true, 'student']);
    assert.equal((await call(handler, { method: 'GET', token })).statusCode, 403, 'saved answers alone do not complete onboarding');

    const done = await call(complete, { method: 'PUT', token });
    assert.equal(done.statusCode, 200);
    const firstAt = row(db, student._id).onboardingCompletedAt;
    assert.ok(firstAt instanceof Date);
    assert.equal((await call(handler, { method: 'GET', token })).statusCode, 200);
    assert.equal(state.ran, 1);
    assert.equal((await call(me, { method: 'GET', token })).body.onboardingPending, false);

    // Repeating completion is harmless and keeps the first completion time.
    assert.equal((await call(complete, { method: 'PUT', token })).statusCode, 200);
    assert.equal(row(db, student._id).onboardingCompletedAt, firstAt);
  });
});

test('signing out and in again, or a stale session, does not skip onboarding', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const { signup, login, me } = routes(db);
    await call(signup, { body: { email: 'again@example.com', password: 'a-good-password', name: 'Again', role: 'student' } });
    db.data.users[0].emailVerified = true; // the emailed link was opened
    const first = await call(login, { body: { email: 'again@example.com', password: 'a-good-password' } });
    const stale = first.session;
    const second = await call(login, { body: { email: 'again@example.com', password: 'a-good-password' } });
    assert.equal(second.statusCode, 200, 'sign-in is allowed; the account is approved');
    assert.equal((await call(me, { method: 'GET', token: second.session })).body.onboardingPending, true);
    const { handler } = probe(db, ['student']);
    for (const token of [stale, second.session]) {
      const res = await call(handler, { method: 'GET', token });
      assert.equal(res.statusCode, 403);
    }
  });
});

test('positive controls: existing and finished students, and approved staff, are not held', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const cases = [
      ['legacy student who never onboarded', { role: 'student' }],
      ['legacy student who finished', { role: 'student', onboardingCompleted: true }],
      ['new student who finished', { role: 'student', onboardingRequired: true, onboardingCompleted: true }],
      ['instructor', { role: 'instructor' }],
      ['admin', { role: 'admin' }],
      ['superadmin', { role: 'superadmin' }],
      ['staff with a stray flag', { role: 'instructor', onboardingRequired: true }],
    ];
    const { handler, state } = probe(db, undefined);
    for (const [label, extra] of cases) {
      const user = await addUser(db, extra);
      const res = await call(handler, { method: 'GET', token: signIn(db, user) });
      assert.equal(res.statusCode, 200, label);
    }
    assert.equal(state.ran, cases.length);
  });
});

test('approval rules are unchanged: pending, rejected and suspended accounts stay out', async () => {
  await withEnv(ENV, async () => {
    const db = memoryDb();
    const { handler, state } = probe(db, undefined, { duringOnboarding: true });
    for (const [role, status] of [['instructor', 'pending'], ['admin', 'pending'], ['instructor', 'rejected'], ['student', 'suspended']]) {
      const user = await addUser(db, { role, status, onboardingRequired: role === 'student' });
      const res = await call(handler, { method: 'GET', token: signIn(db, user) });
      assert.equal(res.statusCode === 401 || res.statusCode === 403, true, `${role} ${status}`);
      assert.notEqual(res.body.code, 'onboarding_required');
    }
    assert.equal(state.ran, 0, 'duringOnboarding never admits an inactive account');
    // Only the Super Admin decides approvals (lib/account-approval.js), untouched by this change.
    const { decideApprovalRequest } = require('../lib/account-approval');
    assert.equal(decideApprovalRequest({ actor: { role: 'admin', userId: 'a' }, userId: 'b'.repeat(24), action: 'approve' }).code, 'superadmin_required');
  });
});

test('sockets refuse a held student at the handshake; pages and signup follow the gate', () => {
  const server = read('server.js');
  assert.match(server, /decideOnboardingGate\(\{ pending: result\.user\.onboardingPending \}\)/);
  assert.match(read('hooks/useSocket.ts'), /mustFinishOnboarding\(user\)/);
  assert.match(read('pages/_app.tsx'), /<OnboardingGate>/);
  const signupPage = read('pages/signup.tsx');
  assert.doesNotMatch(signupPage, /router\.push\('\/dashboard'\)/, 'a pending instructor is not sent to the dashboard');
  assert.match(signupPage, /onboardingHref\(nextPath\)/);
  assert.doesNotMatch(read('hooks/useAuth.tsx'), /alert\(/);
  const onboardingPage = read('pages/onboarding.tsx');
  assert.match(onboardingPage, /canSkip/);
});
