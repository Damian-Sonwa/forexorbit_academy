/**
 * Free courses (lib/free-courses.js): a course whose every lesson is a free preview is free. The
 * catalogue says so, lists it first, and its card opens the course (visitors: sign-up) instead of a
 * preview.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { freeCourseIds, freeFirst } = require('../lib/free-courses');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function fakeDb(rows, { fail = false } = {}) {
  const calls = [];
  return {
    calls,
    collection: (name) => ({
      aggregate: (pipeline) => {
        calls.push({ name, pipeline });
        return { toArray: async () => { if (fail) throw new Error('down'); return rows; } };
      },
    }),
  };
}

test('free means every lesson is a free preview; a lookup failure means none are free', async () => {
  const db = fakeDb([
    { _id: 'a', total: 5, free: 5 },
    { _id: 'b', total: 5, free: 1 },
    { _id: 'c', total: 0, free: 0 },
  ]);
  const ids = await freeCourseIds(db, ['a', 'b', 'c', 'a']);
  assert.deepEqual([...ids], ['a']);
  const { name, pipeline } = db.calls[0];
  assert.equal(name, 'lessons');
  assert.deepEqual(pipeline[0], { $match: { courseId: { $in: ['a', 'b', 'c'] } } });
  assert.deepEqual(pipeline[1].$group.free, { $sum: { $cond: [{ $eq: ['$isFreePreview', true] }, 1, 0] } });
  assert.equal((await freeCourseIds(fakeDb([], { fail: true }), ['a'])).size, 0);
  assert.equal((await freeCourseIds(fakeDb([]), [])).size, 0);
});

test('free courses are listed first, the rest keep their order', () => {
  const out = freeFirst([{ id: 1 }, { id: 2, free: true }, { id: 3 }, { id: 4, free: true }]);
  assert.deepEqual(out.map((c) => c.id), [2, 4, 1, 3]);
});

test('catalogue: the API, the landing page and the library mark free courses', () => {
  const api = read('pages/api/courses/index.ts');
  assert.match(api, /const freeIds = await freeCourseIds\(db, coursesList\.map\(\(c\) => String\(c\._id\)\)\);/);
  assert.match(api, /res\.json\(freeFirst\(views\)\);/);
  assert.match(read('lib/public-catalog.ts'), /free: freeIds\.has\(id\),/);
  const card = read('components/CourseCard.tsx');
  assert.match(card, /data-testid="course-card-free">Free course</);
  assert.match(card, /const openHref = free && !isAuthenticated \? `\$\{signupHref\(`\/courses\/\$\{courseId\}`\)\}&role=student` : `\/courses\/\$\{courseId\}`;/);
  assert.match(card, /\{previewLesson && !course\.enrolled && !free && \(/, 'no preview link on a free course');
  const landing = read('pages/index.tsx');
  assert.match(landing, /data-testid="landing-free-badge">Free course</);
  assert.match(landing, /A whole free course: How to Spot Forex Scams/);
  assert.match(landing, /Saving lessons to read offline/);
  assert.match(read('pages/pricing.tsx'), /title: 'Offline reading'/);
  assert.match(read('pages/how-it-works.tsx'), /Start with How to Spot Forex Scams/);
});
