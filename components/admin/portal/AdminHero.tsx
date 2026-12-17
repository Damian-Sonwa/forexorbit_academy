/**
 * The admin home's hero, in the same design as the student and instructor heroes (styles/landing.css,
 * .lx-stage: light in light mode, charcoal in dark mode):
 *   left   greeting, platform status, three figures for the last 30 days, and the main ways in
 *   right  "Needs attention": the real alerts from GET /api/admin/portal/overview (approvals,
 *          courses in review or without an instructor, and for the Super Admin payment exceptions)
 * Figures come from lib/admin-portal.js only; while they load the hero says so instead of showing
 * zeros. The API enforces the role on the server; the Super Admin shortcuts are only links.
 */

import Link from 'next/link';
import { AlertTriangle, ArrowRight, CircleCheck, Inbox, LayoutDashboard, ShieldCheck, Users } from 'lucide-react';
import HeroContours from '@/components/landing/HeroContours';
import { usePortalResource } from '@/hooks/usePortalResource';
import type { AdminOverview } from '@/lib/admin-portal';

const DAYS = 30;
const n = (v: number) => v.toLocaleString();
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

const SUPER_SHORTCUTS: Array<[string, string]> = [
  ['/admin/purchases', 'Course purchases'],
  ['/consultations/expert', 'Publish hours'],
  ['/consultations/admin', 'Approve experts'],
];

/** Loads the overview (last 30 days) and renders the hero. */
export default function AdminHero({ name, role }: { name: string | null; role: string }) {
  const { data, loading, error } = usePortalResource<AdminOverview>(`/admin/portal/overview?days=${DAYS}`);
  return <AdminHeroView name={name} role={role} data={data} loading={loading} error={error} />;
}

