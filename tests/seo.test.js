'use strict';

/**
 * SEO audit and implementation (docs/audits/FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md):
 * robots.txt, the sitemap, noindex headers, canonical URLs, unique page metadata, structured data,
 * the public course page (what it shows and what it never shows) and the preview lookup that made
 * the production sitemap time out.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { ObjectId } = require('mongodb');
const seo = require('../lib/seo');
const P = require('../lib/lesson-preview');
const { loadPublicCourse, paragraphs, relatedCourses } = require('../lib/public-course');
const { publicCourseFilter } = require('../lib/course-lifecycle');
const { paymentMemoryDb } = require('./helpers/payment-memory-db');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ORIGIN = 'https://forexorbit-academy.top';

// ---------------------------------------------------------------------------------------------
// robots.txt, sitemap, headers
// ---------------------------------------------------------------------------------------------

test('robots.txt: public pages and course images allowed; private areas disallowed; account pages crawlable', () => {
  const robots = seo.robotsTxt(ORIGIN);
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/, 'everything allowed unless disallowed below');
  assert.match(robots, /\nAllow: \/api\/course-images\/\n/, 'covers and lesson illustrations on public pages can be fetched');
  for (const p of ['/api', '/admin', '/instructor', '/dashboard', '/settings', '/builder', '/saved', '/community', '/demo-trading']) assert.match(robots, new RegExp(`\\nDisallow: ${p}\\n`), p);
  assert.match(robots, /\nDisallow: \/courses\/\*\/lessons\/\n/);
  // A crawler must be able to fetch a noindex page to see the noindex.
  for (const p of seo.NOINDEX_PAGES) assert.doesNotMatch(robots, new RegExp(`Disallow: ${p}\\n`), p);
  assert.match(robots, /\nSitemap: https:\/\/forexorbit-academy\.top\/sitemap\.xml\n$/);
  // Every line is a known directive (no stray text).
  for (const line of robots.split('\n').filter(Boolean)) assert.match(line, /^(User-agent|Allow|Disallow|Sitemap): \S+$/, line);
});

test('sitemap: well-formed; public pages and public courses only; real lastmod dates only; ids validated', () => {
  const a = 'a'.repeat(24);
  const b = 'b'.repeat(24);
  const xml = seo.sitemapXml(ORIGIN, [{ id: a, preview: true, updatedAt: '2026-12-01T10:00:00.000Z' }, { id: b }, { id: '../admin' }, { id: 'x' }]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n/);
  assert.match(xml, /<\/urlset>\n$/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length, 'no duplicate URLs');
  assert.ok(locs.includes(`${ORIGIN}/`));
  assert.ok(locs.includes(`${ORIGIN}/courses`));
  assert.ok(locs.includes(`${ORIGIN}/courses/${a}`) && locs.includes(`${ORIGIN}/courses/${b}`));
  assert.ok(locs.includes(`${ORIGIN}/courses/${a}/preview`) && !locs.includes(`${ORIGIN}/courses/${b}/preview`));
  for (const p of seo.NOINDEX_PAGES) assert.ok(!locs.includes(`${ORIGIN}${p}`), `${p} is not listed`);
  for (const loc of locs) {
    assert.ok(loc.startsWith(`${ORIGIN}/`), loc);
    assert.ok(!/[?#]/.test(loc), `${loc}: no query or fragment`);
    for (const p of seo.PRIVATE_PREFIXES) assert.ok(!new URL(loc).pathname.startsWith(p), `${loc} is private`);
  }
  assert.ok(!xml.includes('../admin'));
  // Only the course with a stored date has one; static pages get none rather than "today".
  assert.equal((xml.match(/<lastmod>/g) || []).length, 2);
  assert.match(xml, new RegExp(`<loc>${ORIGIN}/courses/${a}</loc><lastmod>2026-12-01</lastmod>`));
  assert.ok(!xml.includes('<priority>'));
  // Balanced <url> entries.
  assert.equal((xml.match(/<url>/g) || []).length, (xml.match(/<\/url>/g) || []).length);
});

test('headers: private areas noindex,nofollow; account pages noindex,follow; public and course pages untouched', async () => {
  const rules = seo.noindexHeaderRules();
  const value = (source) => rules.find((r) => r.source === source)?.headers.find((h) => h.key === 'X-Robots-Tag')?.value;
  for (const s of ['/admin/:path*', '/dashboard', '/builder/:path*', '/saved', '/courses/:id/lessons/:path*']) assert.equal(value(s), 'noindex, nofollow', s);
  for (const s of ['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email']) assert.equal(value(s), 'noindex, follow', s);
  for (const s of ['/', '/courses', '/courses/:id', '/courses/:path*', '/about', '/pricing']) assert.equal(value(s), undefined, s);
  const config = require('../next.config.js');
  const all = await config.headers();
  assert.ok(all.some((r) => r.source === '/signup' && r.headers.some((h) => h.value === 'noindex, follow')));
});

test('canonical URLs: production origin, no query, fragment or trailing slash', () => {
  assert.equal(seo.canonicalUrl('/'), `${ORIGIN}/`);
  assert.equal(seo.canonicalUrl(''), `${ORIGIN}/`);
  assert.equal(seo.canonicalUrl('/courses/'), `${ORIGIN}/courses`);
  assert.equal(seo.canonicalUrl('/courses?category=technical&utm_source=x'), `${ORIGIN}/courses`);
  assert.equal(seo.canonicalUrl('/about#mission'), `${ORIGIN}/about`);
  assert.equal(seo.canonicalUrl('courses//abc/'), `${ORIGIN}/courses/abc`);
  assert.equal(seo.absoluteUrl('/api/course-images/x.png'), `${ORIGIN}/api/course-images/x.png`);
  assert.equal(seo.absoluteUrl('https://res.cloudinary.com/x.png'), 'https://res.cloudinary.com/x.png');
  assert.equal(seo.absoluteUrl('//evil.example/x.png'), null);
  assert.equal(seo.absoluteUrl('javascript:alert(1)'), null);
});

// ---------------------------------------------------------------------------------------------
// Page metadata
// ---------------------------------------------------------------------------------------------

test('page metadata: every public page has its own title and description, of a sensible length', () => {
  const entries = Object.entries(seo.PAGE_SEO);
  const titles = entries.map(([, m]) => m.title);
  const descriptions = entries.map(([, m]) => m.description);
  assert.equal(new Set(titles).size, titles.length, 'titles are unique');
  assert.equal(new Set(descriptions).size, descriptions.length, 'descriptions are unique');
  for (const p of seo.PUBLIC_PAGES) assert.ok(seo.PAGE_SEO[p], `${p} has metadata`);
  for (const [p, m] of entries) {
    assert.ok(m.title.length >= 10 && m.title.length <= 75, `${p} title length ${m.title.length}`);
    assert.ok(m.description.length >= 40 && m.description.length <= 180, `${p} description length ${m.description.length}`);
    assert.match(m.title, /ForexOrbit Academy/, `${p} names the site`);
    assert.doesNotMatch(`${m.title} ${m.description}`, /\b(best|#1|guaranteed|\d+[,\d]* (students|learners))\b/i, `${p}: no unsupported claims`);
  }
});

test('page metadata: each public page renders its own tags (no page falls back to the site default)', () => {
  const uses = {
    '/': ['pages/index.tsx', /<PageSeo path="\/" /],
    '/courses': ['pages/courses/index.tsx', /path="\/courses"/],
    '/about': ['pages/about.tsx', /<PageSeo\s+path="\/about"[\s/>]/],
    '/how-it-works': ['pages/how-it-works.tsx', /<PageSeo path="\/how-it-works" \/>/],
    '/pricing': ['pages/pricing.tsx', /path="\/pricing"/],
    '/help': ['pages/help.tsx', /<PageSeo path="\/help" \/>/],
    '/support': ['pages/support/index.tsx', /<PageSeo\s+path="\/support"[\s/>]/],
    '/legal': ['pages/legal/index.tsx', /<PageSeo path="\/legal"[\s/>]/],
    '/privacy': ['pages/privacy.tsx', /<PageSeo path="\/privacy"[\s/>]/],
    '/terms': ['pages/terms.tsx', /<PageSeo path="\/terms"[\s/>]/],
    '/refunds': ['pages/refunds.tsx', /<PageSeo path="\/refunds"[\s/>]/],
    '/risk-disclosure': ['pages/risk-disclosure.tsx', /<PageSeo path="\/risk-disclosure"[\s/>]/],
    '/disclaimer': ['pages/disclaimer.tsx', /<PageSeo path="\/disclaimer"[\s/>]/],
    '/forgot-password': ['pages/forgot-password.tsx', /<PageSeo path="\/forgot-password" \/>/],
    '/reset-password': ['pages/reset-password.tsx', /<PageSeo path="\/reset-password" \/>/],
  };
  for (const [p, [file, pattern]] of Object.entries(uses)) assert.match(read(file), pattern, `${p} in ${file}`);
  // Sign-in, sign-up and verification render through AuthFrame, which marks them noindex.
  assert.match(read('components/auth/AuthFrame.tsx'), /<PageSeo path=\{pathname\} noindex \/>/);
  for (const f of ['pages/login.tsx', 'pages/signup.tsx', 'pages/verify-email.tsx']) assert.match(read(f), /<AuthFrame/);
  // The old un-keyed tags that produced a second description are gone.
  for (const f of ['pages/how-it-works.tsx', 'pages/pricing.tsx', 'pages/courses/[id]/preview.tsx']) assert.doesNotMatch(read(f), /<meta\s+name="description"/, f);
  // Fixed broken links on /legal.
  assert.doesNotMatch(read('pages/legal/index.tsx'), /\/legal\/(privacy-policy|terms-of-service)/);
});

function renderSeo(props) {
  const code = ts.transpileModule(read('components/Seo.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const localRequire = (id) => {
    if (id === 'next/head') return { __esModule: true, default: ({ children }) => React.createElement(React.Fragment, null, children) };
    if (id === '@/lib/seo') return seo;
    return require(id);
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return renderToStaticMarkup(React.createElement(mod.exports.default, props));
}

test('Seo component: keyed title, description, canonical, Open Graph, card and escaped JSON-LD', () => {
  const html = renderSeo({ title: 'T', description: 'D', path: '/courses?x=1', jsonLd: [{ '@type': 'Thing', name: '</script><script>alert(1)</script>' }] });
  assert.match(html, /<title>T<\/title>/);
  assert.match(html, /<meta name="description" content="D"\/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/forexorbit-academy\.top\/courses"\/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/forexorbit-academy\.top\/courses"\/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/forexorbit-academy\.top\/images\/og\/forexorbit-academy-og\.png"\/>/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"\/>/);
  assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large"\/>/);
  assert.ok(!html.includes('</script><script>'), 'JSON-LD cannot close its script tag');
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(json)['@graph'][0].name, '</script><script>alert(1)</script>');
  const noindex = renderSeo({ title: 'Sign in', description: 'x', path: '/login', noindex: true });
  assert.match(noindex, /<meta name="robots" content="noindex, follow"\/>/);
  assert.ok(!noindex.includes('rel="canonical"'), 'no canonical on a noindex page');
  // The default image exists and is 1200x630.
  const png = fs.readFileSync(path.join(ROOT, 'public', seo.DEFAULT_OG_IMAGE));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

// ---------------------------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------------------------

test('structured data: organisation, site, breadcrumbs and course from real fields only; nothing invented', () => {
  const org = seo.organizationLd({ email: 'support@example.com' });
  assert.equal(org['@type'], 'EducationalOrganization');
  assert.equal(org.url, `${ORIGIN}/`);
  assert.equal(org.logo.url, `${ORIGIN}/icons/icon-512.png`);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/icons/icon-512.png')));
  assert.equal(org.sameAs, undefined, 'no social profiles invented');
  const crumbs = seo.breadcrumbLd([['Home', '/'], ['Courses', '/courses']]);
  assert.deepEqual(crumbs.itemListElement.map((i) => [i.position, i.item]), [[1, `${ORIGIN}/`], [2, `${ORIGIN}/courses`]]);
  const course = {
    id: 'c'.repeat(24), title: 'Technical Basics', difficulty: 'beginner', category: 'technical', thumbnail: '/api/course-images/x.webp',
    summaryText: 'Read candlesticks and support and resistance.', descriptionText: '', objectives: ['Read a candlestick'], prerequisites: '', free: false,
    syllabus: [{ title: 'Module 1', lessons: [{ title: 'Candles', preview: true }] }],
  };
  const ld = seo.courseLd(course);
  assert.equal(ld['@type'], 'Course');
  assert.equal(ld.name, 'Technical Basics');
  assert.equal(ld.url, `${ORIGIN}/courses/${'c'.repeat(24)}`);
  assert.equal(ld.provider.name, 'ForexOrbit Academy');
  assert.equal(ld.educationalLevel, 'Beginner');
  assert.deepEqual(ld.teaches, ['Read a candlestick']);
  assert.equal(ld.image, `${ORIGIN}/api/course-images/x.webp`);
  assert.equal(ld.syllabusSections[0].description, 'Candles');
  for (const invented of ['offers', 'aggregateRating', 'review', 'hasCourseInstance', 'numberOfCredits', 'educationalCredentialAwarded', 'instructor', 'isAccessibleForFree', 'coursePrerequisites']) {
    assert.equal(ld[invented], undefined, `${invented} is not claimed`);
  }
  assert.equal(seo.courseLd({ ...course, free: true }).isAccessibleForFree, true, 'free only when every lesson is free');
  const list = seo.courseListLd([{ id: 'c'.repeat(24), title: 'A' }, { id: 'bad', title: 'B' }]);
  assert.equal(list.itemListElement.length, 1);
});

test('course metadata: unique per course, from the course\'s own words, within display length', () => {
  const live = [
    ['How to Spot Forex Scams', 'beginner', 'Forex is real, and so are the people who use it as a story to take money from beginners. This free course teaches you to recognise the most common scams.'],
    ['Forex Trading Fundamentals', 'beginner', 'Complete introduction to Forex trading covering market basics, currency pairs, market operations, chart reading, risk management, and trading psychology.'],
    ['Technical Basics', 'beginner', 'Learn essential technical analysis tools including candlestick patterns, support & resistance.'],
    ['Technical Analysis', 'intermediate', 'Master technical analysis techniques including advanced candlestick patterns, indicators.'],
    ['Trading Strategies', 'intermediate', 'Learn intermediate trading strategies including risk-reward ratios, position sizing.'],
    ['Algorithmic Trading & Automation', 'advanced', 'Master algorithmic trading, Forex bots, backtesting, strategy optimization.'],
    ['Professional Forex Trading', 'advanced', 'Advanced professional trading covering market sentiment analysis, hedging & leverage.'],
  ];
  const metas = live.map(([title, difficulty, descriptionText]) => seo.courseMeta({ title, difficulty, descriptionText, lessonCount: 10 }));
  assert.equal(new Set(metas.map((m) => m.title)).size, live.length);
  assert.equal(new Set(metas.map((m) => m.description)).size, live.length);
  for (const [i, m] of metas.entries()) {
    assert.ok(m.title.startsWith(live[i][0]), m.title);
    assert.ok(m.title.length <= 70, m.title);
    assert.ok(m.description.length <= 160, m.description);
    assert.ok(m.description.startsWith(live[i][2].slice(0, 40)), 'the course\'s own description');
  }
  assert.equal(metas[1].title, 'Forex Trading Fundamentals: beginner forex course | ForexOrbit Academy');
  assert.match(metas[2].description, /Beginner level, 10 lessons\.$/, 'a short description gains the course facts');
  const bare = seo.courseMeta({ title: 'X', difficulty: 'odd' });
  assert.equal(bare.title, 'X: forex course | ForexOrbit Academy');
  assert.match(bare.description, /^X: a forex course at ForexOrbit Academy\.$/);
});

// ---------------------------------------------------------------------------------------------
// The public course page
// ---------------------------------------------------------------------------------------------

const para = (marker, n = 60) => `${marker} ${Array.from({ length: n - 1 }, (_, i) => `word${i}`).join(' ')}.`;
const textBlock = (id, lines) => ({ id, type: 'text', ops: lines.flatMap((l) => (typeof l === 'string' ? [{ insert: l }, { insert: '\n' }] : [{ insert: l.text }, { insert: '\n', attributes: l.attributes }])) });
const headingBlock = (id, t, level = 2) => ({ id, type: 'heading', text: t, level });
function previewableLesson(courseId, order, extra = {}) {
  return {
    _id: new ObjectId(), courseId, order, moduleId: 'm1', title: `Lesson ${order}`, contentFormat: 'blocks', description: 'LESSONDESCRIPTIONSECRET',
    blocks: [
      textBlock('b1', ['Intro line for the lesson.']),
      headingBlock('b2', 'What you will learn', 3),
      textBlock('b3', [{ text: 'Read a quote', attributes: { list: 'bullet' } }, { text: 'Spot a pip', attributes: { list: 'bullet' } }]),
      headingBlock('b4', 'Part 1'),
      textBlock('b5', [para('BODYSECRET', 500)]),
    ],
    ...extra,
  };
}

async function seededCatalog() {
  const db = paymentMemoryDb();
  const main = new ObjectId();
  const sameCategory = new ObjectId();
  const sameLevel = new ObjectId();
  const other = new ObjectId();
  const draft = new ObjectId();
  await db.collection('courses').insertMany([
    {
      _id: main, title: 'Technical Basics', status: 'published', category: 'technical', difficulty: 'beginner', thumbnail: '/api/course-images/t.webp',
      summary: 'Read candlesticks and levels.', description: '<p>First paragraph &amp; more.</p><p>Second paragraph.</p>', objectives: ['Read a candlestick', 'Mark support'],
      prerequisites: 'None', estimatedHours: 4, modules: [{ id: 'm1', title: 'Charts' }], updatedAt: new Date('2026-12-02T00:00:00Z'), internalNotes: 'STAFFSECRET',
    },
    { _id: other, title: 'Professional Forex Trading', status: 'published', category: 'trading', difficulty: 'advanced' },
    { _id: sameLevel, title: 'Forex Trading Fundamentals', status: 'published', category: 'basics', difficulty: 'beginner' },
    { _id: sameCategory, title: 'Technical Analysis', status: 'published', category: 'technical', difficulty: 'intermediate' },
    { _id: draft, title: 'DRAFTCOURSE', status: 'draft', category: 'technical', difficulty: 'beginner' },
  ]);
  const id = String(main);
  await db.collection('lessons').insertMany([1, 2, 3, 4, 5].map((n) => previewableLesson(id, n, n === 1 ? { title: 'Short opener', blocks: [textBlock('x', ['Too short to preview.'])] } : {})));
  await db.collection('lessons').insertOne(previewableLesson(String(draft), 1));
  return { db, id, draft: String(draft), sameCategory: String(sameCategory), sameLevel: String(sameLevel), other: String(other) };
}

test('public course: published course details, outline titles and preview flag; never lesson bodies or staff fields', async () => {
  const { db, id, draft, sameCategory, sameLevel, other } = await seededCatalog();
  const c = await loadPublicCourse(db, id, { publicFilter: publicCourseFilter() });
  assert.equal(c.title, 'Technical Basics');
  assert.equal(c.summaryText, 'Read candlesticks and levels.');
  assert.deepEqual(c.descriptionParagraphs, ['First paragraph & more.', 'Second paragraph.']);
  assert.deepEqual(c.objectives, ['Read a candlestick', 'Mark support']);
  assert.equal(c.estimatedHours, 4);
  assert.equal(c.lessonCount, 5);
  assert.deepEqual(c.modules.map((m) => m.title), ['Charts']);
  assert.deepEqual(c.modules[0].lessons.map((l) => l.title), ['Short opener', 'Lesson 2', 'Lesson 3', 'Lesson 4', 'Lesson 5']);
  // The first lesson is too short, so the preview comes from the second (same rule as the preview page).
  assert.deepEqual(c.modules[0].lessons.map((l) => l.preview), [false, true, false, false, false]);
  assert.equal(c.previewLessonTitle, 'Lesson 2');
  assert.equal(c.free, false);
  assert.equal(c.updatedAt, '2026-12-02T00:00:00.000Z');
  assert.deepEqual(c.related.map((r) => r.id), [sameCategory, sameLevel, other], 'same category, then same level');
  const json = JSON.stringify(c);
  for (const secret of ['BODYSECRET', 'LESSONDESCRIPTIONSECRET', 'STAFFSECRET', 'DRAFTCOURSE', 'What you will learn', 'Read a quote']) assert.ok(!json.includes(secret), `${secret} is not public`);
  // Drafts, unknown ids and malformed ids have no public page.
  assert.equal(await loadPublicCourse(db, draft, { publicFilter: publicCourseFilter() }), null);
  assert.equal(await loadPublicCourse(db, new ObjectId().toHexString(), { publicFilter: publicCourseFilter() }), null);
  assert.equal(await loadPublicCourse(db, '../x', { publicFilter: publicCourseFilter() }), null);
});

test('public course: free when every lesson is free; helpers', async () => {
  const { db, id } = await seededCatalog();
  await db.collection('lessons').updateMany({ courseId: id }, { $set: { isFreePreview: true } });
  assert.equal((await loadPublicCourse(db, id, { publicFilter: publicCourseFilter() })).free, true);
  assert.deepEqual(paragraphs('<h2>A</h2><p>B<br>C</p>'), ['A', 'B', 'C']);
  assert.deepEqual(paragraphs(''), []);
  assert.deepEqual(relatedCourses({ id: '1', category: 'x', difficulty: 'y' }, [{ id: '1', category: 'x', difficulty: 'y' }, { id: '2', category: 'z', difficulty: 'y' }]).map((r) => r.id), ['2']);
});

test('preview lookup: reads the bodies of candidate lessons only, with the same result as reading every lesson', async () => {
  const { db, id } = await seededCatalog();
  const lessons = db.collection('lessons');
  const find = lessons.find.bind(lessons);
  const calls = [];
  lessons.find = (query, options) => { calls.push({ query, projection: options && options.projection }); return find(query, options); };
  const rows = await P.listPublicPreviews(db, { publicFilter: publicCourseFilter() });
  assert.deepEqual(rows, [{ courseId: id, lessonTitle: 'Lesson 2' }]);
  const bodyReads = calls.filter((c) => c.projection && c.projection.blocks);
  assert.equal(bodyReads.length, 1, 'one body read');
  assert.ok(bodyReads[0].query._id.$in.length <= 3, 'at most the first three lessons per course');
  assert.ok(calls.filter((c) => !(c.projection && c.projection.blocks)).every((c) => !c.projection.content && !c.projection.description), 'the outline read has no bodies');
  // Same answer as choosePreview over every full lesson.
  const course = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  const all = await find({ courseId: id }).toArray();
  assert.equal(P.choosePreview(course, all).lesson.title, 'Lesson 2');
  // A pinned lesson: only that one is read.
  const pinned = all.find((l) => l.title === 'Lesson 4');
  await db.collection('courses').updateOne({ _id: new ObjectId(id) }, { $set: { textPreview: { enabled: true, lessonId: String(pinned._id) } } });
  calls.length = 0;
  assert.deepEqual(await P.listPublicPreviews(db, { publicFilter: publicCourseFilter() }), [{ courseId: id, lessonTitle: 'Lesson 4' }]);
  assert.equal(calls.find((c) => c.projection && c.projection.blocks).query._id.$in.length, 1);
  // Switched off: no body is read at all.
  await db.collection('courses').updateOne({ _id: new ObjectId(id) }, { $set: { textPreview: { enabled: false } } });
  calls.length = 0;
  assert.deepEqual(await P.listPublicPreviews(db, { publicFilter: publicCourseFilter() }), []);
  assert.equal(calls.filter((c) => c.projection && c.projection.blocks).length, 0);
});

function renderPublicCourse(course) {
  const code = ts.transpileModule(read('components/course/PublicCourseView.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const stub = (name) => () => React.createElement('div', { 'data-stub': name });
  const localRequire = (id) => {
    if (id === '@/components/Header') return { __esModule: true, default: stub('header') };
    if (id === '@/components/Footer') return { __esModule: true, default: stub('footer') };
    if (id === '@/components/CourseHeroCover') return { __esModule: true, default: ({ title }) => React.createElement('h1', null, title) };
    if (id === '@/components/course/CourseIntro') return { __esModule: true, default: ({ summary, objectives }) => React.createElement('div', null, React.createElement('p', null, summary), React.createElement('h2', null, 'What you will learn'), ...(objectives || []).map((o) => React.createElement('li', { key: o }, o))) };
    if (id === '@/lib/difficulty-style') return { difficultyChip: () => 'chip-x' };
    if (id === '@/lib/course-price') return require('../lib/course-price');
    if (id === 'next/link') return { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) };
    if (id === '@/lib/login-redirect') return loadModule('lib/login-redirect.ts');
    return require(id);
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return renderToStaticMarkup(React.createElement(mod.exports.default, { course }));
}

test('public course page: one H1, real details, outline, sign-up, preview and related links', async () => {
  const { db, id, sameCategory } = await seededCatalog();
  const course = await loadPublicCourse(db, id, { publicFilter: publicCourseFilter() });
  const html = renderPublicCourse(course);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<h1>Technical Basics<\/h1>/);
  assert.match(html, /Read candlesticks and levels\./);
  assert.match(html, /Mark support/);
  assert.match(html, /First paragraph &amp; more\./);
  assert.match(html, /Course outline/);
  assert.match(html, /Lesson 5/);
  // Readable URLs everywhere on the page (lib/course-slug.js).
  assert.equal(course.slug, 'technical-basics');
  assert.match(html, /href="\/signup\?next=%2Fcourses%2Ftechnical-basics&amp;role=student"/);
  assert.match(html, /href="\/login\?next=%2Fcourses%2Ftechnical-basics"/);
  assert.match(html, /href="\/courses\/technical-basics\/preview"/);
  assert.match(html, /href="\/courses\/technical-analysis"/);
  assert.ok(!html.includes(`/courses/${id}`) && !html.includes(`/courses/${sameCategory}`), 'no id URLs');
  // The price checkout charges (lib/course-price.js), with the fee wording.
  assert.match(html, /data-testid="public-course-price"[\s\S]*₦10,000[\s\S]*One payment unlocks every lesson in this course\. No subscription\. Paystack adds its service fee at checkout\./);
  const free = renderPublicCourse({ ...course, free: true });
  assert.match(free, /data-testid="public-course-price"[\s\S]*>Free<[\s\S]*Every lesson, quizzes included, with a free account\./);
  assert.ok(!free.includes('₦10,000'));
  assert.ok(!free.includes('Unlocked with the full course'), 'no locks on a free course');
  assert.match(html, /aria-label="Unlocked with the full course"/);
  assert.match(html, /aria-label="Breadcrumb"[\s\S]*href="\/"[\s\S]*href="\/courses"/);
  assert.ok(!html.includes('BODYSECRET'));
});

test('course page: public view for visitors, member view after sign-in, noindex when the course is not public', () => {
  const page = read('pages/courses/[id].tsx');
  assert.match(page, /export const getStaticPaths: GetStaticPaths = async \(\) => \(\{ paths: \[\], fallback: 'blocking' \}\)/);
  assert.match(page, /const found = await resolveCourseRef\(db, ref, \{ publicFilter \}\);/);
  assert.match(page, /if \(!found\) return \{ notFound: true/);
  assert.match(page, /if \(found\.kind === 'public' && !found\.canonical\) \{\s+return \{ redirect: \{ destination: `\/courses\/\$\{found\.slug\}`, permanent: true \}/, 'id URLs move permanently');
  assert.match(page, /if \(found\.kind === 'stored'\) return \{ redirect: \{ destination: `\/courses\/\$\{found\.id\}`, permanent: false \}/);
  assert.match(page, /loadPublicCourse\(db, found\.id, \{ publicFilter \}\)/);
  assert.match(page, /const id = publicCourse\?\.id \?\? router\.query\.id;/, 'the member view works on a readable URL');
  assert.match(page, /\{ price: \{ amount: COURSE_PRICE_KOBO \/ 100, currency: COURSE_CURRENCY \} \}/);
  const preview = read('pages/courses/[id]/preview.tsx');
  assert.match(preview, /if \(!found\.canonical\) return \{ redirect: \{ destination: `\/courses\/\$\{found\.slug\}\/preview`, permanent: true \}, revalidate: PREVIEW_REVALIDATE_SECONDS \};/);
  assert.match(page, /revalidate: PUBLIC_COURSE_REVALIDATE_SECONDS/);
  assert.match(page, /if \(publicCourse\) return <PublicCourseView course=\{publicCourse\} \/>;/);
  assert.match(page, /!isAuthenticated && !publicCourse\) goToLogin\(\)/, 'only a non-public course sends visitors to sign in');
  assert.match(page, /<meta key="robots" name="robots" content="noindex, nofollow" \/>/);
  // The member view still loads lessons and the course from the authenticated APIs.
  assert.match(page, /useCourse\(id, canFetch\)/);
  assert.match(page, /useLessons\(id, canFetch\)/);
  const catalogue = read('pages/courses/index.tsx');
  assert.match(catalogue, /export const getStaticProps/);
  assert.match(catalogue, /useCourses\(filters, \{ initialCourses \}\)/);
});

test('sitemap route: canonical origin, cached, and the preview lookup has a time limit', () => {
  const route = read('pages/api/seo/[file].ts');
  assert.match(route, /robotsTxt\(SITE_ORIGIN\)/);
  assert.match(route, /sitemapXml\(SITE_ORIGIN, await catalog\(\)\)/);
  assert.match(route, /withTimeout\(listPublicPreviews\(/);
  assert.match(route, /CATALOG_TTL_MS = 60 \* 60 \* 1000/);
  assert.equal(seo.SITE_ORIGIN, ORIGIN);
});

// ---------------------------------------------------------------------------------------------
// Readable URLs (lib/course-slug.js) and course prices
// ---------------------------------------------------------------------------------------------

const S = require('../lib/course-slug');

test('slugs: readable, ASCII, bounded, never an id; collisions get a stable id suffix', () => {
  assert.equal(S.slugify('Algorithmic Trading & Automation'), 'algorithmic-trading-and-automation');
  assert.equal(S.slugify('How to Spot Forex Scams'), 'how-to-spot-forex-scams');
  assert.equal(S.slugify('Trader’s Psychology: Ça va?'), 'traders-psychology-ca-va');
  assert.equal(S.slugify('   '), 'course');
  assert.equal(S.slugify('b'.repeat(24)), 'course', 'a slug can never look like an id');
  assert.ok(S.slugify('word '.repeat(40)).length <= S.MAX_SLUG - 7);
  assert.equal(S.isValidSlug('technical-basics'), true);
  for (const bad of ['Technical', 'a--b', '-a', 'a b', '../x', 'f'.repeat(24), '', null]) assert.equal(S.isValidSlug(bad), false, String(bad));
  const a = `${'a'.repeat(23)}1`;
  const b = `${'a'.repeat(23)}2`;
  const c = `${'a'.repeat(23)}3`;
  const map = S.assignSlugs([{ _id: b, title: 'Forex Basics' }, { _id: a, title: 'Forex Basics' }, { _id: c, title: 'Other', slug: 'forex-basics-x' }]);
  assert.equal(map.get(a), 'forex-basics', 'the older course keeps the plain slug');
  assert.equal(map.get(b), 'forex-basics-aaaaa2');
  assert.equal(map.get(c), 'forex-basics-x', 'a stored slug is used as it is');
  // A derived slug never takes a stored one.
  const m2 = S.assignSlugs([{ _id: a, title: 'X', slug: 'forex-basics' }, { _id: b, title: 'Forex Basics' }]);
  assert.equal(m2.get(b), 'forex-basics-aaaaa2');
  assert.equal(S.coursePathSegment({ id: a, slug: 'x-y' }), 'x-y');
  assert.equal(S.coursePathSegment({ id: a, slug: 'Bad Slug' }), a);
});

test('slugs: a URL resolves to a public course, an id to its redirect, a stored slug of a hidden course to its id', async () => {
  const { db, id, draft } = await seededCatalog();
  const pf = publicCourseFilter();
  assert.deepEqual(await S.resolveCourseRef(db, 'technical-basics', { publicFilter: pf }), { kind: 'public', id, slug: 'technical-basics', canonical: true });
  assert.deepEqual(await S.resolveCourseRef(db, id, { publicFilter: pf }), { kind: 'public', id, slug: 'technical-basics', canonical: false });
  assert.deepEqual(await S.resolveCourseRef(db, draft, { publicFilter: pf }), { kind: 'id', id: draft }, 'a draft keeps its id URL, no redirect');
  assert.equal(await S.resolveCourseRef(db, 'draftcourse', { publicFilter: pf }), null, 'a draft has no readable URL');
  assert.equal(await S.resolveCourseRef(db, 'no-such-course', { publicFilter: pf }), null);
  assert.equal(await S.resolveCourseRef(db, '../admin', { publicFilter: pf }), null);
  await db.collection('courses').updateOne({ _id: new ObjectId(draft) }, { $set: { slug: 'old-archived-course' } });
  assert.deepEqual(await S.resolveCourseRef(db, 'old-archived-course', { publicFilter: pf }), { kind: 'stored', id: draft });
});

test('slugs: publishing stores the URL a course already has; a new title never takes another course\'s URL', async () => {
  const { db, id, draft } = await seededCatalog();
  const pf = publicCourseFilter();
  // A public course without a stored slug keeps the derived one it is served at.
  const course = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  assert.equal(await S.slugToStore(db, course, { publicFilter: pf }), 'technical-basics');
  // A draft titled like a live course gets the suffix, so the live course's URL does not move.
  await db.collection('courses').updateOne({ _id: new ObjectId(draft) }, { $set: { title: 'Technical Basics' } });
  const d = await db.collection('courses').findOne({ _id: new ObjectId(draft) });
  assert.equal(await S.slugToStore(db, d, { publicFilter: pf }), `technical-basics-${draft.slice(-6)}`);
  // Routes: publish stores it; a rename of a public course without a stored slug pins its current URL.
  const status = read('pages/api/courses/[id]/status.ts');
  assert.match(status, /decision\.to === 'published' && !isValidSlug\(course!\.slug\)\s+\? await slugToStore\(/);
  assert.match(status, /\.\.\.\(slug \? \{ slug \} : \{\}\)/);
  const update = read('pages/api/courses/[id].ts');
  assert.match(update, /pinSlug = \(await publicSlugMap\(db, \{ publicFilter: publicCourseFilter\(\) \}\)\)\.get\(String\(course!\._id\)\)/);
});

test('backfill script: dry run plans the live slugs; apply writes only `slug` where missing; rollback removes it', async () => {
  const { db, id } = await seededCatalog();
  const script = require('../scripts/course-slugs.js');
  const before = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  const rows = await script.plan(db);
  assert.equal(rows.length, 4, 'the four published courses');
  assert.ok(rows.find((r) => r.id === id && r.slug === 'technical-basics' && !r.conflict));
  const written = await script.apply(db, rows);
  assert.equal(written.length, 4);
  const after = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  assert.equal(after.slug, 'technical-basics');
  assert.deepEqual({ ...after, slug: undefined }, { ...before, slug: undefined }, 'nothing else changed, not even updatedAt');
  assert.equal((await script.plan(db)).length, 0, 'a second run has nothing to do');
  assert.equal(await script.rollback(db, written), 4);
  assert.equal((await db.collection('courses').findOne({ _id: new ObjectId(id) })).slug, undefined);
});

test('sitemap, catalogue links and structured data use readable URLs; prices only as shown on the page', () => {
  const a = 'a'.repeat(24);
  const xml = seo.sitemapXml(ORIGIN, [{ id: a, slug: 'technical-basics', preview: true }, { id: 'b'.repeat(24), slug: 'BAD SLUG' }]);
  assert.ok(xml.includes(`<loc>${ORIGIN}/courses/technical-basics</loc>`));
  assert.ok(xml.includes(`<loc>${ORIGIN}/courses/technical-basics/preview</loc>`));
  assert.ok(!xml.includes(`/courses/${a}`));
  assert.ok(xml.includes(`/courses/${'b'.repeat(24)}</loc>`), 'an invalid slug falls back to the id');
  const base = { id: a, slug: 'technical-basics', title: 'Technical Basics', difficulty: 'beginner', summaryText: 'x' };
  const paid = seo.courseLd(base, { price: { amount: 10000, currency: 'NGN' } });
  assert.equal(paid.url, `${ORIGIN}/courses/technical-basics`);
  assert.deepEqual(paid.offers, [{ '@type': 'Offer', category: 'Paid', price: 10000, priceCurrency: 'NGN', url: `${ORIGIN}/courses/technical-basics` }]);
  assert.equal(paid.hasCourseInstance, undefined, 'no workload is guessed');
  const free = seo.courseLd({ ...base, free: true, estimatedHours: 1.5 }, { price: { amount: 10000, currency: 'NGN' } });
  assert.equal(free.offers[0].category, 'Free');
  assert.equal(free.offers[0].price, 0);
  assert.deepEqual(free.hasCourseInstance, [{ '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: 'PT90M' }]);
  assert.equal(seo.courseListLd([{ id: a, slug: 'technical-basics', title: 'T' }]).itemListElement[0].url, `${ORIGIN}/courses/technical-basics`);
  // The displayed price is the checkout price.
  const price = require('../lib/course-price');
  assert.equal(price.COURSE_PRICE_KOBO / 100, 10000);
  assert.equal(price.COURSE_CURRENCY, 'NGN');
  // Public links: landing and catalogue cards use the slug; visitors open the course page, not sign-in.
  const landing = read('pages/index.tsx');
  assert.match(landing, /const coursePath = `\/courses\/\$\{course\.slug \|\| courseId\}`;/);
  assert.match(landing, /const courseHref = !isAuthenticated && free \? `\$\{signupHref\(coursePath\)\}&role=student` : coursePath;/);
  assert.match(read('components/CourseCard.tsx'), /const coursePath = `\/courses\/\$\{course\.slug \|\| courseId\}`;/);
});

// ---------------------------------------------------------------------------------------------
// Preview performance: what is read from the database (December 2026)
// ---------------------------------------------------------------------------------------------

/** MongoDB-style projection, including dotted paths into arrays ("blocks.type"). */
function project(doc, projection) {
  if (!projection) return doc;
  const out = { _id: doc._id };
  for (const key of Object.keys(projection)) {
    const [head, sub] = key.split('.');
    if (!(head in doc)) continue;
    if (!sub) { out[head] = doc[head]; continue; }
    const value = doc[head];
    if (Array.isArray(value)) {
      out[head] = out[head] || value.map(() => ({}));
      value.forEach((el, i) => { if (el && typeof el === 'object' && sub in el) out[head][i][sub] = el[sub]; });
    }
  }
  return out;
}

