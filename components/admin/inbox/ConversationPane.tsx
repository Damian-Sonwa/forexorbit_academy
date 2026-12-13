/**
 * One conversation in the Communication Centre: status and assignment controls, the full history
 * (customer emails, replies with their delivery state, internal notes), and the composer. Replies
 * and notes are separate modes so a note can never be sent by mistake. Every rule (who may act,
 * sender identity, recipient, duplicate protection) is enforced by the API; this view only shows
 * the state and asks for intent.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { errorText } from '@/components/communication/CommShell';
import { ErrorState } from '@/components/student/dashboard/Panels';
import { InlineLoader } from '@/components/loading';
import { formatDate, relativeTime } from '@/components/student/dashboard/format';
import { usePortalResource } from '@/hooks/usePortalResource';
import EmailBody from './EmailBody';
import type { ConversationDetail, ConversationView, InboundView, InboxStatus, MessageView, NoteView, OutboundView } from '@/lib/communication/inbox';

export const STATUS_META: Record<InboxStatus, { label: string; chip: string; help: string }> = {
  open: { label: 'Open', chip: 'chip-brand', help: 'Needs a response' },
  pending: { label: 'Pending', chip: '', help: 'Waiting on the customer' },
  resolved: { label: 'Resolved', chip: 'chip-up', help: 'Done; a new email reopens it' },
};

const newKey = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
const bytes = (n: number | null) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const who = (p: { name: string | null; email: string | null } | null) => (p ? p.name || p.email || 'Unknown' : 'Unknown');
const REFUSED: Record<string, string> = { type_not_allowed: 'file type not allowed', extension_mismatch: 'name does not match type', too_large: 'over 10 MB' };
const DELIVERY: Record<string, { label: string; tone: string }> = {
  delivered: { label: 'Delivered', tone: 'text-up' },
  delayed: { label: 'Delivery delayed', tone: 'text-caution' },
  bounced: { label: 'Bounced', tone: 'text-down' },
  complained: { label: 'Marked as spam', tone: 'text-down' },
  failed: { label: 'Delivery failed', tone: 'text-down' },
  sent: { label: 'Accepted by Resend', tone: 'text-ink-subtle' },
};

function Initials({ name, tone = 'bg-surface-3 text-ink' }: { name: string; tone?: string }) {
  const letters = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';
  return <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${tone}`}>{letters}</span>;
}

function AuthBadge({ auth }: { auth: InboundView['authentication'] }) {
  if (!auth) return null;
  const pass = auth.dmarc === 'pass' || (auth.spf === 'pass' && auth.dkim === 'pass');
  const fail = auth.dmarc === 'fail';
  return (
    <span className={`chip ${pass ? 'chip-up' : fail ? 'chip-down' : ''}`} title={`SPF ${auth.spf || 'unknown'} · DKIM ${auth.dkim || 'unknown'} · DMARC ${auth.dmarc || 'unknown'}`}>
      {pass ? 'Sender verified' : fail ? 'Sender failed checks' : 'Sender unverified'}
    </span>
  );
}

function Inbound({ m }: { m: InboundView }) {
  const name = who(m.from);
  return (
    <article className="rounded-2xl border border-line bg-surface-1 p-4 sm:p-5" data-testid="msg-inbound">
      <header className="flex flex-wrap items-start gap-3">
        <Initials name={name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{m.from.name || m.from.email || 'Unknown sender'}</p>
          <p className="truncate text-xs text-ink-muted">{m.from.name && m.from.email ? `${m.from.email} · ` : ''}to {m.to.join(', ') || 'unknown'}{m.cc.length ? ` · cc ${m.cc.join(', ')}` : ''}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <time className="text-xs text-ink-subtle" dateTime={m.receivedAt} title={formatDate(m.receivedAt, true)}>{formatDate(m.receivedAt, true)}</time>
          <div className="flex flex-wrap justify-end gap-1"><AuthBadge auth={m.authentication} />{m.automated && <span className="chip">Automatic reply</span>}</div>
        </div>
      </header>
      {m.replyTo.length > 0 && m.replyTo[0] !== m.from.email && <p className="mt-3 text-xs text-ink-muted">Asked for replies to {m.replyTo.join(', ')}. Replies from ForexOrbit go to the sender address above.</p>}
      <div className="mt-4">
        {m.contentState === 'pending' ? (
          <p className="text-sm text-ink-muted">The message content is still being fetched from Resend. Refresh in a moment.</p>
        ) : m.contentState === 'unavailable' ? (
          <p className="text-sm text-caution">Resend no longer has the content of this email. The sender, subject and time are kept.</p>
        ) : (
          <EmailBody text={m.text} html={m.html} htmlOmitted={m.htmlOmitted} textTruncated={m.textTruncated} />
        )}
      </div>
      {m.attachments.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Attachments">
          {m.attachments.map((a) => (
            <li key={a.id}>
              {a.allowed ? (
                <a href={`/api/admin/inbox/attachment?m=${encodeURIComponent(m.id)}&a=${encodeURIComponent(a.id)}`} className="inline-flex max-w-[260px] items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs text-ink hover:border-line-strong" download>
                  <Paperclip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-subtle" /><span className="truncate font-medium">{a.filename}</span><span className="shrink-0 text-ink-subtle">{bytes(a.size)}</span>
                </a>
              ) : (
                <span className="inline-flex max-w-[260px] items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-xs text-ink-subtle" title="This file cannot be downloaded through ForexOrbit">
                  <span className="truncate">{a.filename}</span><span className="shrink-0">· {REFUSED[a.refusedReason || ''] || 'blocked'}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function Outbound({ m, onRetry, retrying }: { m: OutboundView; onRetry: (id: string) => void; retrying: boolean }) {
  const delivery = m.delivery ? DELIVERY[m.delivery.state] : null;
  return (
    <article className={`ml-4 rounded-2xl border p-4 sm:ml-10 sm:p-5 ${m.state === 'failed' ? 'border-[color-mix(in_srgb,var(--fo-down)_40%,transparent)] bg-surface-1' : 'border-line bg-tint'}`} data-testid="msg-outbound">
      <header className="flex flex-wrap items-start gap-3">
        <Initials name={who(m.author)} tone="bg-primary-500 text-neutral-950" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{who(m.author)} <span className="font-normal text-ink-muted">replied</span></p>
          <p className="truncate text-xs text-ink-muted">from {m.from} · to {m.to}</p>
        </div>
        <div className="text-right text-xs">
          <time className="block text-ink-subtle" dateTime={m.sentAt || m.createdAt}>{formatDate(m.sentAt || m.createdAt, true)}</time>
          {m.state === 'sent' && <span className={delivery ? delivery.tone : 'text-ink-subtle'}>{delivery ? delivery.label : 'Accepted by Resend'}</span>}
          {m.state === 'sending' && <span className="text-ink-muted">Sending…</span>}
          {m.state === 'failed' && <span className="font-medium text-down">Not sent</span>}
        </div>
      </header>
      <div className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{m.text}</div>
      {m.state === 'failed' && (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <p className="flex-1 text-xs text-down">Resend did not accept this reply ({m.error}). The customer has not received it.</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={retrying} onClick={() => onRetry(m.id)}>{retrying ? 'Retrying…' : 'Retry send'}</button>
        </div>
      )}
    </article>
  );
}

function Note({ m }: { m: NoteView }) {
  return (
    <article className="ml-4 rounded-2xl border border-dashed border-[color-mix(in_srgb,var(--fo-warn)_55%,transparent)] bg-[color-mix(in_srgb,var(--fo-warn)_8%,transparent)] p-4 sm:ml-10" data-testid="msg-note">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-caution">Internal note · never emailed</p>
        <p className="text-xs text-ink-subtle">{who(m.author)} · {formatDate(m.createdAt, true)}</p>
      </header>
      <div className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{m.text}</div>
    </article>
  );
}

export default function ConversationPane({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { data, error, loading, reload } = usePortalResource<ConversationDetail & { ok: boolean }>(`/admin/inbox/conversations/${id}`);
  const [conversation, setConversation] = useState<ConversationView | null>(null);
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [after, setAfter] = useState<InboxStatus>('pending');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const keyRef = useRef<{ key: string; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const markedRef = useRef<string | null>(null);

  useEffect(() => { setConversation(data ? data.conversation : null); }, [data]);
  useEffect(() => { setText(''); setMode('reply'); setConfirming(false); setNotice(null); keyRef.current = null; }, [id]);

  // Opening a conversation marks it read (once per open).
  useEffect(() => {
    if (!data || markedRef.current === id || data.conversation.unreadCount === 0) return;
    markedRef.current = id;
    void apiClient.patch(`/admin/inbox/conversations/${id}`, { action: 'read' }).then(() => onChanged()).catch(() => {});
  }, [data, id, onChanged]);

  const messages = useMemo(() => data?.messages || [], [data]);
  const lastId = messages.length ? messages[messages.length - 1]!.id : '';
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [lastId]);

  // The latest known state: a change just saved (or the newer copy a 409 returned), else the load.
  const current = conversation && data && conversation.id === data.conversation.id ? conversation : data ? data.conversation : null;

  const counts = useMemo(() => ({ notes: messages.filter((m) => m.kind === 'note').length }), [messages]);

  async function change(body: Record<string, unknown>) {
    if (!current) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiClient.patch<{ conversation: ConversationView }>(`/admin/inbox/conversations/${id}`, { ...body, version: current.version });
      setConversation(res.conversation);
      onChanged();
    } catch (err) {
      const ax = err as { response?: { status?: number; data?: { conversation?: ConversationView } } };
      if (ax.response?.status === 409 && ax.response.data?.conversation) setConversation(ax.response.data.conversation);
      setNotice({ tone: 'error', text: errorText(err, 'The change was not saved.') });
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    const body = text.trim();
    if (!body) return;
    // The same key for the same text: a double click or a retry after a network error can never
    // produce a second email. Editing the text after a failure starts a new reply.
    if (!keyRef.current || keyRef.current.text !== body) keyRef.current = { key: newKey(), text: body };
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiClient.post<{ duplicate?: boolean }>(`/admin/inbox/conversations/${id}/reply`, { text: body, clientKey: keyRef.current.key, after });
      setText('');
      keyRef.current = null;
      setConfirming(false);
      setNotice({ tone: 'ok', text: res.duplicate ? 'This reply had already been sent; it was not sent again.' : 'Reply sent. Resend accepted it for delivery.' });
      await reload();
      onChanged();
    } catch (err) {
      setConfirming(false);
      setNotice({ tone: 'error', text: errorText(err, 'The reply could not be sent.') });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function retry(messageId: string) {
    setRetryingId(messageId);
    setNotice(null);
    try {
      await apiClient.post(`/admin/inbox/conversations/${id}/reply`, { retry: messageId, after });
      setNotice({ tone: 'ok', text: 'Reply sent. Resend accepted it for delivery.' });
      onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err, 'The reply could not be sent.') });
    } finally {
      setRetryingId(null);
      await reload();
    }
  }

  async function saveNote() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.post(`/admin/inbox/conversations/${id}/notes`, { text: body });
      setText('');
      setNotice({ tone: 'ok', text: 'Internal note added. It is visible to administrators only.' });
      await reload();
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err, 'The note was not saved.') });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <div className="grid min-h-[320px] place-items-center"><InlineLoader label="Loading conversation" /></div>;
  if (error && !data) return <div className="p-4"><ErrorState text={error} onRetry={() => void reload()} /></div>;
  if (!data || !current) return null;
  const c = current;
  const canReply = Boolean(c.customer.email);

  return (
    <section className="flex min-h-0 flex-col" aria-label="Conversation" data-testid="conversation">
      <div className="border-b border-line px-4 py-4 sm:px-6">
        <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink lg:hidden">← Back to inbox</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold text-ink">{c.subject}</h2>
            <p className="mt-0.5 truncate text-sm text-ink-muted">{c.customer.name ? `${c.customer.name} · ` : ''}{c.customer.email || 'Unknown sender'} · started {relativeTime(c.createdAt)}</p>
          </div>
          <span className={`chip ${STATUS_META[c.status].chip}`}>{STATUS_META[c.status].label}</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5" role="group" aria-label="Status">
            {(['open', 'pending', 'resolved'] as InboxStatus[]).map((s) => (
              <button key={s} type="button" disabled={busy} aria-pressed={c.status === s} title={STATUS_META[s].help} onClick={() => void change({ action: 'status', status: s })}
                className={`min-h-[34px] rounded-md px-3 text-xs font-medium ${c.status === s ? 'bg-surface-1 text-ink shadow-panel' : 'text-ink-muted hover:text-ink'}`}>
                {s === 'open' && c.status === 'resolved' ? 'Reopen' : s === 'resolved' ? 'Resolve' : STATUS_META[s].label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            Assigned to
            <select className="input !h-9 !w-auto !py-1 text-sm" value={c.assignedTo?.userId || ''} disabled={busy} onChange={(e) => void change({ action: 'assign', userId: e.target.value || null })}>
              <option value="">Unassigned</option>
              {data.assignees.map((a) => <option key={a.userId} value={a.userId}>{a.name || a.email}{a.role === 'superadmin' ? ' (Super Admin)' : ''}</option>)}
            </select>
          </label>
          <span className="text-xs text-ink-subtle">{c.messageCount} message{c.messageCount === 1 ? '' : 's'}{counts.notes ? ` · ${counts.notes} note${counts.notes === 1 ? '' : 's'}` : ''}</span>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto bg-surface-2 px-3 py-5 sm:px-6" data-testid="history">
        {messages.map((m: MessageView) => (m.kind === 'inbound' ? <Inbound key={m.id} m={m} /> : m.kind === 'outbound' ? <Outbound key={m.id} m={m} onRetry={retry} retrying={retryingId === m.id} /> : <Note key={m.id} m={m} />))}
        <div ref={endRef} />
      </div>

      <div className={`border-t px-4 py-4 sm:px-6 ${mode === 'note' ? 'border-[color-mix(in_srgb,var(--fo-warn)_55%,transparent)] bg-[color-mix(in_srgb,var(--fo-warn)_6%,transparent)]' : 'border-line bg-surface-1'}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5" role="tablist" aria-label="Compose">
            <button type="button" role="tab" aria-selected={mode === 'reply'} onClick={() => { setMode('reply'); setConfirming(false); }} className={`min-h-[34px] rounded-md px-3 text-xs font-medium ${mode === 'reply' ? 'bg-surface-1 text-ink shadow-panel' : 'text-ink-muted'}`}>Reply to customer</button>
            <button type="button" role="tab" aria-selected={mode === 'note'} onClick={() => { setMode('note'); setConfirming(false); }} className={`min-h-[34px] rounded-md px-3 text-xs font-medium ${mode === 'note' ? 'bg-surface-1 text-caution shadow-panel' : 'text-ink-muted'}`}>Internal note</button>
          </div>
          <p className="text-xs text-ink-muted">{mode === 'reply' ? (canReply ? <>From <span className="font-medium text-ink">{c.inbox === 'support' ? 'Support' : 'Feedback'}</span> to <span className="font-medium text-ink">{c.customer.email}</span></> : 'No valid sender address: replies are not possible.') : 'Visible to administrators only. Never emailed.'}</p>
        </div>
        <label htmlFor="composer" className="sr-only">{mode === 'reply' ? 'Reply' : 'Internal note'}</label>
        <textarea id="composer" className="input min-h-[110px] w-full resize-y text-sm" value={text} maxLength={mode === 'reply' ? 10000 : 4000} disabled={busy || (mode === 'reply' && !canReply)}
          placeholder={mode === 'reply' ? 'Write your reply. It is sent as plain text with the inbox signature.' : 'Add context for other administrators…'}
          onChange={(e) => { setText(e.target.value); setConfirming(false); }} data-testid="composer" />
        {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`mt-2 text-sm ${notice.tone === 'error' ? 'text-down' : 'text-up'}`}>{notice.text}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
          {mode === 'reply' ? (
            <>
              <label className="mr-auto flex items-center gap-2 text-xs text-ink-muted">
                After sending
                <select className="input !h-9 !w-auto !py-1 text-sm" value={after} onChange={(e) => setAfter(e.target.value as InboxStatus)} disabled={busy}>
                  <option value="pending">Mark pending</option>
                  <option value="open">Keep open</option>
                  <option value="resolved">Resolve</option>
                </select>
              </label>
              {confirming ? (
                <>
                  <span className="text-sm text-ink">Send to {c.customer.email}?</span>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void sendReply()} data-testid="confirm-send">{busy ? 'Sending…' : 'Confirm and send'}</button>
                </>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" disabled={busy || !text.trim() || !canReply} onClick={() => setConfirming(true)}>Send reply</button>
              )}
            </>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !text.trim()} onClick={() => void saveNote()}>{busy ? 'Saving…' : 'Add internal note'}</button>
          )}
        </div>
      </div>
    </section>
  );
}
