'use strict';

/**
 * Email verification for email/password registration.
 *
 * - A new email/password account is stored with `emailVerified: false` and an
 *   `emailVerification` sub-document holding only the SHA-256 of the token's secret, its expiry
 *   and when it was sent. Unverified accounts get no session: signup issues none, login refuses
 *   them (403 email_verification_required), and lib/session-core.js refuses any session of such
 *   an account as a backstop.
 * - Token: `<userId>.<43-char random secret>`. The id locates the account by its _id (no extra
 *   index); the secret (256 bits) is compared in constant time against the stored hash. Single
 *   use: the verifying update requires the same hash and removes it. Expires after 24 hours.
 *   Sending a new link replaces the old one.
 * - Resending is limited per address and per IP by the route, and per account here (one link per
 *   minute, enforced by a conditional update, so simultaneous requests send one email). The
 *   route's answer never says whether an address is registered.
 * - Accounts created before this feature have no `emailVerified` field and are treated as
 *   verified (no lock-out). Google accounts are created verified, because Google's
 *   `email_verified` claim is required (lib/google-oauth.js). A completed password reset also
 *   proves control of the inbox and marks the address verified (lib/password-reset.js).
 * Raw tokens and verification URLs are never logged.
 */

const crypto = require('crypto');
const { ObjectId } = require('mongodb');

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const TOKEN = /^([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

/** A new token and the fields to store with the account. */
function newVerification(userId, now = new Date()) {
  const secret = crypto.randomBytes(32).toString('base64url');
  return {
    token: `${String(userId)}.${secret}`,
    fields: { tokenHash: sha256(secret), issuedAt: now, sentAt: now, expiresAt: new Date(now.getTime() + TOKEN_TTL_MS) },
  };
}

function parseToken(token) {
  const m = typeof token === 'string' ? TOKEN.exec(token.trim()) : null;
  return m ? { userId: m[1], secret: m[2] } : null;
}

const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Verifies a token. Returns { outcome } with outcome:
 *   verified          the address is now verified (user returned for follow-up)
 *   already_verified  the account is verified already (link used before, or verified otherwise)
 *   expired           correct link, but past its expiry (ask for a new one)
 *   invalid           unknown, malformed, replaced or tampered link
 */
async function verifyEmailToken(db, token, { now = new Date() } = {}) {
  const parsed = parseToken(token);
  if (!parsed) return { outcome: 'invalid' };
  const users = db.collection('users');
  const _id = new ObjectId(parsed.userId);
  const user = await users.findOne({ _id }, { projection: { email: 1, name: 1, role: 1, status: 1, emailVerified: 1, emailVerification: 1 } });
  if (!user) return { outcome: 'invalid' };
  if (user.emailVerified !== false) return { outcome: 'already_verified' };
  const pending = user.emailVerification;
  const hash = sha256(parsed.secret);
  if (!pending || !sameHash(pending.tokenHash, hash)) return { outcome: 'invalid' };
  if (!(pending.expiresAt instanceof Date) || pending.expiresAt.getTime() <= now.getTime()) return { outcome: 'expired' };
  const won = await users.updateOne(
    { _id, emailVerified: false, 'emailVerification.tokenHash': hash },
    { $set: { emailVerified: true, emailVerifiedAt: now, emailVerifiedVia: 'email', updatedAt: now }, $unset: { emailVerification: '' } }
  );
  if (!won.modifiedCount) {
    const again = await users.findOne({ _id }, { projection: { emailVerified: 1 } });
    return { outcome: again && again.emailVerified !== false ? 'already_verified' : 'invalid' };
  }
  return { outcome: 'verified', user: { ...user, emailVerified: true } };
}

/**
 * Issues a fresh link for an unverified account, at most once per minute per account. Returns
 * { sent: true, token, user } or { sent: false } (unknown, verified or cooling down: the caller
 * answers the same way in every case).
 */
async function reissueVerification(db, email, { now = new Date() } = {}) {
  const users = db.collection('users');
  const user = await users.findOne({ email }, { projection: { email: 1, name: 1, emailVerified: 1, emailVerification: 1 } });
  if (!user || user.emailVerified !== false) return { sent: false };
  const next = newVerification(user._id, now);
  const won = await users.updateOne(
    { _id: user._id, emailVerified: false, $or: [{ 'emailVerification.sentAt': { $lt: new Date(now.getTime() - RESEND_COOLDOWN_MS) } }, { emailVerification: { $exists: false } }] },
    { $set: { emailVerification: next.fields, updatedAt: now } }
  );
  if (!won.modifiedCount) return { sent: false };
  return { sent: true, token: next.token, user, tokenHash: next.fields.tokenHash };
}

module.exports = { RESEND_COOLDOWN_MS, TOKEN_TTL_MS, newVerification, parseToken, reissueVerification, verifyEmailToken };