/** Wraps a memory db so lesson reads honour projections and the bytes returned are counted. */
function projectingDb(db) {
  const lessons = db.collection('lessons');
  const find = lessons.find.bind(lessons);
  const stats = { bytes: 0, reads: [] };
  lessons.find = (query, options) => {
    const cursor = find(query, options);
    return {
      toArray: async () => {
        const rows = (await cursor.toArray()).map((d) => project(d, options && options.projection));
        stats.bytes += Buffer.byteLength(JSON.stringify(rows));
        stats.reads.push({ projection: options && options.projection, rows });
        return rows;
      },
    };
  };
  return { db, stats, rawFind: find };
}

test('preview performance: heavy pre-builder fields are never read for block lessons; the preview is unchanged', async () => {
  const { db, id } = await seededCatalog();
  // Old lessons still carry large pre-builder HTML (inline images) next to their blocks.
  const heavy = `<p><img src="data:image/png;base64,${'A'.repeat(400000)}"></p>`;
  await db.collection('lessons').updateMany({ courseId: id }, { $set: { content: heavy, description: heavy, resources: [{ url: heavy }] } });
  // A video block in a later lesson, counted from its type and url alone.
  const later = (await db.collection('lessons').find({ courseId: id }).toArray()).find((l) => l.title === 'Lesson 5');
  await db.collection('lessons').updateOne({ _id: later._id }, { $set: { blocks: [...later.blocks, { id: 'v1', type: 'video', url: 'https://www.youtube.com/watch?v=x', caption: '' }, { id: 't1', type: 'table', rows: [['a', 'b']], header: true, caption: '' }] } });
  const pf = publicCourseFilter();
  // The answer from the old way: every lesson read in full.
  const course = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  const everything = await db.collection('lessons').find({ courseId: id }).toArray();
  const expected = P.presentCoursePreview(course, P.choosePreview(course, everything));

  const { stats } = projectingDb(db);
  const result = await P.loadCoursePreview(db, id, { publicFilter: pf });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, expected, 'identical preview, outline and support counts');
  assert.equal(result.body.support.videos, 1);
  const read = JSON.stringify(stats.reads.map((r) => r.rows));
  assert.ok(!read.includes('AAAAAAAAAA'), 'no pre-builder HTML was transferred');
  assert.ok(stats.bytes < 60000, `read ${stats.bytes} bytes (was > 4 MB)`);
  assert.ok(stats.reads.length <= 3, 'outline, candidate bodies, (old-format fields only if needed)');
  // Only the preview's candidates (the first three lessons) have their text read.
  const bodyRead = stats.reads.find((r) => r.projection && r.projection.blocks === 1);
  assert.ok(bodyRead.rows.length <= 3);

  // The catalogue / sitemap lookup reads no pre-builder HTML either.
  stats.reads.length = 0;
  assert.deepEqual(await P.listPublicPreviews(db, { publicFilter: pf }), [{ courseId: id, lessonTitle: 'Lesson 2' }]);
  assert.ok(!JSON.stringify(stats.reads.map((r) => r.rows)).includes('AAAAAAAAAA'));
});

