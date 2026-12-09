/**
 * What is free, written as a trade confirmation: dotted leaders, 0.00 against every free item,
 * and one line for the paid part, pointing to the pricing page for the real amount (the page
 * never states a price of its own, so it cannot drift from lib/course-price.js).
 */

import Link from 'next/link';

const FREE_LINES = [
  'Account (no card)',
  'Enrolling in any course',
  'Free preview lessons',
  'Practice desk, virtual funds',
  'Community rooms',
  'Booking a consultation',
];

export default function Receipt({ accountHref, accountLabel }: { accountHref: string; accountLabel: string }) {
  return (
    <div className="mx-auto w-full max-w-[28rem]">
      <div className="lx-receipt rounded-t-md px-6 pb-6 pt-7 sm:px-8">
        <div className="flex items-baseline justify-between text-xs uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">
          <span>Statement</span>
          <span>ForexOrbit Academy</span>
        </div>
        <p className="lx-serif mt-4 text-[2.25rem] uppercase leading-[0.95] text-[var(--fo-text)]">What it costs to start</p>
        <ul className="mt-6 space-y-2.5 text-[var(--fo-text-muted)]">
          {FREE_LINES.map((line) => (
            <li key={line} className="lx-leader">
              <span>{line}</span>
              <i aria-hidden />
              <span className="lx-num text-[var(--fo-text)]">0.00</span>
            </li>
          ))}
        </ul>
        <div className="my-5 border-t border-dashed border-[var(--fo-line-strong)]" />
        <p className="lx-leader font-semibold text-[var(--fo-text)]">
          <span>Subtotal to begin</span>
          <i aria-hidden />
          <span className="lx-num">0.00</span>
        </p>
        <p className="lx-leader mt-2.5 text-[var(--fo-text-muted)]">
          <span>A full course, when you want it</span>
          <i aria-hidden />
          <span>once</span>
        </p>
        <p className="mt-4 text-xs leading-relaxed text-[var(--fo-text-subtle)]">
          One price per course, paid once. The amount and how checkout works are on the{' '}
          <Link href="/pricing" className="text-[var(--fo-brand-strong)] underline underline-offset-2">pricing page</Link>.
        </p>
        <Link href={accountHref} className="lx-btn lx-btn-primary mt-6 w-full font-sans">{accountLabel}</Link>
      </div>
      <div className="lx-receipt-edge" aria-hidden />
    </div>
  );
}
