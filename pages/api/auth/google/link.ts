/**
 * GET    /api/auth/google/link -> { linked, email, hasPassword }  (own account)
 * DELETE /api/auth/google/link  disconnects Google, only when the account has a password, so the
 *                               owner can never lock themselves out.
 * Connecting is POST /api/auth/google/start { mode: 'link' } followed by Google's consent.
 */
import type { NextApiResponse } from 'next';
import { withAuth, type AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { googleLinkStatus, unlinkGoogle } from '@/lib/google-oauth';
import { unexpectedBody } from '@/lib/public-error';

export default withAuth(async (req: AuthRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const db = await getDb();
    if (req.method === 'GET') {
      res.status(200).json(await googleLinkStatus(db, req.user!.userId));
      return;
    }
    if (req.method === 'DELETE') {
      const result = await unlinkGoogle(db, req.user!.userId);
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error || 'Not possible.', code: result.code });
        return;
      }
      console.log(JSON.stringify({ event: 'google_oauth', outcome: 'unlinked' }));
      res.status(200).json({ linked: false });
      return;
    }
    res.setHeader('Allow', 'GET, DELETE');
    res.status(405).json({ error: 'Method not allowed' });
  } catch (error: unknown) {
    res.status(500).json(unexpectedBody('googleLink', error));
  }
}, undefined, { duringOnboarding: true });