test('preview performance: an old-format lesson (no blocks) still previews, its HTML read for that lesson only', async () => {
  const { db, id } = await seededCatalog();
  const html = `<p>${'Opening paragraph words here. '.repeat(20)}</p><h2>Part one</h2><p>${'More text follows here now. '.repeat(120)}</p>`;
  const lessons = await db.collection('lessons').find({ courseId: id }).toArray();
  const first = lessons.find((l) => l.order === 1);
  await db.collection('lessons').updateOne({ _id: first._id }, { $set: { content: html, contentFormat: 'html' }, $unset: { blocks: '' } });
  const pf = publicCourseFilter();
  const course = await db.collection('courses').findOne({ _id: new ObjectId(id) });
  const expected = P.presentCoursePreview(course, P.choosePreview(course, await db.collection('lessons').find({ courseId: id }).toArray()));
  const { stats } = projectingDb(db);
  const result = await P.loadCoursePreview(db, id, { publicFilter: pf });
  assert.deepEqual(result.body, expected);
  assert.ok(result.body.preview.legacyHtml.includes('Opening paragraph'));
  const legacyRead = stats.reads.find((r) => r.projection && r.projection.content === 1);
  assert.ok(legacyRead, 'the old-format fields were read');
  assert.equal(legacyRead.rows.length, 1, 'for that one lesson only');
});

