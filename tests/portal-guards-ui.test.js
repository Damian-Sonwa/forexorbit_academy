/**
 * Protected pages in the browser: the admin and instructor portal shells
 * (components/admin/portal/AdminShell.tsx, components/instructor/portal/PortalShell.tsx), mounted
 * in a real DOM (jsdom) with React 18, the way they run in the browser. Only the session hook
 * (useAuth), the router and the decorative app chrome are replaced.
 *
 * The APIs are the security boundary (tests/api-access-matrix.test.js); these tests check that the
 * pages agree with them: nothing private is drawn for the wrong role, and each visitor is sent to
 * the right place. Also covered: the post-login redirect target cannot leave the site.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'https://forexorbit.test/admin/overview' });
global.window = dom.window;
global.document = dom.window.document;
global.navigator = dom.window.navigator;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require('react-dom/client');
const { act } = require('react');

const session = { value: { user: null, isAuthenticated: false, loading: true } };
const router = { pathname: '/admin/overview', asPath: '/admin/overview', query: {}, replaced: [], replace(url) { this.replaced.push(url); return Promise.resolve(true); }, push(url) { this.replaced.push(url); return Promise.resolve(true); } };
const chrome = (name) => () => React.createElement('div', { 'data-chrome': name });
const stubs = {
  'next/router': { useRouter: () => router },
  'next/link': ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
  '@/hooks/useAuth': { useAuth: () => session.value },
  '@/components/Header': chrome('header'),
  '@/components/Footer': chrome('footer'),
  '@/components/Sidebar': chrome('sidebar'),
  '@/components/landing/HeroContours': () => null,
  '@/components/LoadingSpinner': ({ message }) => React.createElement('p', { 'data-loading': 'true' }, message),
};

function compile(relative) {
  const code = ts.transpileModule(fs.readFileSync(path.join(ROOT, relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (id) => {
    if (id in stubs) return typeof stubs[id] === 'function' ? { __esModule: true, default: stubs[id] } : stubs[id];
    if (id.startsWith('@/')) throw new Error(`unexpected import ${id} in ${relative}`);
    return require(id);
  };
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return mod.exports;
}

const AdminShell = compile('components/admin/portal/AdminShell.tsx').default;
const PortalShell = compile('components/instructor/portal/PortalShell.tsx').default;
const SECRET = 'PRIVATE-PORTAL-CONTENT';

async function mount(element, value) {
  session.value = value;
  router.replaced = [];
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(element); });
  const html = container.innerHTML;
  await act(async () => { root.unmount(); });
  container.remove();
  return { html, redirects: [...router.replaced] };
}
const as = (role) => ({ user: { id: 'u1', role, firstName: 'Test' }, isAuthenticated: true, loading: false });
const SIGNED_OUT = { user: null, isAuthenticated: false, loading: false };
const LOADING = { user: null, isAuthenticated: false, loading: true };
const admin = (props = {}) => React.createElement(AdminShell, { title: 'Overview', ...props }, React.createElement('section', null, SECRET));
const portal = () => React.createElement(PortalShell, { title: 'Students' }, React.createElement('section', null, SECRET));

test('admin pages: signed-out visitors go to login, students and instructors to their dashboard; nothing private is drawn', async () => {
  const out = await mount(admin(), SIGNED_OUT);
  assert.deepEqual(out.redirects, ['/login']);
  assert.ok(!out.html.includes(SECRET));
  for (const role of ['student', 'instructor']) {
    const r = await mount(admin(), as(role));
    assert.deepEqual(r.redirects, ['/dashboard'], role);
    assert.ok(!r.html.includes(SECRET), `${role} sees no admin content`);
  }
});

test('admin pages: admins and Super Admins see the page; Super Admin-only pages send an admin to the overview', async () => {
  for (const role of ['admin', 'superadmin']) {
    const r = await mount(admin(), as(role));
    assert.deepEqual(r.redirects, [], role);
    assert.ok(r.html.includes(SECRET), `${role} sees the page`);
  }
  const blocked = await mount(admin({ superOnly: true, title: 'Payments' }), as('admin'));
  assert.deepEqual(blocked.redirects, ['/admin/overview']);
  assert.ok(!blocked.html.includes(SECRET), 'payments are not drawn for an admin');
  const allowed = await mount(admin({ superOnly: true, title: 'Payments' }), as('superadmin'));
  assert.ok(allowed.html.includes(SECRET));
});

test('admin navigation lists Super Admin-only areas only for the Super Admin', async () => {
  const forAdmin = await mount(admin(), as('admin'));
  const forSuper = await mount(admin(), as('superadmin'));
  for (const href of ['/admin/payments', '/admin/refunds', '/admin/audit']) {
    assert.ok(!forAdmin.html.includes(`href="${href}"`), `admin nav hides ${href}`);
    assert.ok(forSuper.html.includes(`href="${href}"`), `super admin nav shows ${href}`);
  }
});

test('instructor portal: students and signed-out visitors are sent away; staff see it', async () => {
  assert.deepEqual((await mount(portal(), SIGNED_OUT)).redirects, ['/login']);
  const student = await mount(portal(), as('student'));
  assert.deepEqual(student.redirects, ['/dashboard']);
  assert.ok(!student.html.includes(SECRET));
  for (const role of ['instructor', 'admin', 'superadmin']) {
    const r = await mount(portal(), as(role));
    assert.deepEqual(r.redirects, [], role);
    assert.ok(r.html.includes(SECRET), role);
  }
});

test('while the session is loading nothing private is drawn and nobody is redirected', async () => {
  for (const el of [admin(), admin({ superOnly: true }), portal()]) {
    const r = await mount(el, LOADING);
    assert.deepEqual(r.redirects, []);
    assert.ok(!r.html.includes(SECRET));
    assert.match(r.html, /data-loading/);
  }
});

/** Old addresses kept only to send visitors on; they draw nothing and fetch nothing. */
const REDIRECT_ONLY = {
  'pages/instructor/lessons.tsx': 'moved to the instructor dashboard',
  'pages/instructor/courses/[courseId].tsx': 'moved to the course builder',
};

