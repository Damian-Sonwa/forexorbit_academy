/**
 * Deep performance audit (docs/audits/FOREXORBIT_DEEP_PERFORMANCE_AUDIT_AND_OPTIMIZATION.md).
 *
 * The handlers are run against a database double where every operation takes a fixed time, and
 * the number of sequential "waves" of operations is counted: with the database ~150 ms away in
 * production, each wave is a full round trip, so the wave count is the latency that matters.
 * Source-level checks cover the page and configuration changes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ObjectId } = require('mongodb');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A database whose operations each take `delay` ms. Records when each operation starts; waves are
 * runs of starts closer together than `delay`. `data` maps collection name to rows.
 */
function timedDb(data = {}, delay = 25) {
  const starts = [];
  const op = async (label, value) => { starts.push({ t: Date.now(), label }); await sleep(delay); return value; };
  const cursor = (label, rows) => {
    const c = { sort: () => c, limit: (n) => { rows = rows.slice(0, n); return c; }, skip: () => c, project: () => c, batchSize: () => c, toArray: () => op(label, rows) };
    return c;
  };
  return {
    starts,
    waves() {
      let n = 0; let last = -Infinity;
      for (const s of starts) { if (s.t - last >= delay * 0.8) n += 1; last = Math.max(last, s.t); }
      return n;
    },
    collection(name) {
      const rows = data[name] || [];
      return {
        countDocuments: () => op(`${name}.count`, rows.length),
        distinct: () => op(`${name}.distinct`, []),
        find: () => cursor(`${name}.find`, rows),
        findOne: () => op(`${name}.findOne`, rows[0] || null),
        aggregate: () => cursor(`${name}.aggregate`, []),
        updateOne: () => op(`${name}.updateOne`, { matchedCount: 1 }),
      };
    },
  };
}

function response() {
  const res = { statusCode: 200, body: null, headers: {} };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.end = () => res;
  return res;
}

const passThroughAuth = { withAuth: (h) => h };

// ---------------------------------------------------------------------------------------------
// Backend: sequential database waves
// ---------------------------------------------------------------------------------------------

