/**
 * PUT /api/admin/video-credits/:videoId  { creatorName, creatorChannelUrl, originalVideoUrl, title? }
 * (admins and the Super Admin)
 *
 * Staff credit for one YouTube video (lib/video-credit.js saveManualCredit): source 'manual'. An empty
 * name returns the video to "needs review" and lessons show the neutral placeholder. The channel link
 * must be a YouTube channel address; the original video a YouTube video link. Every change is
 * written to the admin audit log (entity type video_credit).
 */
import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { allowRequest, authoringLimiter } from '@/lib/content-rate-limit';
import { setPrivateNoStore } from '@/lib/lesson-documents';
import { unexpectedBody } from '@/lib/public-error';
import { saveManualCredit } from '@/lib/video-credit';

async function handler(req: AuthRequest, res: NextApiResponse) {
  setPrivateNoStore(res);
  if (req.method !== 'PUT') {
    res.setHeader('Allow', 'PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!(await allowRequest(authoringLimiter, { userId: req.user!.userId, res, getDb }))) return;
  const videoId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
  try {
    const db = await getDb();
    const result = await saveManualCredit(db, videoId, req.body, { actor: { userId: req.user!.userId, email: req.user!.email, role: req.user!.role } });
    if (!result.ok) return res.status(result.status).json({ error: result.error, field: result.field });
    return res.json({ credit: result.credit });
  } catch (err: unknown) {
    console.error(JSON.stringify({ event: 'videoCreditSave', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api', err));
  }
}

export default withAuth(handler, ['admin', 'superadmin']);
