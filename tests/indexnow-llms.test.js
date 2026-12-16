'use strict';

/**
 * /llms.txt and IndexNow (docs/audits/FOREXORBIT_INDEXNOW_AND_LLMS_TXT.md).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const seo = require('../lib/seo');
const IN = require('../lib/indexnow');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://forexorbit-academy.top';
const KEY = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const PROD = { NODE_ENV: 'production', INDEXNOW_KEY: KEY };

const COURSES = [
  { id: '64b000000000000000000001', slug: 'forex-trading-fundamentals', title: 'Forex Trading Fundamentals', description: 'Market basics,\ncurrency pairs and risk.', difficulty: 'beginner', preview: true },
  { id: '64b000000000000000000002', title: 'Odd [title] here', description: '', difficulty: 'expert', preview: false },
  { id: 'not-an-id', title: 'Dropped' },
];

// ---------------------------------------------------------------------------------------------
// llms.txt
// ---------------------------------------------------------------------------------------------

test('llms.txt: llmstxt.org shape: H1 name, blockquote summary, link sections', () => {
  const txt = seo.llmsTxt(ORIGIN, COURSES, { priceLabel: '₦10,000' });
  const lines = txt.split('\n');
  assert.equal(lines[0], '# ForexOrbit Academy');
  assert.equal(lines[2], `> ${seo.SITE_DESCRIPTION}`);
  for (const h of ['## Main pages', '## Courses', '## Optional']) assert.ok(lines.includes(h), h);
  assert.match(txt, /- \[ForexOrbit Academy: online forex trading education and practice\]\(https:\/\/forexorbit-academy\.top\/\): /);
  assert.match(txt, /- \[Pricing\]\(https:\/\/forexorbit-academy\.top\/pricing\): /);
  assert.match(txt, /one-time payment of ₦10,000 \(plus the Paystack fee\)/);
  assert.match(txt, /not a broker, does not execute trades or hold money, and does not give personal financial advice/);
  assert.match(txt, /do not represent real trading performance/);
  assert.match(txt, /\[Sitemap\]\(https:\/\/forexorbit-academy\.top\/sitemap\.xml\)/);
});

test('llms.txt: courses by readable URL, one line each, with level and free preview; bad rows dropped', () => {
  const txt = seo.llmsTxt(ORIGIN, COURSES);
  assert.ok(txt.includes('- [Forex Trading Fundamentals](https://forexorbit-academy.top/courses/forex-trading-fundamentals): Market basics, currency pairs and risk. (Beginner level; free preview: https://forexorbit-academy.top/courses/forex-trading-fundamentals/preview)'));
  // Brackets cannot break the Markdown link; unknown level left out; id URL when there is no slug.
  assert.ok(txt.includes('- [Odd title here](https://forexorbit-academy.top/courses/64b000000000000000000002)\n'));
  assert.ok(!txt.includes('Dropped'));
  assert.doesNotMatch(txt, /without the price/);
  // No catalogue: a pointer to /courses instead of an empty section; no price sentence fragment.
  const empty = seo.llmsTxt(ORIGIN, []);
  assert.match(empty, /## Courses\n\n- The current course list: https:\/\/forexorbit-academy\.top\/courses\n/);
  assert.match(empty, /A paid course is a one-time payment \(plus the Paystack fee\)/);
});

test('llms.txt: lists only public, indexable pages; never a private or account path', () => {
  // Production courses written with the old rich-text editor store HTML in the description.
  const html = seo.llmsTxt(ORIGIN, [{ id: '64b000000000000000000003', slug: 'technical-basics', title: '<p>Technical Basics</p>', description: '<p>Support &amp; resistance, trend lines.</p><script>x()</script>' }]);
  assert.ok(html.includes('- [Technical Basics](https://forexorbit-academy.top/courses/technical-basics): Support & resistance, trend lines.\n'));
  assert.doesNotMatch(html, /<\/?p>|&amp;|<script|x\(\)/);

  const txt = seo.llmsTxt(ORIGIN, COURSES);
  const urls = [...txt.matchAll(/https:\/\/forexorbit-academy\.top(\/[^\s)]*)/g)].map((m) => m[1]);
  for (const p of urls) {
    assert.ok(!seo.PRIVATE_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`)), `${p} is not private`);
    assert.ok(!seo.NOINDEX_PAGES.includes(p), `${p} is indexable`);
  }
  for (const p of seo.PUBLIC_PAGES.filter((x) => !seo.NOINDEX_PAGES.includes(x))) {
    assert.ok(urls.includes(p), `${p} is listed`);
  }
});

// ---------------------------------------------------------------------------------------------
// IndexNow
// ---------------------------------------------------------------------------------------------

test('indexnow: key validation; enabled only in production with a valid key', () => {
  assert.equal(IN.indexNowKey({ INDEXNOW_KEY: KEY }), KEY);
  assert.equal(IN.indexNowKey({ INDEXNOW_KEY: `  ${KEY}\n` }), KEY);
  for (const bad of [undefined, '', 'short', 'has space in it', 'x'.repeat(129), 'bad/slash00', '<script>x']) {
    assert.equal(IN.indexNowKey({ INDEXNOW_KEY: bad }), null, String(bad));
  }
  assert.equal(IN.indexNowEnabled(PROD), true);
  assert.equal(IN.indexNowEnabled({ ...PROD, NODE_ENV: 'development' }), false);
  assert.equal(IN.indexNowEnabled({ NODE_ENV: 'production' }), false);
});

test('indexnow: only https URLs on the canonical host, never private paths or lessons, de-duplicated', () => {
  const urls = IN.publicUrls([
    `${ORIGIN}/courses/x`, `${ORIGIN}/courses/x#top`, '/pricing',
    'http://forexorbit-academy.top/about', 'https://evil.example/', 'https://www.forexorbit-academy.top/',
    `${ORIGIN}/dashboard`, `${ORIGIN}/admin/users`, `${ORIGIN}/api/courses`, `${ORIGIN}/courses/x/lessons/1`, 'javascript:alert(1)', 'https://',
  ]);
  assert.deepEqual(urls, [`${ORIGIN}/courses/x`, `${ORIGIN}/pricing`]);
  assert.deepEqual(IN.submissionBody(['/'], KEY), { host: 'forexorbit-academy.top', key: KEY, keyLocation: `${ORIGIN}/indexnow-key.txt`, urlList: [`${ORIGIN}/`] });
  assert.deepEqual(IN.courseUrls({ id: '64b000000000000000000001', slug: 'forex-trading-fundamentals' }), [
    `${ORIGIN}/courses/forex-trading-fundamentals`, `${ORIGIN}/courses/forex-trading-fundamentals/preview`, `${ORIGIN}/courses`,
  ]);
  assert.deepEqual(IN.courseUrls({ id: '64b000000000000000000002' }), [
    `${ORIGIN}/courses/64b000000000000000000002`, `${ORIGIN}/courses/64b000000000000000000002/preview`, `${ORIGIN}/courses`,
  ]);
});

test('indexnow: sends nothing without a key or outside production; posts the documented body; never rejects', async () => {
  const calls = [];
  const fetchImpl = (status) => async (url, init) => { calls.push({ url, init }); if (status instanceof Error) throw status; return { status }; };
  const quiet = (fn) => async () => { const log = console.log; const err = console.error; console.log = () => {}; console.error = () => {}; try { return await fn(); } finally { console.log = log; console.error = err; } };

  assert.deepEqual(await IN.submitToIndexNow([`${ORIGIN}/`], { env: {}, fetchImpl: fetchImpl(200) }), { sent: false, reason: 'no_key' });
  assert.deepEqual(await IN.submitToIndexNow([`${ORIGIN}/`], { env: { ...PROD, NODE_ENV: 'development' }, fetchImpl: fetchImpl(200) }), { sent: false, reason: 'not_production' });
  assert.deepEqual(await IN.submitToIndexNow([`${ORIGIN}/dashboard`], { env: PROD, fetchImpl: fetchImpl(200) }), { sent: false, reason: 'no_urls' });
  assert.equal(calls.length, 0, 'nothing was sent');

  const ok = await quiet(() => IN.submitToIndexNow([`${ORIGIN}/`, `${ORIGIN}/courses`], { env: PROD, fetchImpl: fetchImpl(202) }))();
  assert.deepEqual(ok, { sent: true, status: 202, count: 2 });
  assert.equal(calls[0].url, 'https://api.indexnow.org/indexnow');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.deepEqual(JSON.parse(calls[0].init.body), { host: 'forexorbit-academy.top', key: KEY, keyLocation: `${ORIGIN}/indexnow-key.txt`, urlList: [`${ORIGIN}/`, `${ORIGIN}/courses`] });

  assert.deepEqual(await quiet(() => IN.submitToIndexNow([`${ORIGIN}/`], { env: PROD, fetchImpl: fetchImpl(403) }))(), { sent: false, status: 403, count: 1 });
  assert.deepEqual(await quiet(() => IN.submitToIndexNow([`${ORIGIN}/`], { env: PROD, fetchImpl: fetchImpl(new Error('down')) }))(), { sent: false, reason: 'network' });
  // The one-off script may send from a non-production shell, but only when asked to (force).
  assert.equal((await quiet(() => IN.submitToIndexNow([`${ORIGIN}/`], { env: { INDEXNOW_KEY: KEY }, force: true, fetchImpl: fetchImpl(200) }))()).sent, true);
});

test('course status: publish and unpublish notify IndexNow after the change is written; other moves do not', () => {
  const route = fs.readFileSync(path.join(ROOT, 'pages/api/courses/[id]/status.ts'), 'utf8');
  assert.match(route, /import \{ notifyCourseChange \} from '@\/lib\/indexnow';/);
  assert.match(route, /if \(decision\.to === 'published' \|\| decision\.from === 'published'\) \{\n\s+notifyCourseChange\(\{ id: decision\.courseId, slug: slug \|\| course!\.slug \}\);/);
  assert.ok(route.indexOf('notifyCourseChange({') > route.indexOf('if (!written.matchedCount)'), 'only after the write succeeded');
  assert.doesNotMatch(route, /await notifyCourseChange/, 'fire and forget');
});

// ---------------------------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------------------------

function loadSeoRoute(db) {
  return loadModule('pages/api/seo/[file].ts', {
    'lib/mongodb': { getDb: async () => { if (!db) throw new Error('db down'); return db; } },
    'lib/lesson-preview': { listPublicPreviews: async () => [{ courseId: '64b000000000000000000001' }] },
  }).default;
}

async function call(handler, file, method = 'GET') {
  const res = { statusCode: 0, headers: {}, body: undefined, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.statusCode = c; return this; }, send(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method, query: { file } }, res);
  return res;
}

test('routes: /llms.txt and /indexnow-key.txt are rewritten to the SEO route and never marked noindex', async () => {
  const config = require('../next.config.js');
  const rewrites = await config.rewrites();
  assert.ok(rewrites.some((r) => r.source === '/llms.txt' && r.destination === '/api/seo/llms'));
  assert.ok(rewrites.some((r) => r.source === '/indexnow-key.txt' && r.destination === '/api/seo/indexnow-key'));
  const headerSources = (await config.headers()).map((h) => h.source);
  for (const s of ['/llms.txt', '/indexnow-key.txt']) assert.ok(!headerSources.includes(s), `${s} has no noindex rule`);
  for (const f of ['llms.txt', 'indexnow-key.txt']) assert.ok(!fs.existsSync(path.join(ROOT, 'public', f)), `no static ${f} shadows the route`);
  // robots.txt lets crawlers fetch both.
  const robots = seo.robotsTxt(ORIGIN);
  assert.match(robots, /^Allow: \/$/m);
  assert.doesNotMatch(robots, /Disallow: \/(llms|indexnow)/);
});

test('routes: llms.txt from the published catalogue (static pages when the database is down)', async () => {
  const rows = [{ _id: { toString: () => '64b000000000000000000001' }, title: 'Forex Trading Fundamentals', slug: 'forex-trading-fundamentals', description: 'Market basics.', difficulty: 'beginner' }];
  const db = { collection: () => ({ find: () => ({ limit: () => ({ toArray: async () => rows }) }) }) };
  const res = await call(loadSeoRoute(db), 'llms');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/markdown; charset=utf-8');
  assert.match(res.body, /^# ForexOrbit Academy\n/);
  assert.match(res.body, /\[Forex Trading Fundamentals\]\(https:\/\/forexorbit-academy\.top\/courses\/forex-trading-fundamentals\): Market basics\. \(Beginner level; free preview: /);
  assert.match(res.body, /one-time payment of ₦10,000/);

  const err = console.error; console.error = () => {};
  try {
    const down = await call(loadSeoRoute(null), 'llms');
    assert.equal(down.statusCode, 200);
    assert.match(down.body, /- The current course list: https:\/\/forexorbit-academy\.top\/courses/);
  } finally { console.error = err; }
  assert.equal((await call(loadSeoRoute(db), 'llms', 'POST')).statusCode, 405);
});

test('routes: /indexnow-key.txt serves the key as plain text, 404 when none is configured', async () => {
  const saved = process.env.INDEXNOW_KEY;
  try {
    delete process.env.INDEXNOW_KEY;
    assert.equal((await call(loadSeoRoute(null), 'indexnow-key')).statusCode, 404);
    process.env.INDEXNOW_KEY = 'not valid!';
    assert.equal((await call(loadSeoRoute(null), 'indexnow-key')).statusCode, 404);
    process.env.INDEXNOW_KEY = KEY;
    const res = await call(loadSeoRoute(null), 'indexnow-key');
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(res.body, KEY);
  } finally {
    if (saved === undefined) delete process.env.INDEXNOW_KEY; else process.env.INDEXNOW_KEY = saved;
  }
});
