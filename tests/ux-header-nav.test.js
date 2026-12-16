/**
 * Shared dashboard header, sidebars and contact placement (marketing and dashboards).
 * Components are compiled from source and rendered to static markup, with the session, router,
 * socket and API stubbed, for each role. Menus are rendered through their exported panels. No
 * browser here; route protection itself is covered by the API test suites.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const h = React.createElement;
const SUPPORT = 'support@mail.forexorbit-academy.top';
const FEEDBACK = 'feedback@mail.forexorbit-academy.top';

const state = { user: null, pathname: '/dashboard', query: {} };
const stubs = {
  'next/link': ({ href, children, ...rest }) => h('a', { href, ...rest }, children),
  'next/image': (props) => h('img', { alt: props.alt || '' }),
  'next/router': { useRouter: () => ({ pathname: state.pathname, query: state.query, asPath: state.pathname, isReady: true, push: async () => true, replace: async () => true }) },
  '@/hooks/useAuth': { useAuth: () => ({ user: state.user, isAuthenticated: Boolean(state.user), loading: false, logout: async () => {} }) },
  '@/hooks/useSocket': { useSocket: () => ({ socket: null, connected: false }) },
  '@/hooks/useTheme': { useTheme: () => ({ isDark: false, toggleTheme: () => {} }) },
  '@/lib/api-client': { apiClient: { get: async () => ({ notifications: [], unreadCount: 0 }), post: async () => ({}), put: async () => ({}) }, isUnauthorizedError: () => false },
};

function compile(relative, cache = new Map()) {
  const file = path.join(ROOT, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const localRequire = (id) => {
    if (id in stubs) { const s = stubs[id]; return typeof s === 'function' ? { __esModule: true, default: s } : s; }
    if (id.startsWith('@/components/') || id.startsWith('./')) {
      const base = id.startsWith('./') ? path.join(path.dirname(relative), id) : id.replace('@/', '');
      for (const ext of ['.tsx', '.ts', '/index.ts']) if (fs.existsSync(path.join(ROOT, base + ext))) return compile(base + ext, cache);
    }
    if (id.startsWith('@/lib/') || id.startsWith('@/hooks/')) {
      const base = id.replace('@/', '');
      const ext = ['.ts', '.tsx', '.js'].find((e) => fs.existsSync(path.join(ROOT, base + e)));
      if (ext) return loadModule(base + ext);
    }
    return require(id);
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return mod.exports;
}

const ROLES = ['student', 'instructor', 'admin', 'superadmin'];
const as = (role) => ({ id: 'u1', name: `Test ${role}`, email: `${role}@example.test`, role });
const render = (rel, props = {}) => renderToStaticMarkup(h(compile(rel).default, props));
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));

// ---------------------------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------------------------

test('header: every role gets the same four controls (support, notifications, settings, account) and its workspace label', () => {
  const labels = { student: 'Academy', instructor: 'Instructor workspace', admin: 'Admin workspace', superadmin: 'Super Admin workspace' };
  for (const role of ROLES) {
    state.user = as(role);
    state.pathname = '/dashboard';
    const html = render('components/Header.tsx');
    for (const id of ['header-support', 'header-notifications', 'header-settings', 'header-account']) assert.match(html, new RegExp(`data-testid="${id}"`), `${role}: ${id}`);
    assert.match(html, new RegExp(`data-testid="workspace-label"[^>]*>.*${labels[role]}`), role);
    assert.match(html, /aria-label="Help and support"/);
    assert.match(html, /aria-label="Settings"/);
    assert.equal(/Sign in/.test(html), false);
  }
  // A student in the practice area is told it is simulated.
  state.user = as('student');
  state.pathname = '/student-dashboard';
  assert.match(render('components/Header.tsx'), /Practice · simulated/);
});

test('header: signed out, public pages show Sign in / Sign up and the theme toggle, not the dashboard controls', () => {
  state.user = null;
  state.pathname = '/';
  const html = render('components/Header.tsx');
  assert.match(html, /href="\/login"/);
  assert.match(html, /href="\/signup"/);
  assert.match(html, /Switch to dark theme/);
  for (const id of ['header-support', 'header-settings', 'header-account', 'workspace-label']) assert.equal(html.includes(id), false, id);
});

test('header: notifications stay wired to the real API and socket hints; the tablet shortcut links are gone', () => {
  const src = read('components/Header.tsx');
  assert.match(src, /apiClient\.get<[\s\S]*?>\('\/notifications\?limit=20'\)/);
  assert.match(src, /apiClient\.put\('\/notifications', \{ notificationId \}\)/);
  assert.match(src, /apiClient\.post\('\/notifications\/mark-all-read'\)/);
  assert.match(src, /href="\/notifications"/);
  assert.equal(src.includes('aria-label="Staff"'), false, 'no duplicate staff links in the header');
  assert.equal(/Settings<\/Link>|href="\/profile"/.test(src), false, 'settings are not duplicated in the account menu');
});

test('support panel: Support and Feedback are separate, labelled mail links; Help centre and Contact page are real pages', () => {
  const { SupportPanel } = compile('components/header/HeaderMenus.tsx');
  const html = renderToStaticMarkup(h(SupportPanel, {}));
  const links = hrefs(html);
  assert.ok(links.includes(`mailto:${SUPPORT}?subject=Support%20request`));
  assert.ok(links.includes(`mailto:${FEEDBACK}?subject=Product%20feedback`));
  assert.ok(links.includes('/help') && links.includes('/support'));
  assert.match(html, /Contact support/);
  assert.match(html, /Send feedback/);
  assert.match(html, new RegExp(SUPPORT.replace(/\./g, '\\.')));
  for (const page of ['pages/help.tsx', 'pages/support/index.tsx']) assert.ok(fs.existsSync(path.join(ROOT, page)), page);
});

test('settings panel: role-appropriate destinations that exist; Platform settings for admins only; never approvals', () => {
  const { SettingsPanel } = compile('components/header/HeaderMenus.tsx');
  const of = (role) => hrefs(renderToStaticMarkup(h(SettingsPanel, { role })));
  const student = of('student');
  assert.deepEqual(student, ['/profile', '/profile?section=learning', '/profile?section=security', '/settings/communication', '/profile?section=appearance']);
  assert.deepEqual(of('instructor'), ['/profile', '/profile?section=security', '/settings/communication', '/profile?section=appearance']);
  for (const role of ['admin', 'superadmin']) {
    const links = of(role);
    assert.equal(links[links.length - 1], '/admin/settings');
    assert.equal(links.includes('/profile?section=learning'), false);
  }
  for (const role of ROLES) assert.equal(of(role).some((l) => /approval|purchases|refund/.test(l)), false, role);
  for (const page of ['pages/profile.tsx', 'pages/settings/communication.tsx', 'pages/admin/settings.tsx']) assert.ok(fs.existsSync(path.join(ROOT, page)), page);
});

// ---------------------------------------------------------------------------------------------
// Sidebars
// ---------------------------------------------------------------------------------------------

function sidebarFor(role) {
  state.user = as(role);
  state.pathname = '/dashboard';
  return render('components/Sidebar.tsx');
}

test('sidebars: Settings moved to the header for every role; every other area is still reachable', () => {
  const expected = {
    student: ['/dashboard', '/courses', '/progress', '/student-dashboard', '/ai-assistant', '/leaderboard', '/certificates', '/community', '/announcements', '/consultations', '/payments'],
    instructor: ['/instructor/overview', '/instructor/dashboard', '/instructor/dashboard?section=courses', '/instructor/students', '/instructor/grading', '/instructor/activity', '/instructor/practical-tasks', '/instructor/demo-tasks', '/announcements', '/community/moderation', '/progress', '/certificates', '/community', '/consultations/expert'],
    admin: ['/admin/overview', '/admin', '/admin?tab=users', '/admin?tab=courses', '/admin?tab=certificates', '/admin?tab=analytics', '/admin?tab=instructors', '/admin?tab=classes', '/admin?tab=consultations', '/community', '/announcements', '/community/moderation', '/admin/inbox', '/admin/communication', '/consultations/expert'],
    superadmin: ['/admin/overview', '/admin', '/admin?tab=approvals', '/admin?tab=users', '/admin/purchases', '/admin/course-access', '/admin/inbox', '/admin/communication', '/consultations/admin', '/consultations/expert'],
  };
  for (const role of ROLES) {
    const html = sidebarFor(role);
    const links = hrefs(html);
    assert.equal(/>Settings</.test(html), false, `${role}: no Settings entry in the sidebar`);
    assert.equal(links.filter((l) => l === '/profile').length, 1, `${role}: only the identity card links to the profile`);
    for (const href of expected[role]) {
      // Feature-flagged links render as "Soon" text instead of a link; they stay listed.
      if (!links.includes(href)) assert.ok(html.includes('Coming soon') || html.includes('Soon'), `${role}: ${href}`);
    }
    assert.match(html, /Sign out/, `${role}: sign out stays reachable in the drawer`);
  }
});

test('sidebars: role boundaries hold; approvals and finance are Super Admin only; students see no staff areas', () => {
  const student = hrefs(sidebarFor('student'));
  const instructor = hrefs(sidebarFor('instructor'));
  const admin = hrefs(sidebarFor('admin'));
  const superadmin = hrefs(sidebarFor('superadmin'));
  for (const links of [student, instructor]) assert.equal(links.some((l) => l.startsWith('/admin')), false);
  assert.equal(student.some((l) => l.startsWith('/instructor')), false);
  for (const href of ['/admin?tab=approvals', '/admin/purchases', '/admin/course-access', '/consultations/admin']) {
    assert.equal(admin.includes(href), false, `admin must not see ${href}`);
    assert.ok(superadmin.includes(href), `superadmin sees ${href}`);
  }
});

test('sidebars: staff menus are grouped, with clear headings', () => {
  assert.match(sidebarFor('instructor'), />Teach<[\s\S]*>Insights<[\s\S]*>Community</);
  assert.match(sidebarFor('admin'), />Operations<[\s\S]*>Communication<[\s\S]*>Consultations</);
  assert.match(sidebarFor('superadmin'), />Operations<[\s\S]*>Finance<[\s\S]*>Communication<[\s\S]*>Consultations</);
  assert.match(sidebarFor('student'), />Learn<[\s\S]*>Practice<[\s\S]*>Community<[\s\S]*>Account</);
});

// ---------------------------------------------------------------------------------------------
// Marketing and contact placement
// ---------------------------------------------------------------------------------------------

test('footers: labelled, clickable Support and Feedback addresses on the app footer and the landing page', () => {
  state.user = null;
  const html = render('components/Footer.tsx');
  assert.match(html, /data-testid="footer-contact"/);
  assert.match(html, /<dt[^>]*>Support<\/dt><dd><a href="mailto:support@mail\.forexorbit-academy\.top\?subject=Support%20request"/);
  assert.match(html, /<dt[^>]*>Feedback<\/dt><dd><a href="mailto:feedback@mail\.forexorbit-academy\.top\?subject=Product%20feedback"/);
  assert.ok(hrefs(html).includes('/support'));
  const landing = read('pages/index.tsx');
  assert.match(landing, /data-testid="footer-contact"/);
  assert.match(landing, /\['\/support', 'Contact'\]/);
  assert.match(landing, /or email <a href=\{supportMailto\(\)\}/, 'the FAQ points to support');
});

test('contact page: both channels with clear purposes; no links to pages that do not exist', () => {
  state.user = null;
  state.pathname = '/support';
  const html = render('pages/support/index.tsx');
  assert.match(html, /Talk to ForexOrbit/);
  // Trust implementation (Dec 2026): one card per kind of enquiry, Support and Feedback inboxes.
  for (const title of ['General enquiries', 'Technical support', 'Student assistance', 'Business enquiries', 'Feedback and complaints']) assert.match(html, new RegExp(title));
  assert.match(html, /href="mailto:support@mail\.forexorbit-academy\.top\?subject=Technical%20problem"/);
  assert.match(html, /Send feedback/);
  assert.match(html, /href="mailto:feedback@mail\.forexorbit-academy\.top\?subject=Product%20feedback"/);
  for (const link of hrefs(html).filter((l) => l.startsWith('/'))) {
    const p = link.split(/[?#]/)[0];
    const page = p === '/' ? 'pages/index.tsx' : `pages${p}`;
    assert.ok(fs.existsSync(path.join(ROOT, `${page}.tsx`)) || fs.existsSync(path.join(ROOT, page, 'index.tsx')) || fs.existsSync(path.join(ROOT, page)), `dead link ${link}`);
  }
});

test('help, legal and onboarding: real contact options; no personal email; no dead /contact or /faq links', () => {
  const help = read('pages/help.tsx');
  assert.equal(/href="\/(contact|faq)"/.test(help), false);
  assert.match(help, /<ContactChannels compact \/>/);
  for (const f of ['pages/privacy.tsx', 'pages/terms.tsx']) {
    assert.equal(read(f).includes('madudamian25@gmail.com'), false, f);
    assert.match(read(f), /\{SUPPORT_EMAIL\}/, f);
  }
  assert.match(read('pages/onboarding.tsx'), /href=\{supportMailto\('Help with getting started'\)\}/);
  const { supportMailto, feedbackMailto, SUPPORT_EMAIL, FEEDBACK_EMAIL } = loadModule('lib/contact.ts');
  assert.equal(SUPPORT_EMAIL, SUPPORT);
  assert.equal(FEEDBACK_EMAIL, FEEDBACK);
  assert.equal(supportMailto('A & B'), `mailto:${SUPPORT}?subject=A%20%26%20B`);
  assert.equal(feedbackMailto(), `mailto:${FEEDBACK}?subject=Product%20feedback`);
});

test('sidebar: the menu keeps its scroll position across pages and shows the active item; instructor Dashboard lights up only on the dashboard', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'Sidebar.tsx'), 'utf8');
  assert.match(src, /let menuScrollTop = 0;/, 'kept outside the component, so a new page reuses it');
  assert.match(src, /<nav ref=\{menuRef\} onScroll=\{\(e\) => \{ menuScrollTop = e\.currentTarget\.scrollTop; \}\}/);
  assert.match(src, /menu\.scrollTop = menuScrollTop;/, 'restored before paint');
  assert.match(src, /querySelector<HTMLElement>\('\[aria-current="page"\]'\)/, 'the active item is brought into view');
  assert.doesNotMatch(src, /scrollIntoView/, 'only the menu scrolls, never the page');
  assert.match(src, /isActive = router\.pathname === '\/instructor\/dashboard' && !router\.query\.section;/);
  assert.match(src, /isActive = router\.pathname === '\/instructor\/dashboard' && router\.query\.section === 'courses';/);
});
