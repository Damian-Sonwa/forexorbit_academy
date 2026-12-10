/**
 * POST /api/auth/verify-email/resend { email }
 * Sends a new verification link to an unverified email/password account. The answer is the same
 * whether or not the address is registered, verified, or cooling down, so it reveals nothing.
 * Limited per IP and per address (shared limiter) and to one email per minute per account
 * (lib/email-verification.js). The new link replaces the old one. Tokens are never logged.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { reissueVerification } from '@/lib/email-verification';
import { sendEmailVerificationEmail } from '@/lib/email';
import { createAuthLimiter, normalizeEmail, sendRefusal } from '@/lib/auth-rate-limit';
import { isValidEmail } from '@/lib/email-address';
import { clientAddress } from '@/lib/client-ip';
import { unexpectedBody } from '@/lib/public-error';

const limiter = createAuthLimiter([
  { id: 'verify-resend-ip', max: 10, parts: ['ip'] },
  { id: 'verify-resend-email', max: 3, parts: ['email'] },
]);

const RESEND_ANSWER = 'If an account with that address is waiting for verification, we have sent a new link. Check your inbox and spam folder.';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = normalizeEmail((body as { email?: unknown }).email);
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.', code: 'invalid_email' });
    const limit = await limiter.consume({ ip: clientAddress(req), email, getDb });
    if (!limit.allowed) return sendRefusal(res, limit);
    const db = await getDb();
    const issued = await reissueVerification(db, email);
    if (issued.sent) {
      const sent = await sendEmailVerificationEmail({
        to: issued.user.email,
        name: issued.user.name,
        token: issued.token,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        idempotencyKey: `email-verification/${String(issued.user._id)}/${issued.tokenHash.slice(0, 16)}`,
      });
      console.log(JSON.stringify({ event: 'email_verification_resend', result: sent.ok ? 'sent' : 'not_sent' }));
    }
    return res.status(200).json({ message: RESEND_ANSWER });
  } catch (error: unknown) {
    return res.status(500).json(unexpectedBody('verifyEmailResend', error));
  }
}
