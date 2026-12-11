/**
 * GET /api/referrals/me: the signed-in account's invite link and referral results (lib/referrals.js):
 * friends credited (signed up with the link and completed a first lesson), friends still pending,
 * points earned, and whether the Ambassador badge is earned. Own account only.
 */
import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { referralSummary } from '@/lib/referrals';
import { unexpectedBody } from '@/lib/public-error';

async function handler(req: AuthRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const summary = await referralSummary(await getDb(), req.user!.userId);
    if (!summary) return res.status(404).json({ error: 'Account not found' });
    return res.status(200).json({ ...summary, invitePath: `/signup?ref=${summary.code}` });
  } catch {
    console.error(JSON.stringify({ event: 'referralSummary', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api'));
  }
}

export default withAuth(handler);
