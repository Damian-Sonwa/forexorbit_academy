'use strict';

/**
 * Free text lesson previews (docs/audits/FOREXORBIT_FREE_TEXT_LESSON_PREVIEW_IMPLEMENTATION.md).
 *
 * A visitor may read the opening of one real lesson per published course without an account. The
 * preview is cut from the lesson as stored, every time it is served, so it follows the lesson when
 * the instructor edits it. Nothing is written or invented: the blocks returned are the lesson's own
 * blocks (text cut only at the end of a paragraph or list item), in their original order.
 *
 * Boundary rule (buildLessonPreview; owner's choice, December 2026):
 *   - The preview is the lesson's overview: its opening up to and including the list under its
 *     "What you will learn" heading (also: "In this lesson", "Learning objectives", "Overview").
 *   - Without such a heading, the opening before the first level-2 section is shown.
 *   - Never more than 45% of the lesson (cut at a paragraph or list item if ever needed); a
 *     trailing heading or a line ending in ":" is dropped.
 *   - Video, file and link blocks are never part of a text preview.
 *   - A lesson under 400 words, or one without an overview or opening, has no preview: it is
 *     reported for review instead.
 *   - Every level-2 section after the overview is listed as "still to come" (titles only).
 *
 * Only this module's output reaches visitors (pages/api/courses/[id]/preview.ts and the preview
 * page). The full-lesson endpoints keep their own session, enrolment and role checks.
 */

const C = require('./course-content');

const MIN_LESSON_WORDS = 400;
/** The overview must carry at least this much (a heading and a few learning outcomes). */
const MIN_PREVIEW_WORDS = 12;
const TARGET_SHARE = 0.3;
const MAX_SHARE = 0.45;
/** How far into a course the automatic choice looks for an introductory lesson. */
const SOURCE_SEARCH_DEPTH = 3;
const UPCOMING_LIMIT = 12;
/** The lesson's overview heading; the preview ends after the list that follows it. */
const OVERVIEW_HEADING = /^(what you(?:'|’)?ll learn|what you will learn|in this lesson|learning (?:objectives|outcomes)|objectives|lesson overview|overview)\b/i;
const STOP_HEADING = /^(?:part\s+\d+\s*[:.-]\s*)?(summary|recap|key takeaways|takeaways|practice|practise|exercises?|final quiz|quiz|answers?|test yourself|homework|check your understanding)\b/i;
const TEXT_TYPES = new Set(['heading', 'text', 'callout', 'image', 'code', 'table', 'divider']);

const words = (s) => (String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%$€£¥/-]*/gu) || []).length;

function blockWords(block) {
  switch (block.type) {
    case 'heading': return words(block.text);
    case 'text': return words(C.deltaText(block.ops));
    case 'callout': return words(`${block.title || ''} ${block.text || ''}`);
    case 'table': return words((Array.isArray(block.rows) ? block.rows : []).flat().join(' ')) + words(block.caption);
    case 'code': return words(block.code || block.text);
    case 'image': return words(block.caption);
    default: return 0;
  }
}

/** The first `keep` lines of a Quill delta, cut right after a line break (formatting kept). */
function sliceOpsLines(ops, keep) {
  const out = [];
  let lines = 0;
  for (const op of Array.isArray(ops) ? ops : []) {
    if (lines >= keep) break;
    if (!op || typeof op.insert !== 'string') continue;
    let text = op.insert;
    let cut = -1;
    let idx = text.indexOf('\n');
    while (idx !== -1) {
      lines += 1;
      if (lines === keep) { cut = idx; break; }
      idx = text.indexOf('\n', idx + 1);
    }
    if (cut !== -1) text = text.slice(0, cut + 1);
    out.push(op.attributes ? { insert: text, attributes: op.attributes } : { insert: text });
  }
  return out;
}

