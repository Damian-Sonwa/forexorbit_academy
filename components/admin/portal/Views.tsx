/**
 * Admin portal views (Phase 13). Presentational: props in, markup out. Figures are the server's
 * (lib/admin-portal.js). Money arrives as exact decimal strings and is shown as-is.
 */

import Link from 'next/link';
import type { ReactNode } from 'react';
import { previewText } from '@/lib/plain-text';
import { EmptyState } from '@/components/student/dashboard/Panels';
import { AlertTriangle, ArrowRight, ArrowUpRight, Banknote, BookOpen, CircleCheck, CircleSlash, ClipboardList, Clock, GraduationCap, Presentation, RotateCcw, UserPlus, UserX, Wallet, type LucideIcon } from 'lucide-react';
import { formatDate, relativeTime } from '@/components/student/dashboard/format';
import type { AdminOverview, Alert, AuditView, CheckoutState } from '@/lib/admin-portal';

export const txt = (v: string | null | undefined) => previewText(v);
/** '12500.00' -> '₦12,500.00'. String formatting only: money never becomes a float. */
export function money(amount: string, currency = 'NGN') {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(amount));
  if (!m) return String(amount);
  const whole = m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${m[1]}${currency === 'NGN' ? '₦' : `${currency} `}${whole}.${(m[3] || '00').padEnd(2, '0').slice(0, 2)}`;
}

export const ACCOUNT_STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'chip-up' },
  pending: { label: 'Pending approval', tone: 'chip-brand' },
  suspended: { label: 'Suspended', tone: 'chip-down' },
  rejected: { label: 'Rejected', tone: '' },
};
export const COURSE_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: '' },
  in_review: { label: 'In review', tone: 'chip-brand' },
  published: { label: 'Published', tone: 'chip-up' },
  archived: { label: 'Archived', tone: '' },
};
/** Each checkout state with its meaning: uncertain states are never shown as success or failure. */
export const CHECKOUT_STATE: Record<CheckoutState | string, { label: string; tone: string; help: string }> = {
  paid: { label: 'Paid', tone: 'chip-up', help: 'Verified by the server or the signed webhook and applied.' },
  held: { label: 'Held for review', tone: 'chip-brand', help: 'A verified charge kept for review (duplicate or superseded checkout); not applied.' },
  confirming: { label: 'Confirming', tone: 'chip-brand', help: 'A confirmation is in progress.' },
  stalled: { label: 'Stalled', tone: 'chip-down', help: 'A confirmation stopped; reconciliation finishes it.' },
  pending: { label: 'Pending', tone: '', help: 'Checkout created; no payment reported yet.' },
  abandoned: { label: 'No payment reported', tone: '', help: 'Pending for over 24 hours or expired. Not a provider failure; a late payment is still found by reconciliation.' },
  closed: { label: 'Replaced', tone: '', help: 'Replaced by a newer checkout.' },
  unknown: { label: 'Unknown', tone: 'chip-down', help: 'Not a recognised state.' },
};
export const REFUND_STATE: Record<string, string> = { refunded: 'Refunded', partially_refunded: 'Partly refunded', refund_pending: 'Refund pending' };

export function StatusChip({ map, value }: { map: Record<string, { label: string; tone: string; help?: string }>; value: string }) {
  const s = map[value] || { label: value, tone: '' };
  return <span className={`chip ${s.tone}`} title={s.help}>{s.label}</span>;
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total?: number; onPage: (p: number) => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
      <span className="num">{typeof total === 'number' ? `${total.toLocaleString()} result${total === 1 ? '' : 's'}` : ''}</span>
      {pages > 1 && (
        <span className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
          <span className="num">Page {page} of {pages}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </span>
      )}
    </div>
  );
}

/** A responsive data table: scrolls horizontally inside its own box on narrow screens. */
export function DataTable({ head, children, testId, empty }: { head: ReactNode; children: ReactNode; testId?: string; empty?: ReactNode }) {
  if (empty) return <>{empty}</>;
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface-1">
      <table className="table-orbit w-full text-sm" data-testid={testId}>
        <thead>{head}</thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** A titled card for one part of a portal page: kicker, title, optional action, then the content. */
export function AdminPanel({ kicker, title, action, children, testId, className = '' }: { kicker?: string; title: string; action?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={`rounded-[1.5rem] border border-line bg-surface-1 p-5 shadow-[0_1px_2px_rgba(15,16,18,0.04),0_12px_32px_-22px_rgba(15,16,18,0.22)] sm:p-6 ${className}`} data-testid={testId}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {kicker && <p className="lx-kicker">{kicker}</p>}
          <h2 className="lx-serif mt-1.5 text-lg leading-snug text-ink sm:text-xl">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One figure: an icon, the label, the value large, and a hint under it. */
export function Kpi({ icon: Icon, label, value, hint, tone = 'text-ink', testId }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone?: string; testId?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface-1 p-3.5 transition-shadow hover:shadow-[var(--fo-shadow-lift)] sm:p-5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><Icon className="h-4 w-4" /></span>
        <dt className="min-w-0 text-[11px] font-semibold uppercase leading-tight tracking-[0.1em] text-ink-subtle sm:text-xs sm:tracking-[0.12em]">{label}</dt>
      </div>
      <dd className={`lx-serif mt-3 whitespace-nowrap text-[clamp(1.05rem,5vw,1.5rem)] leading-none num sm:text-[2rem] ${tone}`} data-testid={testId}>{value}</dd>
      {hint && <dd className="mt-2 text-xs text-ink-muted">{hint}</dd>}
    </div>
  );
}

export function AlertList({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) {
    return (
      <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-surface-2 p-4" data-testid="alerts-clear">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--fo-up)_14%,transparent)] text-[var(--fo-up)]"><CircleCheck className="h-5 w-5" /></span>
        <div>
          <p className="font-semibold text-ink">Nothing needs attention right now.</p>
          <p className="text-sm text-ink-muted">No approvals, course reviews or payment issues are waiting.</p>
        </div>
      </div>
    );
  }
  return (
    <ul className="grid gap-2.5 md:grid-cols-2" data-testid="alerts">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link href={a.href} className="group flex h-full items-center gap-3 rounded-2xl border border-line bg-surface-1 px-4 py-3.5 transition-[border-color,box-shadow] hover:border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] hover:shadow-[var(--fo-shadow-lift)]">
            <span aria-hidden className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${a.severity === 'action' ? 'bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]' : 'bg-[color-mix(in_srgb,var(--fo-warn,#e8b84a)_16%,transparent)] text-[var(--fo-warn,#b7791f)]'}`}>
              {a.severity === 'action' ? <ArrowUpRight className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{a.title}</span>
              <span className="block text-xs text-ink-subtle">{a.severity === 'action' ? 'Needs your decision' : 'Worth a look'}</span>
            </span>
            <span className="shrink-0 text-xs font-semibold text-[var(--fo-brand-strong)]">Review</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--fo-brand-strong)] transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function OverviewMetrics({ m }: { m: AdminOverview['metrics'] }) {
  return (
    <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3" data-testid="platform-metrics">
      <Kpi icon={GraduationCap} label="Students" value={m.students.toLocaleString()} hint={`${m.activeLearners.toLocaleString()} learned in ${m.windowDays} days`} testId="am-students" />
      <Kpi icon={UserPlus} label="New sign-ups" value={m.newRegistrations.toLocaleString()} hint={`last ${m.windowDays} days`} testId="am-registrations" />
      <Kpi icon={Presentation} label="Instructors" value={m.instructors.toLocaleString()} hint={`${m.activeInstructors} active`} testId="am-instructors" />
      <Kpi icon={BookOpen} label="Published courses" value={m.coursesByStatus.published} hint={`${m.coursesByStatus.draft} draft · ${m.coursesByStatus.in_review} in review`} testId="am-courses" />
      <Kpi icon={ClipboardList} label="Enrollments" value={m.enrollments.toLocaleString()} hint={`${m.newEnrollments} new · ${m.completions} completed`} testId="am-enrollments" />
      <Kpi icon={UserX} label="Suspended" value={m.suspended} tone={m.suspended ? 'text-caution' : 'text-ink'} hint="accounts" testId="am-suspended" />
    </dl>
  );
}

