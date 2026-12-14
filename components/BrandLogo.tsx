/**
 * BrandLogo: the ForexOrbit Academy logo (docs/brand/FOREXORBIT_LOGO.md).
 *
 * The mark is a candlestick (the market) ringed by an orbit, with a satellite on the ring (the
 * learner, working steadily around the market). The front of the orbit crosses the candle, so the
 * ring reads as passing around it. Beside it, the wordmark: "ForexOrbit" in Poppins SemiBold and
 * "ACADEMY" in tracked Inter, the site's own typefaces.
 *
 * Inline SVG: sharp at every size, no image request, and it follows the theme.
 *   auto   candle and wordmark use the page text colour, ACADEMY the brand label colour (light/dark)
 *   dark   ink, for light surfaces
 *   light  ivory, for dark surfaces
 * `mark` renders the symbol alone (square), for tight spaces.
 */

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

/** The symbol on its 64-unit grid. */
export function BrandMarkShapes({ ink, orbit = BRAND_ORANGE }: { ink: string; orbit?: string }) {
  return (
    <>
      {/* The orbit behind the candle */}
      <ellipse cx="32" cy="32" rx="26.5" ry="9.2" transform="rotate(-20 32 32)" fill="none" stroke={orbit} strokeWidth="4.4" />
      {/* The candlestick: wick and body */}
      <line x1="32" y1="8" x2="32" y2="56" stroke={ink} strokeWidth="3.4" strokeLinecap="round" />
      <rect x="24.5" y="18" width="15" height="28" rx="3.6" fill={ink} />
      {/* The front of the orbit, crossing the candle */}
      <path d="M 5.5 32 A 26.5 9.2 0 0 0 58.5 32" transform="rotate(-20 32 32)" fill="none" stroke={orbit} strokeWidth="4.4" strokeLinecap="round" />
      {/* The satellite: the learner on the orbit */}
      <circle cx="50.44" cy="19.6" r="4.3" fill={orbit} />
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