test('preview pages: pre-rendered and cached; the API caches; the server warms public pages after a restart', () => {
  const page = read('pages/courses/[id]/preview.tsx');
  assert.match(page, /export const getStaticPaths: GetStaticPaths = async \(\) => \(\{ paths: \[\], fallback: 'blocking' \}\)/);
  assert.match(page, /export const getStaticProps: GetStaticProps<Props>/);
  assert.doesNotMatch(page, /getServerSideProps/);
  assert.match(page, /revalidate: PREVIEW_REVALIDATE_SECONDS/);
  const api = read('pages/api/courses/[id]/preview.ts');
  assert.match(api, /PREVIEW_CACHE_MS/);
  const warm = require('../lib/page-warmup');
  assert.deepEqual(warm.warmupPaths('<urlset><url><loc>https://forexorbit-academy.top/courses/a-b</loc></url><url><loc>https://forexorbit-academy.top/courses/a-b/preview</loc></url><url><loc>https://forexorbit-academy.top/about</loc></url><url><loc>https://evil.example/courses/x</loc></url></urlset>', 'https://forexorbit-academy.top'), ['/courses/a-b', '/courses/a-b/preview']);
  assert.match(read('server.js'), /schedulePageWarmup\(/);
});

// ---------------------------------------------------------------------------------------------
// robots.txt audit (docs/audits/FOREXORBIT_ROBOTS_TXT_AUDIT.md)
// ---------------------------------------------------------------------------------------------

/**
 * Google's robots.txt rule matching (RFC 9309): the longest matching rule wins; on a tie, Allow
 * wins; "*" matches any run of characters and "$" anchors the end.
 */
function robotsAllows(robots, path) {
  const rules = robots.split('\n')
    .map((l) => /^(Allow|Disallow):\s*(\S*)$/.exec(l))
    .filter(Boolean)
    .map(([, kind, pattern]) => ({ allow: kind === 'Allow', pattern, re: new RegExp(`^${pattern.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$|\$$/, '$')}`) }));
  let best = null;
  for (const r of rules) {
    if (!r.pattern || !r.re.test(path)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

test('robots.txt rules, as Google applies them: public pages and rendering assets allowed, private areas blocked', () => {
  const robots = seo.robotsTxt(ORIGIN);
  const allowed = [
    '/', '/courses', '/about', '/how-it-works', '/pricing', '/help', '/support', '/legal', '/privacy', '/terms',
    '/courses/forex-trading-fundamentals', '/courses/forex-trading-fundamentals/preview', '/courses/how-to-spot-forex-scams',
    // Account pages: crawlable so their noindex is seen.
    '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email',
    // What Google needs to render pages.
    '/_next/static/chunks/main-abc.js', '/_next/static/css/app.css', '/_next/image?url=x', '/images/og/forexorbit-academy-og.png',
    '/images/landing/hero.webp', '/icons/icon-512.png', '/brand/forexorbit-logo.png', '/favicon.svg', '/manifest.json',
    '/api/course-images/b9b9b30c42c2d8fa3a2a195510c56637.webp', '/sitemap.xml', '/robots.txt',
  ];
  for (const p of allowed) assert.equal(robotsAllows(robots, p), true, `${p} must be crawlable`);
  const blocked = [
    '/dashboard', '/student-dashboard', '/student-dashboard/tasks/x', '/admin', '/admin/users/1', '/instructor/dashboard',
    '/builder/abc', '/settings/communication', '/profile', '/progress', '/payments', '/certificates', '/notifications',
    '/community/ask', '/consultations/chat/1', '/ai-assistant', '/onboarding', '/demo-trading', '/saved', '/badges', '/leaderboard', '/announcements',
    '/courses/forex-trading-fundamentals/lessons/6936abea7f0e52d6109ce076',
    '/api/courses', '/api/auth/me', '/api/student/dashboard', '/api/admin/users',
  ];
  for (const p of blocked) assert.equal(robotsAllows(robots, p), false, `${p} must be blocked`);
  // Exactly one group, one sitemap, on the production origin.
  assert.equal((robots.match(/^User-agent:/gm) || []).length, 1);
  assert.deepEqual(robots.match(/^Sitemap: .*$/gm), ['Sitemap: https://forexorbit-academy.top/sitemap.xml']);
  assert.ok(Buffer.byteLength(robots) < 500 * 1024, 'well under Google\'s 500 KiB limit');
});

test('every page route is classified: public, noindex account page, public course route, or private', () => {
  const routes = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory()) { if (rel !== 'pages/api') walk(rel); continue; }
      if (!/\.tsx$/.test(e.name) || /^_/.test(e.name)) continue;
      routes.push(rel.replace(/^pages/, '').replace(/\.tsx$/, '').replace(/\/index$/, '') || '/');
    }
  };
  walk('pages');
  const publicCourse = new Set(['/courses/[id]', '/courses/[id]/preview']);
  for (const r of routes) {
    const isPublic = seo.PUBLIC_PAGES.includes(r) || publicCourse.has(r);
    const isNoindex = seo.NOINDEX_PAGES.includes(r);
    const isPrivate = seo.PRIVATE_PREFIXES.some((p) => r === p || r.startsWith(`${p}/`)) || r.startsWith('/courses/[id]/lessons');
    assert.ok(isPublic || isNoindex || isPrivate, `${r} is not classified in lib/seo.js`);
  }
  assert.ok(routes.length > 60, 'the scan found the pages');
});

test('robots.txt route: 200 text/plain for GET and HEAD, no noindex header, other methods refused', async () => {
  const handler = loadModule('pages/api/seo/[file].ts', {
    'lib/mongodb': { getDb: async () => { throw new Error('robots.txt must not need the database'); } },
  }).default;
  const call = async (method, file) => {
    const res = { statusCode: 0, headers: {}, body: undefined, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.statusCode = c; return this; }, send(b) { this.body = b; return this; }, end() { return this; } };
    await handler({ method, query: { file } }, res);
    return res;
  };
  const get = await call('GET', 'robots');
  assert.equal(get.statusCode, 200);
  assert.equal(get.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(get.body, seo.robotsTxt(ORIGIN));
  assert.equal(get.headers['x-robots-tag'], undefined);
  assert.equal((await call('HEAD', 'robots')).statusCode, 200);
  assert.equal((await call('POST', 'robots')).statusCode, 405);
  // The sitemap still works when the database is unavailable (static pages listed, not cached).
  const sitemap = await call('GET', 'sitemap');
  assert.equal(sitemap.statusCode, 200);
  assert.equal(sitemap.headers['content-type'], 'application/xml; charset=utf-8');
  assert.match(sitemap.body, /<loc>https:\/\/forexorbit-academy\.top\/courses<\/loc>/);
  // /robots.txt reaches this route, and no header rule marks it noindex.
  const config = require('../next.config.js');
  assert.ok((await config.rewrites()).some((r) => r.source === '/robots.txt' && r.destination === '/api/seo/robots'));
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'robots.txt')), 'no static file shadows the generated one');
  assert.ok(!seo.noindexHeaderRules().some((r) => r.source === '/robots.txt' || r.source === '/sitemap.xml'));
});

