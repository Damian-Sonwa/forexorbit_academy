/**
 * The landing hero's instrument: a lesson replay drawn in SVG (decorative illustration, not prices).
 *
 * It shows the method the academy teaches in one picture: price falls to support, breaks the
 * level above, comes back to test it, and a trade is planned there with its stop and target
 * decided before entry. Coded rather than an image, so it is sharp at any size, follows no
 * network request and is the page's fastest paint. Candles rise in, the level and the plan draw
 * on, and an orbit ring turns around the entry; all of it stops under prefers-reduced-motion
 * (styles/landing.css).
 */

type Candle = [open: number, high: number, low: number, close: number];

// A break-and-retest, in abstract price units (1 unit = 5 pips in the labels).
const CANDLES: Candle[] = [
  [70, 72, 64, 66], [66, 68, 60, 61], [61, 63, 55, 57], [57, 60, 52, 58], [58, 59, 50, 52],
  [52, 54, 44, 46], [46, 49, 41, 48], [48, 50, 42, 43], [43, 47, 40, 46], [46, 48, 40, 41],
  [41, 45, 39, 44], [44, 50, 43, 49], [49, 52, 46, 47], [47, 51, 44, 50], [50, 57, 49, 56],
  [56, 60, 54, 58], [58, 59, 52, 53], [53, 55, 50, 54], [54, 58, 52, 57], [57, 63, 56, 62],
  [62, 64, 58, 60], [60, 66, 59, 65], [65, 70, 63, 68], [68, 71, 64, 66], [66, 73, 65, 72],
  [72, 75, 69, 74],
];
const ENTRY_INDEX = 17;
const LEVEL = 52;
const ENTRY = 54;
const STOP = 49;
const TARGET = 64;

/** A halo in the panel colour keeps labels legible where they cross a candle. */
const HALO = { stroke: '#0e1015', strokeWidth: 5, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };

const W = 640;
const H = 380;
const LOW = 36;
const HIGH = 78;
const y = (u: number) => 340 - ((u - LOW) / (HIGH - LOW)) * 300;
const x = (i: number) => 34 + i * 22;

