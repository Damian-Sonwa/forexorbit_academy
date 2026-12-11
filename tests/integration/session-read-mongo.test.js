/**
 * Deep performance audit: the combined session read (lib/session-core.js readSessionRecords, one
 * aggregation with $lookup into users and authIdentities) against a real MongoDB. Every access
 * decision must be identical to the old separate reads (session, then user, then identity), and a
 * request must cost one database command instead of up to three.
 *
 * Uses only MONGODB_URI_TEST and a *_test database (tests/helpers/mongo-test-db.js); skipped when
 * it is not set. Synthetic data.
 *   MONGODB_URI_TEST=mongodb://127.0.0.1:27123 node --test tests/integration/session-read-mongo.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { openTestDatabase, testDatabaseConfig } = require('../helpers/mongo-test-db');
const S = require('../../lib/session-core');

const config = testDatabaseConfig();
const skip = config.ok ? false : config.reason;

/** The database with every collection call counted; `separate` hides aggregate (the old path). */
function counted(db, { separate = false } = {}) {
  const calls = [];
  return {
    calls,
    collection(name) {
      const real = db.collection(name);
      return new Proxy(real, {
        get(target, prop) {
          if (separate && prop === 'aggregate') return undefined;
          const value = target[prop];
          if (typeof value !== 'function') return value;
          return (...args) => {
            if (['findOne', 'aggregate', 'updateOne', 'find', 'insertOne', 'updateMany'].includes(prop)) calls.push(`${name}.${String(prop)}`);
            return value.apply(target, args);
          };
        },
      });
    },
  };
}

async function seed(db) {
  const ids = { student: new ObjectId(), googler: new ObjectId(), suspended: new ObjectId(), unverified: new ObjectId(), pending: new ObjectId() };
  await db.collection('users').insertMany([
    { _id: ids.student, email: 's@example.test', name: 'S', role: 'student', status: 'approved', sessionGeneration: 0, password: 'x' },
    { _id: ids.googler, email: 'g@example.test', name: 'G', role: 'student', status: 'approved', sessionGeneration: 0, emailVerified: true, authProviders: { google: { subject: 'g-1' } } },
    { _id: ids.suspended, email: 'x@example.test', name: 'X', role: 'student', status: 'suspended', sessionGeneration: 0 },
    { _id: ids.unverified, email: 'u@example.test', name: 'U', role: 'student', status: 'approved', sessionGeneration: 0, emailVerified: false },
    { _id: ids.pending, email: 'p@example.test', name: 'P', role: 'instructor', status: 'pending', sessionGeneration: 0 },
  ]);
  await db.collection('authIdentities').insertOne({ _id: 'google:g-1', provider: 'google', subject: 'g-1', userId: String(ids.googler) });
  return ids;
}

/**
 * Both paths on identical stored state: a refused session is revoked by the read that refuses it,
 * so each path gets its own twin session (pair = [tokenForCombined, tokenForSeparate]).
 */
async function both(db, pair) {
  const [ta, tb] = Array.isArray(pair) ? pair : [pair, pair];
  const combined = counted(db);
  const separate = counted(db, { separate: true });
  const a = await S.resolveSession(combined, ta, { rotate: false });
  const b = await S.resolveSession(separate, tb, { rotate: false });
  const view = (r) => ({ ok: r.ok, status: r.status, reason: r.reason, code: r.code, user: r.user ? { ...r.user } : undefined });
  return { combined: view(a), separate: view(b), combinedCalls: combined.calls, separateCalls: separate.calls };
}