test('every admin and instructor page is drawn inside its guarded shell', () => {
  const pages = [];
  for (const dir of ['pages/admin', 'pages/instructor']) {
    (function walk(d) {
      for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const f = `${d}/${e.name}`;
        if (e.isDirectory()) walk(f);
        else if (/\.tsx$/.test(e.name)) pages.push(f);
      }
    })(dir);
  }
  const unguarded = pages.filter((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    if (/<AdminShell|<PortalShell/.test(src)) return false;
    // The Communication Centre shell takes the allowed roles.
    if (/<CommShell[^>]*roles=\{\[/.test(src)) return false;
    if (REDIRECT_ONLY[f]) return !/void router\.replace\(/.test(src) || /apiClient|fetch\(/.test(src);
    // Older pages check the role themselves and redirect away (to login, the dashboard or home).
    return !/router\.(replace|push)\(['"`]\/(login|dashboard)?['"`/?]/.test(src) || !/role\s*(!==|===)/.test(src);
  });
  assert.deepEqual(unguarded, [], 'pages without a role guard');
  assert.ok(pages.length > 15);
});

test('after login the redirect target stays on this site (no open redirect)', () => {
  const { safeNextPath, roleHome } = loadModule('lib/login-redirect.ts');
  for (const bad of ['https://evil.example/x', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '\\\\evil', '', null, 42]) {
    assert.equal(safeNextPath(bad), null, String(bad));
  }
  assert.equal(safeNextPath('/courses/forex-basics?x=1'), '/courses/forex-basics?x=1');
  for (const role of ['student', 'instructor', 'admin', 'superadmin', 'unknown']) {
    assert.match(roleHome(role), /^\/[a-z]/, role);
  }
  assert.notEqual(roleHome('student'), roleHome('admin'));
});
