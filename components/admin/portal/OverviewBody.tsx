/**
 * The admin overview's content (pages/admin/overview.tsx): what needs attention first, then the
 * platform figures, payments for the Super Admin, new sign-ups and recent administrative actions.
 * Presentational: the overview from GET /api/admin/portal/overview in, markup out.
 */

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { AdminPanel, AlertList, AuditTable, FinanceMetrics, OverviewMetrics, SignupTrend, StatusChip, ACCOUNT_STATUS } from '@/components/admin/portal/Views';
import { relativeTime } from '@/components/student/dashboard/format';
import type { AdminOverview } from '@/lib/admin-portal';

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase() || '?';

const SHORTCUTS: Array<[string, string, string]> = [
  ['/admin/courses?status=in_review', 'Courses in review', 'Approve or return submitted courses'],
  ['/admin/users?role=instructor', 'Instructors', 'Accounts, courses and status'],
  ['/admin/enrollments', 'Enrollments', 'Who is enrolled in what'],
  ['/admin/reports', 'Reports', 'Exports for the period'],
];

export default function OverviewBody({ data }: { data: AdminOverview }) {
  const m = data.metrics;
  const attention = data.alerts.length;
  return (
    <div className="space-y-6">
      <AdminPanel
        kicker="Start here"
        title="Needs attention"
        testId="overview-attention"
        action={
          attention ? (
            <span className="rounded-full border border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] bg-[var(--fo-brand-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-brand-strong)] num">{attention} {attention === 1 ? 'item' : 'items'}</span>
          ) : (
            <span className="rounded-full border border-[color-mix(in_srgb,var(--fo-up)_45%,transparent)] bg-[color-mix(in_srgb,var(--fo-up)_10%,transparent)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-up)]">All clear</span>
          )
        }
      >
        <AlertList alerts={data.alerts} />
      </AdminPanel>

      <AdminPanel kicker={`Last ${m.windowDays} days`} title="Platform" testId="overview-platform">
        <OverviewMetrics m={m} />
      </AdminPanel>

      {data.finance && (
        <AdminPanel kicker="Super Admin" title="Payments" testId="overview-payments" action={<Link href="/admin/payments" className="lx-btn lx-btn-ghost lx-btn-sm">All payments <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}>
          <FinanceMetrics f={data.finance} days={m.windowDays} />
        </AdminPanel>
      )}

      <AdminPanel kicker={`Last ${m.windowDays} days`} title="New sign-ups" testId="overview-signups">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
          <SignupTrend trend={data.trend} total={m.newRegistrations} days={m.windowDays} />
          {data.recentRegistrations.length > 0 && (
            <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Latest sign-ups">
              {data.recentRegistrations.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-3 text-xs font-semibold text-ink-muted">{initials(u.name)}</span>
                  <span className="min-w-0 flex-1">
                    <Link href={`/admin/users/${u.id}`} className="block truncate font-medium text-ink hover:underline">{u.name}</Link>
                    <span className="block text-xs text-ink-subtle"><span className="capitalize">{u.role}</span> · {relativeTime(u.createdAt)}</span>
                  </span>
                  <StatusChip map={ACCOUNT_STATUS} value={u.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </AdminPanel>

      {data.recentActions ? (
          <AdminPanel kicker="Audit log" title="Recent administrative actions" testId="overview-audit" action={<Link href="/admin/audit" className="lx-btn lx-btn-ghost lx-btn-sm">Audit log <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}>
            <AuditTable rows={data.recentActions} />
          </AdminPanel>
        ) : (
          <AdminPanel kicker="Ways in" title="Shortcuts" testId="overview-shortcuts">
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {SHORTCUTS.map(([href, label, text]) => (
                <li key={href}>
                  <Link href={href} className="group flex h-full flex-col rounded-2xl border border-line bg-surface-1 p-4 transition-[border-color,box-shadow] hover:border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] hover:shadow-[var(--fo-shadow-lift)]">
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">{label}<ArrowRight className="h-4 w-4 shrink-0 text-[var(--fo-brand-strong)] transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden /></span>
                    <span className="mt-1 text-xs text-ink-muted">{text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </AdminPanel>
        )}
    </div>
  );
}
