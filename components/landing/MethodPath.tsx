/**
 * The method drawn as an uptrend: four steps, each a higher high, with a pullback between them
 * (because learning has setbacks too). On wide screens the price path runs above the four
 * columns; on phones the steps stack along a rising rail. Decorative path; the text carries it.
 */

export interface MethodStep {
  n: string;
  title: string;
  text: string;
}

// Node heights on the path (percent from the top of the band): each one a higher high.
const NODE_Y = [76, 56, 36, 14];

export default function MethodPath({ steps }: { steps: MethodStep[] }) {
  return (
    <div>
      <div className="relative hidden h-[190px] lg:block" aria-hidden>
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="lx-path-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--fo-brand)" stopOpacity="0.16" />
              <stop offset="1" stopColor="var(--fo-brand)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={f * 1000} x2={f * 1000} y1="0" y2="200" stroke="var(--fo-line)" vectorEffect="non-scaling-stroke" />
          ))}
          <path d="M0 196 L125 152 L190 172 L375 112 L440 136 L625 72 L690 96 L875 28 L1000 14 L1000 200 L0 200 Z" fill="url(#lx-path-fill)" />
          <path
            className="lx-draw"
            pathLength={1}
            style={{ ['--len' as string]: 1 }}
            d="M0 196 L125 152 L190 172 L375 112 L440 136 L625 72 L690 96 L875 28 L1000 14"
            fill="none"
            stroke="var(--fo-brand)"
            strokeWidth="2"
            strokeDasharray="1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {steps.map((s, i) => (
          <span key={s.n} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${12.5 + i * 25}%`, top: `${NODE_Y[i]}%` }}>
            <span className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[var(--fo-brand)] bg-[var(--fo-bg)]" />
            <span className="lx-mono absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded bg-[var(--fo-surface-3)] px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--fo-text-muted)]">
              {i === steps.length - 1 ? 'Higher high' : `HH${i + 1}`}
            </span>
          </span>
        ))}
      </div>

      <ol className="relative grid gap-0 border-l border-dashed border-[var(--fo-line-strong)] pl-6 lg:grid-cols-4 lg:border-l-0 lg:pl-0">
        {steps.map((s) => (
          <li key={s.n} className="relative pb-10 last:pb-0 lg:border-t lg:border-[var(--fo-line)] lg:px-6 lg:pb-0 lg:pt-7">
            <span aria-hidden className="absolute -left-[1.84rem] top-1.5 h-3 w-3 rounded-full border-2 border-[var(--fo-brand)] bg-[var(--fo-bg)] lg:hidden" />
            <span className="lx-mono text-xs font-medium tracking-[0.12em] text-[var(--fo-brand-strong)]">STEP {s.n}</span>
            <h3 className="lx-serif mt-2 text-[2rem] uppercase leading-none">{s.title}</h3>
            <p className="mt-3 text-[0.9375rem] leading-relaxed text-[var(--fo-text-muted)]">{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
