/**
 * A drawn phone showing the study loop on a small screen: the next lesson, the practice desk and
 * the level room (decorative illustration; titles are examples).
 */

import { BookOpen, LineChart, MessagesSquare } from 'lucide-react';

export default function DeviceMock() {
  return (
    <div className="relative mx-auto flex justify-center px-6 pb-0 pt-2" aria-hidden>
      <div aria-hidden className="pointer-events-none absolute bottom-0 left-1/2 h-40 w-[80%] -translate-x-1/2 rounded-[50%] bg-[var(--fo-brand)] opacity-20 blur-3xl" />
      <div className="relative w-[17.5rem] translate-y-6 rounded-[2.6rem] border border-white/10 bg-[#050608] p-2.5 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.7)]">
        <div className="relative overflow-hidden rounded-[2.1rem] bg-gradient-to-b from-[#14171e] to-[#0b0d11] px-4 pb-16 pt-3 text-[#f3efe9]">
          <div className="mx-auto mb-4 h-5 w-24 rounded-full bg-black" />
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-[#9d968c]">Continue learning</p>
          <div className="mt-2 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#ff7012]/15 text-[#ffb27a]"><BookOpen className="h-4 w-4" /></span>
              <div className="min-w-0">
                <p className="text-[0.8125rem] font-semibold leading-snug">Support and resistance: where price reacts</p>
                <p className="mt-0.5 text-[0.6875rem] text-[#9d968c]">Lesson 4 of 9 · 8 min</p>
              </div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-[44%] rounded-full bg-[#ff7012]" /></div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3">
              <LineChart className="h-4 w-4 text-[#7fe0b6]" />
              <p className="mt-2 text-[0.6875rem] text-[#9d968c]">Practice desk</p>
              <p className="text-[0.8125rem] font-semibold">Plan a trade</p>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3">
              <MessagesSquare className="h-4 w-4 text-[#ffb27a]" />
              <p className="mt-2 text-[0.6875rem] text-[#9d968c]">Beginner room</p>
              <p className="text-[0.8125rem] font-semibold">Ask a question</p>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3">
            <p className="text-[0.6875rem] text-[#9d968c]">Quiz · lesson 3</p>
            <p className="mt-1 text-[0.8125rem] font-semibold">Where does the stop go?</p>
            <div className="mt-2 space-y-1.5 text-[0.6875rem]">
              <p className="rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[#9d968c]">At a round number</p>
              <p className="rounded-lg border border-[#3cc48f]/50 bg-[#3cc48f]/10 px-2.5 py-1.5 text-[#c9f2e0]">Where the idea is proven wrong</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
