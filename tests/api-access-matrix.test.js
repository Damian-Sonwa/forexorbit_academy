/**
 * Access matrix for every API route (pages/api/**), executed, not read.
 *
 * Each route is loaded the way Next runs it (tests/helpers/ts-loader.js) with a fake database that
 * records writes, and called with GET and POST:
 *   1. without a session: only the routes listed in PUBLIC_ROUTES (each with its reason) may answer
 *      anything but a refusal, and no route writes to the database for an anonymous caller;
 *   2. with a session of each role (the session lookup alone is replaced; origin, CSRF, account
 *      status, role and onboarding checks are the real ones in lib/auth-middleware.ts):
 *      students never succeed on admin or instructor routes, instructors never on admin routes,
 *      staff never on student-only routes, and admins never on the Super Admin-only routes.
 *
 * Routes are discovered from the file system, so a route added later is covered automatically and
 * must either refuse or be added to PUBLIC_ROUTES with a reason. No network or MongoDB is used.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'http://localhost:3000';

/** Routes that answer without a session, and why. Everything else must refuse anonymous callers. */
const PUBLIC_ROUTES = {
  'pages/api/ai/check-config.ts': 'reports only whether AI is configured (a boolean)',
  'pages/api/ai/health.ts': 'reports only whether AI is configured (a boolean)',
  'pages/api/auth/check-email-config.ts': 'retired: answers 410',
  'pages/api/auth/forgot-password.ts': 'password reset request (rate limited, same answer for unknown addresses)',
  'pages/api/auth/google/callback.ts': 'Google OAuth return (sealed state and nonce)',
  'pages/api/auth/google/config.ts': 'whether Google sign-in is available',
  'pages/api/auth/google/start.ts': 'starts Google sign-in',
  'pages/api/auth/login.ts': 'sign in (rate limited)',
  'pages/api/auth/logout.ts': 'sign out (clears the cookie; nothing to protect)',
  'pages/api/auth/reset-password.ts': 'password reset with a single-use token',
  'pages/api/auth/session/upgrade.ts': 'retired: answers 410',
  'pages/api/auth/signup.ts': 'registration (rate limited)',
  'pages/api/auth/update-phone.ts': 'retired: answers 410',
  'pages/api/auth/verify-email/index.ts': 'email verification with a single-use token',
  'pages/api/auth/verify-email/resend.ts': 'resend verification email (rate limited)',
  'pages/api/auth/verify-password-otp.ts': 'retired: answers 410',
  'pages/api/course-images/[file].ts': 'public course images',
  'pages/api/courses/index.ts': 'public course catalogue (GET); creating a course needs a session',
  'pages/api/courses/previews.ts': 'public course previews',
  'pages/api/courses/[id]/asset-file.ts': 'course files: answers 404 unless the caller may read the file',
  'pages/api/courses/[id]/preview.ts': 'public course preview',
  'pages/api/csp-report.ts': 'browser CSP violation reports',
  'pages/api/health.ts': 'health check for the host',
  'pages/api/edge-check.ts': 'Cloudflare check: says how the request arrived (edge, forwarded, socket); no address, no secret, no cookie',
  'pages/api/instructors/index.ts': 'public instructor list (GET)',
  'pages/api/instructors/[id].ts': 'public instructor profile',
  'pages/api/payments/paystack/init-lesson.ts': 'retired: answers 410',
  'pages/api/paystack/webhook.ts': 'Paystack webhook (HMAC-SHA512 signature, rate limited)',
  'pages/api/ping.ts': 'liveness check',
  'pages/api/profile-photos/[file].ts': 'public profile photos',
  'pages/api/seo/[file].ts': 'robots, sitemap and similar files',
  'pages/api/socket.ts': 'Socket.IO is served by server.js; this route answers 404',
  'pages/api/upload/check-config-public.ts': 'whether uploads are configured (a boolean)',
  'pages/api/webhooks/resend.ts': 'Resend webhook (Svix signature, rate limited)',
};

