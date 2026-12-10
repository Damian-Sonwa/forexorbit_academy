/**
 * POST /api/auth/verify-email { token }
 * Verifies an email/password account's address with the single-use link from the verification
 * email (lib/email-verification.js). A POST (Origin and CSRF checked by the middleware); the page
 * /verify-email reads the token from the URL fragment, so it never reaches server logs. No session
 * is created here: the person signs in afterwards. A pending instructor becomes reviewable now, and
 * the Super Admin alone is told. Rate-limited per IP. Never logs the token.
 *
 * 200 { outcome: 'verified', pendingApproval } | 200 { outcome: 'already_verified' }
 * 410 { outcome: 'expired' } | 400 { outcome: 'invalid' }
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { verifyEmailToken } from '@/lib/email-verification';
import { notifySuperAdminOfPendingAccount } from '@/lib/pending-account-notice';
import { createAuthLimiter, sendRefusal } from '@/lib/auth-rate-limit';
import { clientAddress } from '@/lib/client-ip';
import { unexpectedBody } from '@/lib/public-error';

const limiter = createAuthLimiter([{ id: 'verify-email-ip', max: 30, parts: ['ip'] }]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const limit = await limiter.consume({ ip: clientAddress(req), getDb });
    if (!limit.allowed) return sendRefusal(res, limit);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const db = await getDb();
    const result = await verifyEmailToken(db, (body as { token?: unknown }).token);
    console.log(JSON.stringify({ event: 'email_verification', outcome: result.outcome }));
    if (result.outcome === 'verified') {
      const pendingApproval = result.user.status === 'pending';
      if (pendingApproval) await notifySuperAdminOfPendingAccount(db, result.user);
      return res.status(200).json({ outcome: 'verified', pendingApproval });
    }
    if (result.outcome === 'already_verified') return res.status(200).json({ outcome: 'already_verified' });
    if (result.outcome === 'expired') return res.status(410).json({ outcome: 'expired', error: 'This verification link has expired. Request a new one.' });
    return res.status(400).json({ outcome: 'invalid', error: 'This verification link is not valid. It may have been replaced by a newer one.' });
  } catch (error: unknown) {
    return res.status(500).json(unexpectedBody('verifyEmail', error));
  }
}
