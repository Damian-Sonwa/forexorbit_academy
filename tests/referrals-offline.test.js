/**
 * Referrals (lib/referrals.js: points and an Ambassador badge, no money or access changes) and
 * offline reading (lib/offline-lessons.ts, /saved, the service worker's image fallback).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ObjectId } = require('mongodb');
const R = require('../lib/referrals');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

async function people() {
  const db = paymentMemoryDb();
  const ids = { inviter: new ObjectId(), friend: new ObjectId(), suspended: new ObjectId() };
  await db.collection('users').insertMany([
    { _id: ids.inviter, email: 'i@example.test', role: 'student', status: 'approved', points: 50 },
    { _id: ids.friend, email: 'f@example.test', role: 'student', status: 'approved' },
    { _id: ids.suspended, email: 's@example.test', role: 'student', status: 'suspended', referralCode: 'SUSPEND2' },
  ]);
  return { db, ids };
}

test('codes: 8 characters without look-alikes; normalized from links, cookies and bodies', () => {
  for (let i = 0; i < 50; i += 1) assert.match(R.newReferralCode(), R.CODE_PATTERN);
  assert.equal(R.normalizeReferralCode(' abcd2345 '), 'ABCD2345');
  for (const bad of ['ABCD234', 'ABCD23450', 'ABCD0OIL', '', null, { $ne: 1 }, ['ABCD2345', 'x']]) assert.equal(bad && Array.isArray(bad) ? R.normalizeReferralCode(bad) : R.normalizeReferralCode(bad), Array.isArray(bad) ? 'ABCD2345' : null);
  assert.equal(R.referralCodeFromCookie('a=1; fo_ref=ABCD2345; b=2'), 'ABCD2345');
  assert.equal(R.referralCodeFromCookie('fo_ref=bad!'), null);
  assert.match(R.clearedReferralCookie(), /^fo_ref=; Path=\/; Max-Age=0/);
});

test('an account gets one stable code; only an active, different account can be the inviter', async () => {
  const { db, ids } = await people();
  const code = await R.ensureReferralCode(db, String(ids.inviter));
  assert.match(code, R.CODE_PATTERN);
  assert.equal(await R.ensureReferralCode(db, String(ids.inviter)), code, 'stable');
  assert.equal(await R.resolveReferrer(db, code.toLowerCase()), String(ids.inviter));
  assert.equal(await R.resolveReferrer(db, code, { newUserId: String(ids.inviter) }), null, 'nobody refers themselves');
  assert.equal(await R.resolveReferrer(db, 'SUSPEND2'), null, 'a suspended inviter earns nothing');
  assert.equal(await R.resolveReferrer(db, 'ZZZZZZZZ'), null);
  assert.equal(await R.resolveReferrer(db, '{"$ne":1}'), null);
  assert.deepEqual(Object.keys(R.referralFields(String(ids.inviter))), ['referredBy', 'referral']);
  assert.deepEqual(R.referralFields(null), {});
});

test('credit: the first lesson completed credits the inviter once (points and the badge count)', async () => {
  const { db, ids } = await people();
  await db.collection('users').updateOne({ _id: ids.friend }, { $set: R.referralFields(String(ids.inviter)) });
  assert.equal(await R.creditReferral(db, String(ids.friend)), true);
  assert.equal(await R.creditReferral(db, String(ids.friend)), false, 'only once');
  const inviter = await db.collection('users').findOne({ _id: ids.inviter });
  assert.equal(inviter.points, 50 + R.REFERRAL_POINTS);
  assert.equal(inviter.referralStats.credited, 1);
  assert.equal((await db.collection('users').findOne({ _id: ids.friend })).referral.status, 'credited');
  assert.equal(await R.creditReferral(db, String(ids.inviter)), false, 'no referral, nothing happens');
  const summary = await R.referralSummary(db, String(ids.inviter));
  assert.equal(summary.credited, 1);
  assert.equal(summary.pending, 0);
  assert.equal(summary.pointsEarned, R.REFERRAL_POINTS);
  assert.equal(summary.ambassador, true);
});

test('completion hook: recording a lesson completion credits the referral; a failure never blocks the completion', async () => {
  const { db, ids } = await people();
  await db.collection('users').updateOne({ _id: ids.friend }, { $set: R.referralFields(String(ids.inviter)) });
  const courseId = new ObjectId().toHexString();
  const lessonId = new ObjectId().toHexString();
  await db.collection('lessons').insertOne({ _id: new ObjectId(lessonId), courseId, order: 1 });
  await db.collection('progress').insertOne({ userId: String(ids.friend), courseId, completedLessons: [], progress: 0 });
  const { recordLessonCompletion } = require('../lib/course-progress');
  const recorded = await recordLessonCompletion(db, { userId: String(ids.friend), courseId, lessonId });
  assert.ok(recorded);
  assert.equal((await db.collection('users').findOne({ _id: ids.inviter })).referralStats.credited, 1);
  assert.match(read('lib/course-progress.js'), /try \{ await require\('\.\/referrals'\)\.creditReferral\(db, userId, now\); \} catch/);
});

test('sign-up: email and Google accounts record the inviter from the invite cookie; the cookie is cleared', () => {
  const signup = read('pages/api/auth/signup.ts');
  assert.match(signup, /resolveReferrer\(db, body\.ref \|\| referralCodeFromCookie\(req\.headers\.cookie\), \{ newUserId: String\(userId\) \}\)/);
  assert.match(signup, /\.\.\.referralFields\(referrerId, now\),/);
  assert.match(signup, /if \(referrerId\) appendSetCookie\(res, clearedReferralCookie\(\)\);/);
  const callback = read('pages/api/auth/google/callback.ts');
  // The code sealed into the sign-in state comes first (no cookie consent needed), then the fo_ref cookie.
  assert.match(callback, /flow\.mode === 'signup' \? await resolveReferrer\(db, flow\.ref \|\| referralCodeFromCookie\(req\.headers\.cookie\)\) : null/);
  assert.match(read('lib/google-oauth.js'), /\.\.\.\(referrerId \? require\('\.\/referrals'\)\.referralFields\(referrerId, now\) : \{\}\)/);
  assert.match(read('pages/_app.tsx'), /captureReferralFromUrl\(\);/);
});

test('invite link capture keeps a valid code for 30 days, nothing else (with functional cookie consent)', () => {
  const cookies = [];
  // The visitor accepted functional cookies (lib/consent.ts); without that, see tests/cookie-consent.test.js.
  global.document = { get cookie() { return 'fo_consent=v1.f1.m0.a0.1765843200'; }, set cookie(v) { cookies.push(v); } };
  global.window = { location: { protocol: 'https:', search: '' }, addEventListener() {} };
  try {
    const { captureReferralFromUrl, pendingReferralCode } = loadModule('lib/referral-capture.ts');
    assert.equal(captureReferralFromUrl('?ref=abcd2345'), 'ABCD2345');
    assert.match(cookies[0], /^fo_ref=ABCD2345; Path=\/; Max-Age=2592000; SameSite=Lax; Secure$/);
    assert.equal(pendingReferralCode(), 'ABCD2345');
    assert.equal(captureReferralFromUrl('?ref=<script>'), null);
    assert.equal(captureReferralFromUrl('?x=1'), null);
    assert.equal(cookies.length, 1);
  } finally {
    delete global.document;
    delete global.window;
  }
});

test('invite card: own link, WhatsApp share, results; the API is the signed-in account only', () => {
  const card = read('components/student/dashboard/InviteCard.tsx');
  assert.match(card, /apiClient\.get<Summary>\('\/referrals\/me'\)/);
  assert.match(card, /https:\/\/wa\.me\/\?text=\$\{encodeURIComponent\(message\)\}/);
  assert.match(card, /data-testid="ambassador-badge"/);
  assert.match(read('pages/dashboard.tsx'), /<InviteCard \/>/);
  const api = read('pages/api/referrals/me.ts');
  assert.match(api, /export default withAuth\(handler\);/);
  assert.match(api, /referralSummary\(await getDb\(\), req\.user!\.userId\)/);
});

test('offline: students save lessons they can open; saved lessons are per account and leave with sign-out', () => {
  const page = read('pages/courses/[id]/lessons/[lessonId].tsx');
  assert.match(page, /\{isStudent && user\?\.id && !payBlocked && displayLesson && \(\s*<SaveOfflineButton/);
  const store = read('lib/offline-lessons.ts');
  assert.match(store, /const keyOf = \(userId: string, lessonId: string\) => `\$\{userId\}:\$\{lessonId\}`;/);
  assert.match(store, /index\('userId'\)\.getAll\(userId\)/);
  assert.match(store, /await caches\.delete\(MEDIA_CACHE\)/);
  assert.match(read('hooks/useAuth.tsx'), /void clearOfflineLessons\(\);/);
  const saved = read('pages/saved.tsx');
  assert.match(saved, /const ownerId = user\?\.id \|\| \(!loading \? lastOfflineUser\(\) : null\);/);
  assert.match(read('components/Sidebar.tsx'), /\{ href: '\/saved', label: 'Saved lessons'/);
});

test('service worker: images fall back to saved copies offline, and the saved-lesson cache survives updates', () => {
  // public/service-worker.js is generated from src at build time (next.config.js) and not tracked.
  for (const file of ['src/service-worker.js']) {
    const sw = read(file);
    assert.match(sw, /request\.destination === 'image' \|\| url\.pathname\.startsWith\('\/api\/course-images\/'\)/, file);
    assert.match(sw, /k !== 'forexorbit-offline-media'/, file);
    assert.match(sw, /const CACHE_VERSION = '2026-12-17-forexorbit-logo-v10';/, file);
  }
  assert.match(read('public/offline.html'), /<a href="\/saved">Open your saved lessons<\/a>/);
});
