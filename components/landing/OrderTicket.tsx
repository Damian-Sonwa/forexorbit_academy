/**
 * The closing call to action, as an order ticket: BUY one first lesson, size one account,
 * cost 0.00, risk none. "Place order" is simply the sign-up link. A small joke in the trader's
 * own form, true in every field.
 */

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export default function OrderTicket({ href, signedIn }: { href: string; signedIn: boolean }) {
  const rows: Array<[string, string, string?]> = [
    ['Instrument', 'YOUR FIRST LESSON'],
    ['Side', 'BUY', 'text-[#7fe0b6]'],
    ['Size', '1 account'],
    ['Cost', '0.00'],
    ['Risk', 'none'],
    ['Stop-loss', 'not needed'],
  ];
  return (
    <div className="lx-panel mx-auto w-full max-w-[30rem] p-5 sm:p-6">
      <div className="lx-mono flex items-center justify-between text-[0.75rem] uppercase tracking-[0.12em]">
        <span className="text-[#f3efe9]">New order</span>
        <span className="lx-panel-muted">Ticket · learn</span>
      </div>
      <div className="lx-mono mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-white/[0.04] p-1.5 text-center text-sm font-semibold" aria-hidden>
        <span className="rounded-md bg-[#3cc48f] py-2.5 text-[#05140d]">BUY</span>
        <span className="rounded-md py-2.5 lx-panel-muted">WAIT</span>
      </div>
      <dl className="lx-mono mt-4 divide-y divide-white/[0.06] text-sm">
        {rows.map(([k, v, tone]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="lx-panel-muted">{k}</dt>
            <dd className={`font-semibold ${tone ?? 'text-[#f3efe9]'}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <Link href={href} className="lx-btn lx-btn-primary mt-5 w-full !min-h-[3.25rem]">
        {signedIn ? 'Open your dashboard' : 'Place order: create a free account'} <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
      <p className="mt-3 text-center text-xs lx-panel-muted">This order costs nothing and opens your first lesson.</p>
    </div>
  );
}