export function FinanceMetrics({ f, days }: { f: NonNullable<AdminOverview['finance']>; days: number }) {
  const attention = f.states.stalled + f.held + f.openExceptions;
  return (
    <div className="space-y-3" data-testid="finance-metrics">
      <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
        <Kpi icon={Banknote} label="Gross payments" value={money(f.gross, f.currency)} hint={`${f.paidCount} paid · ${days} days`} testId="fm-gross" />
        <Kpi icon={RotateCcw} label="Refunds" value={money(f.refunds, f.currency)} hint={`${f.refundCount} processed`} testId="fm-refunds" />
        <Kpi icon={Wallet} label="Net" value={money(f.net, f.currency)} hint="gross minus refunds" tone="text-[var(--fo-up)]" testId="fm-net" />
        <Kpi icon={Clock} label="Pending" value={f.states.pending} hint="checkouts awaiting payment" testId="fm-pending" />
        <Kpi icon={AlertTriangle} label="Needs attention" value={attention} tone={attention ? 'text-caution' : 'text-ink'} hint={`${f.states.stalled} stalled · ${f.held} held · ${f.openExceptions} exceptions`} testId="fm-attention" />
        <Kpi icon={CircleSlash} label="No payment reported" value={f.states.abandoned} hint="checkouts over 24 h old" testId="fm-abandoned" />
      </dl>
      <p className="text-xs text-ink-subtle">Pending checkouts are never counted as revenue. Gross is verified payments by payment date; refunds are those Paystack processed in the period.</p>
    </div>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Sign-ups per day as bars, with the period's total, its busiest day and the date range under it. */
export function SignupTrend({ trend, total, days }: { trend: AdminOverview['trend']; total: number; days: number }) {
  const shown = trend.slice(-60);
  const peak = Math.max(1, ...shown.map((t) => t.registrations));
  const busiest = shown.reduce((best, t) => (t.registrations > (best?.registrations ?? -1) ? t : best), null as null | AdminOverview['trend'][number]);
  // Same text on the server and in the browser (no locale): "18 Nov 2026".
  const short = (day: string) => { const [y, mo, d] = day.split('-'); return `${Number(d)} ${MONTHS[Number(mo) - 1] || mo} ${y}`; };
  return (
    <div data-testid="signup-trend">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="lx-serif text-[2rem] leading-none text-ink num">{total.toLocaleString()}</p>
        <p className="text-sm text-ink-muted">new accounts in {days} days{busiest && busiest.registrations > 0 ? ` · busiest day ${busiest.registrations}` : ''}</p>
      </div>
      <div className="mt-5 flex h-28 items-end gap-[3px] border-b border-line" role="img" aria-label={`Sign-ups per day: ${total} in total`}>
        {shown.map((t) => (
          <div key={t.day} className="flex-1 rounded-t-[3px] bg-gradient-to-t from-[color-mix(in_srgb,var(--fo-brand)_55%,transparent)] to-[var(--fo-brand)] transition-opacity hover:opacity-80" style={{ height: `${Math.max(3, (t.registrations / peak) * 100)}%` }} title={`${t.day}: ${t.registrations}`} />
        ))}
      </div>
      {shown.length > 1 && (
        <div className="mt-1.5 flex justify-between text-2xs text-ink-subtle num"><span>{short(shown[0].day)}</span><span>{short(shown[shown.length - 1].day)}</span></div>
      )}
    </div>
  );
}

/** The period buttons of the overview (7 / 30 / 90 days, 1 year). */
const PERIOD_WINDOWS = [7, 30, 90, 365];

export function PeriodPicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="flex gap-1 rounded-2xl border border-line bg-surface-1 p-1 shadow-sm" role="group" aria-label="Period">
      {PERIOD_WINDOWS.map((d) => (
        <button key={d} type="button" aria-pressed={days === d} onClick={() => onChange(d)} className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors ${days === d ? 'bg-[var(--fo-brand)] text-[var(--fo-on-action)] shadow-sm' : 'text-ink-muted hover:bg-surface-2 hover:text-ink'}`}>{d === 365 ? '1 year' : `${d} days`}</button>
      ))}
    </div>
  );
}

const AUDIT_LABEL: Record<string, string> = {
  account_approved: 'Approved an account',
  account_rejected: 'Rejected an account',
  account_suspended: 'Suspended an account',
  account_reactivated: 'Reactivated an account',
  account_role_changed: 'Changed a role',
  course_reassigned: 'Reassigned a course',
  course_published: 'Published a course',
  course_archived: 'Archived a course',
  course_draft: 'Returned a course to draft',
  course_in_review: 'Submitted a course for review',
  assignment_graded: 'Graded a submission',
  assignment_regraded: 'Changed a grade',
  data_exported: 'Exported data',
  reconciliation_run: 'Ran payment reconciliation',
  inbox_reply_sent: 'Replied to a customer email',
  inbox_reply_failed: 'Reply to a customer email failed',
  inbox_note_added: 'Added an internal note',
  inbox_conversation_assigned: 'Assigned a conversation',
  inbox_conversation_pending: 'Marked a conversation pending',
  inbox_conversation_resolved: 'Resolved a conversation',
  inbox_conversation_reopened: 'Reopened a conversation',
  inbox_conversation_open: 'Reopened a conversation',
};
export const auditLabel = (action: string) => AUDIT_LABEL[action] || action.replace(/_/g, ' ');

export function AuditTable({ rows }: { rows: AuditView[] }) {
  return (
    <DataTable
      testId="audit-table"
      empty={rows.length ? undefined : <EmptyState title="No audit entries" text="Recorded administrative actions appear here." testId="audit-empty" />}
      head={<tr><th>When</th><th className="hidden sm:table-cell">Actor</th><th>Action</th><th className="hidden md:table-cell">Target</th><th className="hidden lg:table-cell">Reason</th></tr>}
    >
      {rows.map((a) => (
        <tr key={a.id}>
          <td className="whitespace-nowrap text-xs text-ink-subtle" title={formatDate(a.createdAt, true)}>{relativeTime(a.createdAt)}</td>
          <td className="hidden max-w-[12rem] sm:table-cell"><span className="block truncate">{a.actor ? a.actor.email || a.actor.userId || 'system' : 'system'}</span>{a.actor?.role && <span className="text-2xs capitalize text-ink-subtle">{a.actor.role}</span>}</td>
          <td><span className="text-ink">{auditLabel(a.action)}</span><span className="block text-2xs text-ink-subtle">{a.entityType}{a.outcome ? ` · ${a.outcome}` : ''}</span><span className="block truncate text-2xs text-ink-subtle sm:hidden">{a.actor ? a.actor.email || a.actor.userId || 'system' : 'system'}</span></td>
          <td className="hidden max-w-[14rem] truncate text-xs md:table-cell">{a.reference || a.entityId || '-'}</td>
          <td className="hidden max-w-[18rem] text-xs text-ink-muted lg:table-cell">{a.reason || '-'}</td>
        </tr>
      ))}
    </DataTable>
  );
}

/** A small filter bar: label + control pairs that wrap, full width on phones. */
export function FilterBar({ children, onSubmit }: { children: ReactNode; onSubmit?: () => void }) {
  return (
    <form className="mb-5 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
      {children}
    </form>
  );
}
export function Field({ label, children, grow = false }: { label: string; children: ReactNode; grow?: boolean }) {
  return (
    <label className={`block ${grow ? 'sm:min-w-[14rem] sm:flex-1' : ''}`}>
      <span className="label">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

/** Download a CSV through the authenticated export API (same filters as the screen). */
export function ExportButton({ href, label = 'Export CSV' }: { href: string; label?: string }) {
  return <a href={`/api/admin/portal/export?${href}`} className="btn btn-secondary btn-sm" data-testid="export-link">{label}</a>;
}
