'use strict';

/**
 * The public course page (pages/courses/[id].tsx) for visitors and search engines
 * (docs/audits/FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md).
 *
 * Only a published, public course (lib/course-lifecycle.js publicCourseFilter, the catalogue's
 * rule) has a public page. What it shows is what the catalogue, the course builder's public course
 * details and the free preview already make public:
 *   - the course's title, level, category, cover, summary, description, learning objectives,
 *     prerequisites and estimated hours, as the course's authors wrote them
 *   - the curriculum outline: module and lesson titles only (the free preview page lists them too)
 *   - whether the course is free (every lesson is a free preview, lib/free-courses.js) and whether
 *     it has a free text preview (lib/lesson-preview.js), with that lesson's title
 *   - up to three other public courses, for links
 * No lesson body, lesson description, quiz, video, file, price, enrolment count, instructor
 * identity or rating is read for it. Plain JSON, so it can be page props.
 */

const C = require('./course-content');
const { findPreviewSources } = require('./lesson-preview');
const { publicSlugMap } = require('./course-slug');

const RELATED_LIMIT = 3;
const isCourseId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const str = (v) => (typeof v === 'string' ? v : '');

/** A stored HTML (or plain) description as paragraphs of plain text. */
function paragraphs(value) {
  const text = str(value);
  if (!text.trim()) return [];
  return text
    .split(/<\/(?:p|div|h[1-6]|li|blockquote)>|<br\s*\/?>|\n\s*\n/i)
    .map((part) => C.plainText(part))
    .filter((part) => part.length > 0)
    .slice(0, 20);
}

/** Up to `limit` other courses: same category first, then same level, then the catalogue order. */
function relatedCourses(course, others, limit = RELATED_LIMIT) {
  const score = (c) => (c.category && c.category === course.category ? 2 : 0) + (c.difficulty && c.difficulty === course.difficulty ? 1 : 0);
  return others
    .filter((c) => c.id !== course.id)
    .map((c, index) => ({ c, index, s: score(c) }))
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .slice(0, limit)
    .map(({ c }) => c);
}

/**
 * Loads one public course for its page, or null when the id is not a published, public course
 * (the page then behaves as before for signed-in members).
 */
async function loadPublicCourse(db, courseId, { publicFilter }) {
  if (!isCourseId(courseId)) return null;
  const { ObjectId } = require('mongodb');
  const course = await db.collection('courses').findOne(
    { ...publicFilter, _id: new ObjectId(courseId) },
    { projection: { title: 1, description: 1, summary: 1, objectives: 1, prerequisites: 1, estimatedHours: 1, category: 1, difficulty: 1, thumbnail: 1, modules: 1, textPreview: 1, updatedAt: 1 } },
  );
  if (!course) return null;
  const id = String(course._id);

  const [lessons, others, sources, slugs] = await Promise.all([
    db.collection('lessons').find({ courseId: id }, { projection: { courseId: 1, title: 1, order: 1, moduleId: 1, isFreePreview: 1 } }).toArray(),
    db.collection('courses').find({ ...publicFilter, _id: { $ne: course._id } }, { projection: { title: 1, category: 1, difficulty: 1, thumbnail: 1 } }).limit(50).toArray(),
    findPreviewSources(db, [course]).catch(() => new Map()),
    publicSlugMap(db, { publicFilter }),
  ]);

  const preview = sources.get(id) || null;
  const modules = C.curriculum(course, lessons)
    .map((m) => ({
      title: C.plainText(m.title || ''),
      lessons: m.lessons.map((l) => ({ title: C.plainText(l.title || ''), preview: Boolean(preview && String(l._id) === preview.lessonId) })).filter((l) => l.title),
    }))
    .filter((m) => m.lessons.length > 0);
  const lessonCount = modules.reduce((n, m) => n + m.lessons.length, 0);
  const updated = course.updatedAt ? new Date(course.updatedAt) : null;

  const summaryText = C.plainText(str(course.summary));
  const descriptionParagraphs = paragraphs(course.description);
  return {
    id,
    slug: slugs.get(id) || id,
    title: C.plainText(str(course.title)),
    category: str(course.category),
    difficulty: str(course.difficulty),
    thumbnail: str(course.thumbnail),
    summaryText,
    descriptionParagraphs,
    descriptionText: descriptionParagraphs.join(' '),
    objectives: Array.isArray(course.objectives) ? course.objectives.filter((o) => typeof o === 'string' && o.trim()).map((o) => C.plainText(o)).slice(0, 20) : [],
    prerequisites: C.plainText(str(course.prerequisites)),
    estimatedHours: typeof course.estimatedHours === 'number' && Number.isFinite(course.estimatedHours) && course.estimatedHours > 0 ? course.estimatedHours : null,
    modules,
    lessonCount,
    free: lessons.length > 0 && lessons.every((l) => l.isFreePreview === true),
    previewLessonTitle: preview ? preview.lessonTitle : null,
    updatedAt: updated && !Number.isNaN(updated.getTime()) ? updated.toISOString() : null,
    related: relatedCourses(
      { id, category: str(course.category), difficulty: str(course.difficulty) },
      others.map((c) => ({ id: String(c._id), slug: slugs.get(String(c._id)) || String(c._id), title: C.plainText(str(c.title)), category: str(c.category), difficulty: str(c.difficulty), thumbnail: str(c.thumbnail) })),
    ),
  };
}

module.exports = { RELATED_LIMIT, loadPublicCourse, paragraphs, relatedCourses };
