'use strict';

/**
 * Account access revocation: the one place that ends every way an account can act.
 *
 * Every application-level deletion or revocation pathway must call these instead of deleting or
 * updating records on its own (today: lib/account-approval.js deleteAccount, Super Admin only;
 * lib/google-oauth.js unlinkGoogle for Google-created sessions).
 *
 * What makes access end, independently of this module (defence in depth, enforced on every
 * request by lib/session-core.js resolveSession, which every protected HTTP route and socket uses):
 *   - the session row must exist, be unrevoked and unexpired;
 *   - the account (users document) must still exist and be active (lib/account-access.js);
 *   - the session's generation must equal the account's sessionGeneration;
 *   - a session created by Google sign-in must still be backed by its Google identity
 *     (authIdentities row pointing at this account, and users.authProviders.google agreeing);
 *   - the account's email must not be awaiting verification.
 * So even a raw database deletion of the user (or of the identity behind a Google session) leaves
 * no usable session. These functions make the effect immediate and tidy: sessions marked revoked,
 * sockets on this server disconnected, identity mappings removed.
 *
 * Session ids are opaque random values, hashed at rest; there are no refresh tokens or JWTs to
 * invalidate separately (the Phase 4.5 legacy-bearer upgrade route also checks the live account).
 */

const { ObjectId } = require('mongodb');
const { endAccountSessions } = require('./session-core');

const isHexId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);

/**
 * Ends every current session of an existing account (generation increase + revocation + sockets).
 * For security events where the account stays (sign out everywhere, suspension, credential change).
 */
async function revokeAllSessions(db, userId, reason, { now = new Date() } = {}) {
  if (!isHexId(String(userId))) return { ok: false };
  await db.collection('users').updateOne({ _id: new ObjectId(String(userId)) }, { $inc: { sessionGeneration: 1 }, $set: { updatedAt: now } });
  await endAccountSessions(db, String(userId), reason, now);
  return { ok: true };
}

/**
 * Called right after an account document has been deleted (the moment deletion takes effect:
 * from then on resolveSession finds no account and refuses). Revokes every session, disconnects
 * sockets, and removes the account's authentication identities so no provider mapping points at
 * a deleted account. Never throws on the revocation write; identity removal errors propagate so a
 * retry can finish the job.
 */
async function finishAccountDeletion(db, userId, { now = new Date(), reason = 'account_deleted' } = {}) {
  await endAccountSessions(db, String(userId), reason, now);
  const removed = await db.collection('authIdentities').deleteMany({ userId: String(userId) });
  return { identitiesRemoved: removed.deletedCount || 0 };
}

/** Revokes only the sessions that were created by one Google identity (used when it is unlinked). */
async function revokeIdentitySessions(db, userId, identityId, reason, { now = new Date() } = {}) {
  const result = await db.collection('sessions').updateMany(
    { userId: String(userId), 'auth.identityId': identityId, revokedAt: null },
    { $set: { revokedAt: now, revokeReason: reason } }
  );
  return result.matchedCount || 0;
}

module.exports = { finishAccountDeletion, revokeAllSessions, revokeIdentitySessions };
