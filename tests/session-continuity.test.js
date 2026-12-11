/**
 * Session continuity: active people must not be signed out.
 *
 * The bug: an open socket re-checked the session with the token it was opened with. HTTP requests
 * rotate the token every 15 minutes, so 30 s after a rotation the socket's check looked like reuse
 * of a stolen token and revoked the whole family: the next click (with the new, valid cookie) was
 * refused. Sockets now re-check by session id and follow the rotation (resolveSocketSession).
 * Security properties that must not change are tested alongside.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ObjectId } = require('mongodb');
const S = require('../lib/session-core');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule } = require('./helpers/ts-loader');

const T0 = new Date('2026-12-11T10:00:00Z');
const at = (min) => new Date(T0.getTime() + min * 60_000);

async function setup() {
  const db = paymentMemoryDb();
  const id = new ObjectId();
  await db.collection('users').insertOne({ _id: id, email: 'a@example.test', name: 'A', role: 'student', status: 'approved', sessionGeneration: 0 });
  const { token } = await S.createSession(db, { userId: String(id), generation: 0, now: T0 });
  return { db, userId: String(id), token, socketId: S.hashToken(token) };
}

/** HTTP requests every few minutes, as an active person makes; returns the cookie the browser holds. */
async function browse(db, token, minutes) {
  let cookie = token;
  for (const m of minutes) {
    const r = await S.resolveSession(db, cookie, { now: at(m) });
    assert.equal(r.ok, true, `HTTP at ${m} min`);
    if (r.token) cookie = r.token;
  }
  return cookie;
}

test('an open socket follows rotation: an active person stays signed in for hours', async () => {
  const { db, token, socketId } = await setup();
  let socket = socketId;
  let cookie = token;
  // Two hours of activity: a request every 4 minutes, the socket re-checked every 30 s in between.
  for (let m = 1; m <= 120; m += 4) {
    cookie = await browse(db, cookie, [m]);
    for (const s of [m + 0.5, m + 1, m + 2, m + 3.5]) {
      const r = await S.resolveSocketSession(db, socket, { now: at(s) });
      assert.equal(r.ok, true, `socket at ${s} min`);
      socket = r.sessionId;
    }
  }
  const final = await S.resolveSession(db, cookie, { now: at(124) });
  assert.equal(final.ok, true, 'the browser is still signed in after two hours');
  assert.equal((await db.collection('sessions').find({ revokedAt: { $ne: null } }).toArray()).length, 0, 'nothing was revoked');
  assert.equal(socket, S.hashToken(cookie), 'the socket tracks the current session');
});

test('the socket check only reports: no rotation, revocation or write', async () => {
  const { db, token, socketId } = await setup();
  await browse(db, token, [16]); // rotated
  const before = JSON.stringify(await db.collection('sessions').find({}).toArray());
  const r = await S.resolveSocketSession(db, socketId, { now: at(40) });
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(await db.collection('sessions').find({}).toArray()), before);
});

test('security is unchanged: revocation, suspension, sign-out everywhere and expiry still end the socket', async () => {
  for (const end of ['revoke', 'suspend', 'generation', 'idle', 'absolute']) {
    const { db, userId, token, socketId } = await setup();
    await browse(db, token, [5, 16]);
    if (end === 'revoke') await S.revokeUserSessions(db, userId, 'test');
    if (end === 'suspend') await db.collection('users').updateOne({ _id: new ObjectId(userId) }, { $set: { status: 'suspended' } });
    if (end === 'generation') await db.collection('users').updateOne({ _id: new ObjectId(userId) }, { $set: { sessionGeneration: 1 } });
    const when = end === 'idle' ? at(16 + 31) : end === 'absolute' ? at(12 * 60 + 1) : at(17);
    const r = await S.resolveSocketSession(db, socketId, { now: when });
    assert.equal(r.ok, false, end);
  }
});

test('a rotated-away cookie presented over HTTP after the grace window is still treated as theft', async () => {
  const { db, token } = await setup();
  const fresh = await browse(db, token, [16]);
  assert.notEqual(fresh, token);
  const stale = await S.resolveSession(db, token, { now: at(17) });
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, 'reuse');
  assert.equal((await S.resolveSession(db, fresh, { now: at(17.2) })).ok, false, 'the family is revoked, as before');
});

test('activity on the socket keeps the idle window open (at most one write a minute)', async () => {
  const { db, socketId } = await setup();
  // No HTTP requests at all; the person sends socket events every 10 minutes.
  for (let m = 10; m <= 60; m += 10) {
    const r = await S.resolveSocketSession(db, socketId, { now: at(m) });
    assert.equal(r.ok, true, `socket at ${m} min`);
    await S.touchSession(db, r.sessionId, at(m));
  }
  const row = await db.collection('sessions').findOne({ _id: socketId });
  assert.equal(row.lastSeenAt.getTime(), at(60).getTime());
  await S.touchSession(db, socketId, at(60.5));
  assert.equal((await db.collection('sessions').findOne({ _id: socketId })).lastSeenAt.getTime(), at(60).getTime(), 'not rewritten within a minute');
  // Without activity it still expires.
  assert.equal((await S.resolveSocketSession(db, socketId, { now: at(60 + 31) })).ok, false);
});

test('keep-alive: only for a visible tab with recent interaction and no recent request', () => {
  const K = loadModule('lib/session-keepalive.ts');
  const now = 100 * 60_000;
  assert.equal(K.shouldKeepAlive({ visible: true, lastInteractionAt: now - 60_000, lastServerContactAt: now - 11 * 60_000, now }), true);
  assert.equal(K.shouldKeepAlive({ visible: true, lastInteractionAt: now - 60_000, lastServerContactAt: now - 2 * 60_000, now }), false, 'a request was made recently');
  assert.equal(K.shouldKeepAlive({ visible: true, lastInteractionAt: now - 15 * 60_000, lastServerContactAt: now - 20 * 60_000, now }), false, 'no recent interaction: idle');
  assert.equal(K.shouldKeepAlive({ visible: false, lastInteractionAt: now, lastServerContactAt: 0, now }), false, 'hidden tab');
  assert.ok(K.KEEPALIVE_QUIET_MS + K.KEEPALIVE_CHECK_MS < S.IDLE_TIMEOUT_MS, 'the keep-alive fires well before the idle timeout');
  const hook = fs.readFileSync(path.join(__dirname, '..', 'hooks', 'useAuth.tsx'), 'utf8');
  assert.match(hook, /shouldKeepAlive\(\{ visible: document\.visibilityState === 'visible', lastInteractionAt, lastServerContactAt: lastServerContact\(\), now: Date\.now\(\) \}\)/);
});

test('server wiring: strict check when the socket opens, rotation-following checks after', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /const result = await resolveSession\(await getDb\(\), token, \{ rotate: false \}\);/, 'the cookie is checked strictly at handshake');
  assert.match(src, /socket\.data\.sessionId = result\.session\._id;/);
  assert.match(src, /await resolveSocketSession\(await getDb\(\), socket\.data\.sessionId\)/);
  assert.match(src, /if \(result\.ok\) socket\.data\.sessionId = result\.sessionId;/);
  assert.doesNotMatch(src, /socket\.data\.sessionToken/, 'the original token is no longer re-presented');
  assert.match(src, /touchSocketSession\(socket\);/);
});