test('combined read: same decision as the separate reads in every case, in one command', { skip }, async () => {
  const conn = await openTestDatabase();
  await conn.reset();
  const { db } = conn;
  try {
    const ids = await seed(db);
    const one = (userId, extra = {}) => S.createSession(db, { userId: String(userId), generation: 0, ...extra });
    const make = async (userId, extra = {}) => [(await one(userId, extra)).token, (await one(userId, extra)).token];
    const cases = {
      valid: await make(ids.student),
      google: await make(ids.googler, { auth: { method: 'google', identityId: 'google:g-1' } }),
      suspended: await make(ids.suspended),
      unverified: await make(ids.unverified),
      pending: await make(ids.pending),
      unknown: ['A'.repeat(43), 'A'.repeat(43)],
    };
    // A session whose account was deleted, and one whose stored userId is not an ObjectId.
    const gone = new ObjectId();
    await db.collection('users').insertOne({ _id: gone, email: 'd@example.test', role: 'student', status: 'approved', sessionGeneration: 0 });
    cases.deleted = await make(gone);
    await db.collection('users').deleteOne({ _id: gone });
    const odd = await make(ids.student);
    for (const t of odd) await db.collection('sessions').updateOne({ _id: S.hashToken(t) }, { $set: { userId: 'not-an-object-id' } });
    cases.badUserId = odd;

    for (const [name, token] of Object.entries(cases)) {
      const r = await both(db, token);
      assert.deepEqual(r.combined, r.separate, `${name}: same decision`);
      if (name !== 'unknown') assert.deepEqual(r.combinedCalls.filter((c) => !c.startsWith('sessions.update') && !c.startsWith('passwordResetSecurityLogs')), ['sessions.aggregate'], `${name}: one command`);
    }
    assert.equal((await both(db, cases.valid)).combined.ok, true);
    assert.equal((await both(db, await make(ids.suspended))).combined.ok, false);
    assert.equal((await both(db, await make(ids.unverified))).combined.code, 'email_verification_required');

    // The Google identity is part of the same command; the old path read it separately.
    const g = await both(db, cases.google);
    assert.equal(g.combined.ok, true);
    assert.ok(g.separateCalls.includes('authIdentities.findOne'));
    assert.ok(!g.combinedCalls.includes('authIdentities.findOne'));

    // Unlinking the identity ends that session on both paths.
    const unlinked = await make(ids.googler, { auth: { method: 'google', identityId: 'google:g-1' } });
    await db.collection('authIdentities').deleteOne({ _id: 'google:g-1' });
    const after = await both(db, unlinked);
    assert.deepEqual(after.combined, after.separate);
    assert.equal(after.combined.ok, false);
    assert.equal(after.combined.reason, 'identity_revoked');

    // Revocation and a generation change are seen at once.
    const before = await make(ids.student);
    await S.revokeUserSessions(db, String(ids.student), 'test');
    const revoked = await both(db, before);
    assert.equal(revoked.combined.ok, false);
    assert.deepEqual(revoked.combined, revoked.separate);
  } finally {
    await conn.close();
  }
});

test('combined read: the user projection is unchanged (no password hash or photo data)', { skip }, async () => {
  const conn = await openTestDatabase();
  await conn.reset();
  const { db } = conn;
  try {
    const id = new ObjectId();
    await db.collection('users').insertOne({ _id: id, email: 'h@example.test', name: 'H', role: 'student', status: 'approved', sessionGeneration: 0, password: 'secret-hash', profilePhotoData: 'x'.repeat(1000) });
    const { token } = await S.createSession(db, { userId: String(id), generation: 0 });
    let seen = null;
    const spy = { collection: (name) => { const c = db.collection(name); if (name !== 'sessions') return c; return new Proxy(c, { get: (t, p) => (p === 'aggregate' ? (...a) => { const cur = t.aggregate(...a); return { toArray: async () => { const rows = await cur.toArray(); seen = rows[0]; return rows; } }; } : (typeof t[p] === 'function' ? t[p].bind(t) : t[p])) }); } };
    const r = await S.resolveSession(spy, token, { rotate: false });
    assert.equal(r.ok, true);
    const user = seen.__user[0];
    assert.equal(user.password, undefined);
    assert.equal(user.profilePhotoData, undefined);
    assert.equal(user.email, 'h@example.test');
  } finally {
    await conn.close();
  }
});
