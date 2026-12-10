/**
 * Real MongoDB: account deletion, session revocation, Google identity binding and email
 * verification against an actual server (conditional updates, multi-document revocation,
 * concurrency). Uses only MONGODB_URI_TEST and a *_test database (tests/helpers/mongo-test-db.js);
 * skipped when it is not set. Synthetic data; nothing is emailed.
 *
 *   MONGODB_URI_TEST=mongodb://127.0.0.1:27123 node --test tests/integration/account-revocation-mongo.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { openTestDatabase, testDatabaseConfig } = require('../helpers/mongo-test-db');
const S = require('../../lib/session-core');
const G = require('../../lib/google-oauth');
const V = require('../../lib/email-verification');
const { deleteAccount } = require('../../lib/account-approval');
const { unlinkGoogle } = G;

const config = testDatabaseConfig();
const skip = config.ok ? false : config.reason;

async function fresh() {
  const conn = await openTestDatabase();
  await conn.reset();
  return conn;
}

async function seed(db) {
  const ids = { student: new ObjectId(), googler: new ObjectId(), sa: new ObjectId() };
  await db.collection('users').insertMany([
    { _id: ids.student, email: 'student@example.test', name: 'S', role: 'student', status: 'approved', sessionGeneration: 0, password: 'x' },
    { _id: ids.googler, email: 'g@example.test', name: 'G', role: 'student', status: 'approved', sessionGeneration: 0, emailVerified: true, authProviders: { google: { subject: 'g-1' } } },
    { _id: ids.sa, email: 'sa@example.test', name: 'SA', role: 'superadmin', status: 'approved', sessionGeneration: 0 },
  ]);
  await db.collection('authIdentities').insertOne({ _id: 'google:g-1', provider: 'google', subject: 'g-1', userId: String(ids.googler) });
  return ids;
}

const resolves = async (db, token) => (await S.resolveSession(db, token, { rotate: false })).ok;

test('deletion: every session of the account is refused and marked revoked; identities removed; other accounts unaffected', { skip }, async () => {
  const conn = await fresh();
  try {
    const { db } = conn;
    const ids = await seed(db);
    const a = await S.createSession(db, { userId: String(ids.googler), generation: 0, auth: { method: 'google', identityId: 'google:g-1' } });
    const b = await S.createSession(db, { userId: String(ids.googler), generation: 0 });
    const other = await S.createSession(db, { userId: String(ids.student), generation: 0 });
    assert.equal(await resolves(db, a.token), true);
    const r = await deleteAccount(db, { actor: { userId: String(ids.sa), role: 'superadmin', email: 'sa@example.test' }, userId: String(ids.googler) });
    assert.equal(r.ok, true);
    assert.equal(await resolves(db, a.token), false);
    assert.equal(await resolves(db, b.token), false);
    assert.equal(await resolves(db, other.token), true);
    assert.equal(await db.collection('sessions').countDocuments({ userId: String(ids.googler), revokedAt: null }), 0);
    assert.equal(await db.collection('authIdentities').countDocuments({ userId: String(ids.googler) }), 0);
    assert.equal(await db.collection('adminAuditLog').countDocuments({ action: 'account_deleted' }), 1);
  } finally {
    await conn.close();
  }
});

test('direct deletion: removing the users document or the identity row leaves no usable Google session', { skip }, async () => {
  const conn = await fresh();
  try {
    const { db } = conn;
    const ids = await seed(db);
    const g = await S.createSession(db, { userId: String(ids.googler), generation: 0, auth: { method: 'google', identityId: 'google:g-1' } });
    await db.collection('authIdentities').deleteOne({ _id: 'google:g-1' });
    assert.equal(await resolves(db, g.token), false, 'identity removed: the Google session ends');
    const p = await S.createSession(db, { userId: String(ids.student), generation: 0 });
    await db.collection('users').deleteOne({ _id: ids.student });
    assert.equal(await resolves(db, p.token), false, 'user removed: the password session ends');
  } finally {
    await conn.close();
  }
});

test('unlink: only the sessions created by that identity end', { skip }, async () => {
  const conn = await fresh();
  try {
    const { db } = conn;
    const ids = await seed(db);
    await db.collection('users').updateOne({ _id: ids.googler }, { $set: { password: 'hash' } });
    const g = await S.createSession(db, { userId: String(ids.googler), generation: 0, auth: { method: 'google', identityId: 'google:g-1' } });
    const p = await S.createSession(db, { userId: String(ids.googler), generation: 0 });
    assert.equal((await unlinkGoogle(db, String(ids.googler))).ok, true);
    assert.equal(await resolves(db, g.token), false);
    assert.equal(await resolves(db, p.token), true);
  } finally {
    await conn.close();
  }
});

test('verification: concurrent use of one link verifies once; replay and resend cool-down hold under a real server', { skip }, async () => {
  const conn = await fresh();
  try {
    const { db } = conn;
    const id = new ObjectId();
    const v = V.newVerification(id);
    await db.collection('users').insertOne({ _id: id, email: 'new@example.test', name: 'N', role: 'student', status: 'approved', emailVerified: false, emailVerification: v.fields });
    const results = await Promise.all(Array.from({ length: 8 }, () => V.verifyEmailToken(db, v.token)));
    assert.equal(results.filter((r) => r.outcome === 'verified').length, 1);
    assert.ok(results.every((r) => ['verified', 'already_verified'].includes(r.outcome)));
    const stored = await db.collection('users').findOne({ _id: id });
    assert.equal(stored.emailVerified, true);
    assert.equal(stored.emailVerification, undefined);
    // Resend: an unverified account gets at most one new link per minute, even with parallel requests.
    const id2 = new ObjectId();
    await db.collection('users').insertOne({ _id: id2, email: 'two@example.test', name: 'T', role: 'student', status: 'approved', emailVerified: false, emailVerification: { ...V.newVerification(id2).fields, sentAt: new Date(Date.now() - 120e3) } });
    const sends = await Promise.all(Array.from({ length: 6 }, () => V.reissueVerification(db, 'two@example.test')));
    assert.equal(sends.filter((s) => s.sent).length, 1);
    // A session of an unverified account is refused by the session layer.
    const t = await S.createSession(db, { userId: String(id2), generation: 0 });
    const decision = await S.resolveSession(db, t.token, { rotate: false });
    assert.equal(decision.ok, false);
    assert.equal(decision.code, 'email_verification_required');
  } finally {
    await conn.close();
  }
});
