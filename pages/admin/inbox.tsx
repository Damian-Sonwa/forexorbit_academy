/**
 * Communication Centre (Admin and Super Admin): the Support and Feedback inboxes. Emails sent to
 * support@ / feedback@mail.forexorbit-academy.top arrive through Resend's signed webhook. Here they
 * are read, assigned, replied to from the matching inbox identity, annotated with internal notes,
 * and moved through Open, Pending and Resolved.
 *
 * Every email is classified on arrival (lib/communication/inbox-classify.js). Views: Inbox (all but
 * spam), Needs review (possible welfare concerns, suspicious or uncertain mail), Spam (kept, never
 * deleted; restorable) and All. Senders can be blocked and unblocked; their mail is still kept.
 *
 * State lives in the URL (?inbox, ?status, ?q, ?c ...) so a conversation can be linked and the back
 * button works. The list refreshes every 30 seconds while the tab is visible. Every rule is enforced
 * by /api/admin/inbox/*; the page guard only shapes the experience.
 */

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { errorText } from '@/components/communication/CommShell';
import { CATEGORY_META, CATEGORY_ORDER, SOURCE_LABEL } from '@/components/admin/inbox/classification';
import { useRouter } from 'next/router';
import AdminShell from '@/components/admin/portal/AdminShell';
import ConversationPane, { STATUS_META } from '@/components/admin/inbox/ConversationPane';
import { Pager } from '@/components/admin/portal/Views';
import { EmptyState, ErrorState } from '@/components/student/dashboard/Panels';
import { relativeTime } from '@/components/student/dashboard/format';
import { usePortalResource } from '@/hooks/usePortalResource';
import { useAuth } from '@/hooks/useAuth';
import type { InboxCategory, InboxPage, SenderRule } from '@/lib/communication/inbox';

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');
const INBOXES: Array<[string, string, string]> = [
  ['support', 'Support', 'support@mail.forexorbit-academy.top'],
  ['feedback', 'Feedback', 'feedback@mail.forexorbit-academy.top'],
];

