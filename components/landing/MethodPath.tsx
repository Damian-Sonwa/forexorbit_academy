/**
 * The method as a market structure: four stages on a rising price line, each a higher high.
 *
 * Desktop (lg+): one horizontal journey. The line climbs through small swings; every pullback
 * holds above the last one (higher lows) and every milestone breaks the previous high, which a
 * faint dashed level marks. Each milestone is an icon medallion with a drop line to its stage's
 * card, so the point and its content read as one. The last milestone is filled and tagged.
 * Below lg: a vertical progression: the same medallions on a continuous rail, cards beside them.
 *
 * Brand tokens only (styles/globals.css --fo-*): orange for the line, nodes and accents; surface,
 * line and text tokens for everything else. Pure SVG and CSS; decorative parts are aria-hidden and
 * the stages are an ordered list. Hover lifts a stage gently, and only with motion allowed.
 */

import { BookOpen, ChartCandlestick, ClipboardCheck, TrendingUp, type LucideIcon } from 'lucide-react';

export interface MethodStep {
  n: string;
  title: string;
  text: string;
}

const ICONS: LucideIcon[] = [BookOpen, ChartCandlestick, ClipboardCheck, TrendingUp];

/** Height of the chart band (px) and each milestone's height in it (% from the top). */
const BAND = 232;
const NODE_Y = [70, 52, 34, 15];

/**
 * The price path in a 1000 × BAND viewBox: small swings between milestones, pullbacks that hold
 * above the previous pullback, and peaks exactly at the milestone points (x = 125, 375, 625, 875).
 */
