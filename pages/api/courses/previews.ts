/**
 * GET /api/courses/previews  (public; no account needed)
 *
 * Which published, public courses have a free text preview, and the title of the lesson it comes
 * from, so the catalogue can link to it. Titles only: no lesson content. Computed from the stored
 * lessons (lib/lesson-preview.js listPublicPreviews) and kept for five minutes in this process, since
 * it reads every public course's lessons and the answer is the same for every visitor.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { publicCourseFilter } from '@/lib/course-lifecycle';
import { listPublicPreviews } from '@/lib/lesson-preview';
import { unexpectedBody } from '@/lib/public-error';

type Row = { courseId: string; lessonTitle: string };
const TTL_MS = 5 * 60_000;
let pending: Promise<Row[]> | null = null;
let cached: { at: number; rows: Row[] } | null = null;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    if (!cached || Date.now() - cached.at > TTL_MS) {
      pending = pending || (async () => listPublicPreviews(await getDb(), { publicFilter: publicCourseFilter() }))().finally(() => { pending = null; });
      cached = { at: Date.now(), rows: await pending };
    }
    return res.status(200).json({ previews: cached.rows });
  } catch {
    console.error(JSON.stringify({ event: 'coursePreviewList', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api'));
  }
}
