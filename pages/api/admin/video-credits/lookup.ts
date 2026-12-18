/**
 * POST /api/admin/video-credits/lookup  { videoIds: string[] }  (admins and the Super Admin)
 *
 * Asks YouTube's official oEmbed endpoint who published each video (at most 50 per request) and
 * stores the answer where it may: credits entered by staff or taken from existing data are never
 * replaced (lib/video-credit.js mergeLookup). Videos YouTube reports as private, removed or not
 * embeddable are marked unavailable; nothing is guessed.
 */
import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { adminExportLimiter, allowRequest } from '@/lib/content-rate-limit';
import { setPrivateNoStore } from '@/lib/lesson-documents';
import { unexpectedBody } from '@/lib/public-error';
import { lookupCredits } from '@/lib/video-credit';

async function handler(req: AuthRequest, res: NextApiResponse) {
  setPrivateNoStore(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!(await allowRequest(adminExportLimiter, { userId: req.user!.userId, res, getDb }))) return;
  const ids = req.body && Array.isArray(req.body.videoIds) ? req.body.videoIds.filter((x: unknown) => typeof x === 'string') : [];
  if (!ids.length) return res.status(400).json({ error: 'Choose at least one video to look up.' });
  try {
    const db = await getDb();
    const results = await lookupCredits(db, ids, { actor: { userId: req.user!.userId, email: req.user!.email, role: req.user!.role } });
    return res.json({ results });
  } catch (err: unknown) {
    console.error(JSON.stringify({ event: 'videoCreditLookup', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api', err));
  }
}

export default withAuth(handler, ['admin', 'superadmin']);