/** The hero itself: props in, markup out. */
export function AdminHeroView({ name, role, data, loading, error }: { name: string | null; role: string; data: AdminOverview | null; loading: boolean; error: string | null }) {
  const m = data?.metrics;
  const first = name ? name.trim().split(/\s+/)[0] : null;
  const superAdmin = role === 'superadmin';
  const status = m
    ? [plural(m.students, 'student'), plural(m.instructors, 'instructor'), `${n(m.coursesByStatus.published)} published ${m.coursesByStatus.published === 1 ? 'course' : 'courses'}`].join(' · ')
    : loading ? 'Loading the platform figures…' : 'Users, courses and payments, in one place.';
  const figures = [
    { label: 'New sign-ups', value: m ? n(m.newRegistrations) : null },
    { label: 'New enrollments', value: m ? n(m.newEnrollments) : null },
    { label: 'Active learners', value: m ? n(m.activeLearners) : null },
  ];
  const alerts = data?.alerts ?? [];
  const shown = alerts.slice(0, 4);

  return (
    <section className="lx-stage relative mb-8 overflow-hidden" aria-labelledby="admin-hero-title" data-testid="admin-hero">
      <HeroContours />
      <div aria-hidden className="lx-grid lx-grid-quiet pointer-events-none absolute inset-0" />
      <div className="relative grid grid-cols-1 gap-7 p-5 sm:gap-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-10 lg:p-10">
        <div className="min-w-0">
          <p className="lx-kicker">{superAdmin ? 'Super Admin' : 'Admin'} · Platform operations</p>
          <h1 id="admin-hero-title" className="lx-serif mt-3 text-[1.875rem] leading-[1.1] text-ink sm:mt-4 sm:text-[2.5rem] lg:text-[2.75rem]">
            Good to see you{first ? `, ${first}` : ''}
          </h1>
          <p className="mt-3 max-w-md text-[0.9375rem] leading-relaxed text-ink-muted sm:mt-4 sm:text-lg" data-testid="admin-status">{status}</p>

          {/* Three figures for the last 30 days, under a hairline (never zeros while loading). */}
          <div className="mt-6 border-t border-line pt-5 sm:mt-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">Last {DAYS} days</p>
            <dl className="mt-3 grid grid-cols-3 gap-3" data-testid="admin-figures">
              {figures.map((f) => (
                <div key={f.label} className="min-w-0">
                  <dt className="text-xs leading-tight text-ink-muted">{f.label}</dt>
                  <dd className="lx-serif mt-1.5 text-2xl leading-none text-ink num sm:text-[1.75rem]">
                    {f.value ?? <span aria-label="loading" className="inline-block h-6 w-12 animate-pulse rounded-md bg-surface-3 align-middle" />}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
            <Link href="/admin/overview" className="lx-btn lx-btn-primary col-span-2 !min-h-[2.75rem]">
              <LayoutDashboard className="h-4 w-4" aria-hidden /> Platform overview
            </Link>
            <Link href="/admin/users" className="lx-btn lx-btn-ghost !min-h-[2.75rem]">
              <Users className="h-4 w-4" aria-hidden /> Users
            </Link>
            <Link href="/admin/inbox" className="lx-btn lx-btn-ghost !min-h-[2.75rem]">
              <Inbox className="h-4 w-4" aria-hidden /> Inbox
            </Link>
          </div>
          {superAdmin && (
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="super-shortcuts">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-ink-subtle"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Super Admin</span>
              {SUPER_SHORTCUTS.map(([href, label]) => (
                <Link key={href} href={href} className="font-semibold text-ink-muted underline-offset-4 hover:text-ink hover:underline">{label}</Link>
              ))}
            </p>
          )}
        </div>

        {/* Needs attention: the overview's own alerts, as a structured card. */}
        <div className="flex flex-col rounded-[1.5rem] border border-line bg-surface-1 p-5 shadow-[var(--fo-shadow-lift)] sm:p-7" data-testid="admin-attention">
          <div className="flex items-center justify-between gap-3">
            <p className="inline-flex min-w-0 items-center gap-2.5">
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><AlertTriangle className="h-[18px] w-[18px]" /></span>
              <span className="lx-kicker whitespace-nowrap">Needs attention</span>
            </p>
            {data && (alerts.length ? (
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] bg-[var(--fo-brand-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-brand-strong)] num">{alerts.length} {alerts.length === 1 ? 'item' : 'items'}</span>
            ) : (
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--fo-up)_45%,transparent)] bg-[color-mix(in_srgb,var(--fo-up)_10%,transparent)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-up)]">All clear</span>
            ))}
          </div>
          {!data ? (
            <p className="mt-5 text-sm text-ink-muted">{loading ? 'Checking what needs attention…' : error ? 'The alerts could not be loaded. Open the platform overview to see them.' : ''}</p>
          ) : alerts.length ? (
            <>
              <ul className="mt-5 divide-y divide-line rounded-xl border border-line" data-testid="admin-alerts">
                {shown.map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className="group flex items-center gap-3 px-3.5 py-3 text-sm transition-colors hover:bg-surface-2">
                      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${a.severity === 'action' ? 'bg-[var(--fo-brand)]' : 'bg-[var(--fo-warn,#e8b84a)]'}`} />
                      <span className="min-w-0 flex-1 font-medium text-ink">{a.title}</span>
                      <span className="shrink-0 text-xs font-semibold text-[var(--fo-brand-strong)]">Review</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--fo-brand-strong)] transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              {alerts.length > shown.length && <p className="mt-3 text-xs text-ink-subtle">{alerts.length - shown.length} more on the platform overview.</p>}
            </>
          ) : (
            <div className="mt-5 flex items-start gap-3.5">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--fo-up)_14%,transparent)] text-[var(--fo-up)]"><CircleCheck className="h-5 w-5" /></span>
              <div>
                <p className="lx-serif text-2xl leading-tight text-ink">Nothing needs attention</p>
                <p className="mt-1.5 text-sm text-ink-muted">No approvals, course reviews{superAdmin ? ' or payment exceptions' : ''} are waiting.</p>
              </div>
            </div>
          )}
          <div className="mt-auto flex flex-col gap-2.5 pt-6 sm:flex-row sm:flex-wrap sm:gap-3">
            <Link href="/admin/overview" className="lx-btn lx-btn-primary !min-h-[2.75rem]">
              Open overview <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/admin/courses?status=in_review" className="lx-btn lx-btn-ghost !min-h-[2.75rem]">Courses in review</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