/** Admin routes that only a Super Admin may use: money, refunds, approvals and audit. */
const SUPERADMIN_ONLY = [
  'pages/api/admin/approvals.ts',
  'pages/api/admin/audit-log.ts',
  'pages/api/admin/course-access.ts',
  'pages/api/admin/payment-exceptions/index.ts',
  'pages/api/admin/payment-exceptions/[id].ts',
  'pages/api/admin/payments/reconcile.ts',
  'pages/api/admin/portal/audit.ts',
  'pages/api/admin/portal/payments.ts',
  'pages/api/admin/portal/refunds.ts',
  'pages/api/admin/purchases/index.ts',
  'pages/api/admin/purchases/[id]/index.ts',
  'pages/api/admin/purchases/[id]/verify.ts',
  'pages/api/admin/refunds/index.ts',
  'pages/api/admin/refunds/[id].ts',
];

/** Student-only areas that staff are refused, except routes made for staff inside them. */
const STAFF_ALLOWED_IN_STUDENT_AREAS = new Set(['pages/api/trading/reviews/instructor.ts']);

const REFUSED = new Set([401, 403, 404, 405, 410]);
const WRITES = new Set(['insertOne', 'insertMany', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'bulkWrite', 'createIndex', 'drop']);

function allRoutes() {
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.tsx?$/.test(e.name)) files.push(path.relative(ROOT, f).split(path.sep).join('/'));
    }
  })(path.join(ROOT, 'pages/api'));
  return files.sort();
}

/** A database that answers every read with nothing and records every write. */
function fakeDb() {
  const writes = [];
  const cursor = () => {
    const c = { toArray: async () => [], next: async () => null, hasNext: async () => false };
    for (const m of ['sort', 'limit', 'skip', 'project', 'batchSize', 'maxTimeMS', 'hint', 'collation']) c[m] = () => c;
    return c;
  };
  const collection = (name) => new Proxy({}, {
    get(_, m) {
      return () => {
        if (WRITES.has(String(m))) writes.push(`${name}.${String(m)}`);
        if (m === 'find' || m === 'aggregate' || m === 'listIndexes') return cursor();
        if (m === 'countDocuments' || m === 'estimatedDocumentCount') return Promise.resolve(0);
        return Promise.resolve(null);
      };
    },
  });
  const db = new Proxy({}, { get(_, k) { if (k === 'then') return undefined; return (name) => collection(String(name)); } });
  return { db, writes };
}

function response() {
  return {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; return this; },
    getHeader(k) { return this.headers[String(k).toLowerCase()]; },
    removeHeader() {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end(b) { if (b !== undefined) this.body = b; return this; },
    redirect(a) { this.statusCode = typeof a === 'number' ? a : 307; return this; },
    writeHead(c) { this.statusCode = c; return this; },
    write() { return true; }, on() {}, once() {},
  };
}

async function call(handler, file, method) {
  const req = Readable.from([Buffer.from('{}')]);
  Object.assign(req, {
    method,
    url: `/${file.replace(/^pages/, '').replace(/\.tsx?$/, '')}`,
    headers: { 'content-type': 'application/json', 'x-fo-csrf': '1', origin: ORIGIN, host: 'localhost:3000' },
    query: { id: '507f1f77bcf86cd799439011', file: 'x.png' },
    body: {}, cookies: {}, socket: { remoteAddress: '127.0.0.9' },
  });
  const res = response();
  const done = await Promise.race([
    Promise.resolve(handler(req, res)).then(() => true, () => true),
    new Promise((ok) => setTimeout(() => ok(false), 5000)),
  ]);
  return done ? res.statusCode : 'timeout';
}

