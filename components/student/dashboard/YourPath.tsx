/**
 * "Your path": the landing page's method (a rising price line of four higher highs), drawn from
 * this student's own progress (lib/learning-path.ts). Reached steps are filled nodes; the next
 * one carries a "You are here" tag. On phones the steps stack along a rail.
 */

import Link from 'next/link';
import type { StudentDashboard } from '@/lib/student-analytics';
import { learningPath } from '@/lib/learning-path';

const NODE_Y = [76, 56, 36, 14];

export default function YourPath({ data }: { data: StudentDashboard }) {
  const { steps, current } = learningPath(data);
  const allReached = steps.every((s) => s.reached);
  const here = allReached ? 'All four reached' : 'You are here';
  return (
    <section className="lx-card overflow-hidden p-5 sm:p-7" aria-labelledby="your-path-title" data-testid="your-path">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="lx-kicker">Your path</p>
          <h2 id="your-path-title" className="lx-serif mt-2 text-xl leading-snug sm:text-2xl">Four steps, each a higher high</h2>
        </div>
        <p className="text-sm text-ink-muted">
          {allReached ? 'Every step reached. Keep building on it.' : <>Step <span className="num font-semibold text-ink">{current + 1}</span> of 4: {steps[current].title}</>}
        </p>
      </div>

      <div className="relative mt-6 hidden h-[120px] lg:block" aria-hidden>
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="yp-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--fo-brand)" stopOpacity="0.14" />
              <stop offset="1" stopColor="var(--fo-brand)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 196 L125 152 L190 172 L375 112 L440 136 L625 72 L690 96 L875 28 L1000 14 L1000 200 L0 200 Z" fill="url(#yp-fill)" />
          <path d="M0 196 L125 152 L190 172 L375 112 L440 136 L625 72 L690 96 L875 28 L1000 14" fill="none" stroke="var(--fo-brand)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        {steps.map((s, i) => (
          <span key={s.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${12.5 + i * 25}%`, top: `${NODE_Y[i]}%` }}>
            <span className={`block h-3.5 w-3.5 rounded-full border-2 border-[var(--fo-brand)] ${s.reached ? 'bg-[var(--fo-brand)]' : 'bg-surface-1'}`} />
            {i === current && (
              <span className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--fo-brand)] px-2.5 py-0.5 text-[0.6875rem] font-semibold text-[#140a02]">{here}</span>
            )}
          </span>
        ))}
      </div>

      <ol className="mt-6 grid gap-0 border-l border-dashed border-line-strong pl-6 lg:mt-0 lg:grid-cols-4 lg:border-l-0 lg:pl-0">
        {steps.map((s, i) => (
          <li key={s.id} className="relative pb-7 last:pb-0 lg:border-t lg:border-line lg:px-5 lg:pb-0 lg:pt-5" aria-current={i === current ? 'step' : undefined}>
            <span aria-hidden className={`absolute -left-[1.84rem] top-1 h-3 w-3 rounded-full border-2 border-[var(--fo-brand)] lg:hidden ${s.reached ? 'bg-[var(--fo-brand)]' : 'bg-surface-1'}`} />
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fo-brand-strong)]">
              Step {s.n}{s.reached ? ' · reached' : i === current ? ' · you are here' : ''}
            </p>
            <h3 className="lx-serif mt-1 text-lg leading-snug">{s.title}</h3>
            <p className="mt-1 text-sm text-ink-muted num" data-testid={`path-${s.id}`}>{s.figure}</p>
            <Link href={s.href} className="mt-2 inline-flex text-sm font-semibold text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">{s.action} →</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
