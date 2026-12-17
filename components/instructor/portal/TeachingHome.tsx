/**
 * The instructor's home, in the landing page's design language (styles/landing.css, .lx-dash):
 *   TeachingHero  greeting, teaching status, and three teaching figures and a "Needs you now" card with the real
 *                 grading queue (pending, late, oldest waiting) from GET /api/instructor/overview
 *   TeachingDesk  the four promises the landing page makes to instructors (build a course, grade
 *                 work, set practical tasks, follow students), each a way in with a real figure
 * Figures come from lib/instructor-portal.js only; nothing is invented, and while the overview
 * loads the panel says so instead of showing zeros.
 */

import Link from 'next/link';
import HeroContours from '@/components/landing/HeroContours';
import { ArrowRight, CircleCheck, ClipboardCheck, Hourglass, PenLine, Target, Users } from 'lucide-react';
import type { InstructorOverview } from '@/lib/instructor-portal';
import { relativeTime } from '@/components/student/dashboard/format';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function TeachingHero({ name, overview, loading }: { name: string | null; overview: InstructorOverview | null; loading: boolean }) {
  const m = overview?.metrics;
  const first = name ? name.trim().split(/\s+/)[0] : null;
  const status = m
    ? [plural(m.courses, 'course'), plural(m.students, 'student'), `${m.activeLearners7d} active this week`].join(' · ')
    : loading ? 'Loading your teaching figures…' : 'Your courses, students and grading, in one place.';
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${Math.round(v)}%`);
  const figures = [
    { label: 'Average progress', value: m ? pct(m.averageProgress) : null },
    { label: 'Completion rate', value: m ? pct(m.completionRate) : null },
    { label: 'Quiz pass rate', value: m ? pct(m.quizPassRate) : null },
  ];
  const queue: Array<[string, number, string]> = m
    ? [['Waiting', m.pendingSubmissions, 'text-ink'], ['Late', m.latePending, m.latePending ? 'text-[var(--fo-down)]' : 'text-ink'], ['Graded so far', m.gradedSubmissions, 'text-ink']]
    : [];
  return (
    // The same stage as the landing and student heroes: light in light mode, charcoal in dark mode.
    <section className="lx-stage relative overflow-hidden" aria-labelledby="teaching-title" data-testid="teaching-hero">
      <HeroContours />
      <div aria-hidden className="lx-grid lx-grid-quiet pointer-events-none absolute inset-0" />
      <div className="relative grid grid-cols-1 gap-7 p-5 sm:gap-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-10 lg:p-10">
        <div className="min-w-0">
          <p className="lx-kicker">Instructor workspace</p>
          <h1 id="teaching-title" className="lx-serif mt-3 text-[1.875rem] leading-[1.1] text-ink sm:mt-4 sm:text-[2.5rem] lg:text-[2.75rem]">
            Good to see you{first ? `, ${first}` : ''}
          </h1>
          <p className="mt-3 max-w-md text-[0.9375rem] leading-relaxed text-ink-muted sm:mt-4 sm:text-lg" data-testid="teaching-status">{status}</p>

          {/* Three teaching figures under a hairline (never shown as zeros while loading). */}
          <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 sm:mt-7" data-testid="teaching-figures">
            {figures.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-[11px] font-semibold uppercase leading-tight tracking-[0.12em] text-ink-subtle">{f.label}</dt>
                <dd className="lx-serif mt-1.5 text-2xl leading-none text-ink num sm:text-[1.75rem]">
                  {f.value ?? <span aria-label="loading" className="inline-block h-6 w-12 animate-pulse rounded-md bg-surface-3 align-middle" />}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
            <Link href="/builder/new" className="lx-btn lx-btn-primary !min-h-[2.75rem]">
              <PenLine className="h-4 w-4" aria-hidden /> New course
            </Link>
            <Link href="/instructor/overview" className="lx-btn lx-btn-ghost !min-h-[2.75rem]">Teaching overview</Link>
          </div>
        </div>

        {/* Needs you now: the grading queue, as a structured card. */}
        <div className="flex flex-col rounded-[1.5rem] border border-line bg-surface-1 p-5 shadow-[var(--fo-shadow-lift)] sm:p-7" data-testid="needs-you-now">
          <div className="flex items-center justify-between gap-3">
            <p className="inline-flex min-w-0 items-center gap-2.5">
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><ClipboardCheck className="h-[18px] w-[18px]" /></span>
              <span className="lx-kicker whitespace-nowrap">Needs you now</span>
            </p>
            {m && (m.latePending > 0 ? (
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--fo-down)_45%,transparent)] bg-[color-mix(in_srgb,var(--fo-down)_10%,transparent)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-down)]">{m.latePending} late</span>
            ) : m.pendingSubmissions > 0 ? (
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] bg-[var(--fo-brand-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-brand-strong)]">To grade</span>
            ) : (
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--fo-up)_45%,transparent)] bg-[color-mix(in_srgb,var(--fo-up)_10%,transparent)] px-2.5 py-1 text-xs font-semibold text-[var(--fo-up)]">Up to date</span>
            ))}
          </div>
          {!m ? (
            <p className="mt-5 text-sm text-ink-muted">{loading ? 'Reading your grading queue…' : 'The grading queue could not be loaded. Open Grading to see it.'}</p>
          ) : m.pendingSubmissions > 0 ? (
            <>
              <div className="mt-5 flex items-baseline gap-3">
                <p className="lx-serif text-5xl leading-none text-ink num">{m.pendingSubmissions}</p>
                <p className="text-sm text-ink-muted">{m.pendingSubmissions === 1 ? 'submission waits' : 'submissions wait'} for your grade</p>
              </div>
              <dl className="mt-5 divide-y divide-line rounded-xl border border-line text-sm">
                {queue.map(([k, v, tone]) => (
                  <div key={k} className="flex items-center justify-between px-3.5 py-2.5">
                    <dt className="text-ink-muted">{k}</dt>
                    <dd className={`num font-semibold ${tone}`}>{v}</dd>
                  </div>
                ))}
              </dl>
              {m.oldestPendingAt && (
                <p className="mt-3 inline-flex items-center gap-2 text-xs text-ink-subtle">
                  <Hourglass className="h-3.5 w-3.5" aria-hidden /> Oldest waiting since {relativeTime(m.oldestPendingAt)}
                </p>
              )}
            </>
          ) : (
            <div className="mt-5 flex items-start gap-3.5">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--fo-up)_14%,transparent)] text-[var(--fo-up)]"><CircleCheck className="h-5 w-5" /></span>
              <div>
                <p className="lx-serif text-2xl leading-tight text-ink">All caught up</p>
                <p className="mt-1.5 text-sm text-ink-muted">No submissions are waiting for a grade. A good moment to write the next lesson.</p>
                <p className="mt-2 text-xs text-ink-subtle num">{plural(m.gradedSubmissions, 'submission')} graded so far</p>
              </div>
            </div>
          )}
          <div className="mt-auto flex flex-col gap-2.5 pt-6 sm:flex-row sm:flex-wrap sm:gap-3">
            <Link href="/instructor/grading" className="lx-btn lx-btn-primary !min-h-[2.75rem]">
              Open grading <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/instructor/practical-tasks" className="lx-btn lx-btn-ghost !min-h-[2.75rem]">Practical tasks</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function TeachingDesk({ overview }: { overview: InstructorOverview | null }) {
  const m = overview?.metrics;
  const items = [
    {
      href: '/builder/new',
      icon: PenLine,
      title: 'Build a course',
      text: 'Lessons, quizzes and worked examples, with an optional AI drafting assistant.',
      figure: m ? `${plural(m.courses, 'course')}${m.coursesByStatus.draft ? ` · ${m.coursesByStatus.draft} in draft` : ''}` : null,
    },
    {
      href: '/instructor/grading',
      icon: ClipboardCheck,
      title: 'Grade work',
      text: 'Assignments in one queue; the next ungraded one opens after each save.',
      figure: m ? `${m.pendingSubmissions} waiting · ${m.gradedSubmissions} graded` : null,
    },
    {
      href: '/instructor/practical-tasks',
      icon: Target,
      title: 'Set practical tasks',
      text: 'Trading tasks on the practice desk, with your written review of each attempt.',
      figure: null,
    },
    {
      href: '/instructor/students',
      icon: Users,
      title: 'Follow your students',
      text: 'Progress, quiz results and submissions for everyone in your courses.',
      figure: m ? `${plural(m.students, 'student')}${m.averageProgress !== null ? ` · ${m.averageProgress}% average progress` : ''}` : null,
    },
  ];
  return (
    <section aria-labelledby="teaching-desk-title">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="lx-kicker">Teaching desk</p>
          <h2 id="teaching-desk-title" className="lx-serif mt-2 text-xl leading-snug sm:text-2xl">Teach what you know</h2>
        </div>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {items.map(({ href, icon: Icon, title, text, figure }) => (
          <li key={href}>
            <Link href={href} className="lx-card group flex h-full flex-col p-5 transition-[transform,box-shadow,border-color] duration-300 hover:border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] hover:shadow-[var(--fo-shadow-lift)] motion-safe:hover:-translate-y-0.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="lx-serif mt-4 text-lg leading-snug text-ink">{title}</span>
              <span className="mt-1.5 text-sm leading-relaxed text-ink-muted">{text}</span>
              <span className="mt-auto flex items-center justify-between gap-3 pt-5 text-sm">
                <span className="num text-ink-subtle">{figure ?? ''}</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--fo-brand-strong)] transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
