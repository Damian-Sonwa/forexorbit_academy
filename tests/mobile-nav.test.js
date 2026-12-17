/**
 * Mobile navigation (lib/mobile-nav.ts, components/MobileNav.tsx): a bottom bar with four primary
 * destinations per role plus "More". Below lg it replaces the sidebar drawer and the horizontally
 * scrolling area strips, so it must reach everything they reached, and nothing a role may not see.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadModule } = require('./helpers/ts-loader');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const M = loadModule('lib/mobile-nav.ts');

/** Destinations of a role's desktop sidebar, as links ({ href, tab } -> href?tab=). */
function sidebarLinks(arrayName) {
  const src = read('components/Sidebar.tsx');
  const start = src.indexOf(`const ${arrayName} = [`);
  const body = src.slice(start, src.indexOf('];', start));
  return [...body.matchAll(/\{ href: '[^']+'[^}]*\}/g)].map(([item]) => {
    const href = item.match(/href: '([^']+)'/)[1];
    const tab = (item.match(/tab: '([^']+)'/) || [])[1];
    return tab ? `${href}?tab=${tab}` : href;
  });
}
/** Destinations of a portal's area navigation (instructor PortalNav, admin AdminNav). */
function portalLinks(file, constName, { superOnly } = {}) {
  const src = read(file);
  const start = src.indexOf(`export const ${constName}`);
  const body = src.slice(start, src.indexOf('];', start));
  return [...body.matchAll(/\{ href: '([^']+)', label: '[^']+'(, superOnly: true)?/g)]
    .filter(([, , onlySuper]) => superOnly || !onlySuper)
    .map(([, href]) => href);
}
const reachable = (role) => {
  const nav = M.mobileNavFor(role);
  return new Set([...nav.primary.map((i) => i.href), ...nav.more.flatMap((g) => g.items.map((i) => i.href))]);
};

test('four primary destinations and "More" for every role, short labels, no duplicates', () => {
  for (const role of ['student', 'instructor', 'admin', 'superadmin']) {
    const nav = M.mobileNavFor(role);
    assert.equal(nav.primary.length, 4, role);
    for (const item of nav.primary) assert.ok(item.label.length <= 11, `${role}: "${item.label}" fits the bar`);
    const hrefs = [...nav.primary.map((i) => i.href), ...nav.more.flatMap((g) => g.items.map((i) => i.href))];
    assert.equal(new Set(hrefs).size, hrefs.length, `${role}: each destination listed once`);
  }
  assert.deepEqual(M.mobileNavFor('student').primary.map((i) => i.label), ['Home', 'Learning', 'Assessments', 'Practice']);
  assert.deepEqual(M.mobileNavFor('instructor').primary.map((i) => i.label), ['Overview', 'Courses', 'Students', 'Grading']);
  assert.deepEqual(M.mobileNavFor('admin').primary.map((i) => i.label), ['Overview', 'Users', 'Courses', 'Inbox']);
  assert.deepEqual(M.mobileNavFor('superadmin').primary.map((i) => i.label), ['Overview', 'Approvals', 'Users', 'Inbox']);
});

test('nothing is dropped: every sidebar and area-navigation destination is reachable on a phone', () => {
  const sets = {
    student: sidebarLinks('studentNavItems'),
    instructor: [...sidebarLinks('instructorNavItems'), ...portalLinks('components/instructor/portal/PortalShell.tsx', 'PORTAL_NAV')],
    admin: [...sidebarLinks('adminNavItems'), ...portalLinks('components/admin/portal/AdminShell.tsx', 'ADMIN_NAV')],
    superadmin: [...sidebarLinks('superAdminNavItems'), ...portalLinks('components/admin/portal/AdminShell.tsx', 'ADMIN_NAV', { superOnly: true })],
  };
  for (const [role, links] of Object.entries(sets)) {
    assert.ok(links.length > 8, `${role}: the source lists were read`);
    const mobile = reachable(role);
    for (const href of links) {
      // The student dashboard tabs are the bar itself; '/admin' (default view) is "Overview"'s match and listed as Dashboard.
      assert.ok(mobile.has(href), `${role}: ${href} is reachable`);
    }
  }
});

test('role separation: no role is shown another role\'s destinations', () => {
  const superOnly = ['/admin/payments', '/admin/refunds', '/admin/reconciliation', '/admin/audit', '/admin/purchases', '/admin/course-access', '/consultations/admin', '/admin?tab=approvals'];
  for (const href of superOnly) assert.ok(!reachable('admin').has(href), `admin does not see ${href}`);
  for (const href of reachable('student')) assert.ok(!href.startsWith('/admin') && !href.startsWith('/instructor') && href !== '/community/moderation', `student: ${href}`);
  for (const href of reachable('instructor')) assert.ok(!href.startsWith('/admin'), `instructor: ${href}`);
  assert.equal(M.mobileNavFor(undefined), M.mobileNavFor('student'), 'unknown roles get the student set (the server still decides access)');
});