test('about page: no unverified statistics (user counts, course counts, success rates)', () => {
  const about = read('pages/about.tsx');
  for (const claim of ['Active Users', 'Expert Courses', 'Success Rate', 'Our Impact', '500+', '50+', '95%']) {
    assert.ok(!about.includes(claim), `"${claim}" is not on the about page`);
  }
});

// ---------------------------------------------------------------------------------------------
// Google Search favicon (docs/audits/FOREXORBIT_GOOGLE_FAVICON_AUDIT.md)
// ---------------------------------------------------------------------------------------------

test('favicon: square PNGs in multiples of 48px, a real ICO, one set of declarations, crawlable', () => {
  const pngSize = (file) => {
    const b = fs.readFileSync(path.join(ROOT, 'public', file));
    assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file} is a PNG`);
    return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]];
  };
  for (const [file, size] of [['favicon-48.png', 48], ['favicon-96.png', 96], ['favicon-192.png', 192]]) {
    const [w, h, colorType] = pngSize(file);
    assert.deepEqual([w, h], [size, size], file);
    assert.equal(w % 48, 0, `${file}: Google needs a multiple of 48px`);
    assert.equal(colorType, 6, `${file}: RGBA, transparent corners`);
  }
  assert.deepEqual(pngSize('apple-touch-icon.png').slice(0, 2), [180, 180]);
  // ICO: type 1, three PNG-encoded images 16, 32, 48.
  const ico = fs.readFileSync(path.join(ROOT, 'public', 'favicon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  const sizes = [0, 1, 2].map((i) => ico[6 + i * 16]);
  assert.deepEqual(sizes, [16, 32, 48]);
  for (let i = 0; i < 3; i += 1) {
    const offset = ico.readUInt32LE(6 + i * 16 + 12);
    assert.equal(ico.toString('latin1', offset + 1, offset + 4), 'PNG');
  }

  const doc = read('pages/_document.tsx');
  assert.match(doc, /<link rel="icon" type="image\/png" sizes="48x48" href="\/favicon-48\.png" \/>/);
  assert.match(doc, /<link rel="icon" type="image\/png" sizes="96x96" href="\/favicon-96\.png" \/>/);
  assert.match(doc, /<link rel="icon" type="image\/png" sizes="192x192" href="\/favicon-192\.png" \/>/);
  assert.match(doc, /<link rel="icon" href="\/favicon\.ico" sizes="16x16 32x32 48x48" \/>/);
  assert.match(doc, /<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png" \/>/);
  // No second, older set competing with it.
  assert.doesNotMatch(doc, /alternate icon|favicon\.svg|favicon-64/);
  assert.equal((doc.match(/rel="icon"/g) || []).length, 4);
  // Every declared icon exists and robots.txt lets Google fetch it.
  const robots = seo.robotsTxt(ORIGIN);
  for (const href of [...doc.matchAll(/rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)].map((m) => m[1])) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public', href)), `${href} exists`);
    assert.equal(robotsAllows(robots, href), true, `${href} is crawlable`);
  }
});

// ---------------------------------------------------------------------------------------------
// Brand visibility (docs/audits/FOREXORBIT_GOOGLE_BRAND_VISIBILITY_AUDIT.md)
// ---------------------------------------------------------------------------------------------

test('brand: key descriptions name ForexOrbit Academy and never lead with a disclaimer', () => {
  for (const p of ['/', '/courses', '/about', '/how-it-works', '/pricing', '/help']) {
    const { description } = seo.PAGE_SEO[p];
    assert.match(description, /ForexOrbit Academy/, `${p} description names the brand`);
    assert.doesNotMatch(description, /financial advice|risk of loss|Risk notice|not be suitable/i, `${p}: no disclaimer in the snippet text`);
  }
  // The live pricing description (it carries the real price) follows the same rule.
  const pricing = read('pages/pricing.tsx');
  assert.match(pricing, /description=\{`ForexOrbit Academy pricing: \$\{COURSE_PRICE_LABEL\} once per course/);
  // Home: the positioning, in words the page itself uses.
  assert.match(seo.PAGE_SEO['/'].description, /simulated market with virtual funds/);
  assert.match(seo.PAGE_SEO['/'].title, /^ForexOrbit Academy: online forex trading education and practice$/);
});

