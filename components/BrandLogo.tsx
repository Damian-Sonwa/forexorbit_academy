/**
 * BrandLogo: the ForexOrbit Academy logo (docs/brand/FOREXORBIT_LOGO.md).
 *
 * The mark is a spiral jotter (the learner's notebook) with a rising forex chart drawn on it,
 * ringed by an orbit with a satellite (the learner, working steadily around the market). The
 * front of the orbit crosses the jotter with a small cut, so the ring reads as passing around it.
 * Beside it, the wordmark: "ForexOrbit" in Poppins SemiBold and "ACADEMY" in tracked Inter, the
 * site's own typefaces.
 *
 * Inline SVG: sharp at every size, no image request, and it follows the theme. The chart and the
 * cut are masks, so the page background shows through them on any surface.
 *   auto   jotter and wordmark use the page text colour, ACADEMY the brand label colour (light/dark)
 *   dark   ink, for light surfaces
 *   light  ivory, for dark surfaces
 * `mark` renders the symbol alone (square), for tight spaces.
 */

import { useId } from 'react';

type Variant = 'auto' | 'dark' | 'light';

interface BrandLogoProps {
  variant?: Variant;
  /** Sizing classes; set the height and let the width follow (e.g. `h-9`). */
  className?: string;
  /** Kept for callers; inline SVG needs no preloading. */
  priority?: boolean;
  /** The symbol only, without the wordmark. */
  mark?: boolean;
}

export const BRAND_ORANGE = '#F18F10';

const COLORS: Record<Variant, { ink: string; label: string }> = {
  auto: { ink: 'var(--fo-text)', label: 'var(--fo-brand-strong)' },
  dark: { ink: '#0F1012', label: '#BC3F0B' },
  light: { ink: '#F6F1E8', label: '#FFA53A' },
};

/** Geometry on the 64-unit grid (the static files in public/brand use the same numbers). */
const ORBIT_FRONT = 'M 5.22 45.25 A 28.5 9.4 -20 0 0 58.78 25.75';
const CHART = '21.5 36.5 27 29.5 31.5 33 42.5 21';
const RINGS = [24, 32, 40];

/** The symbol on its 64-unit grid. */
export function BrandMarkShapes({ ink, orbit = BRAND_ORANGE }: { ink: string; orbit?: string }) {
  const id = `fo${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <>
      <defs>
        {/* Cut out of the jotter: the chart line and a gap around the front of the orbit */}
        <mask id={`${id}p`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <polyline points={CHART} fill="none" stroke="#000" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d={ORBIT_FRONT} fill="none" stroke="#000" strokeWidth="8.6" />
        </mask>
        {/* Hides the back of the orbit where it passes behind the jotter */}
        <mask id={`${id}o`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <rect x="13.8" y="10.3" width="36.4" height="47.4" rx="7.2" fill="#000" />
        </mask>
      </defs>
      {/* The orbit behind the jotter */}
      <ellipse cx="32" cy="35.5" rx="28.5" ry="9.4" transform="rotate(-20 32 35.5)" fill="none" stroke={orbit} strokeWidth="4.2" mask={`url(#${id}o)`} />
      {/* The jotter: a page with the rising chart, and its spiral rings */}
      <rect x="16" y="12.5" width="32" height="43" rx="5" fill={ink} mask={`url(#${id}p)`} />
      {RINGS.map((x) => (
        <line key={x} x1={x} y1="8.5" x2={x} y2="15" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
      ))}
      {/* The front of the orbit, crossing the jotter */}
      <path d={ORBIT_FRONT} fill="none" stroke={orbit} strokeWidth="4.2" strokeLinecap="round" />
      {/* The satellite: the learner on the orbit */}
      <circle cx="49.75" cy="22.35" r="4.2" fill={orbit} />
    </>
  );
}

export default function BrandLogo({ variant = 'auto', className = 'h-9', mark = false }: BrandLogoProps) {
  const { ink, label } = COLORS[variant];
  const base = `w-auto shrink-0 select-none ${className}`;
  if (mark) {
    return (
      <svg viewBox="0 0 64 64" className={base} role="img" aria-label="ForexOrbit Academy">
        <BrandMarkShapes ink={ink} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 230 64" className={base} role="img" aria-label="ForexOrbit Academy">
      <BrandMarkShapes ink={ink} />
      <text x="76" y="35.2" fill={ink} fontFamily="Poppins, ui-sans-serif, system-ui, sans-serif" fontWeight={600} fontSize="29" letterSpacing="-0.58">
        ForexOrbit
      </text>
      <text x="77" y="51.7" fill={label} fontFamily="Inter, ui-sans-serif, system-ui, sans-serif" fontWeight={600} fontSize="13" letterSpacing="3.2">
        ACADEMY
      </text>
    </svg>
  );
}