function StatStrip({ stats, status, onStatus }: { stats: InboxPage['stats']; status: string; onStatus: (s: string) => void }) {
  const items: Array<[string, string, number, string?]> = [
    ['', 'Total', stats.total],
    ['unread', 'Unread', stats.unreadMessages, `${stats.unreadConversations} conversation${stats.unreadConversations === 1 ? '' : 's'}`],
    ['open', 'Open', stats.open],
    ['pending', 'Pending', stats.pending],
    ['resolved', 'Resolved', stats.resolved],
  ];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface-1 sm:grid-cols-5" data-testid="inbox-stats">
      {items.map(([key, label, value, hint]) => {
        const active = key === status && key !== 'unread';
        const clickable = key !== 'unread';
        return (
          <button key={label} type="button" disabled={!clickable} onClick={() => clickable && onStatus(key)} aria-pressed={clickable ? active : undefined}
            className={`border-b border-r border-line px-4 py-3 text-left last:border-r-0 sm:border-b-0 ${active ? 'bg-tint' : clickable ? 'hover:bg-surface-2' : 'cursor-default'}`}>
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">{label}</span>
            <span className={`num mt-0.5 block text-xl font-semibold ${key === 'unread' && value > 0 ? 'text-primary-600 dark:text-primary-400' : 'text-ink'}`}>{value}</span>
            {hint && <span className="block text-[11px] text-ink-subtle">{hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

const VIEWS: Array<[string, string, (s: InboxPage['stats']) => number | null, string]> = [
  ['', 'Inbox', (st) => st.total, 'Everything except spam'],
  ['review', 'Needs review', (st) => st.review, 'Possible welfare concerns, suspicious or uncertain emails'],
  ['spam', 'Spam', (st) => st.spam, 'Kept, never deleted. Restore anything that is not spam.'],
  ['all', 'All', () => null, 'Every conversation, spam included'],
];

function ViewTabs({ view, stats, onView }: { view: string; stats: InboxPage['stats'] | null; onView: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2 p-1" role="tablist" aria-label="View" data-testid="inbox-views">
      {VIEWS.map(([id, label, count, help]) => {
        const n = stats ? count(stats) : null;
        const welfare = id === 'review' && stats && stats.welfare > 0;
        return (
          <button key={label} type="button" role="tab" aria-selected={view === id} title={help} onClick={() => onView(id)}
            className={`flex min-h-[36px] items-center gap-2 rounded-lg px-3 text-sm font-medium ${view === id ? 'bg-surface-1 text-ink shadow-panel' : 'text-ink-muted hover:text-ink'}`}>
            {label}
            {n !== null && n > 0 && <span className={`num rounded-full px-1.5 text-[11px] font-semibold leading-5 ${welfare ? 'bg-[var(--fo-down)] text-white' : 'bg-surface-3 text-ink-muted'}`}>{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Blocked addresses and domains, with Unblock. Their mail is still stored, in Spam. */
function BlockedSenders({ onChanged }: { onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const { data, reload } = usePortalResource<{ rules: SenderRule[] }>(open ? '/admin/inbox/senders' : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function unblock(r: SenderRule) {
    setBusy(r.id);
    setNotice(null);
    try {
      await apiClient.post('/admin/inbox/senders', { action: 'unblock', scope: r.scope, value: r.value });
      await reload();
      onChanged();
    } catch (err) {
      setNotice(errorText(err, 'The sender was not unblocked.'));
    } finally {
      setBusy(null);
    }
  }
  return (
    <details className="mt-4 rounded-2xl border border-line bg-surface-1" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="blocked-senders">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink">Blocked senders</summary>
      <div className="border-t border-line px-4 py-3 text-sm">
        <p className="mb-3 text-xs text-ink-muted">Email from a blocked address or domain is still kept, in Spam, and raises no notification. Unblock to let new mail reach the inbox again; earlier spam stays where it is until you restore it.</p>
        {notice && <p role="alert" className="mb-2 text-sm text-down">{notice}</p>}
        {!data ? <p className="text-xs text-ink-subtle">Loading…</p> : data.rules.length === 0 ? <p className="text-xs text-ink-subtle">No senders are blocked.</p> : (
          <ul className="divide-y divide-[var(--fo-line)]">
            {data.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium text-ink">{r.value}</span> <span className="text-xs text-ink-subtle">{r.scope === 'domain' ? 'whole domain' : 'address'}{r.by ? ` · by ${r.by.name || r.by.email}` : ''}{r.reason ? ` · ${r.reason}` : ''}</span>
                </span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy === r.id} onClick={() => void unblock(r)}>{busy === r.id ? 'Unblocking…' : 'Unblock'}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export default function CommunicationCentre() {
  const router = useRouter();
  const { user } = useAuth();
  const inbox = one(router.query.inbox) === 'feedback' ? 'feedback' : 'support';
  const status = ['open', 'pending', 'resolved'].includes(one(router.query.status)) ? one(router.query.status) : '';
  const assigned = one(router.query.assigned);
  const unread = one(router.query.unread) === '1' ? '1' : '';
  const sort = ['oldest', 'unread'].includes(one(router.query.sort)) ? one(router.query.sort) : '';
  const q = one(router.query.q);
  const view = ['review', 'spam', 'all'].includes(one(router.query.view)) ? one(router.query.view) : '';
  const category = (CATEGORY_ORDER as string[]).includes(one(router.query.category)) ? one(router.query.category) : '';
  const source = Object.keys(SOURCE_LABEL).includes(one(router.query.source)) ? one(router.query.source) : '';
  const page = Number(one(router.query.page)) || 1;
  const selected = /^cv_[A-Za-z0-9-]{8,64}$/.test(one(router.query.c)) ? one(router.query.c) : '';
  const [qText, setQText] = useState(q);
  useEffect(() => { setQText(q); }, [q]);

  const params = new URLSearchParams(Object.entries({ inbox, view, category, source, status, assigned, unread, sort, q, page: page > 1 ? String(page) : '' }).filter(([, v]) => v) as Array<[string, string]>);
  const { data, error, loading, reload } = usePortalResource<InboxPage>(router.isReady ? `/admin/inbox?${params.toString()}` : null);
  // The other inbox's unread count for its tab.
  const other = inbox === 'support' ? 'feedback' : 'support';
  const otherCounts = usePortalResource<InboxPage>(router.isReady ? `/admin/inbox?inbox=${other}&unread=1` : null);

  const refresh = useCallback(() => { void reload(); void otherCounts.reload(); }, [reload, otherCounts]);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const setQuery = (next: Record<string, string>) => {
    const query: Record<string, string> = Object.fromEntries(Object.entries({ inbox, view, category, source, status, assigned, unread, sort, q, page: page > 1 ? String(page) : '', c: selected }).filter(([, v]) => v));
    for (const [k, v] of Object.entries(next)) { if (v) query[k] = v; else delete query[k]; }
    if (!('page' in next) && !('c' in next)) delete query.page;
    void router.push({ pathname: router.pathname, query }, undefined, { shallow: true });
  };

  const unreadOf = (name: string) => (name === inbox ? data?.stats.unreadConversations : otherCounts.data?.stats.unreadConversations) || 0;
  const filtered = Boolean(status || assigned || unread || q || category || source);

  return (
    <AdminShell title="Communication Centre" lede="Support and feedback emails to ForexOrbit, answered from the right inbox. Internal notes stay with administrators.">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-xl border border-line bg-surface-2 p-1" role="tablist" aria-label="Inbox">
          {INBOXES.map(([id, label, address]) => (
            <button key={id} type="button" role="tab" aria-selected={inbox === id} title={address} onClick={() => setQuery({ inbox: id === 'support' ? '' : id, view: '', category: '', source: '', status: '', assigned: '', unread: '', q: '', c: '' })}
              className={`flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-medium ${inbox === id ? 'bg-surface-1 text-ink shadow-panel' : 'text-ink-muted hover:text-ink'}`}>
              {label}
              {unreadOf(id) > 0 && <span className="num rounded-full bg-primary-500 px-1.5 text-[11px] font-semibold leading-5 text-neutral-950" aria-label={`${unreadOf(id)} unread`}>{unreadOf(id)}</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-subtle">Receiving at <span className="font-medium text-ink-muted">{INBOXES.find(([id]) => id === inbox)![2]}</span></p>
      </div>

      <div className="mb-4"><ViewTabs view={view} stats={data ? data.stats : null} onView={(v) => setQuery({ view: v, status: '' })} /></div>
      {data && view !== 'spam' && <div className="mb-4"><StatStrip stats={data.stats} status={status} onStatus={(s) => setQuery({ status: s })} /></div>}
      {view === 'spam' && <p className="mb-4 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink-muted" data-testid="spam-help">Spam is kept, never deleted, and raises no notifications. Open a conversation and choose <span className="font-medium text-ink">Not spam</span> to move it back to the inbox.</p>}
      {view === 'review' && <p className="mb-4 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink-muted">Emails that may describe someone at risk come first in this view, then suspicious and uncertain ones. A person should read each of them.</p>}

      <div className="grid overflow-hidden rounded-2xl border border-line bg-surface-1 lg:h-[calc(100vh-220px)] lg:min-h-[640px] lg:grid-cols-[minmax(320px,380px)_1fr]">
        <div className={`flex min-h-0 flex-col border-line lg:border-r ${selected ? 'hidden lg:flex' : 'flex'}`}>
          <form className="space-y-2 border-b border-line p-3" role="search" onSubmit={(e) => { e.preventDefault(); setQuery({ q: qText.trim() }); }}>
            <input type="search" className="input w-full text-sm" placeholder="Search subject, name or email" value={qText} maxLength={80} onChange={(e) => setQText(e.target.value)} aria-label="Search conversations" />
            <div className="flex flex-wrap gap-2">
              <select className="input !h-9 !w-auto flex-1 !py-1 text-xs" aria-label="Assignment" value={assigned} onChange={(e) => setQuery({ assigned: e.target.value })}>
                <option value="">Anyone</option>
                <option value="me">Assigned to me</option>
                <option value="unassigned">Unassigned</option>
              </select>
              <select className="input !h-9 !w-auto flex-1 !py-1 text-xs" aria-label="Sort" value={sort} onChange={(e) => setQuery({ sort: e.target.value })}>
                <option value="">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="unread">Unread first</option>
              </select>
              <select className="input !h-9 !w-auto flex-1 !py-1 text-xs" aria-label="Category" value={category} onChange={(e) => setQuery({ category: e.target.value })}>
                <option value="">Any category</option>
                {CATEGORY_ORDER.map((k) => <option key={k} value={k}>{CATEGORY_META[k].label}</option>)}
              </select>
              <select className="input !h-9 !w-auto flex-1 !py-1 text-xs" aria-label="Source" value={source} onChange={(e) => setQuery({ source: e.target.value })}>
                <option value="">Any source</option>
                {Object.entries(SOURCE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-ink-muted"><input type="checkbox" checked={unread === '1'} onChange={(e) => setQuery({ unread: e.target.checked ? '1' : '' })} /> Unread</label>
            </div>
          </form>

          <div className="min-h-[280px] flex-1 overflow-y-auto" data-testid="conversation-list">
            {loading && !data && (
              <ul aria-hidden="true" className="divide-y divide-[var(--fo-line)]">
                {Array.from({ length: 6 }).map((_, i) => <li key={i} className="space-y-2 px-4 py-4"><div className="h-3 w-1/2 animate-pulse rounded bg-surface-3" /><div className="h-3 w-4/5 animate-pulse rounded bg-surface-3" /><div className="h-3 w-2/3 animate-pulse rounded bg-surface-2" /></li>)}
              </ul>
            )}
            {error && !data && <div className="p-4"><ErrorState text={error} onRetry={() => void reload()} /></div>}
            {data && data.rows.length === 0 && (
              <div className="p-4">
                <EmptyState testId="inbox-empty"
                  title={filtered ? 'No conversations match' : `The ${inbox === 'support' ? 'Support' : 'Feedback'} inbox is empty`}
                  text={filtered ? 'Try clearing the search or filters.' : `New emails to ${INBOXES.find(([id]) => id === inbox)![2]} appear here as soon as Resend delivers them.`}
                  action={filtered ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuery({ status: '', assigned: '', unread: '', q: '', category: '', source: '' })}>Clear filters</button> : undefined} />
              </div>
            )}
            {data && data.rows.length > 0 && (
              <ul className="divide-y divide-[var(--fo-line)]">
                {data.rows.map((c) => {
                  const isUnread = c.unreadCount > 0;
                  const active = c.id === selected;
                  return (
                    <li key={c.id}>
                      <button type="button" onClick={() => setQuery({ c: c.id })} aria-current={active ? 'true' : undefined} data-testid="conversation-row"
                        className={`relative block w-full px-4 py-3.5 text-left transition-colors ${active ? 'bg-tint' : 'hover:bg-surface-2'}`}>
                        {isUnread && <span className="absolute left-1.5 top-5 h-2 w-2 rounded-full bg-primary-600" aria-label="Unread" />}
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm ${isUnread ? 'font-semibold text-ink' : 'font-medium text-ink'}`}>{c.customer.name || c.customer.email || 'Unknown sender'}</span>
                          <time className="shrink-0 text-[11px] text-ink-subtle" dateTime={c.lastMessageAt}>{relativeTime(c.lastMessageAt)}</time>
                        </div>
                        {c.customer.name && <span className="block truncate text-[11px] text-ink-subtle">{c.customer.email}</span>}
                        <span className={`mt-1 block truncate text-sm ${isUnread ? 'font-semibold text-ink' : 'text-ink'}`}>{c.subject}</span>
                        <span className="mt-0.5 block truncate text-xs text-ink-muted">{c.lastDirection === 'outbound' ? 'You: ' : ''}{c.lastPreview}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-1.5">
                          {c.welfare?.state === 'needs_review' && <span className="chip chip-down" title="May describe someone at risk: a person should read it">Needs a person</span>}
                          {c.spam?.state === 'spam' && <span className="chip" title={c.spam?.by === 'auto' ? 'Filed as spam automatically' : 'Marked as spam by an administrator'}>Spam</span>}
                          {c.category && !['support', 'feedback'].includes(c.category) && <span className={`chip ${CATEGORY_META[c.category as InboxCategory].chip}`}>{CATEGORY_META[c.category as InboxCategory].label}</span>}
                          {c.reported && <span className="chip chip-down">Reported</span>}
                          <span className={`chip ${STATUS_META[c.status].chip}`}>{STATUS_META[c.status].label}</span>
                          {c.assignedTo && <span className="chip">{c.assignedTo.userId === user?.id ? 'You' : c.assignedTo.name || c.assignedTo.email}</span>}
                          {isUnread && c.unreadCount > 1 && <span className="text-[11px] font-medium text-primary-700 dark:text-primary-300">{c.unreadCount} new</span>}
                          {c.attachmentCount > 0 && <span className="text-[11px] text-ink-subtle">{c.attachmentCount} file{c.attachmentCount === 1 ? '' : 's'}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {data && data.pagination.pages > 1 && <div className="border-t border-line px-3 py-2"><Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={(p) => setQuery({ page: String(p) })} /></div>}
        </div>

        <div className={`min-h-0 flex-col ${selected ? 'flex' : 'hidden lg:flex'}`}>
          {selected ? (
            <ConversationPane key={selected} id={selected} onBack={() => setQuery({ c: '' })} onChanged={refresh} />
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div>
                <p className="text-sm font-medium text-ink">Select a conversation</p>
                <p className="mt-1 text-sm text-ink-muted">The full email history, replies and internal notes open here.</p>
              </div>
            </div>
          )}
        </div>
      </div>
      <BlockedSenders onChanged={refresh} />
    </AdminShell>
  );
}
