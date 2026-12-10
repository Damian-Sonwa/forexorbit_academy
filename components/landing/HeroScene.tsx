/**
 * The landing hero's picture: a learner at his desk, thinking through a chart, with his notes and
 * books (public/images/landing/hero.webp, supplied by the product owner), and two of the app's own
 * cards: the lesson he is on and a passed quiz. App states, not anyone's results.
 *
 * The learner sits on the right of the photo, so the cards stay on the left (books, window) and
 * phones crop towards him.
 */

import { BookOpen, Check } from 'lucide-react';

export default function HeroScene() {
  return (
    // Phones: the photo spans the column and both cards sit inside its frame (no overhang);
    // from sm up the cards overlap its left edge as before.
    <div className="relative mx-auto w-full max-w-[40rem] pb-10 sm:pb-10 sm:pl-8 lg:max-w-none">
      <figure className="lx-enter relative overflow-hidden rounded-[1.75rem] shadow-[0_40px_80px_-40px_rgba(20,10,0,0.6)] ring-1 ring-[var(--fo-line)]" style={{ ['--d' as string]: '0.1s' }}>
        <img
          src="/images/landing/hero.webp"
          alt="A learner in headphones studying a price chart at his desk, with a notebook, pen and books beside his laptop"
          width={1400}
          height={788}
          {...{ fetchpriority: 'high' }}
          decoding="async"
          className="aspect-[4/3] h-auto w-full object-cover object-[72%_50%] sm:aspect-[16/11]"
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/30 via-transparent to-transparent" />
      </figure>

      {/* The lesson he is on: over the books, never over the learner. */}
      <div className="lx-enter lx-float absolute bottom-0 left-4 right-4 rounded-2xl sm:left-0 sm:right-auto sm:w-[15.5rem] border border-[var(--fo-line)] bg-[var(--fo-surface-1)] p-3.5 shadow-[var(--fo-shadow-lift)]" style={{ ['--d' as string]: '0.35s' }} aria-hidden>
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">Lesson 4 · 8 min</p>
            <p className="mt-0.5 text-sm font-semibold leading-snug text-[var(--fo-text)]">Support and resistance</p>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--fo-surface-3)]"><div className="h-full w-[44%] rounded-full bg-[var(--fo-brand)]" /></div>
      </div>

      {/* A passed quiz: over the window, top left. */}
      <div className="lx-enter lx-float-b absolute left-3 top-3 flex sm:left-0 sm:top-8 items-center gap-2.5 rounded-full border border-[var(--fo-line)] bg-[var(--fo-surface-1)] py-2 pl-2 pr-4 shadow-[var(--fo-shadow-lift)]" style={{ ['--d' as string]: '0.5s' }} aria-hidden>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--fo-up)] text-white"><Check className="h-4 w-4" /></span>
        <span className="text-sm font-semibold text-[var(--fo-text)]">Quiz passed</span>
      </div>
    </div>
  );
}
