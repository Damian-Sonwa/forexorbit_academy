/**
 * GET /api/courses/[id]/preview  (public; no account needed)
 *
 * The free text preview of a published, public course (lib/lesson-preview.js): the course card,
 * its outline (module and lesson titles) and the opening of one real lesson, cut on the server.
 * The rest of that lesson and every other lesson body are never part of this response; the full
 * lesson stays behind GET /api/lessons/[id] with its session, enrolment and role checks.
 * 404 when the course is not public, the preview is switched off, or no lesson qualifies.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { publicCourseFilter } from '@/lib/course-lifecycle';
import { loadCoursePreview } from '@/lib/lesson-preview';
import { unexpectedBody } from '@/lib/public-error';

/**
 * The same answer for every visitor, so it is kept in this process for a few minutes (an
 * instructor's edit shows within that time). Concurrent requests for a course share one read.
 */
const PREVIEW_CACHE_MS = 5 * 60 * 1000;
type Entry = { at: number; result: Awaited<ReturnType<typeof loadCoursePreview>> };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry['result']>>();

async function cachedPreview(id: string) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < PREVIEW_CACHE_MS) return hit.result;
  let work = pending.get(id);
  if (!work) {
    work = (async () => loadCoursePreview(await getDb(), id, { publicFilter: publicCourseFilter() }))();
    pending.set(id, work);
  }
  try {
    const result = await work;
    if (cache.size > 500) cache.clear();
    cache.set(id, { at: Date.now(), result });
    return result;
  } finally {
    pending.delete(id);
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  try {
    const key = String(id || '');
    if (!/^[a-f0-9]{24}$/i.test(key)) return res.status(404).json({ error: 'No free preview is available for this course.' });
    const result = await cachedPreview(key.toLowerCase());
    if (result.status !== 200) return res.status(404).json({ error: 'No free preview is available for this course.' });
    return res.status(200).json(result.body);
  } catch {
    console.error(JSON.stringify({ event: 'coursePreview', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api'));
  }
}
