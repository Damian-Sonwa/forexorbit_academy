/**
 * Communication Centre UI: the page and the conversation pane compiled from source and rendered to
 * static markup, with the router, session, API client and data hook stubbed and synthetic data.
 * This covers loading, empty, list, history, note and failure states and the composer. Click and
 * typing behaviour needs a browser and is not exercised here; the API tests cover the rules.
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
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const h = React.createElement;

const state = { query: { inbox: 'support' }, resources: {} };
const stubs = {
  'next/link': ({ href, children, ...rest }) => h('a', { href, ...rest }, children),
  'next/router': { useRouter: () => ({ pathname: '/admin/inbox', query: state.query, isReady: true, push: async () => true, replace: async () => true }) },
  '@/components/Header': () => null,
  '@/components/Footer': () => null,
  '@/components/Sidebar': () => null,
  '@/components/LoadingSpinner': () => null,
  '@/hooks/useAuth': { useAuth: () => ({ user: { id: 'u1', role: 'admin' }, isAuthenticated: true, loading: false }) },
  '@/lib/api-client': { apiClient: { get: async () => ({}), post: async () => ({}), patch: async () => ({}) }, isUnauthorizedError: () => false },
  '@/hooks/usePortalResource': {
    usePortalResource: (url) => {
      const key = Object.keys(state.resources).find((k) => url && url.startsWith(k));
      const r = key ? state.resources[key] : { data: null, loading: true, error: null };
      return { data: r.data ?? null, loading: Boolean(r.loading), error: r.error ?? null, reload: async () => {} };
    },
  },
};

function compile(relative, cache = new Map()) {
  const file = path.join(ROOT, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const localRequire = (id) => {
    if (id in stubs) { const s = stubs[id]; return typeof s === 'function' ? { __esModule: true, default: s } : s; }
    if (id.startsWith('@/components/') || id.startsWith('./') || id.startsWith('@/lib/plain-text')) {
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

const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();
const stats = (o = {}) => ({ total: 0, open: 0, pending: 0, resolved: 0, unreadMessages: 0, unreadConversations: 0, ...o });
const row = (o = {}) => ({ id: 'cv_00000000-aaaa', inbox: 'support', subject: 'Cannot open lesson 3', customer: { email: 'ada@customer.test', name: 'Ada Lovelace' }, status: 'open', assignedTo: null, unreadCount: 2, messageCount: 2, attachmentCount: 1, lastMessageAt: iso(5), lastPreview: 'Hello, I cannot open lesson 3.', lastDirection: 'inbound', createdAt: iso(60), resolvedAt: null, version: 3, ...o });
const render = (el) => renderToStaticMarkup(el);
const page = () => render(h(compile('pages/admin/inbox.tsx').default));

test('page: loading skeleton, then counts from the API and both inbox tabs', () => {
  state.query = { inbox: 'support' };
  state.resources = {};
  let html = page();
  assert.match(html, /Communication Centre/);
  assert.match(html, /role="tablist" aria-label="Inbox"/);
  assert.match(html, /animate-pulse/);
  state.resources = {
    '/admin/inbox?inbox=support': { data: { inbox: 'support', stats: stats({ total: 4, open: 2, pending: 1, resolved: 1, unreadMessages: 3, unreadConversations: 2 }), rows: [row(), row({ id: 'cv_00000000-bbbb', unreadCount: 0, status: 'pending', subject: 'Invoice copy', customer: { email: 'lin@customer.test', name: null }, assignedTo: { userId: 'u1', name: 'Grace', email: 'g@x.test' }, lastDirection: 'outbound', lastPreview: 'Attached.' })], pagination: { page: 1, pages: 1, total: 2, pageSize: 25 } } },
    '/admin/inbox?inbox=feedback': { data: { inbox: 'feedback', stats: stats({ unreadConversations: 5 }), rows: [], pagination: { page: 1, pages: 1, total: 0, pageSize: 25 } } },
  };
  html = page();
  assert.match(html, /data-testid="inbox-stats"/);
  for (const [label, n] of [['Total', 4], ['Unread', 3], ['Open', 2], ['Pending', 1], ['Resolved', 1]]) assert.match(html, new RegExp(`${label}</span><span[^>]*>${n}</span>`));
  assert.match(html, /aria-label="5 unread"/, 'the other inbox shows its unread count');
  assert.equal((html.match(/data-testid="conversation-row"/g) || []).length, 2);
  assert.match(html, /aria-label="Unread"/);
  assert.match(html, /Ada Lovelace/);
  assert.match(html, /You: (<!-- -->)?Attached\./);
  assert.match(html, /chip-brand[^>]*>Open/);
  assert.match(html, />You</, 'assigned to the current admin shows "You"');
  assert.match(html, /Select a conversation/);
});

test('page: empty inbox and empty search results say what to do', () => {
  state.query = { inbox: 'feedback' };
  state.resources = { '/admin/inbox?inbox=feedback': { data: { inbox: 'feedback', stats: stats(), rows: [], pagination: { page: 1, pages: 1, total: 0, pageSize: 25 } } }, '/admin/inbox?inbox=support': { data: { stats: stats() } } };
  let html = page();
  assert.match(html, /The Feedback inbox is empty/);
  assert.match(html, /feedback@mail\.forexorbit-academy\.top/);
  state.query = { inbox: 'feedback', q: 'nothing' };
  html = page();
  assert.match(html, /No conversations match/);
  assert.match(html, /Clear filters/);
});

test('page: errors offer a retry; search, assignment, sort and unread filters are present', () => {
  state.query = { inbox: 'support' };
  state.resources = { '/admin/inbox?inbox=support': { error: 'This could not be loaded.' } };
  const html = page();
  assert.match(html, /This could not be loaded\./);
  assert.match(html, /role="search"/);
  assert.match(html, /Assigned to me/);
  assert.match(html, /Unread first/);
  assert.match(html, /type="checkbox"/);
});

const detail = {
  ok: true,
  conversation: row({ unreadCount: 0 }),
  assignees: [{ userId: 'u1', name: 'Grace Admin', email: 'g@x.test', role: 'admin' }, { userId: 'u2', name: 'Sam', email: 's@x.test', role: 'superadmin' }],
  messages: [
    { id: 'in_1', kind: 'inbound', createdAt: iso(60), receivedAt: iso(60), from: { email: 'ada@customer.test', name: 'Ada Lovelace' }, to: ['support@mail.forexorbit-academy.top'], cc: [], replyTo: [], subject: 'Cannot open lesson 3', text: 'Hello <script>alert(1)</script> team', html: '<p>Hello</p>', htmlOmitted: false, textTruncated: false, automated: false, authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, contentState: 'ready', attachments: [{ id: 'att-1', filename: 'statement.pdf', contentType: 'application/pdf', size: 2048, inline: false, allowed: true, refusedReason: null }, { id: 'att-2', filename: 'tool.exe', contentType: 'application/x-msdownload', size: 10, inline: false, allowed: false, refusedReason: 'type_not_allowed' }] },
    { id: 'note_1', kind: 'note', createdAt: iso(50), author: { userId: 'u1', name: 'Grace Admin', email: null }, text: 'Customer paid twice' },
    { id: 'out_1', kind: 'outbound', createdAt: iso(40), author: { userId: 'u1', name: 'Grace Admin', email: null }, from: 'ForexOrbit Support <support@mail.forexorbit-academy.top>', to: 'ada@customer.test', subject: 'Re: Cannot open lesson 3', text: 'Please try again', state: 'sent', error: null, attempts: 1, sentAt: iso(40), delivery: { state: 'delivered', updatedAt: iso(39) } },
    { id: 'out_2', kind: 'outbound', createdAt: iso(10), author: { userId: 'u1', name: 'Grace Admin', email: null }, from: 'ForexOrbit Support <support@mail.forexorbit-academy.top>', to: 'ada@customer.test', subject: 'Re: Cannot open lesson 3', text: 'Second reply', state: 'failed', error: 'validation_error', attempts: 1, sentAt: null, delivery: null },
    { id: 'in_2', kind: 'inbound', createdAt: iso(5), receivedAt: iso(5), from: { email: 'ada@customer.test', name: null }, to: ['support@mail.forexorbit-academy.top'], cc: [], replyTo: [], subject: 'Re', text: '', html: null, htmlOmitted: false, textTruncated: false, automated: false, authentication: null, contentState: 'pending', attachments: [] },
  ],
};

test('conversation: full history in order with distinct notes, delivery state, failure and retry', () => {
  state.resources = { '/admin/inbox/conversations/cv_00000000-aaaa': { data: detail } };
  const Pane = compile('components/admin/inbox/ConversationPane.tsx').default;
  const html = render(h(Pane, { id: 'cv_00000000-aaaa', onBack: () => {}, onChanged: () => {} }));
  const order = ['msg-inbound', 'msg-note', 'msg-outbound', 'msg-outbound', 'msg-inbound'].map((t) => t);
  const found = [...html.matchAll(/data-testid="(msg-[a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(found, order);
  // Customer text is escaped, never markup; formatted HTML is only offered in a sandboxed frame.
  assert.match(html, /Hello &lt;script&gt;alert\(1\)&lt;\/script&gt; team/);
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /Show formatted/);
  assert.match(html, /Sender verified/);
  assert.match(html, /Internal note · never emailed/);
  assert.match(html, /Delivered/);
  assert.match(html, /Not sent/);
  assert.match(html, /Retry send/);
  assert.match(html, /still being fetched/);
  // Attachments: allowed ones link to the authenticated route; blocked ones are not links.
  assert.match(html, /href="\/api\/admin\/inbox\/attachment\?m=in_1&amp;a=att-1"/);
  assert.equal(html.includes('a=att-2'), false);
  assert.match(html, /tool\.exe/);
  assert.match(html, /file type not allowed/);
  // Controls: status, assignment, composer modes.
  assert.match(html, /aria-label="Status"/);
  assert.match(html, /Sam \(Super Admin\)/);
  assert.match(html, /Reply to customer/);
  assert.match(html, /Internal note</);
  assert.match(html, /Mark pending/);
  assert.match(html, /From <span[^>]*>Support<\/span> to <span[^>]*>ada@customer\.test<\/span>/);
  assert.match(html, /Send reply/);
  assert.equal(html.includes('Confirm and send'), false, 'sending needs a second, explicit confirmation');
});

test('conversation: loading and error states', () => {
  const Pane = compile('components/admin/inbox/ConversationPane.tsx').default;
  state.resources = {};
  assert.match(render(h(Pane, { id: 'cv_00000000-cccc', onBack: () => {}, onChanged: () => {} })), /Loading conversation/);
  state.resources = { '/admin/inbox/conversations/cv_00000000-dddd': { error: 'Conversation not found.' } };
  assert.match(render(h(Pane, { id: 'cv_00000000-dddd', onBack: () => {}, onChanged: () => {} })), /Conversation not found\./);
});

test('source: responsive two-pane layout, sandboxed HTML, duplicate-safe sending and navigation', () => {
  const pageSrc = read('pages/admin/inbox.tsx');
  assert.match(pageSrc, /lg:grid-cols-\[minmax\(320px,380px\)_1fr\]/);
  assert.match(pageSrc, /selected \? 'hidden lg:flex' : 'flex'/, 'phones show the list or the conversation, not both');
  assert.match(pageSrc, /visibilityState === 'visible'/);
  const body = read('components/admin/inbox/EmailBody.tsx');
  assert.match(body, /sandbox=""/);
  assert.match(body, /default-src 'none'/);
  assert.equal(/dangerouslySetInnerHTML/.test(body + read('components/admin/inbox/ConversationPane.tsx') + pageSrc), false);
  const pane = read('components/admin/inbox/ConversationPane.tsx');
  assert.match(pane, /keyRef\.current\.text !== body/, 'the same text keeps its idempotency key');
  assert.match(pane, /retry: messageId/);
  assert.match(read('components/Sidebar.tsx'), /href: '\/admin\/inbox', label: 'Communication Centre'/);
  assert.equal((read('components/Sidebar.tsx').match(/\/admin\/inbox/g) || []).length, 2, 'Admin and Super Admin navigation');
  assert.match(read('components/admin/portal/AdminShell.tsx'), /href: '\/admin\/inbox', label: 'Communication Centre', match/);
});

test('review: welfare notice, spam state, reasons, actions and where the email came from', () => {
  const conv = row({ unreadCount: 0, category: 'uncertain', reasons: ['welfare:possible_risk', 'suspicious:money', 'auth:dmarc_fail'], spam: { state: 'none', by: null, reason: null, at: null }, welfare: { state: 'needs_review', at: iso(3) }, reported: null, origin: { channel: 'email', via: 'resend_inbox', address: 'support@mail.forexorbit-academy.top', receivedAt: iso(5) } });
  const msg = { id: 'in_1', kind: 'inbound', createdAt: iso(5), receivedAt: iso(5), from: { email: 'paul@customer.test', name: 'Paul Sanders' }, to: ['support@mail.forexorbit-academy.top'], cc: [], replyTo: [], subject: 'My will', text: 'Plain words.', html: null, htmlOmitted: false, textTruncated: false, automated: false, authentication: { spf: 'pass', dkim: 'pass', dmarc: 'fail' }, contentState: 'ready', attachments: [],
    classification: { category: 'uncertain', spam: false, welfare: true, reasons: ['welfare:possible_risk'] },
    origin: { channel: 'email', via: 'resend_inbox', inbox: 'support', address: 'support@mail.forexorbit-academy.top', providerEmailId: 'em_123', resendThreadId: 'th_456', webhookEventId: 'msg_evt_9', messageId: '<a@b.test>', receivedAt: iso(5) } };
  state.resources = { '/admin/inbox/conversations/cv_00000000-aaaa': { data: { ok: true, conversation: conv, messages: [msg], assignees: [] } } };
  const Pane = compile('components/admin/inbox/ConversationPane.tsx').default;
  const html = render(h(Pane, { id: 'cv_00000000-aaaa', onBack: () => {}, onChanged: () => {} }));
  assert.match(html, /data-testid="welfare-notice"/);
  assert.match(html, /ForexOrbit is not a crisis service/);
  assert.match(html, /Mark as reviewed by a person/);
  assert.match(html, /Mark as spam/);
  assert.match(html, /Report suspicious/);
  assert.match(html, /Block sender/);
  assert.match(html, /Money, crypto or inheritance wording · Sender failed DMARC \(may be forged\)/);
  assert.match(html, /Where it came from/);
  assert.match(html, /Email \(Resend Inbox\)/);
  assert.match(html, /em_123/);
  assert.match(html, /msg_evt_9/);
  assert.match(html, /names and addresses can be forged/);
  // A conversation in Spam offers Not spam instead.
  state.resources['/admin/inbox/conversations/cv_00000000-aaaa'].data.conversation = { ...conv, welfare: { state: 'none', at: null }, spam: { state: 'spam', by: 'auto', reason: 'marketing:seo', at: iso(1) } };
  const spamHtml = render(h(Pane, { id: 'cv_00000000-aaaa', onBack: () => {}, onChanged: () => {} }));
  assert.match(spamHtml, /Not spam/);
  assert.match(spamHtml, /In Spam · SEO or backlink offer/);
  assert.equal(spamHtml.includes('welfare-notice'), false);
});

test('page: Inbox, Needs review, Spam and All views with counts; category and source filters; blocked senders', () => {
  state.resources = { '/admin/inbox?': { data: { ok: true, inbox: 'support', view: 'inbox', stats: stats({ total: 3, spam: 4, review: 2, welfare: 1 }), rows: [row({ unreadCount: 0, category: 'marketing', reasons: [], spam: { state: 'spam', by: 'auto', reason: 'marketing:seo', at: iso(1) }, welfare: { state: 'none', at: null }, reported: null, origin: null })], pagination: { page: 1, pages: 1, total: 1, pageSize: 25 } } } };
  const html = page();
  assert.match(html, /data-testid="inbox-views"/);
  for (const label of ['Inbox', 'Needs review', 'Spam', 'All']) assert.match(html, new RegExp(`>${label}<`));
  assert.match(html, /aria-label="Category"/);
  assert.match(html, /aria-label="Source"/);
  assert.match(html, /Email \(Resend receiving\)/);
  assert.match(html, />Marketing</);
  assert.match(html, /data-testid="blocked-senders"/);
});
