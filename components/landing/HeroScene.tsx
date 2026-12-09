/**
 * The landing hero's picture: a learner studying on her own, a price chart on screen in front of
 * her, and two of the app's own cards (her lesson, her quiz). It says what the academy is before
 * a word is read: someone learning to read charts, at their own pace.
 *
 * Photos: public/images/learn (CC0, docs/assets/landing-photo-credits.md). They are generic
 * models, so nothing here names them or puts words in their mouth; the cards show app states,
 * not anyone's results.
 */

import { BookOpen, Check } from 'lucide-react';

export default function HeroScene() {
  return (
    <div className="relative mx-auto w-full max-w-[38rem] pb-10 pl-6 sm:pb-14 sm:pl-10 lg:max-w-none">
      {/* The learner: the anchor of the picture, and the page's main image (loads first). */}
      <figure className="lx-enter relative overflow-hidden rounded-[1.75rem] shadow-[0_40px_80px_-40px_rgba(20,10,0,0.55)] ring-1 ring-[var(--fo-line)]" style={{ ['--d' as string]: '0.1s' }}>
        <img
          src="/images/learn/learner-notes.webp"
          alt="A learner at a round table taking notes beside her laptop"
          width={960}
          height={640}
          {...{ fetchpriority: 'high' }}
          decoding="async"
          className="aspect-[4/3] h-auto w-full object-cover object-[30%_50%]"
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
      </figure>

      {/* The chart she is learning to read, in front: the subject of the academy. */}
      <figure className="lx-enter lx-float absolute bottom-0 left-0 w-[46%] overflow-hidden rounded-2xl border-4 border-[var(--fo-bg)] shadow-[0_24px_48px_-20px_rgba(0,0,0,0.6)]" style={{ ['--d' as string]: '0.3s' }}>
        <img
          src="/images/learn/chart-screen.webp"
          alt="A price chart with candles and an order list on a laptop screen"
          width={800}
          height={533}
          decoding="async"
          className="aspect-[4/3] h-auto w-full object-cover object-left-top"
        />
      </figure>

      {/* Two of the app's own cards: what this learner sees. App states, not a person's results. */}
      {/* From sm up only: on a phone it would cover the learner's face. */}
      <div className="lx-enter lx-float-b absolute -right-1 top-6 hidden w-[15.5rem] sm:block rounded-2xl border border-[var(--fo-line)] bg-[var(--fo-surface-1)] p-3.5 shadow-[var(--fo-shadow-lift)] sm:-right-4" style={{ ['--d' as string]: '0.45s' }} aria-hidden>
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><BookOpen className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">Lesson 4 · 8 min</p>
            <p className="mt-0.5 text-sm font-semibold leading-snug text-[var(--fo-text)]">Support and resistance</p>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--fo-surface-3)]"><div className="h-full w-[44%] rounded-full bg-[var(--fo-brand)]" /></div>
      </div>

      <div className="lx-enter absolute bottom-16 right-2 flex items-center gap-2.5 rounded-full border border-[var(--fo-line)] bg-[var(--fo-surface-1)] py-2 pl-2 pr-4 shadow-[var(--fo-shadow-lift)] sm:bottom-20 sm:right-6" style={{ ['--d' as string]: '0.6s' }} aria-hidden>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--fo-up)] text-white"><Check className="h-4 w-4" /></span>
        <span className="text-sm font-semibold text-[var(--fo-text)]">Quiz passed</span>
      </div>
    </div>
  );
}
