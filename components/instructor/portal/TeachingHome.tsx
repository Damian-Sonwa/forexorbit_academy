/**
 * The instructor's home, in the landing page's design language (styles/landing.css, .lx-dash):
 *   TeachingHero  greeting, teaching status, and a "Needs you now" instrument panel with the real
 *                 grading queue (pending, late, oldest waiting) from GET /api/instructor/overview
 *   TeachingDesk  the four promises the landing page makes to instructors (build a course, grade
 *                 work, set practical tasks, follow students), each a way in with a real figure
 * Figures come from lib/instructor-portal.js only; nothing is invented, and while the overview
 * loads the panel says so instead of showing zeros.
 */

import Link from 'next/link';
import HeroContours from '@/components/landing/HeroContours';
import { ArrowRight, ClipboardCheck, Hourglass, PenLine, Target, Users } from 'lucide-react';
import type { InstructorOverview } from '@/lib/instructor-portal';
import { relativeTime } from '@/components/student/dashboard/format';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function TeachingHero({ name, overview, loading }: { name: string | null; overview: InstructorOverview | null; loading: boolean }) {
  const m = overview?.metrics;
  const first = name ? name.trim().split(/\s+/)[0] : null;
  const status = m
    ? [plural(m.courses, 'course'), plural(m.students, 'student'), `${m.activeLearners7d} active this week`].join(' · ')
    : loading ? 'Loading your teaching figures…' : 'Your courses, students and grading, in one place.';
  return (
    <section className="lx-hero-bg relative overflow-hidden rounded-[1.75rem] border border-line bg-surface-1" aria-labelledby="teaching-title" data-testid="teaching-hero">
      <HeroContours />
      <div aria-hidden className="lx-grid pointer-events-none absolute inset-0" />
      <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10 lg:p-10">
        <div className="flex flex-col justify-between gap-7">
          <div>
            <p className="lx-kicker">Instructor workspace</p>
            <h1 id="teaching-title" className="lx-serif mt-4 text-[2rem] leading-[1.12] text-ink sm:text-[2.75rem]">
              Good to see you{first ? `, ${first}` : ''}
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-ink-muted sm:text-lg" data-testid="teaching-status">{status}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/builder/new" className="lx-btn lx-btn-primary lx-btn-sm">
              <PenLine className="h-4 w-4" aria-hidden /> New course
            </Link>
            <Link href="/instructor/overview" className="lx-btn lx-btn-ghost lx-btn-sm">Teaching overview</Link>
          </div>
        </div>

        {/* Needs you now: the grading queue. */}
        <div className="lx-panel flex flex-col p-6 sm:p-7" data-testid="needs-you-now">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb27a]">Needs you now</p>
          {!m ? (
            <p className="mt-4 text-sm text-ink-muted">{loading ? 'Reading your grading queue…' : 'The grading queue could not be loaded. Open Grading to see it.'}</p>
          ) : m.pendingSubmissions > 0 ? (
            <>
              <p className="lx-serif mt-3 text-5xl leading-none text-ink num">{m.pendingSubmissions}</p>
              <p className="mt-2 text-sm text-ink-muted">
                {m.pendingSubmissions === 1 ? 'submission waits' : 'submissions wait'} for your grade
                {m.latePending ? ` · ${m.latePending} late` : ''}
              </p>
              {m.oldestPendingAt && (
                <p className="mt-3 inline-flex items-center gap-2 text-xs text-ink-subtle">
                  <Hourglass className="h-3.5 w-3.5" aria-hidden /> Oldest waiting since {relativeTime(m.oldestPendingAt)}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="lx-serif mt-3 text-3xl leading-tight text-ink">All caught up</p>
              <p className="mt-2 text-sm text-ink-muted">No submissions are waiting for a grade. A good moment to write the next lesson.</p>
            </>
          )}
          <div className="mt-auto flex flex-wrap gap-3 pt-6">
            <Link href="/instructor/grading" className="lx-btn lx-btn-primary lx-btn-sm">
              Open grading <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/instructor/practical-tasks" className="lx-btn lx-btn-sm border border-[var(--fo-line-strong)] text-ink hover:bg-white/5">Practical tasks</Link>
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
