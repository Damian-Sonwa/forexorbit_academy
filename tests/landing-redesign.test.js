/**
 * Landing page redesign (December 2026): the session clock's time logic, the lab's numbers, and
 * guards on what the page claims. Pure functions; no network, no database.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sessions = loadModule('lib/market-sessions.ts');
const lab = loadModule('lib/landing-lab.ts');

const at = (iso) => new Date(iso);
const stateOf = (snap, id) => snap.sessions.find((s) => s.def.id === id);

test('sessions: summer weekday afternoon, London and New York overlap (daylight saving applied)', () => {
  const snap = sessions.marketSnapshot(at('2026-07-15T13:00:00Z')); // Wed: London 14:00 BST, NY 09:00 EDT
  assert.equal(snap.marketOpen, true);
  assert.equal(stateOf(snap, 'london').open, true);
  assert.equal(stateOf(snap, 'newyork').open, true);
  assert.equal(stateOf(snap, 'tokyo').open, false);
  assert.equal(stateOf(snap, 'sydney').open, false);
  assert.equal(snap.overlap, true);
  // London closes at 17:00 BST = 16:00 UTC.
  assert.equal(stateOf(snap, 'london').changesAt.toISOString(), '2026-07-15T16:00:00.000Z');
});

test('sessions: the same UTC time in winter moves the session edges by an hour', () => {
  const before = sessions.marketSnapshot(at('2026-01-14T12:30:00Z')); // NY 07:30 EST: not yet open
  assert.equal(stateOf(before, 'newyork').open, false);
  assert.equal(stateOf(before, 'newyork').changesAt.toISOString(), '2026-01-14T13:00:00.000Z');
  assert.equal(sessions.untilText(before.at, stateOf(before, 'newyork').changesAt), '30m');
  assert.equal(before.overlap, false);
  // London's bar starts at 07:00 UTC in July (BST) and 08:00 UTC in January (GMT).
  assert.deepEqual(stateOf(sessions.marketSnapshot(at('2026-07-15T13:00:00Z')), 'london').segments, [[420, 960]]);
  assert.deepEqual(stateOf(before, 'london').segments, [[480, 1020]]);
  // Sydney (AEDT, UTC+11 in January) runs 20:00–05:00 UTC, so its bar wraps midnight.
  assert.deepEqual(stateOf(before, 'sydney').segments, [[0, 300], [1200, 1440]]);
});

test('sessions: the market week closes Friday 17:00 and opens Sunday 17:00 New York time', () => {
  assert.equal(sessions.marketOpen(at('2026-07-17T20:45:00Z')), true); // Fri 16:45 EDT
  assert.equal(sessions.marketOpen(at('2026-07-17T21:00:00Z')), false); // Fri 17:00 EDT
  const sat = sessions.marketSnapshot(at('2026-07-18T12:00:00Z'));
  assert.equal(sat.marketOpen, false);
  assert.ok(sat.sessions.every((s) => !s.open), 'every session is closed at the weekend');
  assert.equal(sat.reopensAt.toISOString(), '2026-07-19T21:00:00.000Z');
  assert.equal(sessions.utcWeekdayTime(sat.reopensAt), 'Sunday 21:00 UTC');
  // Sydney's Monday morning (07:00 AEST = Sunday 21:00 UTC) opens with the market.
  assert.equal(stateOf(sessions.marketSnapshot(at('2026-07-19T21:00:00Z')), 'sydney').open, true);
  assert.equal(stateOf(sessions.marketSnapshot(at('2026-07-19T20:45:00Z')), 'sydney').open, false);
});

test('sessions: helpers format plainly', () => {
  const from = at('2026-07-15T10:00:00Z');
  assert.equal(sessions.untilText(from, at('2026-07-15T12:15:00Z')), '2h 15m');
  assert.equal(sessions.untilText(from, at('2026-07-15T13:00:00Z')), '3h');
  assert.equal(sessions.untilText(from, at('2026-07-17T14:00:00Z')), '2d 4h');
  assert.equal(sessions.localHours(sessions.SESSIONS.find((s) => s.id === 'tokyo')), '09:00–18:00');
  assert.equal(sessions.utcTime(at('2026-07-15T07:05:00Z')), '07:05');
});

test('lab: position size follows the stop and never risks more than the budget', () => {
  assert.deepEqual(lab.positionSize({ balance: 5000, riskPercent: 1, stopPips: 25 }), {
    riskBudget: 50, lots: 0.2, units: 20000, riskAtStop: 50, rewardAt2R: 100, tooSmall: false,
  });
  const odd = lab.positionSize({ balance: 10000, riskPercent: 1.5, stopPips: 33 });
  assert.equal(odd.lots, 0.45, 'rounded down from 0.4545');
  assert.ok(odd.riskAtStop <= odd.riskBudget);
  assert.equal(lab.positionSize({ balance: 1000, riskPercent: 1, stopPips: 10 }).lots, 0.1, 'exact values are not lost to floating point');
  assert.equal(lab.positionSize({ balance: 100, riskPercent: 0.25, stopPips: 150 }).tooSmall, true);
  for (let i = 0; i < 500; i += 1) {
    const input = { balance: 100 + i * 997, riskPercent: 0.25 + (i % 12) * 0.25, stopPips: 5 + (i * 7) % 146 };
    const r = lab.positionSize(input);
    assert.ok(r.riskAtStop <= r.riskBudget + 1e-9, JSON.stringify(input));
    assert.ok(r.lots >= 0 && Number.isFinite(r.lots));
  }
  // Nonsense input is contained, never NaN.
  const bad = lab.positionSize({ balance: Number.NaN, riskPercent: -5, stopPips: 0 });
  assert.equal(bad.lots, 0);
  assert.equal(bad.tooSmall, true);
});

test('lab: each example candle reads as its label says', () => {
  const name = (id) => lab.readCandle(lab.CANDLE_PRESETS.find((p) => p.id === id).candle).name;
  assert.equal(name('buyers'), 'Buyers in control');
  assert.equal(name('rejection'), 'Rejection of lower prices');
  assert.equal(name('doji'), 'Indecision');
  assert.equal(name('sellers'), 'Sellers in control');
  assert.equal(lab.readCandle({ open: 40, high: 92, low: 36, close: 48 }).name, 'Rejection of higher prices');
  // Every preset's reading matches its label's idea (none silently reads as something else).
  const expected = { buyers: 'Buyers in control', rejection: 'Rejection of lower prices', doji: 'Indecision', sellers: 'Sellers in control' };
  for (const p of lab.CANDLE_PRESETS) assert.equal(lab.readCandle(p.candle).name, expected[p.id], p.id);
  // A close dragged outside the range stretches the high or low.
  assert.deepEqual(lab.normaliseCandle({ open: 50, high: 60, low: 40, close: 70 }), { open: 50, high: 70, low: 40, close: 70 });
});

test('page: honest claims, a risk notice, and nothing for features that are switched off', () => {
  const page = read('pages/index.tsx');
  const all = page + ['HeroVisual', 'GlossaryTicker', 'MethodPath', 'Lab', 'DeskPreview', 'DeviceMock'].map((c) => read(`components/landing/${c}.tsx`)).join('\n');
  assert.match(page, /data-testid="risk-notice"/);
  assert.match(page, /education only/);
  assert.match(all, /virtual funds/i);
  assert.match(read('components/landing/HeroVisual.tsx'), /not live prices/);
  assert.match(read('components/landing/DeskPreview.tsx'), /example/i);
  // Certificates are behind a flag that is off (lib/feature-access.js): not advertised.
  assert.equal(require('../lib/feature-access').FEATURES.CERTIFICATES, false);
  assert.doesNotMatch(all, /certificat/i);
  // No invented audience figures.
  assert.doesNotMatch(all, /\d[\d,.]*\s*\+?\s*(k\s*)?(students|learners|traders|members|graduates)/i);
  assert.doesNotMatch(all, /\d+(\.\d+)?\s*\/\s*5\s*(stars|rating)|★/i);
  // The catalogue keeps its behaviour.
  assert.match(page, /getStaticProps/);
  assert.match(page, /disabled=\{enrolling\}/);
});

test('page: the new styles are scoped and the display face is loaded once', () => {
  const css = read('styles/landing.css');
  const selectors = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => /^\.[a-zA-Z]/.test(line.trim()) && !/^\s/.test(line));
  assert.ok(selectors.length > 10);
  for (const line of selectors) assert.match(line.trim(), /^\.lx/, line);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(read('pages/_app.tsx'), /import '@\/styles\/landing\.css';/);
  // Owner's choice (December 2026): an education app reads in plain, reading-friendly faces.
  // Headings use Poppins and labels Inter, the fonts the whole app already loads; the decorative
  // serif, condensed display face and monospace were tried and removed.
  const doc = read('pages/_document.tsx');
  assert.match(doc, /family=Inter:/);
  assert.match(doc, /family=Poppins:/);
  for (const gone of ['Instrument+Serif', 'IBM+Plex+Mono', 'Big+Shoulders']) assert.ok(!doc.includes(gone), gone);
  assert.match(css, /--lx-serif: 'Poppins', 'Inter', system-ui, sans-serif;/);
  assert.match(css, /--lx-mono: 'Inter', system-ui, sans-serif;/);
  assert.match(css, /\.lx em,\s*\.lx-dash em \{\s*font-style: normal;/, 'no decorative italics in headings');
  assert.doesNotMatch(read('pages/index.tsx'), /landing-shell/, 'the light-theme overrides for old pages do not apply here');
});

test('page: no session clock; the glossary ticker, diamond markers and the method path stay', () => {
  const page = read('pages/index.tsx');
  assert.equal(fs.existsSync(path.join(ROOT, 'components/landing/SessionClock.tsx')), false);
  assert.doesNotMatch(page, /SessionClock|market-sessions/);
  for (const c of ['<GlossaryTicker />', '<MethodPath steps={METHOD} />']) assert.ok(page.includes(c), c);
  assert.match(page, /rotate-45 bg-\[var\(--fo-brand\)\]/, 'diamond markers in the hero list');
  // December 2026: the hero's orbit rings became topographic contours (the dashboards keep the rings).
  assert.match(page, /<HeroContours \/>/, 'contour artwork in the hero background');
  assert.doesNotMatch(page, /lx-rings/, 'no concentric rings on the homepage');
  // The dashboard heroes use the same contours; the ring style is gone.
  for (const f of ['components/student/dashboard/Panels.tsx', 'components/instructor/portal/TeachingHome.tsx']) {
    assert.ok(read(f).includes('<HeroContours />'), f);
    assert.doesNotMatch(read(f), /lx-rings/, f);
  }
  assert.doesNotMatch(read('styles/landing.css'), /.lx-rings/);
  const contours = read('components/landing/HeroContours.tsx');
  assert.match(contours, /aria-hidden/);
  assert.match(contours, /vectorEffect="non-scaling-stroke"/, 'hairlines stay thin at every size');
  assert.doesNotMatch(contours, /<circle|<image|\.png|\.webp/, 'no circles, no raster image');
  assert.match(read('styles/landing.css'), /prefers-reduced-motion: reduce\) \{\s*\.lx-contours-drift \{\s*animation: none;/, 'the drift stops under reduced motion');
  // The partial revert removed these devices.
  for (const gone of ['Level', 'Receipt', 'OrderTicket']) assert.equal(fs.existsSync(path.join(ROOT, `components/landing/${gone}.tsx`)), false, gone);
  // The glossary defines; it never quotes a price.
  const { GLOSSARY } = loadModule('components/landing/glossary.ts');
  assert.ok(GLOSSARY.length >= 8);
  assert.match(GLOSSARY.find(([t]) => t === 'Pip')[1], /0\.0001 on most pairs/);
  for (const [, meaning] of GLOSSARY) assert.doesNotMatch(meaning, /\b\d+\.\d{3,}\b(?! on)/, meaning);
});

test('dashboard: Orbit look stays on the student dashboard; shared primitives only gain hook classes', () => {
  const page = read('pages/dashboard.tsx');
  assert.match(page, /<main className="lx-dash /);
  assert.match(page, /<MarketNow \/>/);
  // Admin and instructor pages reuse Section, Metric, MetricGrid, EmptyState and Disclosure; they
  // never carry the .lx-dash scope, so the restyle cannot reach them.
  for (const f of ['pages/admin/overview.tsx', 'pages/instructor/overview.tsx', 'components/admin/portal/Views.tsx', 'components/instructor/portal/Views.tsx']) {
    assert.doesNotMatch(read(f), /lx-dash/, f);
  }
  const panels = read('components/student/dashboard/Panels.tsx');
  for (const hook of ['empty-state', 'metric-value', 'metric-grid', 'disclosure']) {
    assert.ok(panels.includes(`className="${hook} `) || panels.includes(`className={\`${hook} `), hook);
  }
  const css = read('styles/landing.css');
  for (const hook of ['.lx-dash .metric-value', '.lx-dash .metric-grid', '.lx-dash .empty-state', '.lx-dash .disclosure', '.lx-dash .section-title']) assert.ok(css.includes(hook), hook);
  // Dark instrument panels redeclare the app tokens, so components inside them stay legible in
  // the light theme too.
  const panelBlock = css.slice(css.indexOf('.lx-panel {\n  --fo-surface-1'));
  assert.match(panelBlock, /--fo-text: #f3efe9;/);
  assert.match(panelBlock, /--fo-line-strong:/);
});

test('dashboard: the market card uses the tested session logic', () => {
  const card = read('components/student/dashboard/MarketNow.tsx');
  assert.match(card, /from '@\/lib\/market-sessions'/);
  assert.match(card, /sessionHeadline\(snap\)/);
  const s = sessions;
  assert.equal(s.sessionHeadline(s.marketSnapshot(at('2026-07-15T13:00:00Z'))), 'London and New York are both open: usually the busiest hours of the day.');
  assert.equal(s.sessionHeadline(s.marketSnapshot(at('2026-07-18T12:00:00Z'))), 'The forex market is closed for the weekend.');
  // 05:30 UTC in July: Sydney 15:30 AEST and Tokyo 14:30 JST; at 06:30 Sydney (16:30) has closed.
  assert.equal(s.sessionHeadline(s.marketSnapshot(at('2026-07-15T05:30:00Z'))), 'Sydney and Tokyo are open.');
  assert.equal(s.sessionHeadline(s.marketSnapshot(at('2026-07-15T06:30:00Z'))), 'Tokyo is open.');
});

test('app: one pair of reading fonts everywhere; monospace only where characters must be told apart', () => {
  // Inter for text, Poppins for headings (tailwind fontFamily sans and display); nothing else loads.
  const doc = read('pages/_document.tsx');
  const families = [...doc.matchAll(/family=([A-Za-z+]+)/g)].map((m) => m[1]);
  assert.deepEqual(families.sort(), ['Inter', 'Poppins']);
  const tw = read('tailwind.config.js');
  assert.match(tw, /sans: \['Inter'/);
  assert.match(tw, /display: \['Poppins', 'Inter'/);
  // No serif or decorative face is named anywhere in the UI.
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    return e.isDirectory() ? walk(rel) : /\.(tsx|ts|css)$/.test(e.name) ? [rel] : [];
  });
  const files = [...walk('pages'), ...walk('components'), ...walk('styles')];
  const mono = [];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /font-serif|Instrument Serif|Big Shoulders|Plex Mono|Georgia/, f);
    if (src.includes('font-mono')) mono.push(f.split(path.sep).join('/'));
  }
  // Payment references and certificate IDs keep a monospace face so 0/O and 1/l stay distinct.
  const allowed = ['components/admin/ReconcilePanel.tsx', 'pages/admin/enrollments.tsx', 'pages/admin/payments.tsx', 'pages/admin/purchases.tsx', 'pages/admin/refunds.tsx', 'pages/admin/users/[id].tsx', 'pages/certificates.tsx'];
  assert.deepEqual(mono.sort(), allowed.sort());
});

test('page: the owner\'s hero and community images, light, recorded, and never passed off as students', () => {
  const dir = path.join(ROOT, 'public', 'images', 'landing');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.webp'));
  assert.deepEqual(files.sort(), ['community.webp', 'hero.webp', 'instructor-240.webp', 'instructor-360.webp', 'young-trader-240.webp', 'young-trader-360.webp']);
  for (const f of files) assert.ok(fs.statSync(path.join(dir, f)).size < 150000, `${f} under 150 KB`);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'images', 'learn')), false, 'the replaced CC0 photos are gone');
  const credits = read('docs/assets/landing-photo-credits.md');
  for (const f of files) assert.ok(credits.includes(`| ${f} |`) || credits.includes(`${f}, `) || credits.includes(`, ${f} |`), `${f} is on record`);
  for (const f of ['young-trader-240.webp', 'young-trader-360.webp', 'instructor-240.webp', 'instructor-360.webp']) assert.ok(fs.statSync(path.join(dir, f)).size < 30000, `${f} is small`);
  assert.match(read('components/landing/TwoWaysIn.tsx'), /instructor-240\.webp[\s\S]*loading="lazy"/, 'the instructors card has its own small illustration');
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'images', 'young-trader-forex.webp')), false, 'the full-size auth illustration is gone');
  assert.match(read('components/landing/TwoWaysIn.tsx'), /young-trader-240\.webp[\s\S]*loading="lazy"/);
  assert.equal(read('components/auth/AuthFrame.tsx').includes('<img'), false, 'auth pages have no illustration');
  // December 2026: the sign-in pages share the homepage contours, decorative and masked away from the form.
  const frame = read('components/auth/AuthFrame.tsx');
  assert.match(frame, /<div aria-hidden className="lx-auth-contours pointer-events-none fixed inset-0 -z-10 overflow-hidden">\s*<HeroContours \/>/);
  assert.doesNotMatch(frame, /auth-orbit-drift|<ellipse/, 'the old orbit ring is gone');
  const css = read('styles/landing.css');
  assert.ok(css.includes('.lx-auth-contours .lx-contours {'), 'auth composition');
  assert.ok(css.includes('radial-gradient(19rem 31rem at 69.5% 60%'), 'a calm oval behind the form card');
  assert.match(css, /@media \(max-width: 1023px\) \{\s*.lx-auth-contours .lx-contours \{/, 'a phone composition');
  // The hero image loads first; the community image loads lazily; both have real alt text.
  const scene = read('components/landing/HeroScene.tsx');
  const community = read('components/landing/Community.tsx');
  const card = read('components/student/dashboard/LearningExtras.tsx');
  assert.match(scene, /\/images\/landing\/hero\.webp[\s\S]*fetchpriority: 'high'/);
  assert.match(community, /\/images\/landing\/community\.webp/);
  assert.match(card, /\/images\/landing\/community\.webp/, 'the dashboard matches the landing page');
  for (const src of [scene, community, card]) {
    for (const [, alt] of src.matchAll(/alt="([^"]*)"/g)) assert.ok(alt.length > 20, `alt text: ${alt}`);
  }
  for (const src of [community, card]) assert.match(src, /loading="lazy"/);
  // The people pictured are illustrations: no names, quotes or results attributed to them.
  assert.doesNotMatch(scene + community + card, /testimonial|— [A-Z][a-z]+ [A-Z]|said|graduated|earned \$|profit of/i);
  const page = read('pages/index.tsx');
  for (const c of ['<HeroScene />', '<TwoWaysIn signedIn={isAuthenticated} />', '<Community signedIn={isAuthenticated} />', '<HeroVisual />']) assert.ok(page.includes(c), c);
  assert.doesNotMatch(page, /LearnYourWay|No experience needed|Fits around your day|Notes that stick/);
});

test('page: instructors are marketed beside students, in the same section, with real features only', () => {
  const page = read('pages/index.tsx');
  // One section, two cards: no separate instructor section.
  assert.match(page, /<section id="who"[\s\S]*<TwoWaysIn /);
  assert.match(page, /\['#who', 'Instructors'\]/, 'the main navigation leads teachers to it');
  const cards = read('components/landing/TwoWaysIn.tsx');
  assert.equal((cards.match(/<article /g) || []).length, 2);
  assert.match(cards, /For students/);
  assert.match(cards, /For instructors/);
  assert.match(cards, /href="\/signup\?role=instructor"/);
  assert.match(cards, /approves them/, 'instructor approval is stated');
  // Each instructor claim maps to a real part of the app.
  for (const p of ['pages/builder/new.tsx', 'components/builder/AiAssistantPanel.tsx', 'pages/instructor/grading.tsx', 'pages/instructor/practical-tasks/index.tsx', 'pages/api/trading/reviews/instructor.ts', 'pages/instructor/students/index.tsx', 'pages/consultations/admin.tsx']) {
    assert.ok(fs.existsSync(path.join(ROOT, p)), p);
  }
  // The signup form preselects the instructor role from the link, and nothing else.
  const signup = read('pages/signup.tsx');
  assert.match(signup, /router\.query\.role === 'instructor'\) setRole\('instructor'\)/);
});

test('dashboard: "your path" fills the landing method from the student\'s own data, inventing nothing', () => {
  const lp = loadModule('lib/learning-path.ts');
  const base = {
    overview: { enrolled: 0, completedCourses: 0, inProgressCourses: 0, notStartedCourses: 0, completedLessons: 0, totalLessons: 0, overallPercent: null },
    continue: null,
    trading: { performance: { closedTrades: 0 }, reviews: { reviewed: 0, pending: 0 } },
    milestones: [{ id: 'a', achieved: false }, { id: 'b', achieved: false }],
  };
  const fresh = lp.learningPath(base);
  assert.equal(fresh.current, 0);
  assert.deepEqual(fresh.steps.map((s) => s.reached), [false, false, false, false]);
  assert.deepEqual(fresh.steps.map((s) => s.figure), ['No course yet', 'No practice trade yet', 'No review yet', '0 of 2 milestones']);
  assert.equal(fresh.steps[0].href, '/courses');

  const partway = lp.learningPath({ ...base, overview: { ...base.overview, completedLessons: 3, totalLessons: 10 }, continue: { href: '/courses/c1/lessons/l4' }, trading: { performance: { closedTrades: 1 }, reviews: { reviewed: 0, pending: 1 } } });
  assert.deepEqual(partway.steps.map((s) => s.reached), [true, true, false, false]);
  assert.equal(partway.current, 2, 'the first step not reached');
  assert.deepEqual(partway.steps.map((s) => s.figure).slice(0, 3), ['3 of 10 lessons', '1 practice trade closed', '0 reviewed, 1 waiting']);
  assert.equal(partway.steps[0].href, '/courses/c1/lessons/l4');

  const done = lp.learningPath({ ...base, overview: { ...base.overview, completedLessons: 9, totalLessons: 9 }, trading: { performance: { closedTrades: 4 }, reviews: { reviewed: 2, pending: 0 } }, milestones: [{ achieved: true }] });
  assert.equal(done.current, 3);
  assert.ok(done.steps.every((s) => s.reached));

  // Term of the day: the same all day, the next one tomorrow, always in range.
  assert.equal(lp.termIndexFor('2026-12-09T01:00:00Z', 11), lp.termIndexFor('2026-12-09T23:00:00Z', 11));
  assert.equal((lp.termIndexFor('2026-12-09T12:00:00Z', 11) + 1) % 11, lp.termIndexFor('2026-12-10T12:00:00Z', 11));
  assert.equal(lp.termIndexFor('not a date', 11), 0);

  const page = read('pages/dashboard.tsx');
  for (const c of ['<YourPath data={data} />', '<TermOfDay generatedAt={data.generatedAt} />', '<CommunityCard />']) assert.ok(page.includes(c), c);
  assert.match(read('components/student/dashboard/LearningExtras.tsx'), /from '@\/components\/landing\/glossary'/, 'one glossary for landing and dashboard');
});

test('instructor dashboard: the landing page language, the real grading queue, the landing promises', () => {
  const page = read('pages/instructor/dashboard.tsx');
  assert.match(page, /<main className="lx-dash /);
  assert.match(page, /usePortalResource<InstructorOverview>\(user\?\.role === 'instructor' \? '\/instructor\/overview' : null\)/, 'one existing endpoint, instructors only');
  for (const c of ['<TeachingHero ', '<TeachingDesk ', '<PortalNav pathname={router.pathname} badges=']) assert.ok(page.includes(c), c);
  assert.doesNotMatch(page, /<PageHeader|<ReadoutStrip/, 'the old header and strip are replaced');
  assert.doesNotMatch(page, /bg-gray-50 dark:bg-gray-700|bg-white dark:bg-gray-800/, 'legacy greys swapped for theme tokens');
  const home = read('components/instructor/portal/TeachingHome.tsx');
  for (const href of ['/builder/new', '/instructor/grading', '/instructor/practical-tasks', '/instructor/students']) assert.ok(home.includes(`'${href}'`) || home.includes(`"${href}"`), href);
  assert.match(home, /m\.pendingSubmissions/);
  assert.match(home, /All caught up/);
  assert.match(home, /loading \? 'Reading your grading queue…'/, 'no zeros while loading');
  // Every portal page shares the scope through the frame.
  assert.match(read('components/instructor/portal/PortalShell.tsx'), /<main className="lx-dash /);
});

test('course covers: the name is shown once (on an uploaded cover it is already in the picture)', () => {
  const { coverCarriesTitle } = loadModule('lib/course-cover-title.ts');
  assert.equal(coverCarriesTitle({ thumbnail: '/api/course-images/abc.webp' }), true);
  for (const t of [undefined, null, '', '   ']) assert.equal(coverCarriesTitle({ thumbnail: t }), false, String(t));
  const hero = read('components/CourseHeroCover.tsx');
  assert.match(hero, /<h1 className="sr-only">\{title\}<\/h1>/, 'heading kept for screen readers');
  assert.match(hero, /onStockPhoto=\{\(stock\) => setTitleOnCover\(!stock\)\}/, 'a cover that fails to load falls back to a stock photo with the title');
  for (const f of ['pages/courses/[id].tsx', 'pages/builder/[courseId]/preview.tsx']) {
    const s = read(f);
    assert.match(s, /<CourseHeroCover/, f);
    assert.doesNotMatch(s, /<h1 className="page-title break-words/, `${f}: no title printed over the cover`);
  }
  for (const f of ['components/CourseCard.tsx', 'pages/index.tsx', 'components/student/dashboard/Panels.tsx']) assert.match(read(f), /coverCarriesTitle/, f);
});
