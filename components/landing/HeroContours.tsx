/**
 * Homepage hero artwork: flowing topographic contour lines (replaces the concentric orbit rings).
 *
 * A family of near-parallel curves that sweep up and to the right, bending around a gentle "rise"
 * behind the hero visual, the way contours wrap a hill on a survey map and, loosely, the way a
 * trend climbs on a chart. Every fifth line is an index contour, a touch stronger, as on real maps.
 *
 * The paths are computed once here (deterministic, so server and client render the same markup),
 * drawn as one small inline SVG with hairline non-scaling strokes in the brand accent, and masked
 * away from the headline side (styles/landing.css, .lx-contours). Decorative only: aria-hidden.
 */

const W = 1440;
const H = 820;
const LINES = 26;

/** y of contour `i` at x: a rising sweep, two slow waves, and a bend around the rise. */
function contourY(i: number, x: number): number {
  const base = 70 + i * 27;
  const sweep = -0.16 * (x - W / 2); // climbs to the right
  const wave = 22 * Math.sin(x / 270 + i * 0.13) + 11 * Math.sin(x / 560 - i * 0.09 + 1.4);
  // The rise: lines near the middle of the family bow upwards around a point behind the visual.
  const nearRise = Math.exp(-(((i - 11) / 7) ** 2));
  const rise = -78 * nearRise * Math.exp(-(((x - 1060) / 300) ** 2));
  return base + sweep + wave + rise;
}

/** Smooth path through sampled points (Catmull-Rom converted to cubic Béziers). */
function contourPath(i: number): string {
  const pts: Array<[number, number]> = [];
  for (let x = -120; x <= W + 120; x += 80) pts.push([x, contourY(i, x)]);
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(pts[0][0])} ${r(pts[0][1])}`;
  for (let k = 0; k < pts.length - 1; k += 1) {
    const p0 = pts[k - 1] ?? pts[k];
    const p1 = pts[k];
    const p2 = pts[k + 1];
    const p3 = pts[k + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p2[0])} ${r(p2[1])}`;
  }
  return d;
}

const PATHS = Array.from({ length: LINES }, (_, i) => ({ d: contourPath(i), index: i % 5 === 2 }));

export default function HeroContours() {
  return (
    <svg
      aria-hidden
      focusable="false"
      className="lx-contours pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      data-testid="hero-contours"
    >
      <g className="lx-contours-drift" fill="none" stroke="currentColor" strokeLinecap="round">
        {PATHS.map(({ d, index }, i) => (
          <path key={i} d={d} vectorEffect="non-scaling-stroke" strokeWidth={index ? 1.25 : 0.9} strokeOpacity={index ? 0.5 : 0.28} />
        ))}
      </g>
    </svg>
  );
}
