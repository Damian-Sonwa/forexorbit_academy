'use strict';

/**
 * Readable course URLs: /courses/<slug> (and /courses/<slug>/preview) instead of the database id
 * (docs/audits/FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md, "Readable URLs").
 *
 * Rules:
 *   - A course's slug is its stored `slug` field. It is written once, when the course is first
 *     published (POST /api/courses/:id/status) or by scripts/course-slugs.js for courses published
 *     before slugs existed, and it never changes afterwards, so a title edit does not break links.
 *   - A public course without a stored slug (before the backfill runs) gets one derived from its
 *     title, with the SAME rule the backfill uses, so the URL does not change when it is stored.
 *   - Two courses that would share a slug: the later one gets a short suffix from its id
 *     ("-" + the last 6 characters), deterministic and unique.
 *   - Old id URLs keep working: a public course's id URL redirects permanently to its slug URL.
 *     Signed-in areas (lessons, dashboards, payments) keep id URLs; they are not indexed.
 * A slug is never 24 hex characters, so a slug and an id can never be confused.
 */

const MAX_SLUG = 80;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isCourseId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);

function isValidSlug(value) {
  return typeof value === 'string' && value.length <= MAX_SLUG && SLUG_RE.test(value) && !isCourseId(value);
}

/** "Algorithmic Trading & Automation" -> "algorithmic-trading-and-automation". */
function slugify(title) {
  let s = (typeof title === 'string' ? title : '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > MAX_SLUG - 7) s = s.slice(0, MAX_SLUG - 7).replace(/-[^-]*$/, '') || s.slice(0, MAX_SLUG - 7);
  s = s.replace(/-+$/g, '');
  return s && !isCourseId(s) ? s : 'course';
}

const withSuffix = (base, id) => `${base}-${String(id).slice(-6).toLowerCase()}`;

/**
 * Slugs for a set of courses ({ _id|id, title, slug? }), oldest id first wins a derived slug.
 * Returns Map(id -> slug). Stored slugs are used as they are.
 */
function assignSlugs(courses) {
  const rows = courses.map((c) => ({ id: String(c._id ?? c.id), title: c.title, stored: isValidSlug(c.slug) ? c.slug : null }));
  const out = new Map();
  const taken = new Set(rows.filter((r) => r.stored).map((r) => r.stored));
  for (const r of rows) if (r.stored) out.set(r.id, r.stored);
  for (const r of [...rows].filter((x) => !x.stored).sort((a, b) => a.id.localeCompare(b.id))) {
    const base = slugify(r.title);
    const slug = taken.has(base) ? withSuffix(base, r.id) : base;
    taken.add(slug);
    out.set(r.id, slug);
  }
  return out;
}

/** The path segment for a course link: its slug when known, otherwise its id. */
function coursePathSegment(course) {
  return isValidSlug(course && course.slug) ? course.slug : String((course && (course.id ?? course._id)) || '');
}

/** Slugs for every public course (one small query). */
async function publicSlugMap(db, { publicFilter }) {
  const rows = await db.collection('courses').find(publicFilter, { projection: { title: 1, slug: 1 } }).limit(5000).toArray();
  return assignSlugs(rows);
}

/**
 * What a /courses/<ref> URL means:
 *   { kind: 'public', id, slug, canonical: boolean }  a public course; canonical = ref is its slug
 *   { kind: 'stored', id }                            a stored slug of a course that is not public
 *                                                      (archived, back in draft): its id URL serves members
 *   { kind: 'id', id }                                an id that is not a public course (member view)
 *   null                                               nothing
 */
async function resolveCourseRef(db, ref, { publicFilter }) {
  if (typeof ref !== 'string' || !ref) return null;
  const slugs = await publicSlugMap(db, { publicFilter });
  if (isCourseId(ref)) {
    const id = ref.toLowerCase();
    return slugs.has(id) ? { kind: 'public', id, slug: slugs.get(id), canonical: false } : { kind: 'id', id };
  }
  if (!isValidSlug(ref)) return null;
  for (const [id, slug] of slugs) if (slug === ref) return { kind: 'public', id, slug, canonical: true };
  const stored = await db.collection('courses').findOne({ slug: ref }, { projection: { _id: 1 } });
  return stored ? { kind: 'stored', id: String(stored._id) } : null;
}

/**
 * The slug to store for a course: the one its public URL already uses when it is public (so the
 * URL does not change), otherwise its title's slug, with the id suffix when another course already
 * stores that slug.
 */
async function slugToStore(db, course, { publicFilter }) {
  if (isValidSlug(course.slug)) return course.slug;
  const id = String(course._id);
  const live = await publicSlugMap(db, { publicFilter });
  const current = live.get(id);
  if (current) {
    const stored = await db.collection('courses').findOne({ slug: current, _id: { $ne: course._id } }, { projection: { _id: 1 } });
    if (!stored) return current;
  }
  const base = slugify(course.title);
  // Taken: stored by another course, or the live (derived) slug of another public course.
  const usedLive = [...live].some(([other, slug]) => other !== id && slug === base);
  const clash = usedLive || (await db.collection('courses').findOne({ slug: base, _id: { $ne: course._id } }, { projection: { _id: 1 } }));
  return clash ? withSuffix(base, id) : base;
}

module.exports = { MAX_SLUG, assignSlugs, coursePathSegment, isValidSlug, publicSlugMap, resolveCourseRef, slugToStore, slugify };
