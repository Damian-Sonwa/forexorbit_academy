/**
 * /robots.txt and /sitemap.xml (Phase 15; served here through rewrites in next.config.js).
 *
 * Both name the canonical production origin (lib/seo.js SITE_ORIGIN), the same one every page's
 * canonical URL uses, so the sitemap and the pages can never disagree. The sitemap lists the public
 * pages and published, public courses only (lib/course-lifecycle.js); no private page is ever
 * listed.
 *
 * The sitemap must answer quickly: a crawler that times out reports the sitemap as unreachable.
 * It is kept in this process for an hour, the preview lookup is given a time limit (without it the
 * sitemap still lists every course page), and concurrent requests share one build.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { listPublicPreviews } from '@/lib/lesson-preview';
import { publicCourseFilter } from '@/lib/course-lifecycle';
import { assignSlugs } from '@/lib/course-slug';
import { SITE_ORIGIN, robotsTxt, sitemapXml } from '@/lib/seo';

const SITEMAP_TTL_MS = 60 * 60 * 1000;
const PREVIEW_LOOKUP_MS = 8000;

type SitemapCourse = { id: string; slug?: string; updatedAt?: string; preview?: boolean };
let cached: { at: number; xml: string } | null = null;
let building: Promise<string> | null = null;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

async function buildSitemap(): Promise<string> {
  let courses: SitemapCourse[] = [];
  try {
    const db = await getDb();
    const rows = await db.collection('courses').find(publicCourseFilter(), { projection: { updatedAt: 1, title: 1, slug: 1 } }).limit(5000).toArray();
    let withPreview = new Set<string>();
    try {
      const previews = await withTimeout(listPublicPreviews(db, { publicFilter: publicCourseFilter() }), PREVIEW_LOOKUP_MS);
      withPreview = new Set(previews.map((p) => p.courseId));
    } catch {
      console.error(JSON.stringify({ event: 'sitemap', result: 'previews_unavailable' }));
    }
    const slugs = assignSlugs(rows);
    courses = rows.map((c) => {
      const id = String(c._id);
      const updated = c.updatedAt instanceof Date || typeof c.updatedAt === 'string' ? new Date(c.updatedAt) : null;
      return { id, slug: slugs.get(id), preview: withPreview.has(id), ...(updated && !Number.isNaN(updated.getTime()) ? { updatedAt: updated.toISOString() } : {}) };
    });
  } catch {
    console.error(JSON.stringify({ event: 'sitemap', result: 'catalog_unavailable' }));
    // The static pages are still listed; not cached, so the next request tries again.
    return sitemapXml(SITE_ORIGIN, []);
  }
  const xml = sitemapXml(SITE_ORIGIN, courses);
  cached = { at: Date.now(), xml };
  return xml;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  if (req.query.file === 'robots') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(robotsTxt(SITE_ORIGIN));
  }
  if (req.query.file === 'sitemap') {
    let xml: string;
    if (cached && Date.now() - cached.at < SITEMAP_TTL_MS) {
      xml = cached.xml;
    } else {
      building = building || buildSitemap().finally(() => { building = null; });
      xml = await building;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send(xml);
  }
  return res.status(404).end();
}
