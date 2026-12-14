/**
 * Public course catalog for the pre-rendered landing page (pages/index.tsx getStaticProps).
 * Reads only the fields the catalog cards show and turns each description into a short
 * plain-text preview, so the page HTML stays small however long the course descriptions are.
 * Published courses only (lib/course-lifecycle.js): drafts, courses in review and archived
 * courses never appear on the public page.
 */
import type { Db } from 'mongodb';
import { previewText } from '@/lib/plain-text';
import { publicCourseFilter } from '@/lib/course-lifecycle';
import { freeCourseIds, freeFirst } from '@/lib/free-courses';
import { assignSlugs } from '@/lib/course-slug';

/** Characters of description kept for a card; the card shows about three lines. */
export const CATALOG_PREVIEW_CHARS = 280;

export interface PublicCatalogCourse {
  _id: string;
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  thumbnail: string;
  /** Every lesson is a free preview (lib/free-courses.js). Free courses are listed first. */
  free: boolean;
  /** Readable URL segment (lib/course-slug.js). */
  slug: string;
}

export async function loadPublicCatalog(db: Pick<Db, 'collection'>): Promise<PublicCatalogCourse[]> {
  const rows = await db.collection('courses')
    .find(publicCourseFilter(), { projection: { title: 1, description: 1, category: 1, difficulty: 1, thumbnail: 1, slug: 1 } })
    .toArray();
  const freeIds = await freeCourseIds(db, rows.map((row) => String(row._id)));
  const slugs = assignSlugs(rows);
  return freeFirst(rows.map((row) => {
    const id = String(row._id);
    const preview = previewText(typeof row.description === 'string' ? row.description : '');
    return {
      _id: id,
      id,
      title: typeof row.title === 'string' ? row.title : '',
      description: preview.length > CATALOG_PREVIEW_CHARS ? `${preview.slice(0, CATALOG_PREVIEW_CHARS).trimEnd()}…` : preview,
      category: typeof row.category === 'string' ? row.category : '',
      difficulty: typeof row.difficulty === 'string' ? row.difficulty : '',
      thumbnail: typeof row.thumbnail === 'string' ? row.thumbnail : '',
      free: freeIds.has(id),
      slug: slugs.get(id) || id,
    };
  }));
}