test('active states follow the route, including query-based dashboard and admin tabs', () => {
  const active = (role, pathname, query = {}) => M.mobileNavFor(role).primary.find((i) => i.match({ pathname, query }))?.key || 'more';
  assert.equal(active('student', '/dashboard'), 'home');
  assert.equal(active('student', '/dashboard', { tab: 'learning' }), 'learning');
  assert.equal(active('student', '/courses/abc/lessons/def'), 'learning');
  assert.equal(active('student', '/dashboard', { tab: 'assessments' }), 'assessments');
  assert.equal(active('student', '/student-dashboard'), 'practice');
  assert.equal(active('student', '/dashboard', { tab: 'community' }), 'more');
  assert.equal(active('student', '/leaderboard'), 'more');
  assert.equal(active('instructor', '/instructor/dashboard', { section: 'courses' }), 'courses');
  assert.equal(active('instructor', '/instructor/assignments/analytics/x'), 'grading');
  assert.equal(active('instructor', '/instructor/profile'), 'more');
  assert.equal(active('admin', '/admin'), 'overview');
  assert.equal(active('admin', '/admin', { tab: 'users' }), 'users');
  assert.equal(active('admin', '/admin/users/123'), 'users');
  assert.equal(active('superadmin', '/admin', { tab: 'approvals' }), 'approvals');
  assert.equal(active('superadmin', '/admin/payments'), 'more');
  assert.equal(M.moreItemActive('/admin?tab=analytics', { pathname: '/admin', query: { tab: 'analytics' } }), true);
  assert.equal(M.moreItemActive('/admin', { pathname: '/admin', query: { tab: 'analytics' } }), false);
  assert.equal(M.moreItemActive('/dashboard?tab=community', { pathname: '/dashboard', query: { tab: 'community' } }), true);
});

test('one navigation per screen size: bar below lg, sidebar and area strips from lg', () => {
  const sidebar = read('components/Sidebar.tsx');
  assert.match(sidebar, /<MobileNav\s+role=\{user\.role\}/);
  assert.match(sidebar, /hidden flex-col border-r border-line[\s\S]*lg:flex/, 'the sidebar is desktop-only');
  assert.ok(!sidebar.includes('>Menu</span>') && !sidebar.includes('setIsOpen'), 'the floating Menu button and drawer are gone');
  const bar = read('components/MobileNav.tsx');
  assert.match(bar, /className=\{`fixed inset-x-0 bottom-0 z-40[^`]*pb-\[env\(safe-area-inset-bottom\)\][^`]*lg:hidden/);
  assert.match(bar, /role="dialog"\s+aria-modal="true"/);
  assert.match(bar, /if \(e\.key === 'Escape'\) close\(\);/);
  assert.match(bar, /isNavHrefDisabled\(item\.href\)/, '"Soon" items stay disabled');
  assert.match(read('components/instructor/portal/PortalShell.tsx'), /<div className="mb-8 hidden lg:block"><PortalNav/);
  assert.match(read('components/instructor/portal/PortalShell.tsx'), /<Sidebar navBadges=\{badges\} \/>/, 'grading badge reaches the bar');
  assert.match(read('components/admin/portal/AdminShell.tsx'), /<div className="[^"]*\bhidden\b[^"]*\blg:block\b[^"]*"><AdminNav/, 'the admin tabs are hidden on phones');
  const dash = read('pages/dashboard.tsx');
  assert.match(dash, /<div id="dashboard-tabs" className="sticky top-16 z-20 !mt-0 hidden scroll-mt-24 py-1 lg:block">/);
  assert.match(dash, /<Sidebar navBadges=\{data \? \{ Assessments: data\.upcoming\.total \} : undefined\} \/>/);
  assert.ok(!dash.includes('overflow-x-auto px-4 py-1'), 'no horizontally scrolling tab strip');
});

test('content never sits under the bar: reserved height, safe area, sticky footers and full-height pages', () => {
  const css = read('styles/globals.css');
  // The bar is h-16 (4rem) plus its 1px top border, plus the home-indicator area.
  assert.match(css, /html\.has-bottom-nav \{ --fo-bottom-nav: calc\(4rem \+ 1px \+ env\(safe-area-inset-bottom\)\); \}/);
  assert.match(read('components/MobileNav.tsx'), /border-t border-line[^"]*pb-\[env\(safe-area-inset-bottom\)\][\s\S]*<ul className="mx-auto grid h-16/);
  assert.match(css, /html\.has-bottom-nav body \{ padding-bottom: var\(--fo-bottom-nav\); \}/);
  assert.match(read('components/MobileNav.tsx'), /document\.documentElement\.classList\.add\('has-bottom-nav'\)/);
  assert.match(read('pages/ai-assistant.tsx'), /h-\[calc\(100dvh-var\(--fo-bottom-nav\)\)\]/);
  assert.match(read('pages/instructor/practical-tasks/new.tsx'), /sticky bottom-\[var\(--fo-bottom-nav\)\]/);
  assert.match(read('pages/settings/communication.tsx'), /sticky bottom-\[calc\(var\(--fo-bottom-nav\)\+0\.75rem\)\]/);
});

test('reading mode: on lesson pages the bar steps aside while scrolling down and returns on scroll up, at the end, or on focus', () => {
  assert.equal(M.isReadingRoute('/courses/[id]/lessons/[lessonId]'), true);
  for (const p of ['/dashboard', '/courses', '/courses/[id]', '/courses/[id]/preview', '/saved']) assert.equal(M.isReadingRoute(p), false, p);
  const bar = read('components/MobileNav.tsx');
  assert.match(bar, /if \(y < 80 \|\| atEnd\) setTucked\(false\);\s*else if \(y > last \+ 8\) setTucked\(true\);\s*else if \(y < last - 8\) setTucked\(false\);/);
  assert.match(bar, /const hidden = reading && tucked && !open;/, 'never hidden while More is open');
  assert.match(bar, /onFocus=\{\(\) => setTucked\(false\)\}/, 'keyboard focus brings it back');
  assert.match(bar, /motion-reduce:transition-none/);
  assert.match(bar, /window\.addEventListener\('scroll', onScroll, \{ passive: true \}\);/);
});
