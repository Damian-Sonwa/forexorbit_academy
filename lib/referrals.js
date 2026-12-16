'use strict';

/**
 * Referrals (owner's choice, December 2026: points and an Ambassador badge; no money, no change to
 * course access or payments).
 *
 *   - Every account can have a referral code (8 characters, no look-alike letters), created the
 *     first time the person asks for their invite link.
 *   - A visitor who arrives through an invite link (?ref=CODE) carries the code to sign-up: in the
 *     request (email) or the sealed sign-in state (Google), and, with functional-cookie consent, in
 *     the first-party cookie fo_ref (30 days; lib/referral-capture.ts). When they create an account (email or Google), the account records
 *     who invited it: { referredBy, referral: { status: 'pending' } }. The inviter must exist and be
 *     an active account; nobody can refer themselves.
 *   - The first time the new account completes a lesson (lib/course-progress.js), the referral is
 *     credited exactly once (compare-and-set on status 'pending'), and the inviter receives
 *     REFERRAL_POINTS points (the same points the leaderboard uses) and one more credited friend.
 *     One or more credited friends earns the Ambassador badge (shown from the count).
 *   - Lesson completion needs a verified, signed-in account, so a referral is credited only for a
 *     real learner who started learning.
 */

const crypto = require('crypto');
const { ObjectId } = require('mongodb');

const REFERRAL_POINTS = 100;
const REFERRAL_COOKIE = 'fo_ref';
const REFERRAL_COOKIE_DAYS = 30;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

function newReferralCode() {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (const b of bytes) code += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return code;
}

/** A code from a query string, a cookie or a request body, normalized; null when not a code. */
function normalizeReferralCode(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** The fo_ref cookie's code from a Cookie header, if any. */
function referralCodeFromCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === REFERRAL_COOKIE) return normalizeReferralCode(decodeURIComponent(rest.join('=')));
  }
  return null;
}

/** Set-Cookie value that removes the referral cookie (after an account was created). */
function clearedReferralCookie() {
  return `${REFERRAL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
}

/** The account's referral code, created on first use (unique; a collision simply retries). */
async function ensureReferralCode(db, userId) {
  if (!ObjectId.isValid(String(userId))) return null;
  const users = db.collection('users');
  const _id = new ObjectId(String(userId));
  const current = await users.findOne({ _id }, { projection: { referralCode: 1 } });
  if (!current) return null;
  if (normalizeReferralCode(current.referralCode)) return current.referralCode;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newReferralCode();
    if (await users.findOne({ referralCode: code }, { projection: { _id: 1 } })) continue;
    const set = await users.updateOne({ _id, referralCode: { $exists: false } }, { $set: { referralCode: code } });
    if (set.modifiedCount === 1) return code;
    const again = await users.findOne({ _id }, { projection: { referralCode: 1 } });
    if (again && normalizeReferralCode(again.referralCode)) return again.referralCode;
  }
  return null;
}

/**
 * The inviter behind a code, for a new account: an existing, active account, never the new account
 * itself. Returns the inviter's id (string) or null. Never throws for bad input.
 */
async function resolveReferrer(db, code, { newUserId = null } = {}) {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  const inviter = await db.collection('users').findOne({ referralCode: normalized }, { projection: { status: 1, deletedAt: 1 } });
  if (!inviter) return null;
  if (inviter.deletedAt || ['suspended', 'rejected', 'deleted', 'pending'].includes(inviter.status)) return null;
  if (newUserId && String(inviter._id) === String(newUserId)) return null;
  return String(inviter._id);
}

/** Fields a new account stores when someone invited it. */
function referralFields(referrerId, now = new Date()) {
  return referrerId ? { referredBy: String(referrerId), referral: { status: 'pending', at: now } } : {};
}

/**
 * Called after a lesson completion is recorded. Credits the account's referral the first time
 * (and only the first time) it completes a lesson. Returns true when this call credited it.
 */
async function creditReferral(db, userId, now = new Date()) {
  if (!ObjectId.isValid(String(userId))) return false;
  const users = db.collection('users');
  const _id = new ObjectId(String(userId));
  const claimed = await users.findOneAndUpdate(
    { _id, 'referral.status': 'pending' },
    { $set: { 'referral.status': 'credited', 'referral.creditedAt': now } },
    { returnDocument: 'after', includeResultMetadata: false, projection: { referredBy: 1 } }
  );
  if (!claimed || !ObjectId.isValid(String(claimed.referredBy))) return false;
  await users.updateOne(
    { _id: new ObjectId(String(claimed.referredBy)) },
    { $inc: { points: REFERRAL_POINTS, 'referralStats.credited': 1 }, $set: { 'referralStats.lastCreditedAt': now } }
  );
  return true;
}

/** What the inviter sees: their code, friends credited and still pending, points earned. */
async function referralSummary(db, userId) {
  const code = await ensureReferralCode(db, userId);
  if (!code) return null;
  const users = db.collection('users');
  const [me, pending] = await Promise.all([
    users.findOne({ _id: new ObjectId(String(userId)) }, { projection: { referralStats: 1 } }),
    users.countDocuments({ referredBy: String(userId), 'referral.status': 'pending' }),
  ]);
  const credited = me && me.referralStats && Number.isInteger(me.referralStats.credited) ? me.referralStats.credited : 0;
  return { code, credited, pending, pointsEarned: credited * REFERRAL_POINTS, pointsPerFriend: REFERRAL_POINTS, ambassador: credited >= 1 };
}

module.exports = {
  CODE_PATTERN,
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_DAYS,
  REFERRAL_POINTS,
  clearedReferralCookie,
  creditReferral,
  ensureReferralCode,
  newReferralCode,
  normalizeReferralCode,
  referralCodeFromCookie,
  referralFields,
  referralSummary,
  resolveReferrer,
};
