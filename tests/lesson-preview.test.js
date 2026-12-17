/**
 * Free text lesson previews (lib/lesson-preview.js, pages/api/courses/[id]/preview.ts,
 * pages/courses/[id]/preview.tsx). The preview is the lesson's own opening, cut at a natural
 * boundary on the server; nothing beyond the boundary reaches a visitor.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { ObjectId } = require('mongodb');
const P = require('../lib/lesson-preview');
const C = require('../lib/course-content');
const { publicCourseFilter } = require('../lib/course-lifecycle');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// A lesson with the structure of the academy's written lessons: an opening, "Part" sections with
// paragraphs, lists, a table and callouts, then Summary, Practice and Final quiz.
const para = (marker, n = 60) => `${marker} ${Array.from({ length: n - 1 }, (_, i) => `word${i}`).join(' ')}.`;
const text = (id, lines) => ({ id, type: 'text', ops: lines.flatMap((l) => (typeof l === 'string' ? [{ insert: l }, { insert: '\n' }] : [{ insert: l.text }, { insert: '\n', attributes: l.attributes }])) });
const heading = (id, t, level = 2) => ({ id, type: 'heading', text: t, level });
function realisticLesson(extra = {}) {
  return {
    _id: new ObjectId(),
    title: 'Introduction to Forex',
    contentFormat: 'blocks',
    blocks: [
      text('b01', ['Beginner lesson · about 15 minutes']),
      heading('b02', 'What you will learn', 3),
      text('b03', [{ text: 'What Forex is', attributes: { list: 'bullet' } }, { text: 'Why the market is so large', attributes: { list: 'bullet' } }]),
      heading('b04', 'Part 1: What Forex means'),
      text('b05', [para('OPENINGPART1', 120), para('SECONDPARA', 60)]),
      { id: 'b06', type: 'table', rows: [['Dollars per pound', 'Your £300 becomes'], ['$1.20', '$360']], header: true, caption: '' },
      heading('b07', 'Part 2: The size of the market'),
      text('b08', [para('PART2TEXT', 140)]),
      { id: 'b09', type: 'video', url: 'https://www.youtube.com/watch?v=x', caption: '' },
      { id: 'b10', type: 'callout', tone: 'tip', title: 'Advice', text: para('CALLOUTPART2', 20) },
      heading('b11', 'Part 3: How the market works'),
      text('b12', [para('PART3SECRET', 220)]),
      heading('b13', 'Part 4: Participants'),
      text('b14', [para('PART4SECRET', 200)]),
      heading('b15', 'Summary'),
      { id: 'b16', type: 'callout', tone: 'key', title: '', text: para('SUMMARYSECRET', 60) },
      heading('b17', 'Practice'),
      text('b18', [{ text: para('PRACTICESECRET', 30), attributes: { list: 'ordered' } }]),
      heading('b19', 'Final quiz'),
      text('b20', ['Take the quiz.']),
    ],
    ...extra,
  };
}

test('the preview is the lesson\'s overview: it ends after "What you will learn"; every part after it is listed, not shown', () => {
  const lesson = realisticLesson();
  const r = P.buildLessonPreview(lesson);
  assert.equal(r.ok, true);
  assert.deepEqual(r.blocks.map((b) => b.id), ['b01', 'b02', 'b03'], 'the opening line, the heading and its list');
  for (const b of r.blocks) assert.deepEqual(b, lesson.blocks.find((x) => x.id === b.id), `${b.id} unchanged`);
  assert.equal(r.endsAfter, 'What you will learn');
  const json = JSON.stringify(r.blocks);
  for (const secret of ['OPENINGPART1', 'PART2TEXT', 'PART3SECRET', 'PART4SECRET', 'SUMMARYSECRET', 'PRACTICESECRET']) assert.ok(!json.includes(secret), secret);
  assert.ok(r.previewWords / r.totalWords <= P.MAX_SHARE);
  assert.deepEqual(r.upcoming, ['Part 1: What Forex means', 'Part 2: The size of the market', 'Part 3: How the market works', 'Part 4: Participants', 'Summary', 'Practice', 'Final quiz']);
  // Other wordings of the overview heading work too.
  const alt = realisticLesson();
  alt.blocks[1] = heading('b02', 'In this lesson', 3);
  assert.equal(P.buildLessonPreview(alt).endsAfter, 'In this lesson');
});

test('without an overview heading the opening before the first section is shown; never more than 45%, cut at a line', () => {
  const noOverview = realisticLesson();
  noOverview.blocks = noOverview.blocks.filter((b) => b.id !== 'b02');
  const r0 = P.buildLessonPreview(noOverview);
  assert.equal(r0.ok, true);
  assert.deepEqual(r0.blocks.map((b) => b.id), ['b01', 'b03']);
  const startsWithPart = { _id: 'p', contentFormat: 'blocks', blocks: [heading('h1', 'Part 1: Everything'), text('t1', [para('ONLY', 600)])] };
  assert.equal(P.buildLessonPreview(startsWithPart).code, 'no_overview', 'nothing invented when there is no opening');
  const long = { _id: 'x', contentFormat: 'blocks', blocks: [
    heading('h0', 'What you will learn', 3),
    text('t1', [para('ONE', 150), para('TWO', 150), 'Here is the table you need:', para('THREE', 300), { text: para('FOUR', 200), attributes: { list: 'bullet' } }]),
  ] };
  const r = P.buildLessonPreview(long);
  assert.equal(r.ok, true);
  const lines = C.deltaText(r.blocks[r.blocks.length - 1].ops).split('\n').filter(Boolean);
  assert.ok(lines.length >= 2, 'whole paragraphs');
  assert.ok(lines.every((l) => /[.]$/.test(l)), 'every kept line is a complete paragraph');
  assert.ok(!lines.some((l) => /:\s*$/.test(l)), 'no line that introduces something cut off');
  assert.ok(r.previewWords <= Math.floor(r.totalWords * P.MAX_SHARE));
  const sliced = P.sliceOpsLines([{ insert: 'a\nb' }, { insert: '\n', attributes: { list: 'bullet' } }, { insert: 'c\n' }], 2);
  assert.deepEqual(sliced, [{ insert: 'a\nb' }, { insert: '\n', attributes: { list: 'bullet' } }], 'line formatting survives the cut');
});

test('no fabrication: a lesson without enough written content is reported for review', () => {
  const short = P.buildLessonPreview({ _id: 's', contentFormat: 'blocks', blocks: [text('t', [para('SHORT', 150)])] });
  assert.equal(short.ok, false);
  assert.equal(short.code, 'lesson_too_short');
  const videoOnly = P.buildLessonPreview({ _id: 'v', contentFormat: 'blocks', blocks: [{ id: 'v', type: 'video', url: 'https://youtu.be/x', caption: '' }] });
  assert.equal(videoOnly.ok, false);
  // The seed lessons (one HTML paragraph each) are too short.
  assert.equal(P.buildLessonPreview({ _id: 'l', content: '<p>Forex, or foreign exchange, is the global marketplace for trading currencies.</p>' }).ok, false);
});

test('lessons written before the builder (stored HTML) are cut between top-level elements', () => {
  const html = ['<h2>Part 1</h2>', `<p>${para('HTMLONE', 150)}</p>`, `<ul><li>${para('LISTITEM', 40)}</li></ul>`, '<h2>Part 2</h2>', `<p>${para('HTMLSECRET', 300)}</p>`, `<p>${para('HTMLSECRET2', 300)}</p>`].join('');
  const r = P.buildLessonPreview({ _id: 'h', content: html });
  assert.equal(r.ok, true);
  assert.ok(r.legacyHtml.includes('HTMLONE'));
  assert.ok(!r.legacyHtml.includes('HTMLSECRET'));
  assert.ok(/<\/(p|ul)>$/.test(r.legacyHtml), 'ends on a complete element');
});

test('source lesson: the first suitable of the first three; a pinned lesson is used or reported, never replaced; it can be switched off', () => {
  const courseId = new ObjectId();
  const intro = { ...realisticLesson(), _id: new ObjectId(), order: 2, moduleId: 'm1', title: 'Real intro' };
  const welcome = { _id: new ObjectId(), order: 1, moduleId: 'm1', title: 'Welcome', contentFormat: 'blocks', blocks: [text('w', ['Welcome to the course.'])] };
  const later = { ...realisticLesson(), _id: new ObjectId(), order: 3, moduleId: 'm1', title: 'Later' };
  const course = { _id: courseId, modules: [{ id: 'm1', title: 'Basics' }] };
  const auto = P.choosePreview(course, [later, welcome, intro]);
  assert.equal(auto.ok, true);
  assert.equal(auto.lesson.title, 'Real intro', 'the welcome note is skipped; course order respected');
  assert.equal(auto.position, 2);
  const pinned = P.choosePreview({ ...course, textPreview: { enabled: true, lessonId: String(later._id) } }, [later, welcome, intro]);
  assert.equal(pinned.lesson.title, 'Later');
  const pinnedShort = P.choosePreview({ ...course, textPreview: { enabled: true, lessonId: String(welcome._id) } }, [later, welcome, intro]);
  assert.equal(pinnedShort.ok, false, 'not silently replaced');
  assert.equal(P.choosePreview({ ...course, textPreview: { enabled: true, lessonId: new ObjectId().toHexString() } }, [intro]).code, 'chosen_lesson_missing');
  assert.equal(P.choosePreview({ ...course, textPreview: { enabled: false } }, [intro]).code, 'disabled');
  assert.equal(P.choosePreview(course, [welcome]).code, 'needs_review');
});

async function seeded(status = 'published') {
  const db = paymentMemoryDb();
  const courseId = new ObjectId();
  await db.collection('courses').insertOne({ _id: courseId, title: 'Forex Foundations', status, category: 'basics', difficulty: 'beginner', modules: [{ id: 'm1', title: 'Getting started' }], description: 'COURSEDESCRIPTION' });
  const lesson = { ...realisticLesson(), courseId: String(courseId), order: 1, moduleId: 'm1', description: 'LESSONDESCRIPTIONSECRET' };
  await db.collection('lessons').insertMany([lesson, { _id: new ObjectId(), courseId: String(courseId), order: 2, moduleId: 'm1', title: 'Currency pairs', contentFormat: 'blocks', blocks: [text('cp', [para('OTHERLESSONSECRET', 600)])] }]);
  return { db, courseId: String(courseId) };
}

test('server: visitors get a published course\'s preview only; drafts and unknown courses are 404', async () => {
  const { db, courseId } = await seeded();
  const r = await P.loadCoursePreview(db, courseId, { publicFilter: publicCourseFilter() });
  assert.equal(r.status, 200);
  const json = JSON.stringify(r.body);
  for (const secret of ['PART3SECRET', 'PART4SECRET', 'SUMMARYSECRET', 'PRACTICESECRET', 'OTHERLESSONSECRET', 'LESSONDESCRIPTIONSECRET']) assert.ok(!json.includes(secret), `${secret} is not in the public response`);
  assert.ok(json.includes('What Forex is'), 'the overview is there');
  assert.ok(!json.includes('OPENINGPART1'), 'the lesson body after the overview is not');
  assert.deepEqual(Object.keys(r.body).sort(), ['course', 'lesson', 'outline', 'preview', 'support']);
  // What the full lesson offers: counts and titles only.
  assert.deepEqual(r.body.support, { videos: 1, images: 0, practice: true, quiz: true, nextLesson: 'Currency pairs' });
  assert.deepEqual(r.body.outline[0].lessons.map((l) => l.title), ['Introduction to Forex', 'Currency pairs'], 'titles only');
  assert.equal(r.body.lesson.position, 1);
  const draft = await seeded('draft');
  assert.equal((await P.loadCoursePreview(draft.db, draft.courseId, { publicFilter: publicCourseFilter() })).status, 404);
  assert.equal((await P.loadCoursePreview(db, 'not-an-id', { publicFilter: publicCourseFilter() })).status, 404);
  assert.equal((await P.loadCoursePreview(db, new ObjectId().toHexString(), { publicFilter: publicCourseFilter() })).status, 404);
  assert.deepEqual((await P.listPublicPreviews(db, { publicFilter: publicCourseFilter() })).map((x) => x.lessonTitle), ['Introduction to Forex']);
});

test('API: the public route answers GET without a session, returns the preview only, and refuses other methods', async () => {
  const { db, courseId } = await seeded();
  const route = loadModule('pages/api/courses/[id]/preview.ts', { '@/lib/mongodb': { getDb: async () => db } }).default;
  const call = async (method, id) => { const res = { statusCode: 0, body: null, headers: {} }; res.status = (c) => { res.statusCode = c; return res; }; res.json = (b) => { res.body = b; return res; }; res.setHeader = (k, v) => { res.headers[k] = v; }; await route({ method, query: { id } }, res); return res; };
  const ok = await call('GET', courseId);
  assert.equal(ok.statusCode, 200);
  assert.ok(!JSON.stringify(ok.body).includes('PART3SECRET'));
  assert.equal((await call('POST', courseId)).statusCode, 405);
  const draft = await seeded('draft');
  const r2 = loadModule('pages/api/courses/[id]/preview.ts', { '@/lib/mongodb': { getDb: async () => draft.db } }).default;
  const res = { statusCode: 0 }; res.status = (c) => { res.statusCode = c; return res; }; res.json = () => res; res.setHeader = () => {};
  await r2({ method: 'GET', query: { id: draft.courseId } }, res);
  assert.equal(res.statusCode, 404);
});

test('full lessons stay protected: the lesson routes keep their session, enrolment and role checks', () => {
  const lessonRoute = read('pages/api/lessons/[id].ts');
  assert.match(lessonRoute, /withAuth\(/, 'GET /api/lessons/[id] still needs a session');
  assert.ok(!/lesson-preview/.test(lessonRoute), 'the preview code does not touch the lesson route');
  const A = require('../lib/account-access');
  const visitorView = A.presentLessonRead({ _id: 'l', title: 'T', content: 'FULL', blocks: [{ id: 'x', type: 'text', ops: [] }] }, false, 'c');
  assert.equal(visitorView.content, undefined);
  assert.equal(visitorView.blocks, undefined, 'a locked lesson read never carries blocks');
  // The preview route does not authenticate, and reads nothing but the course and its lessons.
  const previewRoute = read('pages/api/courses/[id]/preview.ts');
  assert.doesNotMatch(previewRoute, /withAuth\(|from '@\/lib\/(enrollment|payment|course-entitlement|paystack)/);
});

test('management: the course setting is validated and saved through the course details route', () => {
  assert.deepEqual(C.checkCourseDetails({ textPreview: { enabled: false } }).fields.textPreview, { enabled: false, lessonId: null });
  const id = new ObjectId().toHexString();
  assert.deepEqual(C.checkCourseDetails({ textPreview: { enabled: true, lessonId: id } }).fields.textPreview, { enabled: true, lessonId: id });
  assert.equal(C.checkCourseDetails({ textPreview: { enabled: 'yes' } }).ok, false);
  assert.equal(C.checkCourseDetails({ textPreview: { enabled: true, lessonId: { $gt: '' } } }).ok, false);
  assert.match(read('lib/course-curriculum.js'), /textPreview: require\('\.\/lesson-preview'\)\.previewStatus\(course, lessons\)/, 'the builder shows the result');
  assert.match(read('components/builder/CoursePanels.tsx'), /apiClient\.put\(`\/courses\/\$\{data\.course\.id\}`, \{ textPreview: next \}\)/);
});

test('sign-up keeps the course: preview CTA, signup request, verification link and sign-in all carry it', () => {
  const page = read('pages/courses/[id]/preview.tsx');
  assert.match(page, /const signup = `\$\{signupHref\(coursePath\)\}&role=student`;/);
  assert.match(page, /loginHref\(coursePath\)/);
  assert.match(read('pages/signup.tsx'), /signup\(normalizedEmail, password, name, role, nextPath\)/);
  assert.match(read('pages/api/auth/signup.ts'), /const next = safeNextPath\(body\.next\);[\s\S]*next,\n    \}\);/);
  const { buildEmailVerificationUrl } = loadModule('lib/email.ts');
  assert.equal(buildEmailVerificationUrl('https://x.test', 'tok'), 'https://x.test/verify-email#token=tok', 'unchanged without a course');
  assert.equal(buildEmailVerificationUrl('https://x.test', 'tok', '/courses/abc'), 'https://x.test/verify-email#token=tok&next=%2Fcourses%2Fabc');
  for (const bad of ['https://evil.test', '//evil.test', '/\\evil']) assert.equal(buildEmailVerificationUrl('https://x.test', 'tok', bad), 'https://x.test/verify-email#token=tok', bad);
  assert.match(read('pages/verify-email.tsx'), /setNext\(safeNextPath\(fragment\.get\('next'\)\)\);/);
  assert.match(read('pages/verify-email.tsx'), /\/login\?verified=1&next=\$\{encodeURIComponent\(next\)\}/);
  // The CTA promises no access: enrolment and payment rules decide.
  assert.match(page, /If the course is paid, you see the price before you pay\./);
});

test('SEO: previews are listed and indexable; student lesson pages are not', () => {
  const seo = require('../lib/seo');
  assert.match(seo.robotsTxt('https://x.test'), /Disallow: \/courses\/\*\/lessons\//);
  assert.ok(seo.noindexHeaderRules().some((r) => r.source === '/courses/:id/lessons/:path*'));
  assert.ok(!seo.noindexHeaderRules().some((r) => r.source.includes('preview')));
  const map = seo.sitemapXml('https://x.test', [{ id: 'a'.repeat(24), preview: true }, { id: 'b'.repeat(24) }]);
  assert.ok(map.includes(`https://x.test/courses/${'a'.repeat(24)}/preview`));
  assert.ok(!map.includes(`${'b'.repeat(24)}/preview`));
  const page = read('pages/courses/[id]/preview.tsx');
  // Keyed tags from components/Seo.tsx: canonical on the production origin, one description.
  assert.match(page, /<Seo\s+title=\{pageTitle\}\s+description=\{description \|\|/);
  assert.match(page, /path=\{previewPath\}/);
});

test('rendering: label, lesson, the opening, what follows and the sign-up, at desktop and phone widths', async () => {
  const { db, courseId } = await seeded();
  const { body } = await P.loadCoursePreview(db, courseId, { publicFilter: publicCourseFilter() });
  const code = ts.transpileModule(read('pages/courses/[id]/preview.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const stub = (name) => () => React.createElement('div', { 'data-stub': name });
  const localRequire = (id) => {
    if (id === '@/components/Header') return { __esModule: true, default: stub('header') };
    if (id === '@/components/Footer') return { __esModule: true, default: stub('footer') };
    if (id === '@/hooks/useAuth') return { useAuth: () => ({ isAuthenticated: false }) };
    if (id === '@/components/Seo') return { __esModule: true, default: stub('seo') };
    if (id === '@/lib/seo') return require('../lib/seo');
    if (id === 'next/head') return { __esModule: true, default: ({ children }) => React.createElement(React.Fragment, null, children) };
    if (id === 'next/link') return { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) };
    if (id === '@/components/course/LessonBlocks') return { __esModule: true, default: ({ blocks }) => React.createElement('div', { 'data-blocks': blocks.map((b) => b.id).join(',') }, blocks.map((b) => (b.type === 'text' ? C.deltaText(b.ops) : b.text || '')).join(' ')) };
    if (id === '@/components/CourseCover') return { __esModule: true, default: stub('cover') };
    if (id === '@/components/course/LessonHeader') return { __esModule: true, default: ({ title }) => React.createElement('h1', null, title) };
    if (id === '@/lib/login-redirect') return loadModule('lib/login-redirect.ts');
    return require(id);
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  const html = renderToStaticMarkup(React.createElement(mod.exports.default, { data: body, description: 'd', canonical: 'https://x.test/c' }));
  assert.match(html, /data-testid="free-preview-label"[^>]*>Free preview</);
  assert.match(html, /<h1>Introduction to Forex<\/h1>/);
  assert.match(html, /What Forex is/);
  assert.ok(!html.includes('PART3SECRET'));
  assert.ok(!html.includes('OPENINGPART1'));
  assert.match(html, /The lesson continues/);
  assert.match(html, /Part 3: How the market works/);
  assert.match(html, /href="\/signup\?next=%2Fcourses%2F[a-f0-9]{24}&amp;role=student"[^>]*data-testid="preview-signup"/);
  assert.match(html, /Continue learning: create your free account/);
  assert.match(html, /Beginner/);
  // One reading column and ONE continuation card: no outline panels or extra sign-up bars. Phones keep
  // the 44rem column; desktop uses the full content width with the card beside the text.
  assert.match(html, /max-w-\[44rem\][^"]*lg:max-w-7xl/);
  assert.match(html, /class="[^"]*lg:sticky[^"]*" aria-labelledby="continue-heading"/);
  for (const gone of ['preview-share', 'preview-outline', 'preview-outline-mobile', 'preview-sticky-cta', 'Step 1 · Learn it']) {
    assert.ok(!html.includes(gone), `${gone} is gone`);
  }
  assert.equal((html.match(/data-testid="preview-signup"/g) || []).length, 1, 'one sign-up button');
  assert.equal((html.match(/rounded-2xl border border-line bg-surface-1/g) || []).length, 1, 'one card');
  assert.match(html, /minutes of reading/);
  assert.match(html, />Recap<|>Exercises<|>Quiz</, 'closing sections are tagged');
  // Inside the card: what is still to come, how it is taught (only what is true), what comes after.
  assert.match(html, /data-testid="preview-upcoming"[\s\S]*data-testid="preview-support"[\s\S]*practice desk[\s\S]*data-testid="preview-signup"/);
  assert.match(html, /Selected video walkthroughs/, 'shown because the course has a video');
  assert.match(html, /Practice questions with answers/);
  assert.match(html, /A short quiz/);
  assert.match(html, /move on to <span[^>]*>Currency pairs<\/span>/);
  assert.doesNotMatch(html, /chart illustration/, 'no illustrations claimed when the lesson has none');
  // Without videos, the video line is not shown.
  const noVideo = { ...body, support: { ...body.support, videos: 0 } };
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(mod.exports.default, { data: noVideo, description: 'd', canonical: null })), /video walkthroughs/);
});

test('landing page: course cards lead visitors to the free lesson when the course has one', () => {
  const page = read('pages/index.tsx');
  assert.match(page, /const \{ listPublicPreviews \} = require\('@\/lib\/lesson-preview'\)/, 'pre-rendered with the catalogue');
  assert.match(page, /previews: \{\} \}, revalidate: 1/, 'no database at build time');
  assert.match(page, /\) : !isAuthenticated && previewLesson && !course\.enrolled \? \(/);
  // A free course skips the preview: one "Open course" straight to sign-up, listed first.
  assert.match(page, /\{free && !course\.enrolled \? \(\s*<Link href=\{courseHref\}[^>]*data-testid="landing-free-open"/);
  assert.match(page, /!isAuthenticated && free \? `\$\{signupHref\(coursePath\)\}&role=student` : coursePath/);
  assert.match(page, /const gallery = freeFirst\(courses\);/);
  assert.match(page, /\{gallery\.map\(\(course, i\) => \{/);
  assert.match(page, /const previewHref = `\$\{coursePath\}\/preview`;/);
  assert.match(page, /data-testid="landing-preview-link"[^>]*>\s*Read a free lesson/);
  assert.match(page, /previewLesson=\{previews\[String\(course\._id \|\| course\.id\)\] \|\| null\}/);
});
