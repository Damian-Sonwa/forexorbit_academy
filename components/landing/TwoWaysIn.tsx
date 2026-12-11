/**
 * "Learn forex, or teach it": the two people the academy serves, one card each.
 *   Students     self-paced lessons, quizzes, a virtual-funds desk and written reviews
 *   Instructors  the course builder (with an optional AI drafting assistant), quizzes, assignments
 *                and practical tasks with grading, reviews of students' practice trades, student
 *                progress and consultations. Instructor accounts are approved by the academy.
 * Each card previews what that person sees in the app (drawn, not a screenshot) and ends in one
 * action. Every feature named here exists in the app today.
 */

import Link from 'next/link';
import { ArrowRight, BookOpen, Check, ClipboardCheck, GraduationCap, PenLine, Presentation } from 'lucide-react';

const STUDENT = [
  'Start from zero: a short setup asks where you are and sets your level',
  'Short lessons in order, each ending in a quiz that checks the idea',
  'Practise on a desk with virtual funds, and keep a trade journal',
  'Written reviews of your practice trades from instructors',
];

const INSTRUCTOR = [
  'Build courses with lessons, quizzes and worked examples, with an optional AI drafting assistant',
  'Set assignments and practical trading tasks, and grade them',
  'Review your students’ practice trades and follow their progress',
  'Hold consultations when a student needs time with you',
];

function Bullets({ items, tone }: { items: string[]; tone: 'light' | 'dark' }) {
  return (
    <ul className="space-y-3">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-[0.9375rem] leading-relaxed">
          <span aria-hidden className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rotate-45 bg-[var(--fo-brand)]" />
          <span className={tone === 'light' ? 'text-[var(--fo-text-muted)]' : 'text-[#c9c2b8]'}>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export default function TwoWaysIn({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* ---------------------------------------------------------------- Students */}
      <article className="lx-card lx-reveal flex flex-col p-6 sm:p-8" aria-labelledby="for-students">
        {/* Top row: kicker on the left, a small compressed illustration (13–24 KB) on the right, so the
            title and description below always use the full width, phones included. */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 pt-1">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><GraduationCap className="h-5 w-5" aria-hidden /></span>
            <p className="lx-kicker">For students</p>
          </div>
          <img
            src="/images/landing/young-trader-240.webp"
            srcSet="/images/landing/young-trader-240.webp 240w, /images/landing/young-trader-360.webp 360w"
            sizes="(min-width: 640px) 144px, 96px"
            width={240}
            height={253}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="-mb-10 -mr-1 -mt-3 h-auto w-24 shrink-0 drop-shadow-[0_14px_24px_rgba(0,0,0,0.22)] sm:-mb-14 sm:-mr-2 sm:w-32"
          />
        </div>
        <h3 id="for-students" className="lx-serif mt-5 max-w-[calc(100%-5.5rem)] text-[1.75rem] leading-[1.15] sm:max-w-none">Learn at your own pace</h3>
        <p className="mt-2 text-[var(--fo-text-muted)]">From your first candlestick to a trade plan you can explain, one lesson at a time.</p>

        {/* What a student sees: the next lesson and a passed quiz. */}
        <div className="mt-6 rounded-2xl border border-[var(--fo-line)] bg-[var(--fo-surface-2)] p-4" aria-hidden>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><BookOpen className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-[var(--fo-text-subtle)]">Continue · Price Action Foundations</p>
              <p className="truncate text-sm font-semibold">Support and resistance</p>
            </div>
            {/* From sm up: on a phone the row needs the room for the lesson title. */}
            <span className="hidden shrink-0 rounded-full bg-[var(--fo-up)]/15 px-2.5 py-1 text-xs font-semibold text-[var(--fo-up)] sm:inline">

              <Check className="mr-1 inline h-3.5 w-3.5" />Quiz passed
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--fo-surface-3)]"><div className="h-full w-[44%] rounded-full bg-[var(--fo-brand)]" /></div>
        </div>

        <div className="mt-6"><Bullets items={STUDENT} tone="light" /></div>
        <div className="mt-auto pt-8">
          <Link href={signedIn ? '/dashboard' : '/signup'} className="lx-btn lx-btn-primary">
            {signedIn ? 'Open your dashboard' : 'Start learning free'} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </article>

      {/* ---------------------------------------------------------------- Instructors */}
      <article className="lx-panel lx-reveal flex flex-col p-6 sm:p-8" aria-labelledby="for-instructors">
        {/* Same top row as the students card: kicker left, a small compressed cut-out (15–26 KB) right. */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 pt-1">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.06] text-[#ffb27a]"><Presentation className="h-5 w-5" aria-hidden /></span>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffb27a]">For instructors</p>
          </div>
          <img
            src="/images/landing/instructor-240.webp"
            srcSet="/images/landing/instructor-240.webp 240w, /images/landing/instructor-360.webp 360w"
            sizes="(min-width: 640px) 144px, 96px"
            width={240}
            height={252}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="-mb-10 -mr-1 -mt-3 h-auto w-24 shrink-0 drop-shadow-[0_14px_24px_rgba(0,0,0,0.35)] sm:-mb-14 sm:-mr-2 sm:w-32"
          />
        </div>
        <h3 id="for-instructors" className="lx-serif mt-5 max-w-[calc(100%-5.5rem)] text-[1.75rem] leading-[1.15] text-[#f3efe9] sm:max-w-none">Teach what you know</h3>
        <p className="mt-2 text-[#c9c2b8]">For forex teachers and experienced traders: build your courses, set the work and review your students’ trades in one place.</p>

        {/* What an instructor sees: the builder and the grading queue. */}
        <div className="mt-6 grid grid-cols-2 gap-3" aria-hidden>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
            <PenLine className="h-4 w-4 text-[#ffb27a]" />
            <p className="mt-2 text-xs text-[#9d968c]">Course builder</p>
            <p className="text-sm font-semibold text-[#f3efe9]">Lesson 5 · draft</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
            <ClipboardCheck className="h-4 w-4 text-[#7fe0b6]" />
            <p className="mt-2 text-xs text-[#9d968c]">To grade</p>
            <p className="text-sm font-semibold text-[#f3efe9]">Tasks and trade reviews</p>
          </div>
        </div>

        <div className="mt-6"><Bullets items={INSTRUCTOR} tone="dark" /></div>
        <div className="mt-auto pt-8">
          <Link href="/signup?role=instructor" className="lx-btn lx-btn-primary">
            Apply to teach <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <p className="mt-3 text-xs text-[#9d968c]">Instructor accounts open once the academy approves them.</p>
        </div>
      </article>
    </div>
  );
}
