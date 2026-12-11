/**
 * Signup API Route
 * Creates a new email/password account. The account starts with an unverified email address and
 * gets no session: a single-use verification link is emailed through Resend
 * (lib/email-verification.js, lib/email.ts). Once verified, students sign in and complete
 * onboarding; instructors wait for the Super Admin, who is told about a pending account only after
 * its address is verified (pages/api/auth/verify-email).
 *
 * No enumeration: signing up with an address that already has an account gets exactly the same
 * answer as a new sign-up ("check your email"), after the same work (the password is hashed either
 * way). Nothing is created; instead the owner is emailed: a fresh verification link if their
 * account is still unverified, otherwise a notice that they already have an account.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { unexpectedBody } from '@/lib/public-error';
import type { Db } from 'mongodb';
import { isDuplicateKey } from '@/lib/signup-conflict';
import { PUBLIC_SIGNUP_ROLES } from '@/lib/account-approval';
import { SIGNUP_RULES, createAuthLimiter, sendRefusal } from '@/lib/auth-rate-limit';
import { clientAddress } from '@/lib/client-ip';
import { checkSignupFields } from '@/lib/signup-input';
import { newVerification, reissueVerification } from '@/lib/email-verification';
import { sendEmailVerificationEmail, sendExistingAccountNotice } from '@/lib/email';
import { safeNextPath } from '@/lib/login-redirect';
import { clearedReferralCookie, referralCodeFromCookie, referralFields, resolveReferrer } from '@/lib/referrals';
import { appendSetCookie } from '@/lib/session-auth';

const signupLimiter = createAuthLimiter(SIGNUP_RULES);

const CHECK_EMAIL = 'Check your email: we sent a link to verify your address. You can sign in once it is verified.';

/** The one answer every accepted sign-up gets, whether or not the address exists. */
function sendCheckEmail(res: NextApiResponse, { email, name, role }: { email: string; name: string; role: string }) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(201).json({ signedIn: false, verificationRequired: true, user: { email, name, role }, message: CHECK_EMAIL });
}

/** Emails the owner of an existing account instead of creating a second one. Never throws. */
async function notifyExistingOwner(db: Db, email: string) {
  try {
    const owner = await db.collection('users').findOne({ email }, { projection: { _id: 1, name: 1, emailVerified: 1 } });
    if (!owner) return;
    if (owner.emailVerified === false) {
      // Still unverified: a fresh link helps (at most one per minute per account).
      const issued = await reissueVerification(db, email);
      if (issued.sent) {
        await sendEmailVerificationEmail({ to: email, name: owner.name, token: issued.token, expiresAt: new Date(Date.now() + 24 * 3600e3), idempotencyKey: `email-verification/${String(owner._id)}/${issued.tokenHash.slice(0, 16)}` });
      }
      return;
    }
    // One notice per account per hour at most (idempotency key), on top of the sign-up limits.
    await sendExistingAccountNotice({ to: email, name: owner.name, idempotencyKey: `signup-existing/${String(owner._id)}/${Math.floor(Date.now() / 3600e3)}` });
  } catch {
    console.error(JSON.stringify({ event: 'signup', result: 'existing_notice_failed' }));
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // No default role: the person must choose Student or Instructor (lib/account-approval.js decideSignupRole).
    const { email, password, name, role } = body;
    // Where the new student was heading (for example a course they previewed); internal paths only.
    const next = safeNextPath(body.next);

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    if (role === undefined || role === null || role === '') {
      return res.status(400).json({ error: 'Choose Student or Instructor.', code: 'role_required' });
    }

    // Public signup creates students and instructors only. Admin accounts are provisioned by the
    // Super Admin through user management; Super Admin is set up by its own script.
    if (!PUBLIC_SIGNUP_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    // Email format and length, name, and the same password rule as password reset.
    const fields = checkSignupFields({ email, password, name });
    if (!fields.ok) {
      return res.status(fields.status).json({ error: fields.error, code: fields.code });
    }
    const emailNorm = fields.email;
    const nameTrim = fields.name;

    // Counted before the duplicate check, password hash and insert.
    const limit = await signupLimiter.consume({ ip: clientAddress(req), email: emailNorm, getDb });
    if (!limit.allowed) return sendRefusal(res, limit);

    const db = await getDb();
    const users = db.collection('users');

    const existingUser = await users.findOne({ email: emailNorm });
    // Hashed in both cases, so the answer takes about as long whether or not the address exists.
    const hashedPassword = await bcrypt.hash(password, 10);
    if (existingUser) {
      await notifyExistingOwner(db, emailNorm);
      return sendCheckEmail(res, { email: emailNorm, name: nameTrim, role });
    }

    // Approval is separate from verification and unchanged:
    // - Students: approved (they still verify their email, then complete onboarding)
    // - Instructors: pending until the Super Admin approves
    const status = role === 'student' ? 'approved' : 'pending';

    const now = new Date();
    const userId = new ObjectId();
    const verification = newVerification(userId, now);
    // Invited by a friend (lib/referrals.js): the invite link's code, from the body or the fo_ref cookie.
    const referrerId = await resolveReferrer(db, body.ref || referralCodeFromCookie(req.headers.cookie), { newUserId: String(userId) });
    await users.insertOne({
      _id: userId,
      email: emailNorm,
      password: hashedPassword,
      name: nameTrim,
      role,
      status,
      // New students must finish onboarding before using the app (lib/onboarding-gate.js). Set by
      // the server only; accounts created before this field existed are never held.
      ...(role === 'student' ? { onboardingRequired: true } : {}),
      // Unverified until the emailed link is opened; only the token's hash is stored.
      emailVerified: false,
      emailVerification: verification.fields,
      ...referralFields(referrerId, now),
      createdAt: now,
      updatedAt: now,
    });
    if (referrerId) appendSetCookie(res, clearedReferralCookie());

    // A failed send never fails the signup: the person can request a new link (generic answer).
    const sent = await sendEmailVerificationEmail({
      to: emailNorm,
      name: nameTrim,
      token: verification.token,
      expiresAt: verification.fields.expiresAt,
      idempotencyKey: `email-verification/${userId.toString()}/${verification.fields.tokenHash.slice(0, 16)}`,
      next,
    });
    console.log(JSON.stringify({ event: 'signup', verificationEmail: sent.ok ? 'sent' : 'not_sent' }));

    // No session for anyone until the address is verified.
    return sendCheckEmail(res, { email: emailNorm, name: nameTrim, role });
  } catch (error: any) {
    // A simultaneous sign-up for the same address won the unique index: same answer, no second account.
    if (isDuplicateKey(error)) {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      return sendCheckEmail(res, { email: String(body.email || '').trim().toLowerCase(), name: String(body.name || '').trim(), role: String(body.role || 'student') });
    }
    res.status(500).json(unexpectedBody('signup', error));
  }
}