const y = (pct: number) => (pct / 100) * BAND;
const PATH: Array<[number, number]> = [
  [0, 224], [38, 206], [62, 214], [96, 186], [125, y(NODE_Y[0])],
  [162, 178], [198, 196], [232, 182], [262, 190], [300, 156], [340, 140], [375, y(NODE_Y[1])],
  [412, 136], [450, 150], [486, 134], [514, 142], [552, 110], [592, 96], [625, y(NODE_Y[2])],
  [660, 96], [700, 108], [734, 92], [762, 100], [800, 66], [842, 50], [875, y(NODE_Y[3])],
  [910, 48], [944, 34], [1000, 20],
];
const D = PATH.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py.toFixed(1)}`).join(' ');
const AREA = `${D} L1000 ${BAND} L0 ${BAND} Z`;
const PEAK_X = [125, 375, 625, 875];

function Medallion({ i, last, size = 'lg' }: { i: number; last: boolean; size?: 'lg' | 'sm' }) {
  const Icon = ICONS[i] ?? TrendingUp;
  const outer = size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  const inner = size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  return (
    <span className={`relative flex ${outer} shrink-0 items-center justify-center`} aria-hidden>
      {/* soft halo */}
      <span className={`absolute inset-0 rounded-full ${last ? 'bg-[var(--fo-glow)]' : 'bg-[var(--fo-brand-tint)]'} transition-transform duration-300 motion-safe:group-hover:scale-110`} />
      <span
        className={`relative flex ${inner} items-center justify-center rounded-full border-2 border-[var(--fo-brand)] shadow-[0_8px_20px_-10px_rgba(255,112,18,0.7)] ${
          last ? 'bg-[var(--fo-brand)] text-[#140a02]' : 'bg-[var(--fo-surface-1)] text-[var(--fo-brand-strong)]'
        }`}
      >
        <Icon className={size === 'lg' ? 'h-5 w-5' : 'h-[1.125rem] w-[1.125rem]'} strokeWidth={2} />
      </span>
    </span>
  );
}

export default function MethodPath({ steps }: { steps: MethodStep[] }) {
  const lastIndex = steps.length - 1;
  return (
    <div className="relative" data-testid="method-path">
      {/* ------------------------------------------------ the price line (lg+) */}
      <svg
        viewBox={`0 0 1000 ${BAND}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-0 hidden w-full overflow-visible lg:block"
        style={{ height: BAND }}
        aria-hidden
      >
        <defs>
          <linearGradient id="mp-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--fo-brand)" stopOpacity="0.35" />
            <stop offset="0.55" stopColor="var(--fo-brand)" stopOpacity="0.85" />
            <stop offset="1" stopColor="var(--fo-brand)" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="mp-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--fo-brand)" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--fo-brand)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* faint price grid */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2="1000" y1={BAND * f} y2={BAND * f} stroke="var(--fo-line)" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
        ))}
        {/* each previous high, dashed, until the next milestone breaks above it */}
        {PEAK_X.slice(0, -1).map((px, i) => (
          <line key={px} x1={px} x2={PEAK_X[i + 1]} y1={y(NODE_Y[i])} y2={y(NODE_Y[i])} stroke="var(--fo-brand)" strokeOpacity="0.4" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={AREA} fill="url(#mp-area)" />
        <path d={D} fill="none" stroke="var(--fo-brand)" strokeOpacity="0.18" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={D} fill="none" stroke="url(#mp-stroke)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>

      {/* ------------------------------------------------ below lg: the same structure, as a compact chart */}
      <div className="relative mb-8 h-24 sm:h-28 lg:hidden" aria-hidden>
        <svg viewBox={`0 0 1000 ${BAND}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <path d={AREA} fill="url(#mp-area-sm)" />
          <defs>
            <linearGradient id="mp-area-sm" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--fo-brand)" stopOpacity="0.16" />
              <stop offset="1" stopColor="var(--fo-brand)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={D} fill="none" stroke="var(--fo-brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {steps.map((s, i) => (
          <span
            key={s.n}
            className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[var(--fo-brand)] text-[0.6875rem] font-semibold ${
              i === lastIndex ? 'bg-[var(--fo-brand)] text-[#140a02]' : 'bg-[var(--fo-surface-1)] text-[var(--fo-brand-strong)]'
            }`}
            style={{ left: `${PEAK_X[i] / 10}%`, top: `${NODE_Y[i]}%` }}
          >
            {i + 1}
          </span>
        ))}
      </div>

      {/* ------------------------------------------------ the four stages */}
      <ol className="relative grid gap-0 lg:grid-cols-4">
        {steps.map((s, i) => {
          const last = i === lastIndex;
          return (
            <li key={s.n} className="group relative grid grid-cols-[3rem_minmax(0,1fr)] gap-x-4 pb-8 last:pb-0 sm:gap-x-6 lg:flex lg:flex-col lg:px-3 lg:pb-0">
              {/* lg: the milestone on the line, and its drop line to the card */}
              <div className="relative hidden lg:block" style={{ height: BAND }} aria-hidden>
                <span className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ top: `${NODE_Y[i]}%` }}>
                  <Medallion i={i} last={last} />
                  {last && (
                    <span className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--fo-brand)] px-3 py-1 text-xs font-semibold text-[#140a02] shadow-[0_8px_20px_-10px_rgba(255,112,18,0.8)]">
                      Higher high
                    </span>
                  )}
                </span>
                <span
                  className="absolute bottom-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-[var(--fo-brand)] to-[color-mix(in_srgb,var(--fo-brand)_15%,transparent)]"
                  style={{ top: `calc(${NODE_Y[i]}% + 2rem)` }}
                />
                <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-[var(--fo-brand)]" />
              </div>

              {/* below lg: the medallion on a continuous rail */}
              <div className="relative flex justify-center lg:hidden" aria-hidden>
                <Medallion i={i} last={last} size="sm" />
                {!last && <span className="absolute bottom-[-2rem] top-12 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-[var(--fo-brand)] to-[color-mix(in_srgb,var(--fo-brand)_35%,transparent)]" />}
              </div>

              {/* the stage */}
              <article
                className={`lx-card relative mt-0 p-5 transition-[transform,box-shadow,border-color] duration-300 motion-safe:group-hover:-translate-y-1 group-hover:border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] group-hover:shadow-[var(--fo-shadow-lift)] sm:p-6 lg:mt-4 lg:flex-1 ${
                  last ? 'border-[color-mix(in_srgb,var(--fo-brand)_40%,transparent)]' : ''
                }`}
                aria-labelledby={`method-step-${s.n}`}
              >
                <span aria-hidden className="absolute inset-x-6 top-0 h-[3px] rounded-b-full bg-[var(--fo-brand)] opacity-80 lg:inset-x-8" />
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--fo-brand-strong)]">Step {s.n}</p>
                <h3 id={`method-step-${s.n}`} className="lx-serif mt-2 text-xl leading-snug sm:text-[1.375rem]">{s.title}</h3>
                <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-[var(--fo-text-muted)]">{s.text}</p>
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