/** Line texts of a delta (the text of each paragraph or list item, in order). */
function opsLines(ops) {
  const text = C.deltaText(ops);
  const parts = text.split('\n');
  if (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

/** Cut a text block to complete lines within `budget` words; drop a final line ending in ":". */
function trimTextBlock(block, budget) {
  const lines = opsLines(block.ops);
  let used = 0;
  let keep = 0;
  for (const line of lines) {
    const w = words(line);
    if (used + w > budget) break;
    used += w;
    keep += 1;
  }
  while (keep > 0 && /:\s*$/.test(lines[keep - 1])) { used -= words(lines[keep - 1]); keep -= 1; }
  if (!keep || used === 0) return null;
  return { block: { ...block, ops: sliceOpsLines(block.ops, keep) }, words: used };
}

const headingLabel = (b) => (b && b.type === 'heading' && typeof b.text === 'string' ? b.text : '');

/** Sections: the opening (blocks before the first level-2 heading), then one per level-2 heading. */
function sectionsOf(blocks) {
  const sections = [];
  let current = { heading: '', blocks: [], words: 0 };
  for (const block of blocks) {
    if (block.type === 'heading' && Number(block.level) === 2) {
      if (current.blocks.length) sections.push(current);
      current = { heading: block.text || '', blocks: [], words: 0 };
    }
    current.blocks.push(block);
    current.words += blockWords(block);
  }
  if (current.blocks.length) sections.push(current);
  return sections;
}

/** Remove trailing headings and dividers (a preview never ends on a title). */
function tidyEnd(blocks) {
  const list = [...blocks];
  while (list.length && (list[list.length - 1].type === 'heading' || list[list.length - 1].type === 'divider')) list.pop();
  return list;
}

// ---------------------------------------------------------------------------------------------
// Lessons written before the builder (stored HTML)
// ---------------------------------------------------------------------------------------------

const HTML_BLOCK = /<(\/?)(p|ul|ol|h[1-6]|table|blockquote|pre|figure|div|section)\b[^>]*>/gi;
const htmlText = (html) => C.plainText(html);

/** Top-level HTML chunks (paragraphs, lists, headings, tables...), in order. */
function htmlChunks(html) {
  const chunks = [];
  let depth = 0;
  let start = 0;
  let m;
  HTML_BLOCK.lastIndex = 0;
  while ((m = HTML_BLOCK.exec(html)) !== null) {
    if (m[1] !== '/') {
      if (depth === 0 && m.index > start && htmlText(html.slice(start, m.index)).trim()) chunks.push(html.slice(start, m.index));
      if (depth === 0) start = m.index;
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) { chunks.push(html.slice(start, m.index + m[0].length)); start = m.index + m[0].length; }
    }
  }
  if (htmlText(html.slice(start)).trim()) chunks.push(html.slice(start));
  return chunks;
}

function legacyPreview(html, totalWords) {
  const chunks = htmlChunks(html);
  const max = Math.floor(totalWords * MAX_SHARE);
  const target = Math.max(MIN_PREVIEW_WORDS, Math.floor(totalWords * TARGET_SHARE));
  const kept = [];
  let used = 0;
  for (const chunk of chunks) {
    const text = htmlText(chunk);
    if (/^<h[1-6]\b/i.test(chunk.trim()) && STOP_HEADING.test(text.trim())) break;
    const w = words(text);
    if (used + w > max) break;
    kept.push(chunk);
    used += w;
    if (used >= target && !/^<h[1-6]\b/i.test(chunk.trim())) break;
  }
  while (kept.length && (/^<h[1-6]\b/i.test(kept[kept.length - 1].trim()) || /:\s*$/.test(htmlText(kept[kept.length - 1]).trim()))) used -= words(htmlText(kept.pop()));
  return { html: kept.join(''), words: used };
}

// ---------------------------------------------------------------------------------------------
// One lesson
// ---------------------------------------------------------------------------------------------

/**
 * The preview of one stored lesson.
 * Returns { ok: true, blocks, legacyHtml, previewWords, totalWords, endsAfter, upcoming } or
 * { ok: false, code, reason, totalWords }.
 *   endsAfter  the last section heading included ('' when only the opening is shown)
 *   upcoming   level-2 headings of what follows in the lesson (titles only, for "still to come")
 */
function buildLessonPreview(lesson) {
  if (!lesson || typeof lesson !== 'object') return { ok: false, code: 'no_lesson', reason: 'No lesson.', totalWords: 0 };
  const all = C.lessonBlocks(lesson).filter((b) => C.blockHasContent(b, lesson));
  const textBlocks = all.filter((b) => TEXT_TYPES.has(b.type));
  const legacy = all.find((b) => b.type === 'legacy' && b.field === 'content') || all.find((b) => b.type === 'legacy');
  const legacyHtml = legacy && typeof lesson[legacy.field] === 'string' ? lesson[legacy.field] : '';
  const totalWords = textBlocks.reduce((s, b) => s + blockWords(b), 0) + (legacyHtml ? words(htmlText(legacyHtml)) : 0);
  if (totalWords < MIN_LESSON_WORDS) {
    return { ok: false, code: 'lesson_too_short', reason: `The lesson has ${totalWords} words of written content; a preview needs at least ${MIN_LESSON_WORDS}, so the opening would be most of the lesson.`, totalWords };
  }

  // A lesson written before the builder, with no text blocks: cut its HTML.
  if (!textBlocks.length && legacyHtml) {
    const cut = legacyPreview(legacyHtml, totalWords);
    if (cut.words < MIN_PREVIEW_WORDS) return { ok: false, code: 'no_natural_boundary', reason: 'No paragraph boundary gives a useful opening within the limit.', totalWords };
    return { ok: true, blocks: [], legacyHtml: cut.html, previewWords: cut.words, totalWords, endsAfter: '', upcoming: [] };
  }

  const max = Math.floor(totalWords * MAX_SHARE);
  const sections = sectionsOf(textBlocks);
  // The preview is the lesson's overview: everything up to and including its "What you will learn"
  // list (the owner's choice, December 2026). Without such a heading, the lesson's opening (the
  // blocks before its first level-2 section) is shown instead.
  let kept = [];
  let endsAfter = '';
  const overviewAt = textBlocks.findIndex((b) => b.type === 'heading' && OVERVIEW_HEADING.test(String(b.text || '').trim()));
  if (overviewAt !== -1) {
    let end = overviewAt + 1;
    while (end < textBlocks.length && textBlocks[end].type !== 'heading') end += 1;
    kept = textBlocks.slice(0, end);
    endsAfter = textBlocks[overviewAt].text;
  } else if (sections.length && !sections[0].heading) {
    kept = sections[0].blocks;
  }
  // A guard, never expected with an overview: no more than 45% of the lesson, cut at a line.
  if (kept.reduce((s, b) => s + blockWords(b), 0) > max) {
    const fitted = [];
    let used = 0;
    for (const block of kept) {
      const w = blockWords(block);
      if (used + w <= max) { fitted.push(block); used += w; continue; }
      if (block.type === 'text') {
        const part = trimTextBlock(block, max - used);
        if (part) fitted.push(part.block);
      }
      break;
    }
    kept = fitted;
  }
  const stoppedAt = kept.length && sections.length && !sections[0].heading ? 1 : 0;

  let blocks = tidyEnd(kept);
  // A final text block that ends by introducing something left out (": ") loses that line.
  const last = blocks[blocks.length - 1];
  if (last && last.type === 'text') {
    const lines = opsLines(last.ops);
    if (lines.length && /:\s*$/.test(lines[lines.length - 1])) {
      const trimmed = lines.length > 1 ? { ...last, ops: sliceOpsLines(last.ops, lines.length - 1) } : null;
      blocks = tidyEnd(trimmed ? [...blocks.slice(0, -1), trimmed] : blocks.slice(0, -1));
    }
  }
  const previewWords = blocks.reduce((s, b) => s + blockWords(b), 0);
  if (previewWords < MIN_PREVIEW_WORDS) {
    return { ok: false, code: 'no_overview', reason: 'The lesson has no "What you will learn" list or opening before its first section to show as a preview.', totalWords };
  }
  const upcoming = sections.slice(stoppedAt).map((s) => s.heading).filter(Boolean).slice(0, UPCOMING_LIMIT);
  return { ok: true, blocks, legacyHtml: '', previewWords, totalWords, endsAfter, upcoming };
}

// ---------------------------------------------------------------------------------------------
// One course
// ---------------------------------------------------------------------------------------------

/** The course's preview setting: on unless switched off; an optional chosen source lesson. */
function previewSetting(course) {
  const raw = course && course.textPreview && typeof course.textPreview === 'object' ? course.textPreview : {};
  return { enabled: raw.enabled !== false, lessonId: typeof raw.lessonId === 'string' && /^[a-f0-9]{24}$/i.test(raw.lessonId) ? raw.lessonId : null };
}

/**
 * Picks the source lesson and builds its preview. `lessons` are the course's lessons (any order).
 * Returns { ok: true, lesson, preview, position, total, moduleTitle } or { ok: false, code, reason, checked }.
 *   - switched off: { code: 'disabled' }
 *   - a chosen lesson is used if it can be previewed; otherwise the course is reported for review
 *     (never silently replaced by another lesson)
 *   - automatic: the first of the first three lessons, in course order, that can be previewed
 */
function choosePreview(course, lessons) {
  const setting = previewSetting(course);
  if (!setting.enabled) return { ok: false, code: 'disabled', reason: 'The free preview is switched off for this course.', checked: [] };
  const modules = C.curriculum(course, lessons || []);
  const ordered = modules.flatMap((m) => m.lessons.map((l) => ({ lesson: l, moduleTitle: C.plainText(m.title || '') })));
  if (!ordered.length) return { ok: false, code: 'no_lessons', reason: 'The course has no lessons.', checked: [] };
  const candidates = setting.lessonId
    ? ordered.filter((x) => String(x.lesson._id) === setting.lessonId)
    : ordered.slice(0, SOURCE_SEARCH_DEPTH);
  if (setting.lessonId && !candidates.length) return { ok: false, code: 'chosen_lesson_missing', reason: 'The lesson chosen for the preview is no longer in this course.', checked: [] };
  const checked = [];
  for (const item of candidates) {
    const preview = buildLessonPreview(item.lesson);
    checked.push({ lessonId: String(item.lesson._id), title: C.plainText(item.lesson.title || ''), ok: preview.ok, code: preview.ok ? null : preview.code, reason: preview.ok ? null : preview.reason, totalWords: preview.totalWords });
    if (preview.ok) {
      const position = ordered.findIndex((x) => x === item) + 1;
      return { ok: true, lesson: item.lesson, preview, position, total: ordered.length, moduleTitle: item.moduleTitle, modules };
    }
  }
  return {
    ok: false,
    code: 'needs_review',
    reason: setting.lessonId ? 'The chosen lesson has no suitable written content for a preview.' : `None of the first ${Math.min(SOURCE_SEARCH_DEPTH, ordered.length)} lessons has enough written content for a preview.`,
    checked,
  };
}

const LESSON_PREVIEW_PROJECTION = Object.freeze({ courseId: 1, title: 1, tagline: 1, titleSize: 1, order: 1, moduleId: 1, blocks: 1, contentFormat: 1, content: 1, description: 1, videoUrl: 1, pdfUrl: 1, resources: 1 });

/**
 * What a visitor may see for one course: the course card, its outline (module and lesson titles
 * only, which the public course page already lists) and the preview of one lesson. Nothing else
 * from any lesson body is included.
 */
/**
 * What the full lesson and course offer, as counts and titles only, so the page can describe it
 * truthfully: videos anywhere in the course, illustrations in this lesson, whether this lesson has
 * practice questions and a quiz, and the next lesson's title. No lesson content.
 */
function courseSupport(chosen) {
  const ordered = chosen.modules.flatMap((m) => m.lessons);
  // Lessons other than the preview's carry only their blocks' type/url/assetId (loadCoursePreview), so
  // only video blocks are checked there; the chosen lesson is complete.
  const videos = ordered.reduce((n, l) => n + C.lessonBlocks(l).filter((b) => b && b.type === 'video' && C.blockHasContent(b, l)).length, 0);
  const images = C.lessonBlocks(chosen.lesson).filter((b) => b && b.type === 'image' && C.blockHasContent(b, chosen.lesson)).length;
  const headings = chosen.preview.upcoming.join(' | ');
  const index = ordered.findIndex((l) => String(l._id) === String(chosen.lesson._id));
  const next = index >= 0 && index + 1 < ordered.length ? ordered[index + 1] : null;
  return {
    videos,
    images,
    practice: /\b(practi[cs]e|exercises?)\b/i.test(headings),
    quiz: /\bquiz\b/i.test(headings),
    nextLesson: next ? C.plainText(next.title || '') : null,
  };
}

function presentCoursePreview(course, chosen) {
  const lessonId = String(chosen.lesson._id);
  const { preview } = chosen;
  return {
    support: courseSupport(chosen),
    course: {
      id: String(course._id),
      title: C.plainText(course.title || ''),
      category: typeof course.category === 'string' ? course.category : '',
      difficulty: typeof course.difficulty === 'string' ? course.difficulty : '',
      // The course cover (public on the catalogue too), for the page's social preview image.
      thumbnail: typeof course.thumbnail === 'string' ? course.thumbnail : '',
    },
    outline: chosen.modules.map((m) => ({
      title: C.plainText(m.title || ''),
      lessons: m.lessons.map((l) => ({ title: C.plainText(l.title || ''), preview: String(l._id) === lessonId })),
    })),
    lesson: {
      id: lessonId,
      title: C.plainText(chosen.lesson.title || ''),
      tagline: typeof chosen.lesson.tagline === 'string' ? chosen.lesson.tagline : '',
      titleSize: ['large', 'display'].includes(chosen.lesson.titleSize) ? chosen.lesson.titleSize : 'standard',
      moduleTitle: chosen.moduleTitle,
      position: chosen.position,
      total: chosen.total,
    },
    preview: {
      blocks: preview.blocks,
      legacyHtml: preview.legacyHtml,
      previewWords: preview.previewWords,
      totalWords: preview.totalWords,
      upcoming: preview.upcoming,
    },
  };
}

/** What course order needs from a lesson: no body. */
const LESSON_OUTLINE_PROJECTION = Object.freeze({ courseId: 1, title: 1, order: 1, moduleId: 1 });

/**
 * Performance (December 2026): preview pages took up to 85 s in production. Every request read
 * every lesson of the course with LESSON_PREVIEW_PROJECTION, which includes the pre-builder fields
 * (content, description, resources) that a block lesson never uses but that old lessons still carry,
 * from a database in another region. Reads are now split:
 *   - outline + video facts for every lesson: titles, order, module, and only the type/url/assetId
 *     of each block (enough to count videos; no text, no images' data)
 *   - the block body of the preview's candidate lessons only
 *   - the pre-builder fields only for a candidate that has no blocks (an old-format lesson)
 * The preview built is identical: the same candidates, the same blocks, the same counts.
 */
const LESSON_SUPPORT_PROJECTION = Object.freeze({ courseId: 1, title: 1, order: 1, moduleId: 1, 'blocks.type': 1, 'blocks.url': 1, 'blocks.assetId': 1, videoUrl: 1 });
const LESSON_BLOCK_PROJECTION = Object.freeze({ courseId: 1, title: 1, tagline: 1, titleSize: 1, order: 1, moduleId: 1, blocks: 1, contentFormat: 1 });
const LESSON_LEGACY_PROJECTION = Object.freeze({ content: 1, description: 1, videoUrl: 1, pdfUrl: 1, resources: 1 });

/** Full preview bodies of the given lesson ids, reading pre-builder fields only where needed. */
async function readLessonBodies(db, ids) {
  if (!ids.length) return [];
  const lessons = db.collection('lessons');
  const bodies = await lessons.find({ _id: { $in: ids } }, { projection: LESSON_BLOCK_PROJECTION }).toArray();
  const old = bodies.filter((l) => !C.usesBlocks(l)).map((l) => l._id);
  if (!old.length) return bodies;
  const extra = new Map((await lessons.find({ _id: { $in: old } }, { projection: LESSON_LEGACY_PROJECTION }).toArray()).map((l) => [String(l._id), l]));
  return bodies.map((l) => (extra.has(String(l._id)) ? { ...extra.get(String(l._id)), ...l } : l));
}

/**
 * Loads the public preview of a course. Visitors see published, public courses only
 * (publicCourseFilter, the catalogue's rule). Returns { status: 200, body } or { status: 404 }.
 */
async function loadCoursePreview(db, courseId, { publicFilter }) {
  if (typeof courseId !== 'string' || !/^[a-f0-9]{24}$/i.test(courseId)) return { status: 404 };
  const { ObjectId } = require('mongodb');
  const course = await db.collection('courses').findOne({ ...publicFilter, _id: new ObjectId(courseId) }, { projection: { title: 1, category: 1, difficulty: 1, thumbnail: 1, modules: 1, textPreview: 1 } });
  if (!course) return { status: 404 };
  const outline = await db.collection('lessons').find({ courseId: String(course._id) }, { projection: LESSON_SUPPORT_PROJECTION }).toArray();
  const full = new Map((await readLessonBodies(db, previewCandidateIds(course, outline))).map((l) => [String(l._id), l]));
  // Candidates carry their full body; every other lesson only its outline and video facts.
  const lessons = outline.map((l) => full.get(String(l._id)) || l);
  const chosen = choosePreview(course, lessons);
  if (!chosen.ok) return { status: 404, code: chosen.code };
  return { status: 200, body: presentCoursePreview(course, chosen) };
}

/**
 * The lessons choosePreview may build a preview from, in course order: the instructor's chosen
 * lesson, or the first SOURCE_SEARCH_DEPTH lessons. No other lesson body is ever read by it.
 */
function previewCandidateIds(course, outlineLessons) {
  const setting = previewSetting(course);
  if (!setting.enabled) return [];
  const ordered = C.curriculum(course, outlineLessons || []).flatMap((m) => m.lessons);
  const picked = setting.lessonId ? ordered.filter((l) => String(l._id) === setting.lessonId) : ordered.slice(0, SOURCE_SEARCH_DEPTH);
  return picked.map((l) => l._id);
}

/**
 * For each course, the lesson its preview comes from (or none). Two reads: every lesson's outline
 * fields, then the bodies of the candidate lessons only. Reading every lesson body of every course
 * made the sitemap and the catalogue's preview list time out in production (December 2026). The
 * result is the same as choosePreview over full lessons: candidates are chosen by the same rule,
 * and lessons outside them are never built.
 */
async function findPreviewSources(db, courses) {
  const ids = courses.map((c) => String(c._id));
  const outline = ids.length ? await db.collection('lessons').find({ courseId: { $in: ids } }, { projection: LESSON_OUTLINE_PROJECTION }).toArray() : [];
  const byCourse = new Map(ids.map((id) => [id, []]));
  for (const l of outline) byCourse.get(String(l.courseId))?.push(l);
  const wanted = courses.flatMap((c) => previewCandidateIds(c, byCourse.get(String(c._id))));
  const full = new Map((await readLessonBodies(db, wanted)).map((l) => [String(l._id), l]));
  const out = new Map();
  for (const course of courses) {
    const lessons = (byCourse.get(String(course._id)) || []).map((l) => full.get(String(l._id)) || l);
    const chosen = choosePreview(course, lessons);
    if (chosen.ok) out.set(String(course._id), { lessonId: String(chosen.lesson._id), lessonTitle: C.plainText(chosen.lesson.title || '') });
  }
  return out;
}

/**
 * Published, public courses that have a free preview, with the source lesson's title. Used by the
 * catalogue and the sitemap; titles only.
 */
async function listPublicPreviews(db, { publicFilter, limit = 500 }) {
  const courses = await db.collection('courses').find(publicFilter, { projection: { modules: 1, textPreview: 1 } }).limit(limit).toArray();
  const sources = await findPreviewSources(db, courses);
  return courses.filter((c) => sources.has(String(c._id))).map((c) => ({ courseId: String(c._id), lessonTitle: sources.get(String(c._id)).lessonTitle }));
}

/**
 * The preview's state for the course builder (owners only): the setting, and either the lesson
 * and boundary visitors would see or why the course needs review. Plain JSON.
 */
function previewStatus(course, lessons) {
  const setting = previewSetting(course);
  const chosen = choosePreview(course, lessons);
  if (!chosen.ok) return { setting, ok: false, code: chosen.code, reason: chosen.reason, checked: chosen.checked };
  return {
    setting,
    ok: true,
    lessonId: String(chosen.lesson._id),
    lessonTitle: C.plainText(chosen.lesson.title || ''),
    position: chosen.position,
    previewWords: chosen.preview.previewWords,
    totalWords: chosen.preview.totalWords,
    endsAfter: chosen.preview.endsAfter,
    upcoming: chosen.preview.upcoming,
  };
}

/** The preview page's canonical address on the configured site origin (APP_ORIGIN), or null. */
function previewCanonicalUrl(courseId, env = process.env) {
  const { appOriginConfig } = require('./request-guard');
  const config = appOriginConfig(env);
  return config.ok && config.origin && /^[a-f0-9]{24}$/i.test(String(courseId)) ? `${config.origin}/courses/${courseId}/preview` : null;
}

/** First readable sentence(s) of a preview, for a page description (about 155 characters). */
function previewDescription(body) {
  const text = [];
  for (const b of body.preview.blocks) {
    if (b.type === 'text') text.push(...opsLines(b.ops).filter((l) => words(l) >= 8));
    if (text.length >= 2) break;
  }
  if (!text.length && body.preview.legacyHtml) text.push(htmlText(body.preview.legacyHtml));
  const joined = text.join(' ').replace(/\s+/g, ' ').trim();
  return joined.length > 158 ? `${joined.slice(0, 155).replace(/\s+\S*$/, '')}…` : joined;
}

module.exports = {
  LESSON_BLOCK_PROJECTION,
  LESSON_LEGACY_PROJECTION,
  LESSON_OUTLINE_PROJECTION,
  LESSON_SUPPORT_PROJECTION,
  LESSON_PREVIEW_PROJECTION,
  MAX_SHARE,
  MIN_LESSON_WORDS,
  MIN_PREVIEW_WORDS,
  TARGET_SHARE,
  blockWords,
  buildLessonPreview,
  choosePreview,
  findPreviewSources,
  readLessonBodies,
  listPublicPreviews,
  loadCoursePreview,
  presentCoursePreview,
  previewCanonicalUrl,
  previewCandidateIds,
  previewDescription,
  previewSetting,
  previewStatus,
  sliceOpsLines,
};
