/**
 * GET /api/admin/video-credits  (admins and the Super Admin)
 * Every video every lesson embeds, with its course, lesson and creator credit (lib/video-credit.js).
 * Read-only; edits go to PUT /api/admin/video-credits/:videoId, YouTube lookups to POST …/lookup.
 */
import { adminRoute } from '@/lib/admin-route';
import { videoInventory } from '@/lib/video-credit';

export default adminRoute('videoCreditInventory', async (_req, db) => ({ ok: true, ...(await videoInventory(db)) }));
