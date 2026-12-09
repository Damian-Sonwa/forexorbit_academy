/**
 * A drawn preview of the practice desk and an instructor's written review (decorative example,
 * marked as such). The real desk uses virtual funds on a simulated market and never places an
 * order with a broker.
 */

import { Check, MessageSquareText } from 'lucide-react';

export default function DeskPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[34rem]">
      <div className="lx-panel p-5 pb-12 sm:p-6 sm:pb-14">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold">Order ticket</p>
          <span className="rounded-full bg-[#3cc48f]/15 px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[#7fe0b6]">
            Simulated · virtual funds
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-white/[0.04] p-1.5 text-center text-sm font-semibold" aria-hidden>
          <span className="rounded-xl bg-[#3cc48f] py-2.5 text-[#05140d]">Buy</span>
          <span className="rounded-xl py-2.5 lx-panel-muted">Sell</span>
        </div>
        <dl className="lx-num mt-5 divide-y divide-white/[0.06] text-sm">
          {[
            ['Instrument', 'EUR/USD'],
            ['Size', '0.20 lots'],
            ['Stop loss', '25 pips · −$50'],
            ['Take profit', '50 pips · +$100'],
            ['Risk', '1.0% of $5,000'],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between py-2.5">
              <dt className="lx-panel-muted">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 flex items-center gap-2 text-xs lx-panel-muted">
          <Check className="h-3.5 w-3.5 text-[#7fe0b6]" aria-hidden /> Plan written in the journal before the order
        </p>
      </div>

      <div className="lx-float-b lx-card relative -mt-8 ml-auto w-[88%] p-5 sm:-mt-10 sm:w-[82%]">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fo-brand-strong)]">
          <MessageSquareText className="h-4 w-4" aria-hidden /> Instructor review · example
        </p>
        <p className="mt-3 text-[1.0625rem] font-medium leading-snug">
          &ldquo;Good stop, below the level that proved you wrong. Next time, wait for the candle to close before entering.&rdquo;
        </p>
      </div>
    </div>
  );
}
