/**
 * Signup-to-onboarding checks against the real application (node server.js), a real Socket.IO
 * client and headless Microsoft Edge (docs/audits/FOREXORBIT_SIGNUP_ONBOARDING_AUDIT.md).
 * Same safety rules as scripts/acceptance/run.js (guard.js): local or opted-in test server only,
 * a database ending in "_acceptance", synthetic accounts only (…@onboarding.acceptance.invalid),
 * no email sent (no RESEND_API_KEY). It uses its own database,
 * <ACCEPTANCE_DB_NAME without "_acceptance">_onboarding_acceptance, and clears only that database.
 *
 *   ACCEPTANCE_MONGODB_URI=mongodb://127.0.0.1:27017 ACCEPTANCE_DB_NAME=forexorbit_acceptance \
 *     node scripts/acceptance/onboarding-e2e.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const { checkAcceptanceConfig, checkDisposable, MARKER, MARKER_COLLECTION, shieldLocalEnv } = require('./guard');

const results = [];
function record(area, check, ok, detail = '') {
  results.push({ area, check, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${area}] ${check}${detail ? ` (${detail})` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function sessionOf(res) {
  let value = null;
  for (const cookie of res.headers.getSetCookie()) {
    const match = /^__Host-fo_session=([^;]*)/.exec(cookie);
    if (match) value = match[1] || null;
  }
  return value;
}
const password = () => `Acc-${crypto.randomBytes(12).toString('base64url')}-9a!`;
const answers = {
  fullName: 'Onboarding Student', dateOfBirth: '2000-01-01', gender: 'female', contactNumber: '+447700900123',
  tradingLevel: 'beginner', yearsOfExperience: '0', preferredTopics: ['forex basics'], notificationPreferences: { email: true, sms: false, push: true },
};

(async () => {
  const envFile = path.join(ROOT, '.env.acceptance');
  const fileEnv = fs.existsSync(envFile) ? require('dotenv').parse(fs.readFileSync(envFile)) : {};
  const merged = { ...process.env, ...fileEnv };
  const base = checkAcceptanceConfig(merged);
  if (!base.ok) { console.error(`Refused: ${base.reason}`); process.exit(2); }
  const dbName = `${base.dbName.replace(/_(acceptance|test)$/, '')}_onboarding_acceptance`;
  const config = checkAcceptanceConfig({ ...merged, ACCEPTANCE_DB_NAME: dbName });
  if (!config.ok) { console.error(`Refused: ${config.reason}`); process.exit(2); }
  console.log(`Database: ${dbName} (${config.hosts}). The URI is not printed.`);

  const { MongoClient } = require('mongodb');
  const bcrypt = require('bcryptjs');
  const client = new MongoClient(config.uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db(dbName);
  const disposable = await checkDisposable(db);
  if (!disposable.ok) { console.error(`Refused: ${disposable.reason}`); process.exit(2); }
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name !== MARKER_COLLECTION && !name.startsWith('system.')) await db.collection(name).deleteMany({});
  }
  await db.collection(MARKER_COLLECTION).updateOne({ _id: MARKER._id }, { $set: { kind: MARKER.kind, seededAt: new Date() } }, { upsert: true });

  // Accounts as they exist today, before this change: no onboardingRequired field.
  const seeded = {};
  for (const [key, role, extra] of [
    ['legacy', 'student', {}],
    ['legacydone', 'student', { onboardingCompleted: true, learningLevel: 'beginner' }],
    ['instructor', 'instructor', {}],
    ['superadmin', 'superadmin', {}],
  ]) {
    const pw = password();
    const email = `${key}@onboarding.acceptance.invalid`;
    await db.collection('users').insertOne({ name: `Seeded ${key}`, email, password: await bcrypt.hash(pw, 10), role, status: 'approved', createdAt: new Date('2026-06-01'), updatedAt: new Date(), ...extra });
    seeded[key] = { email, password: pw };
  }

  const port = 3330;
  const origin = `http://localhost:${port}`;
  const logFile = path.join(os.tmpdir(), `fo-onboarding-e2e-${Date.now()}.log`);
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP,
    APPDATA: process.env.APPDATA, LOCALAPPDATA: process.env.LOCALAPPDATA, USERPROFILE: process.env.USERPROFILE,
    NODE_ENV: 'development', PORT: String(port), MONGO_URI: config.uri, MONGODB_DB_NAME: dbName,
    JWT_SECRET: crypto.randomBytes(48).toString('hex'), NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_ADS_ENABLED: 'false',
  };
  const out = fs.openSync(logFile, 'w');
  const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: shieldLocalEnv(env), stdio: ['ignore', out, out] });
  const sockets = [];
  let browser = null;
  try {
    for (let i = 0; ; i += 1) {
      if (i > 240) throw new Error(`server did not start; see ${logFile}`);
      if (/Server is ready/.test(fs.readFileSync(logFile, 'utf8'))) {
        try { if ((await fetch(`${origin}/api/courses`)).status < 500) break; } catch { /* not yet */ }
      }
      await sleep(1000);
    }
    let ip = 10;
    const call = (method, url, { token, body } = {}) => fetch(`${origin}/api${url}`, {
      method,
      headers: { Origin: origin, 'X-FO-CSRF': '1', 'X-Forwarded-For': `198.51.100.${(ip += 1) % 250}`, ...(token ? { Cookie: `__Host-fo_session=${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = async (res) => { try { return await res.json(); } catch { return {}; } };
    const login = async (email, pw) => call('POST', '/auth/login', { body: { email, password: pw } });
    const me = async (token) => json(await call('GET', '/auth/me', { token }));
    const fakeId = '64b000000000000000000001';
    const PROTECTED = [['GET', '/student/dashboard'], ['GET', '/notifications'], ['POST', `/courses/${fakeId}/enroll`], ['GET', '/trading/account'], ['GET', '/progress'], ['GET', '/community/rooms']];
    const heldEverywhere = async (token) => {
      const codes = [];
      for (const [m, u] of PROTECTED) { const r = await call(m, u, { token }); codes.push(`${u} ${r.status} ${(await json(r)).code || ''}`.trim()); }
      return { ok: codes.every((c) => / 403 onboarding_required$/.test(c)), codes };
    };
    const { io } = require('socket.io-client');
    const connect = (token) => new Promise((resolve) => {
      const socket = io(origin, { path: '/api/socket', transports: ['websocket'], reconnection: false, timeout: 8000, extraHeaders: { Origin: origin, Cookie: `__Host-fo_session=${token}` } });
      sockets.push(socket);
      socket.on('connect', () => resolve({ ok: true }));
      socket.on('connect_error', (e) => resolve({ ok: false, error: e.message }));
    });

    // ---- Signup, per role
    const student = { email: 'new.student@onboarding.acceptance.invalid', password: password() };
    let r = await call('POST', '/auth/signup', { body: { ...student, name: 'New Student', role: 'student', onboardingCompleted: true, onboardingRequired: false } });
    let token = sessionOf(r);
    let body = await json(r);
    record('signup', 'new student: 201, signed in, onboarding required (body flags ignored)', r.status === 201 && token && body.user.onboardingRequired === true, `HTTP ${r.status}`);
    let stored = await db.collection('users').findOne({ email: student.email });
    record('signup', 'stored record: onboardingRequired true, not completed', stored.onboardingRequired === true && stored.onboardingCompleted !== true);
    let profile = await me(token);
    record('signup', '/auth/me reports onboardingPending', profile.onboardingPending === true && profile.onboardingCompleted === false);

    r = await call('POST', '/auth/signup', { body: { ...student, name: 'Again' } });
    record('signup', 'duplicate address refused', r.status === 400 || r.status === 409, `HTTP ${r.status}`);
    r = await call('POST', '/auth/signup', { body: { email: 'x@onboarding.acceptance.invalid', password: 'short', name: 'X' } });
    record('signup', 'invalid registration refused', r.status === 400, `HTTP ${r.status}`);
    for (const role of ['admin', 'superadmin']) {
      r = await call('POST', '/auth/signup', { body: { email: `${role}.signup@onboarding.acceptance.invalid`, password: password(), name: 'X', role } });
      record('signup', `${role} cannot be requested at signup`, r.status === 400, `HTTP ${r.status}`);
    }
    const teacher = { email: 'new.teacher@onboarding.acceptance.invalid', password: password() };
    r = await call('POST', '/auth/signup', { body: { ...teacher, name: 'New Teacher', role: 'instructor' } });
    body = await json(r);
    record('signup', 'new instructor: pending, no session', r.status === 201 && body.signedIn === false && !sessionOf(r));
    r = await login(teacher.email, teacher.password);
    record('signup', 'pending instructor cannot sign in', r.status === 403 && !sessionOf(r), `HTTP ${r.status}`);

    // ---- Bypass attempts while onboarding is incomplete
    let held = await heldEverywhere(token);
    record('bypass', 'every protected API refuses the new student (403 onboarding_required)', held.ok, held.codes.join('; '));
    r = await call('PUT', '/student/onboarding/complete', { token });
    record('bypass', 'forged completion request refused', r.status === 409 && (await json(r)).code === 'onboarding_incomplete', `HTTP ${r.status}`);
    let s = await connect(token);
    record('bypass', 'socket handshake refused', !s.ok && /Onboarding required/.test(s.error || ''), s.error);

    // Sign out and in again; the old session is also checked.
    const stale = token;
    await call('POST', '/auth/logout', { token });
    r = await login(student.email, student.password);
    token = sessionOf(r);
    record('bypass', 'signing in again is allowed but still held', r.status === 200 && (await me(token)).onboardingPending === true);
    held = await heldEverywhere(token);
    record('bypass', 'protected APIs still refuse after signing in again', held.ok, held.codes.join('; '));
    record('bypass', 'the signed-out session no longer works', (await call('GET', '/auth/me', { token: stale })).status === 401);

    // ---- Completing onboarding
    r = await call('POST', '/student/onboarding', { token, body: { ...answers, onboardingCompleted: true } });
    record('complete', 'answers saved', r.status === 200, `HTTP ${r.status}`);
    held = await heldEverywhere(token);
    record('complete', 'saved answers alone do not release the gate', held.ok);
    r = await call('PUT', '/student/onboarding/complete', { token });
    record('complete', 'completion accepted after the answers', r.status === 200, `HTTP ${r.status}`);
    r = await call('GET', '/student/dashboard', { token });
    record('complete', 'student dashboard API opens', r.status === 200, `HTTP ${r.status}`);
    s = await connect(token);
    record('complete', 'socket connects', s.ok, s.error);
    stored = await db.collection('users').findOne({ email: student.email });
    record('complete', 'stored: completed, level placed', stored.onboardingCompleted === true && stored.learningLevel === 'beginner');

    // ---- Positive controls: existing accounts are not held
    for (const key of ['legacy', 'legacydone']) {
      r = await login(seeded[key].email, seeded[key].password);
      const t = sessionOf(r);
      const dash = await call('GET', '/student/dashboard', { token: t });
      const p = await me(t);
      record('existing', `${key} student: not held (dashboard API ${dash.status})`, dash.status === 200 && p.onboardingPending === false && p.onboardingRequired === false);
    }
    r = await login(seeded.instructor.email, seeded.instructor.password);
    let t = sessionOf(r);
    r = await call('GET', '/instructor/overview', { token: t });
    record('existing', 'approved instructor reaches instructor APIs', r.status === 200, `HTTP ${r.status}`);
    r = await login(seeded.superadmin.email, seeded.superadmin.password);
    t = sessionOf(r);
    r = await call('GET', '/admin/approvals', { token: t });
    record('existing', 'Super Admin sees the pending instructor', r.status === 200 && JSON.stringify(await json(r)).includes(teacher.email), `HTTP ${r.status}`);

    // ---- Browser: the real pages
    const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
    if (!fs.existsSync(edge)) {
      record('browser', 'browser available', false, 'Microsoft Edge not found');
    } else {
      const WebSocket = require('ws');
      const debugPort = 9351;
      const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fo-onboarding-edge-'));
      browser = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profileDir}`, 'about:blank'], { stdio: 'ignore' });
      let pages = [];
      for (let i = 0; i < 60 && !pages.length; i += 1) {
        try { pages = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).filter((x) => x.type === 'page'); } catch { await sleep(500); }
      }
      const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
      await new Promise((resolve) => ws.once('open', resolve));
      let n = 0; const pending = new Map();
      ws.on('message', (m) => { const msg = JSON.parse(m); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } });
      const send = (method, params = {}) => new Promise((resolve) => { n += 1; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
      const evaluate = async (expression) => { const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return res && res.result ? res.result.value : undefined; };
      const waitFor = async (expression, ms = 30000) => { for (let i = 0; i < ms / 500; i += 1) { if (await evaluate(expression)) return true; await sleep(500); } return false; };
      // React attaches its keys to the element on hydration; before that a click is a native submit.
      const hydrated = (id) => waitFor(`(() => { const el = document.getElementById(${JSON.stringify(id)}); return !!el && Object.keys(el).some((k) => k.startsWith('__react')); })()`, 120000);
      const go = async (url) => { await send('Page.navigate', { url: `${origin}${url}` }); await sleep(1500); };
      const where = () => evaluate('location.pathname + location.search');
      const fill = (id, value) => evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
      await send('Page.enable');
      await send('Runtime.enable');

      // Sign up through the real form, coming from a course link.
      const ui = { email: 'ui.student@onboarding.acceptance.invalid', password: password() };
      await go('/signup?next=%2Fcourses');
      await hydrated('signup-email');
      await sleep(1500);
      await fill('signup-name', 'Ui Student'); await fill('signup-email', ui.email); await fill('signup-password', ui.password);
      await evaluate(`document.querySelector('form button[type=submit]').click()`);
      const reached = await waitFor(`location.pathname === '/onboarding'`, 60000);
      if (!reached) console.log('  signup page says: ' + await evaluate(`(document.querySelector('[role=alert]') || {}).textContent || ''`));
      record('browser', 'signup form leads to /onboarding, keeping the course link', reached && (await where()) === '/onboarding?next=%2Fcourses', await where());
      await waitFor(`!!document.querySelector('[data-testid=onboarding-intro]')`, 60000);
      const skip = await evaluate(`[...document.querySelectorAll('button')].some((b) => /skip for now/i.test(b.textContent))`);
      const note = await evaluate(`!!document.querySelector('[data-testid=onboarding-required-note]')`);
      record('browser', 'no "Skip for now"; the page says why setup is required', !skip && note, `skip ${skip}, note ${note}`);

      for (const target of ['/dashboard', '/courses', '/student-dashboard', '/community', '/profile']) {
        await go(target);
        const ok = await waitFor(`location.pathname === '/onboarding'`, 60000);
        record('browser', `direct URL ${target} returns to /onboarding`, ok, await where());
      }
      await send('Page.reload'); await sleep(2000);
      await waitFor(`location.pathname === '/onboarding'`, 30000);
      record('browser', 'reload keeps the student on onboarding', (await where()).startsWith('/onboarding'));
      await go('/terms');
      await sleep(3000);
      record('browser', 'public pages (terms) stay open', (await where()) === '/terms');

      // Browser storage cannot release the gate (nothing is read from it), and the API still refuses.
      await evaluate(`(() => { try { localStorage.setItem('user', JSON.stringify({ onboardingCompleted: true })); localStorage.setItem('onboardingCompleted', 'true'); } catch {} return true; })()`);
      await go('/dashboard');
      const stillHeld = await waitFor(`location.pathname === '/onboarding'`, 60000);
      const apiFromPage = await evaluate(`fetch('/api/student/dashboard').then((r) => r.status)`);
      record('browser', 'localStorage edits do not bypass; API refuses from the page', stillHeld && apiFromPage === 403, `api ${apiFromPage}`);

      // Finish through the real steps.
      await go('/onboarding?next=%2Fcourses');
      await waitFor(`[...document.querySelectorAll('button')].some((b) => /get started/i.test(b.textContent))`, 60000);
      await evaluate(`[...document.querySelectorAll('button')].find((b) => /get started/i.test(b.textContent)).click()`);
      await hydrated('ob-fullName');
      await fill('ob-fullName', 'Ui Student'); await fill('ob-dateOfBirth', '2000-01-01'); await fill('ob-contactNumber', '+447700900124');
      const clickContinue = () => evaluate(`document.querySelector('form button[type=submit]').click()`);
      await clickContinue();
      const step2 = await waitFor(`/Step 2 of/.test(document.body.innerText)`, 10000);
      const pickStep2 = await evaluate(`(() => { const pick = (id) => { const g = document.getElementById(id); const b = g && (g.querySelector('input[type=radio], button, [role=radio]')); if (b) { b.click(); return true; } return false; }; return pick('ob-tradingLevel') && pick('ob-yearsOfExperience'); })()`);
      await sleep(300);
      await clickContinue();
      const step3 = await waitFor(`/Step 3 of/.test(document.body.innerText)`, 10000);
      await evaluate(`(() => { const g = document.getElementById('ob-preferredTopics'); const b = g && g.querySelector('button, input[type=checkbox]'); if (b) b.click(); return !!b; })()`);
      await sleep(300);
      await clickContinue();
      const step4 = await waitFor(`/Step 4 of/.test(document.body.innerText)`, 10000);
      await clickContinue();
      const done = await waitFor(`!!document.querySelector('[data-testid=onboarding-done]')`, 30000);
      const cont = await evaluate(`[...document.querySelectorAll('a')].find((a) => /continue where you were/i.test(a.textContent))?.getAttribute('href') || null`);
      record('browser', 'the four real steps complete onboarding and offer the course link', step2 && pickStep2 && step3 && step4 && done && cont === '/courses', `steps ${step2}/${pickStep2}/${step3}/${step4}, done ${done}, link ${cont}`);
      await go('/dashboard');
      await sleep(6000);
      const apiAfter = await evaluate(`fetch('/api/student/dashboard').then((r) => r.status)`);
      record('browser', 'after completion the dashboard stays open and its API answers', (await where()) === '/dashboard' && apiAfter === 200, `api ${apiAfter}`);

      // Existing student without onboarding: not redirected.
      await evaluate(`fetch('/api/auth/logout', { method: 'POST', headers: { 'X-FO-CSRF': '1' } }).then((r) => r.status)`);
      await go('/login');
      await waitFor(`!!document.querySelector('input[type=email]')`, 60000);
      await evaluate(`fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FO-CSRF': '1' }, body: JSON.stringify(${JSON.stringify({ email: seeded.legacy.email, password: seeded.legacy.password })}) }).then((r) => r.status)`);
      await go('/dashboard');
      await sleep(5000);
      record('browser', 'existing student who never onboarded keeps the dashboard', (await where()) === '/dashboard');

      // Pending instructor through the real form: told to wait, not signed in, not sent anywhere.
      await evaluate(`fetch('/api/auth/logout', { method: 'POST', headers: { 'X-FO-CSRF': '1' } }).then((r) => r.status)`);
      await go('/signup');
      await hydrated('signup-email');
      await sleep(1500);
      await fill('signup-name', 'Ui Teacher'); await fill('signup-email', 'ui.teacher@onboarding.acceptance.invalid'); await fill('signup-password', password()); await fill('signup-role', 'instructor');
      await evaluate(`document.querySelector('form button[type=submit]').click()`);
      const told = await waitFor(`!!document.querySelector('[data-testid=signup-pending]')`, 30000);
      const meStatus = await evaluate(`fetch('/api/auth/me').then((r) => r.status)`);
      record('browser', 'pending instructor sees the approval notice, stays on /signup, has no session', told && (await where()) === '/signup' && meStatus === 401, `me ${meStatus}`);
      ws.close();
    }
  } catch (error) {
    record('setup', 'run completed', false, String(error && error.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>'));
  } finally {
    for (const socket of sockets) socket.close();
    if (browser) browser.kill();
    server.kill();
    await client.close();
  }
  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed. Server log: ${logFile}`);
  process.exit(failed.length ? 1 : 0);
})();
