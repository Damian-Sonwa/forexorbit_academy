/**
 * /robots.txt, /sitemap.xml, /llms.txt and /indexnow-key.txt (served here through rewrites in
 * next.config.js).
 *
 * All name the canonical production origin (lib/seo.js SITE_ORIGIN), the same one every page's
 * canonical URL uses, so they and the pages can never disagree. The sitemap and llms.txt list the
 * public pages and published, public courses only (lib/course-lifecycle.js); no private page is ever
 * listed.
 *
 * Both must answer quickly: a crawler that times out reports the file as unreachable. The course
 * catalogue they share is kept in this process for an hour, the preview lookup is given a time limit
 * (without it every course page is still listed), and concurrent requests share one build.
 *
 * /indexnow-key.txt returns the IndexNow key (lib/indexnow.js) so search engines can verify
 * submissions; 404 when no key is configured.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { listPublicPreviews } from '@/lib/lesson-preview';
import { publicCourseFilter } from '@/lib/course-lifecycle';
import { assignSlugs } from '@/lib/course-slug';
import { COURSE_PRICE_LABEL } from '@/lib/course-price';
import { indexNowKey } from '@/lib/indexnow';
import { SITE_ORIGIN, llmsTxt, robotsTxt, sitemapXml } from '@/lib/seo';

const CATALOG_TTL_MS = 60 * 60 * 1000;
const PREVIEW_LOOKUP_MS = 8000;

type CatalogCourse = { id: string; slug?: string; title?: string; description?: string; difficulty?: string; updatedAt?: string; preview?: boolean };
let cached: { at: number; courses: CatalogCourse[] } | null = null;
let building: Promise<CatalogCourse[] | null> | null = null;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** Published, public courses; null when the database is unavailable (not cached, so the next request retries). */
async function buildCatalog(): Promise<CatalogCourse[] | null> {
  try {
    const db = await getDb();
    const rows = await db.collection('courses').find(publicCourseFilter(), { projection: { updatedAt: 1, title: 1, slug: 1, description: 1, difficulty: 1 } }).limit(5000).toArray();
    let withPreview = new Set<string>();
    try {
      const previews = await withTimeout(listPublicPreviews(db, { publicFilter: publicCourseFilter() }), PREVIEW_LOOKUP_MS);
      withPreview = new Set(previews.map((p) => p.courseId));
    } catch {
      console.error(JSON.stringify({ event: 'sitemap', result: 'previews_unavailable' }));
    }
    const slugs = assignSlugs(rows);
    const courses = rows.map((c) => {
      const id = String(c._id);
      const updated = c.updatedAt instanceof Date || typeof c.updatedAt === 'string' ? new Date(c.updatedAt) : null;
      return {
        id,
        slug: slugs.get(id),
        title: typeof c.title === 'string' ? c.title : '',
        description: typeof c.description === 'string' ? c.description : '',
        difficulty: typeof c.difficulty === 'string' ? c.difficulty : '',
        preview: withPreview.has(id),
        ...(updated && !Number.isNaN(updated.getTime()) ? { updatedAt: updated.toISOString() } : {}),
      };
    });
    cached = { at: Date.now(), courses };
    return courses;
  } catch {
    console.error(JSON.stringify({ event: 'sitemap', result: 'catalog_unavailable' }));
    return null;
  }
}

async function catalog(): Promise<CatalogCourse[]> {
  if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.courses;
  building = building || buildCatalog().finally(() => { building = null; });
  // The static pages are still listed when the catalogue is unavailable.
  return (await building) || [];
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  switch (req.query.file) {
    case 'robots':
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(robotsTxt(SITE_ORIGIN));
    case 'sitemap':
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.status(200).send(sitemapXml(SITE_ORIGIN, await catalog()));
    case 'llms':
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.status(200).send(llmsTxt(SITE_ORIGIN, await catalog(), { priceLabel: COURSE_PRICE_LABEL }));
    case 'indexnow-key': {
      const key = indexNowKey();
      if (!key) return res.status(404).end();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(key);
    }
    default:
      return res.status(404).end();
  }
}
