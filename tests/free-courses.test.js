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
  // Readable URLs (lib/course-slug.js): the card links to the slug when the course has one.
  assert.match(card, /const coursePath = `\/courses\/\$\{course\.slug \|\| courseId\}`;/);
  assert.match(card, /const openHref = free && !isAuthenticated \? `\$\{signupHref\(coursePath\)\}&role=student` : coursePath;/);
  assert.match(card, /\{previewLesson && !course\.enrolled && !free && \(/, 'no preview link on a free course');
  const landing = read('pages/index.tsx');
  assert.match(landing, /data-testid="landing-free-badge">Free course</);
  assert.match(landing, /A whole free course: How to Spot Forex Scams/);
  assert.match(landing, /Saving lessons to read offline/);
  assert.match(read('pages/pricing.tsx'), /title: 'Offline reading'/);
  assert.match(read('pages/how-it-works.tsx'), /Start with How to Spot Forex Scams/);
});

test('landing gallery: full rows first, the rest behind "View more" (opened in place, centred); no preview line or instructors list', () => {
  const landing = read('pages/index.tsx');
  assert.match(landing, /<div id="landing-course-grid" className="mt-8 grid gap-6 md:grid-cols-4 xl:grid-cols-6" data-testid="landing-course-grid">\s*\{gallery\.map\(\(course, i\) => \{/);
  assert.match(landing, /className=\{`h-full md:col-span-2 \$\{galleryPlacement\(i, gallery\.length\)\} \$\{waiting\}/);
  assert.match(landing, /const expanded = showAll \|\| filtering;/, 'searching shows every match');
  assert.match(landing, /i >= gallery\.length - moreOnTablet \? 'md:hidden' : ''/);
  assert.match(landing, /data-testid="landing-view-more"/);
  assert.match(landing, /aria-expanded=\{showAll\}\s*aria-controls="landing-course-grid"/);
  assert.ok(!landing.includes('landing-all-courses'), 'no link away to the library');
  assert.ok(!landing.includes('Free preview: '), 'the "Free preview: <lesson>" line is gone');
  assert.ok(!landing.includes('People who teach the chart') && !landing.includes("'/instructors'"), 'the instructors section and its request are gone');
  // galleryPlacement for 1..10 courses: the last row's cards sit in the middle of the row.
  const src = landing.slice(landing.indexOf('function galleryPlacement'), landing.indexOf('const METHOD'));
  const ts = require('typescript');
  const galleryPlacement = new Function(`${ts.transpile(src)}; return galleryPlacement;`)();
  for (let n = 1; n <= 10; n += 1) {
    for (const [perRow, prefix, half] of [[2, 'md', 4], [3, 'xl', 6]]) {
      const lastRow = n % perRow || perRow;
      const first = n - lastRow;
      const start = (galleryPlacement(first, n).match(new RegExp(`${prefix}:col-start-(\\d)`)) || [])[1];
      // Empty half-columns either side of the last row are equal.
      const begin = start ? Number(start) : 1;
      const used = lastRow * 2;
      assert.equal((begin - 1) * 2 + used, half, `${n} courses, ${perRow} a row: centred`);
    }
  }
  assert.match(read('styles/landing.css'), /\.lx-home-hero \.lx-contours \{/, 'phones: the homepage lines reach the copy');
  assert.match(landing, /<section className="lx-stage lx-home-hero relative mx-2 mt-2 overflow-hidden/, 'the hero is the inset stage');
  assert.match(read('pages/dashboard.tsx'), /<Disclosure title=\{extras \? 'Reminders and consultations' : 'Reminders'\}[^>]*defaultOpen testId="reminders-disclosure">/, 'reminders open by default, closable');
});