test('admin analytics: every independent figure is read at once (2 waves, was ~20)', async () => {
  const db = timedDb({ courses: [{ _id: new ObjectId(), title: 'A course with a long title' }] });
  const mod = loadModule('pages/api/admin/analytics.ts', { '@/lib/auth-middleware': passThroughAuth, '@/lib/mongodb': { getDb: async () => db } });
  const res = response();
  await mod.default({ method: 'GET', user: { userId: 'a', role: 'admin' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(db.waves(), 2, 'figures, then per-course completion');
  assert.equal(res.body.enrollmentTrends.length, 7);
  assert.deepEqual(Object.keys(res.body.usersByRole), ['student', 'instructor', 'admin']);
  assert.equal(res.body.courseCompletion[0].course, 'A course with a...');
  // Students and instructors are still refused.
  const refused = response();
  await mod.default({ method: 'GET', user: { userId: 's', role: 'student' } }, refused);
  assert.equal(refused.statusCode, 403);
});

test('instructor analytics: courses and tasks together, then the counts together (2 waves, was 5+), ids only', async () => {
  const course = { _id: new ObjectId() };
  const db = timedDb({ courses: [course], demoTasks: [{ _id: new ObjectId() }], progress: [{ userId: 'u1', progress: 50 }, { userId: 'u1', progress: 100 }, { userId: 'u2', progress: 10, active: false }] });
  const mod = loadModule('pages/api/instructor/analytics.ts', { '@/lib/auth-middleware': passThroughAuth, '@/lib/mongodb': { getDb: async () => db } });
  const res = response();
  await mod.default({ method: 'GET', user: { userId: new ObjectId().toHexString(), role: 'instructor' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(db.waves(), 2);
  assert.equal(res.body.totalStudents, 1, 'the withdrawn enrollment does not count');
  assert.equal(res.body.coursesInProgress, 1);
  const src = read('pages/api/instructor/analytics.ts');
  assert.match(src, /projection: \{ _id: 1 \}/);
  assert.match(src, /projection: \{ userId: 1, progress: 1, active: 1, withdrawnAt: 1 \}/);
});

test('notifications list: the account and rooms together, then the page and unread count together', () => {
  const src = read('pages/api/notifications/index.ts');
  const scope = src.slice(src.indexOf('async function viewerScope'), src.indexOf('function ownedFilter'));
  assert.match(scope, /await Promise\.all\(\[\s*db\.collection\('users'\)\.findOne/);
  assert.match(scope, /db\.collection\('communityRooms'\)/);
  const list = src.slice(src.indexOf('async function getNotifications'), src.indexOf('async function createNotification'));
  assert.match(list, /const \[notificationDocs, unreadCount\] = await Promise\.all\(\[/);
  assert.equal((list.match(/await collection/g) || []).length, 0, 'no sequential notification reads');
});

test('student dashboard: the name, certificates and practice trading no longer wait for the progress summary', () => {
  const route = read('pages/api/student/dashboard.ts');
  assert.doesNotMatch(route, /await db\.collection\('users'\)/);
  assert.match(route, /\.then\(\(user\) =>/);
  const lib = read('lib/student-analytics.js');
  const fn = lib.slice(lib.indexOf('async function studentDashboard'), lib.indexOf('const overview = overviewFrom(b.summary);', lib.indexOf('async function studentDashboard')));
  assert.ok(fn.indexOf('certificatesRead') < fn.indexOf('await Promise.all([base('), 'certificates start first');
  assert.ok(fn.indexOf('tradingRead') < fn.indexOf('await Promise.all([base('), 'trading starts first');
});

test('session: one combined read (aggregation with $lookup) and a fallback to the separate reads', () => {
  const src = read('lib/session-core.js');
  const fn = src.slice(src.indexOf('async function readSessionRecords'), src.indexOf('async function resolveSession'));
  assert.match(fn, /\$lookup: \{ from: 'users', localField: '__userOid', foreignField: '_id', as: '__user', pipeline: \[\{ \$project: USER_PROJECTION \}/);
  assert.match(fn, /\$lookup: \{ from: 'authIdentities'/);
  assert.match(fn, /onError: null/);
  assert.match(fn, /findOne\(\{ _id: id \}\)/, 'fallback path kept');
  // The access decision itself is unchanged.
  assert.match(src, /const decision = decideSession\(\{ session, user, now, credentialOk \}\);/);
});

test('session: with a database that has no $lookup, decisions still come from the separate reads', async () => {
  const S = require('../lib/session-core');
  const { paymentMemoryDb } = require('./helpers/payment-memory-db');
  const db = paymentMemoryDb();
  const id = new ObjectId();
  await db.collection('users').insertOne({ _id: id, email: 'm@example.test', name: 'M', role: 'student', status: 'approved', sessionGeneration: 0 });
  const { token } = await S.createSession(db, { userId: String(id), generation: 0 });
  const ok = await S.resolveSession(db, token, { rotate: false });
  assert.equal(ok.ok, true);
  assert.equal(ok.user.role, 'student');
  await db.collection('users').updateOne({ _id: id }, { $set: { status: 'suspended' } });
  assert.equal((await S.resolveSession(db, token, { rotate: false })).ok, false);
});

// ---------------------------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------------------------

test('sign-in: the answer carries the /auth/me profile, so the browser skips a round trip', () => {
  const { accountProfile } = loadModule('lib/account-profile.ts');
  const profile = accountProfile({ _id: new ObjectId(), email: 'a@example.test', name: 'A', role: 'student', status: 'approved', password: 'hash', profilePhotoData: 'x', onboardingCompleted: true });
  assert.equal(profile.password, undefined);
  assert.equal(profile.profilePhotoData, undefined);
  assert.equal(typeof profile.onboardingPending, 'boolean');
  assert.equal(profile.learningLevel, 'beginner');
  assert.equal(accountProfile({ _id: new ObjectId(), role: 'admin' }).learningLevel, 'advanced');
  assert.match(read('pages/api/auth/me.ts'), /res\.json\(accountProfile\(user\)\)/);
  assert.match(read('pages/api/auth/login.ts'), /\.\.\.accountProfile\(user\),/);
  const hook = read('hooks/useAuth.tsx');
  const login = hook.slice(hook.indexOf('const login = async'), hook.indexOf('const signup'));
  assert.match(login, /complete \? response\.user : \{ \.\.\.response\.user, \.\.\.\(await apiClient\.get<User>\('\/auth\/me'\)\) \}/);
});

test('sign-in: each role goes straight to its own dashboard (navigation only)', () => {
  const { roleHome } = loadModule('lib/login-redirect.ts');
  assert.equal(roleHome('student'), '/dashboard');
  assert.equal(roleHome('instructor'), '/instructor/dashboard');
  assert.equal(roleHome('admin'), '/admin');
  assert.equal(roleHome('superadmin'), '/admin');
  assert.equal(roleHome(undefined), '/dashboard');
  assert.match(read('pages/login.tsx'), /nextPath \?\? roleHome\(signedIn\.role\)/);
  assert.match(read('pages/api/auth/google/callback.ts'), /safe \?\? roleHome\(user\.role\)/);
});

// ---------------------------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------------------------

test('middleware: runs for the API and switched-off features only, so links need no /_next/data', () => {
  const src = read('middleware.ts');
  const matcher = JSON.parse(src.match(/matcher: (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.ok(matcher.includes('/api/:path*'));
  // Every page path of a disabled feature still reaches the middleware's redirect.
  const { isFeaturePathBlocked } = require('../lib/feature-access');
  const covered = (p) => matcher.some((m) => m === p || (m.endsWith('/:path*') && p.startsWith(m.slice(0, -7) + '/')));
  for (const p of ['/certificates', '/certificates/abc', '/community', '/community/x', '/consultations', '/consultations/book']) {
    if (isFeaturePathBlocked(p)) assert.ok(covered(p), `${p} is blocked, so the middleware must match it`);
  }
  assert.ok(!matcher.some((m) => m.includes('(?!')), 'no catch-all page matcher');
});

test('pages keep their no-store Cache-Control from next.config.js; assets and the API are excluded', () => {
  const config = require('../next.config.js');
  return config.headers().then((rules) => {
    const page = rules.filter((r) => r.headers.some((h) => h.key === 'Cache-Control' && h.value === 'private, no-cache, no-store, must-revalidate'));
    assert.deepEqual(page.map((r) => r.source), ['/', '/:path((?!_next/|api/)[^.]*)']);
    const re = /^\/(?!_next\/|api\/)[^.]*$/;
    for (const p of ['/dashboard', '/admin', '/instructor/dashboard', '/courses/abc']) assert.ok(re.test(p), p);
    for (const p of ['/_next/static/chunks/a.js', '/api/health', '/images/catalog/a.webp', '/manifest.json']) assert.ok(!re.test(p), p);
  });
});

test('instructor dashboard: the course list arriving no longer repeats four requests', () => {
  const src = read('pages/instructor/dashboard.tsx');
  assert.doesNotMatch(src, /\}, \[user, courses\]\);/);
  assert.match(src, /loadAnalytics\(\);\n\s*loadNews\(\);\n\s*loadUpcomingClasses\(\);\n\s*loadDemoSubmissions\(\);\n\s*\}\n\s*\}, \[user\?\.id, user\?\.role\]\);/);
});

test('admin page: tab data loads when the tab opens; consultation sessions (never shown) are not requested', () => {
  const src = read('pages/admin/index.tsx');
  assert.doesNotMatch(src, /\/consultations\/sessions/);
  const eager = src.slice(src.indexOf("// What the page needs at once"), src.indexOf('// Everything else belongs to one tab'));
  assert.doesNotMatch(eager, /loadAnalytics|loadUsers\(|loadInstructors|loadNews|loadUpcomingClasses|loadConsultationRequests/);
  assert.match(eager, /if \(user\.role === 'superadmin'\) loadPendingUsers\(\);/);
  assert.match(src, /if \(activeTab === 'analytics'\) first\('analytics', loadAnalytics\);/);
  assert.match(src, /if \(activeTab === 'users' \|\| showCourseForm \|\| reassigning\) first\('users', loadUsers\);/);
  assert.match(src, /usersLoaded \? 'No users found' : 'Loading users…'/);
});

test('student dashboard: tasks and reminders start with the dashboard, for the same account only', async () => {
  let calls = 0;
  const E = loadModule('lib/early-requests.ts', { '@/lib/api-client': { apiClient: { get: async (url) => { calls += 1; return { url }; } } } });
  global.window = {};
  try {
    E.startEarly('/reminders?upcoming=true', 'u1');
    E.startEarly('/reminders?upcoming=true', 'u1');
    assert.equal(calls, 1, 'one request per user and URL');
    assert.equal(E.takeEarly('/reminders?upcoming=true', 'u2'), null, 'another account never gets it');
    assert.deepEqual(await E.takeEarly('/reminders?upcoming=true', 'u1'), { url: '/reminders?upcoming=true' });
    assert.equal(E.takeEarly('/reminders?upcoming=true', 'u1'), null, 'used once');
    E.startEarly('/x', 'u1');
    E.clearEarly();
    assert.equal(E.takeEarly('/x', 'u1'), null);
    E.startEarly('/y', null);
    assert.equal(calls, 2, 'no request without a signed-in user');
  } finally {
    delete global.window;
  }
  const page = read('pages/dashboard.tsx');
  assert.match(page, /startEarly\('\/practical-tasks\?group=todo', user\?\.id\);/);
  assert.match(page, /<PracticalTasksCard earlyFor=\{user\.id\} \/>/);
  assert.match(page, /<RemindersPanel earlyFor=\{user\.id\} \/>/);
});

test('images: logo requested near its display size; course covers under 80 KB', () => {
  // The logo is inline SVG (December 2026): no image request at all, sharp at every size.
  const logo = read('components/BrandLogo.tsx');
  assert.doesNotMatch(logo, /next\/image|<Image|\.png/);
  assert.match(logo, /<svg viewBox="0 0 230 64"/);
  const dir = path.join(ROOT, 'public', 'images', 'catalog');
  for (const f of fs.readdirSync(dir)) assert.ok(fs.statSync(path.join(dir, f)).size < 80_000, `${f} under 80 KB`);
});