test('brand: disclaimers stay visible but are excluded from search snippets (data-nosnippet)', () => {
  assert.match(read('pages/index.tsx'), /data-testid="risk-notice" data-nosnippet>\s*<strong[^>]*>Risk notice\.<\/strong>/);
  assert.match(read('components/Footer.tsx'), /<p data-nosnippet>Educational content only\. Not financial advice\.<\/p>/);
  assert.match(read('components/auth/AuthFrame.tsx'), /data-nosnippet>Education only, not financial advice\./);
  assert.match(read('pages/how-it-works.tsx'), /data-nosnippet>\s*ForexOrbit Academy teaches and lets you practise with virtual money\./);
  assert.match(read('pages/courses/[id]/preview.tsx'), /<span data-nosnippet>Education only, not financial advice\.<\/span>/);
  // The homepage shows the brand near the top, not only in the disclaimer.
  assert.match(read('pages/index.tsx'), /<p className="lx-kicker lx-enter">ForexOrbit Academy · forex education and practice<\/p>/);
});

test('brand: Organization and WebSite schema are consistent, never name another business, and invent no profiles', () => {
  const org = seo.organizationLd();
  const site = seo.websiteLd();
  for (const node of [org, site]) {
    assert.equal(node.name, 'ForexOrbit Academy');
    assert.equal(node.url, `${ORIGIN}/`);
    assert.equal(node.description, seo.SITE_DESCRIPTION);
    assert.deepEqual(node.alternateName, ['ForexOrbit']);
    assert.doesNotMatch(JSON.stringify(node), /Orbit Forex/i, 'no other business named');
  }
  assert.deepEqual(org.logo, { '@type': 'ImageObject', url: `${ORIGIN}/icons/icon-512.png`, width: 512, height: 512 });
  const [w, h] = (() => { const b = fs.readFileSync(path.join(ROOT, 'public/icons/icon-512.png')); return [b.readUInt32BE(16), b.readUInt32BE(20)]; })();
  assert.deepEqual([w, h], [512, 512], 'logo dimensions are the real ones');
  assert.deepEqual(seo.OFFICIAL_PROFILES, [], 'no unconfirmed social profiles');
  assert.equal(org.sameAs, undefined);
  for (const k of ['aggregateRating', 'review', 'award', 'foundingDate', 'address', 'telephone', 'numberOfEmployees']) assert.equal(org[k], undefined, k);
  // One Organization and one WebSite node, on the home page only.
  const home = read('pages/index.tsx');
  assert.equal((home.match(/organizationLd\(/g) || []).length, 1);
  assert.equal((home.match(/websiteLd\(/g) || []).length, 1);
  for (const f of ['pages/courses/index.tsx', 'pages/courses/[id].tsx', 'pages/courses/[id]/preview.tsx', 'pages/about.tsx']) {
    assert.doesNotMatch(read(f), /organizationLd\(|websiteLd\(/, `${f} adds no second Organization or WebSite`);
  }
});

test('brand: public pages make no claims the product does not back (signals service, certificates)', () => {
  const about = read('pages/about.tsx');
  for (const claim of ['Market Signals', 'market signals', 'Certificates', 'certificates', 'real-time market insights']) {
    assert.ok(!about.includes(claim), `about: "${claim}" removed`);
  }
  assert.match(about, /an online forex trading education and practice platform/);
  assert.match(about, /title: 'A practice desk'/);
  assert.match(about, /title: 'Free ways to start'/);
  assert.ok(!read('pages/help.tsx').includes('Earn certificates'), 'certificates are switched off');
  assert.equal(require('../lib/feature-access').FEATURES.CERTIFICATES, false);
});

// ---------------------------------------------------------------------------------------------
// ForexOrbit Academy logo (docs/brand/FOREXORBIT_LOGO.md)
// ---------------------------------------------------------------------------------------------

function renderBrandLogo(props) {
  const code = ts.transpileModule(read('components/BrandLogo.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', code)(mod.exports, require, mod);
  return renderToStaticMarkup(React.createElement(mod.exports.default, props));
}

test('logo: one inline SVG lockup, themable, named ForexOrbit Academy, in the brand colours', () => {
  const auto = renderBrandLogo({ className: 'h-9' });
  assert.match(auto, /^<svg viewBox="0 0 230 64" class="w-auto shrink-0 select-none h-9" role="img" aria-label="ForexOrbit Academy">/);
  assert.match(auto, />ForexOrbit<\/text>/);
  assert.match(auto, />ACADEMY<\/text>/);
  assert.match(auto, /fill="var\(--fo-text\)"/, 'follows the theme');
  assert.match(auto, /fill="var\(--fo-brand-strong\)"/);
  assert.equal((auto.match(/#F18F10/g) || []).length, 3, 'orbit, front arc and satellite in carrot orange');
  assert.match(renderBrandLogo({ variant: 'light' }), /#F6F1E8/);
  assert.match(renderBrandLogo({ variant: 'dark' }), /#0F1012/);
  const mark = renderBrandLogo({ mark: true, className: 'h-8' });
  assert.match(mark, /viewBox="0 0 64 64"/);
  assert.doesNotMatch(mark, /<text/);
  // No raster logo or old name left in the app.
  const files = [];
  const walk = (dir) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const rel = path.join(dir, e.name); if (e.isDirectory()) walk(rel); else if (/\.(tsx?|js)$/.test(e.name)) files.push(rel); } };
  ['pages', 'components', 'lib', 'hooks'].forEach(walk);
  for (const f of files) {
    const src = read(f);
    assert.ok(!/FX Orbit Academy(?! wording)/.test(src) || f === path.join('lib', 'seo.js'), `${f} still says FX Orbit Academy`);
    assert.ok(!src.includes('fxorbit-logo') && !src.includes('fxorbit-mark'), `${f} uses a retired logo file`);
  }
  assert.doesNotMatch(read('pages/onboarding.tsx'), /brightness-0 invert/, 'the logo keeps its colours on onboarding');
});

test('logo assets: every file exists at its size; normal-size app icons, separate full-bleed maskable icons', () => {
  const png = (rel) => {
    const b = fs.readFileSync(path.join(ROOT, 'public', rel));
    assert.equal(b.toString('latin1', 1, 4), 'PNG', rel);
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  };
  for (const [rel, w, h] of [
    ['brand/forexorbit-logo.png', 920, 256], ['brand/forexorbit-logo-light.png', 920, 256],
    ['brand/forexorbit-mark.png', 256, 256], ['brand/forexorbit-mark-light.png', 256, 256],
    ['icons/icon-192.png', 192, 192], ['icons/icon-512.png', 512, 512], ['apple-touch-icon.png', 180, 180],
    ['icons/maskable-192.png', 192, 192], ['icons/maskable-512.png', 512, 512],
    ['favicon-48.png', 48, 48], ['favicon-96.png', 96, 96], ['favicon-192.png', 192, 192],
    ['images/og/forexorbit-academy-og.png', 1200, 630],
  ]) assert.deepEqual(png(rel), { w, h }, rel);
  for (const rel of ['brand/forexorbit-logo.svg', 'brand/forexorbit-logo-light.svg', 'brand/forexorbit-mark.svg', 'brand/forexorbit-mark-light.svg', 'favicon.svg']) {
    const svg = read(path.join('public', rel));
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 (64 64|230 64)">/, rel);
    assert.match(svg, /#F18F10/, `${rel} uses the brand orange`);
  }
  for (const old of ['brand/fxorbit-logo.png', 'brand/fxorbit-logo-light.png', 'brand/fxorbit-mark.png', 'brand/favicon-64.png']) {
    assert.ok(!fs.existsSync(path.join(ROOT, 'public', old)), `${old} retired`);
  }
  // PWA icons: a normal-size icon for "any" and a separate safe-zone icon for "maskable", never the same file for both.
  const manifest = JSON.parse(read('public/manifest.json'));
  const byPurpose = (purpose) => manifest.icons.filter((i) => i.purpose === purpose).map((i) => i.src);
  assert.deepEqual(byPurpose('any'), ['/icons/icon-192.png', '/icons/icon-512.png']);
  assert.deepEqual(byPurpose('maskable'), ['/icons/maskable-192.png', '/icons/maskable-512.png']);
  for (const icon of manifest.icons) assert.notEqual(icon.purpose, 'any maskable', icon.src);
  // The service worker re-caches the new icons.
  assert.match(read('src/service-worker.js'), /const CACHE_VERSION = '2026-12-17-forexorbit-logo-v10';/);
});

// ---------------------------------------------------------------------------------------------
// Default theme: light (December 2026)
// ---------------------------------------------------------------------------------------------

test('theme: light by default; dark only when the visitor saved it; same rule before paint and after', () => {
  const doc = read('pages/_document.tsx');
  assert.match(doc, /<Html lang="en">/, 'the server renders light');
  assert.doesNotMatch(doc, /<Html lang="en" className="dark">/);
  assert.match(doc, /<meta name="theme-color" content="#F6F1E8" \/>/);
  // The pre-paint script, run as a browser would.
  assert.match(doc, /__html: THEME_SCRIPT/);
  const { THEME_SCRIPT: script } = require('../lib/theme-script.js');
  const run = (saved) => {
    const classes = new Set();
    const meta = { value: '#F6F1E8', setAttribute(_, v) { this.value = v; } };
    const document = { documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } }, querySelector: () => meta };
    const localStorage = { getItem: () => saved };
    new Function('document', 'localStorage', script)(document, localStorage);
    return { dark: classes.has('dark'), color: meta.value };
  };
  assert.deepEqual(run(null), { dark: false, color: '#F6F1E8' }, 'first visit: light');
  assert.deepEqual(run('light'), { dark: false, color: '#F6F1E8' });
  assert.deepEqual(run('dark'), { dark: true, color: '#141517' }, 'a saved dark choice wins');
  const hook = read('hooks/useTheme.tsx');
  assert.match(hook, /isDark: false,/);
  assert.match(hook, /useState\(false\)/);
  assert.match(hook, /return localStorage\.getItem\('theme'\) === 'dark';/);
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.equal(manifest.theme_color, '#F6F1E8');
  assert.equal(manifest.background_color, '#F6F1E8');
});