export default function HeroVisual() {
  const ex = x(ENTRY_INDEX);
  const ey = y(ENTRY);

  return (
    <div className="relative mx-auto w-full max-w-[40rem] lg:max-w-none">
      {/* soft brand light under the panel */}
      <div aria-hidden className="pointer-events-none absolute inset-x-[12%] -bottom-6 h-24 rounded-[50%] bg-[var(--fo-brand)] opacity-25 blur-3xl" />

      <figure className="lx-panel lx-enter relative overflow-hidden p-3 sm:p-4" style={{ ['--d' as string]: '0.15s' }}>
        <figcaption className="flex flex-wrap items-center justify-between gap-2 px-2 pb-3 pt-1 text-[0.8125rem]">
          <span className="flex items-center gap-2.5">
            <span className="flex gap-1.5" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/80" />
            </span>
            <span className="font-semibold tracking-wide">EUR/USD</span>
            <span className="lx-panel-muted">Break and retest</span>
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[#ffb27a]">
            Lesson illustration · not live prices
          </span>
        </figcaption>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label="Illustration of a lesson: price falls to support, breaks above a level, returns to test it, and a buy is planned at the retest with a stop 25 pips below and a target 50 pips above. The target is reached."
        >
          <defs>
            <linearGradient id="lx-win" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3cc48f" stopOpacity="0.28" />
              <stop offset="1" stopColor="#3cc48f" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="lx-loss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f2656f" stopOpacity="0.08" />
              <stop offset="1" stopColor="#f2656f" stopOpacity="0.26" />
            </linearGradient>
          </defs>

          {/* grid */}
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <line key={`h${r}`} x1="0" x2={W} y1={40 + r * 60} y2={40 + r * 60} stroke="rgba(255,240,222,0.06)" />
          ))}
          {[0, 1, 2, 3, 4, 5, 6].map((c) => (
            <line key={`v${c}`} y1="20" y2={H - 20} x1={20 + c * 100} x2={20 + c * 100} stroke="rgba(255,240,222,0.035)" />
          ))}

          {/* the plan: stop zone, target zone */}
          <g className="lx-fade" style={{ ['--d' as string]: '1.9s' }}>
            <rect x={ex - 8} y={y(TARGET)} width={W - ex - 8} height={y(ENTRY) - y(TARGET)} fill="url(#lx-win)" rx="4" />
            <rect x={ex - 8} y={y(ENTRY)} width={W - ex - 8} height={y(STOP) - y(ENTRY)} fill="url(#lx-loss)" rx="4" />
            <line x1={ex - 8} x2={W - 16} y1={y(TARGET)} y2={y(TARGET)} stroke="#3cc48f" strokeWidth="1.5" strokeDasharray="5 5" />
            <line x1={ex - 8} x2={W - 16} y1={y(STOP)} y2={y(STOP)} stroke="#f2656f" strokeWidth="1.5" strokeDasharray="5 5" />
          </g>

          {/* the level: resistance that becomes support */}
          <line
            className="lx-draw"
            pathLength={1}
            style={{ ['--len' as string]: 1 }}
            x1="20"
            x2={W - 16}
            y1={y(LEVEL)}
            y2={y(LEVEL)}
            stroke="#ff8a33"
            strokeWidth="1.5"
            strokeDasharray="1"
            opacity="0.9"
          />
          {/* candles */}
          {CANDLES.map(([o, h, l, c], i) => {
            const up = c >= o;
            const color = up ? '#3cc48f' : '#f2656f';
            const top = y(Math.max(o, c));
            const body = Math.max(2, Math.abs(y(o) - y(c)));
            return (
              <g key={i} className="lx-candle" style={{ ['--i' as string]: i }}>
                <line x1={x(i)} x2={x(i)} y1={y(h)} y2={y(l)} stroke={color} strokeWidth="1.5" />
                <rect x={x(i) - 6} y={top} width="12" height={body} rx="2" fill={color} fillOpacity={up ? 0.95 : 0.9} />
              </g>
            );
          })}

          {/* entry with its orbit */}
          <g className="lx-fade" style={{ ['--d' as string]: '2.3s' }}>
            <circle cx={ex} cy={ey} r="22" fill="none" stroke="rgba(255,138,51,0.55)" strokeWidth="1.25" strokeDasharray="3 6" className="lx-spin" />
            <circle cx={ex} cy={ey} r="7" fill="#ff7012" className="lx-pulse" opacity="0.5" />
            <circle cx={ex} cy={ey} r="5" fill="#ff7012" stroke="#140a02" strokeWidth="2" />
          </g>

          {/* Labels last, so they sit above the candles; the halo separates them from what is behind. */}
          <text {...HALO} x="24" y={y(LEVEL) - 9} fontSize="14" fontWeight="600" fill="#ffb27a" className="lx-fade" style={{ ['--d' as string]: '1.5s' }}>
            Resistance becomes support
          </text>
          <g className="lx-fade" style={{ ['--d' as string]: '1.9s' }}>
            <text {...HALO} x={W - 22} y={y(TARGET) - 9} textAnchor="end" fontSize="15" fontWeight="600" fill="#7fe0b6">Target +50 pips</text>
            <text {...HALO} x={W - 22} y={y(STOP) + 21} textAnchor="end" fontSize="15" fontWeight="600" fill="#f8a0a6">Stop −25 pips</text>
          </g>
          <text {...HALO} x={ex - 30} y={ey + 44} fontSize="15" fontWeight="700" fill="#f3efe9" className="lx-fade" style={{ ['--d' as string]: '2.3s' }}>Entry</text>
        </svg>

        <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.07] text-center">
          {[
            ['Risk', '1%'],
            ['Reward', '2 × risk'],
            ['Planned', 'Before entry'],
          ].map(([label, value]) => (
            <div key={label} className="bg-[#0d0f14] px-2 py-3 sm:py-3.5">
              <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[#9d968c]">{label}</dt>
              <dd className="lx-num mt-1 text-sm font-semibold text-[#f3efe9] sm:text-base">{value}</dd>
            </div>
          ))}
        </dl>
      </figure>

      {/* Two glass notes: the method in words. Statements, not data. */}
      <p className="lx-float glass-chip pointer-events-none absolute -bottom-5 left-6 hidden !text-[0.8125rem] lg:inline-flex">
        <span className="h-2 w-2 rounded-full bg-[var(--fo-up)]" aria-hidden /> Plan the trade, then take it
      </p>
      <p className="lx-float-b glass-chip pointer-events-none absolute -right-2 -top-4 hidden !text-[0.8125rem] sm:inline-flex xl:-right-6">
        Simulated desk · virtual funds
      </p>
    </div>
  );
}