const ENV = { NODE_ENV: 'test', APP_ORIGIN: ORIGIN, MONGO_URI: 'mongodb://127.0.0.1:1/never_connected_test', MONGODB_URI: undefined, PAYSTACK_SECRET_KEY: undefined, RESEND_WEBHOOK_SECRET: undefined, SHARED_RATE_LIMIT: undefined };
function withEnv(fn) {
  return async () => {
    const before = {};
    for (const [k, v] of Object.entries(ENV)) {
      before[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    const log = console.log; const warn = console.warn; const error = console.error;
    console.log = () => {}; console.warn = () => {}; console.error = () => {};
    try {
      return await fn();
    } finally {
      console.log = log; console.warn = warn; console.error = error;
      for (const [k, v] of Object.entries(before)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };
}

const ROUTES = allRoutes();
const ok = (status) => typeof status === 'number' && status >= 200 && status < 300;

test('every public route is real and has a reason; there are not too many', () => {
  for (const [file, reason] of Object.entries(PUBLIC_ROUTES)) {
    assert.ok(ROUTES.includes(file), `${file} is listed as public but does not exist`);
    assert.ok(reason.length > 10, `${file} needs a reason`);
  }
  for (const file of SUPERADMIN_ONLY) assert.ok(ROUTES.includes(file), `${file} does not exist`);
  assert.ok(ROUTES.length > 150, 'routes discovered');
  assert.ok(Object.keys(PUBLIC_ROUTES).length < ROUTES.length / 4);
});

test('anonymous callers: every non-public route refuses GET and POST, and nothing writes to the database', withEnv(async () => {
  const problems = [];
  for (const file of ROUTES) {
    const { db, writes } = fakeDb();
    const handler = loadModule(file, { 'lib/mongodb': { getDb: async () => db, getClient: async () => null } }).default;
    assert.equal(typeof handler, 'function', `${file} exports a handler`);
    for (const method of ['GET', 'POST']) {
      const status = await call(handler, file, method);
      if (!PUBLIC_ROUTES[file] && !REFUSED.has(status)) problems.push(`${method} ${file} answered ${status} without a session`);
    }
    // Public routes may record a failed attempt (rate limits, audit); protected ones must not touch data.
    if (!PUBLIC_ROUTES[file] && writes.length) problems.push(`${file} wrote ${writes.join(', ')} for an anonymous caller`);
  }
  assert.deepEqual(problems, []);
}));

const SCOPED = ROUTES.filter((f) => /^pages\/api\/(admin|instructor|student|trading)\//.test(f));
async function asRole(file, role) {
  const realSession = loadModule('lib/session-auth.ts', { 'lib/mongodb': { getDb: async () => null } });
  const session = {
    ...realSession,
    authenticateRequest: async () => ({ ok: true, user: { userId: '507f1f77bcf86cd799439011', email: `${role}@example.test`, role, status: 'approved' }, familyId: 'family-test' }),
  };
  const { db, writes } = fakeDb();
  const handler = loadModule(file, { 'lib/mongodb': { getDb: async () => db, getClient: async () => null }, 'lib/session-auth': session }).default;
  return { get: await call(handler, file, 'GET'), post: await call(handler, file, 'POST'), writes };
}

test('roles: students and instructors never succeed on admin routes, and write nothing there', withEnv(async () => {
  const problems = [];
  for (const file of SCOPED.filter((f) => f.startsWith('pages/api/admin/'))) {
    for (const role of ['student', 'instructor']) {
      const r = await asRole(file, role);
      if (ok(r.get) || ok(r.post)) problems.push(`${role} got ${r.get}/${r.post} on ${file}`);
      if (r.writes.length) problems.push(`${role} caused writes on ${file}: ${r.writes.join(', ')}`);
    }
  }
  assert.deepEqual(problems, []);
}));

test('roles: students never succeed on instructor routes', withEnv(async () => {
  const problems = [];
  for (const file of SCOPED.filter((f) => f.startsWith('pages/api/instructor/'))) {
    const r = await asRole(file, 'student');
    if (ok(r.get) || ok(r.post)) problems.push(`student got ${r.get}/${r.post} on ${file}`);
    if (r.writes.length) problems.push(`student caused writes on ${file}`);
  }
  assert.deepEqual(problems, []);
}));

test('roles: staff are refused on student-only dashboard, analytics and practice-trading routes', withEnv(async () => {
  const problems = [];
  for (const file of SCOPED.filter((f) => /^pages\/api\/(student|trading)\//.test(f) && !STAFF_ALLOWED_IN_STUDENT_AREAS.has(f))) {
    for (const role of ['instructor', 'admin', 'superadmin']) {
      const r = await asRole(file, role);
      if (ok(r.get) || ok(r.post)) problems.push(`${role} got ${r.get}/${r.post} on ${file}`);
    }
  }
  assert.deepEqual(problems, []);
}));

test('roles: an admin is refused (403) on every Super Admin-only route; a Super Admin is not', withEnv(async () => {
  const problems = [];
  for (const file of SUPERADMIN_ONLY) {
    const admin = await asRole(file, 'admin');
    if (admin.get !== 403 || admin.post !== 403) problems.push(`admin got ${admin.get}/${admin.post} on ${file}`);
    if (admin.writes.length) problems.push(`admin caused writes on ${file}`);
    const superadmin = await asRole(file, 'superadmin');
    if (superadmin.get === 403 && superadmin.post === 403) problems.push(`superadmin refused on ${file}`);
  }
  assert.deepEqual(problems, []);
}));
