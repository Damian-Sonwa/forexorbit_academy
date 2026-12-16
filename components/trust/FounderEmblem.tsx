/**
 * The founder's abstract identity mark (approved by the owner on 16 December 2026 in place of a
 * photograph): a lit sphere inside two tilted orbital rings, with small satellites and faint
 * geometric lines, in the brand palette (carrot #F18F10, champagne #D8C3A5, charcoal).
 *
 * A 3D look from SVG alone: radial gradients for the light, and each ring split into a back half
 * (drawn behind the sphere, dimmer) and a front half (drawn over it). Static, about 3 KB, no requests.
 */

type Props = { className?: string; title?: string };

export default function FounderEmblem({ className = '', title = 'Abstract emblem for the founder of ForexOrbit Academy: orbital rings around a sphere' }: Props) {
  return (
    <svg viewBox="0 0 160 160" className={className} role="img" aria-label={title} data-testid="founder-emblem">
      <defs>
        <radialGradient id="fe-bg" cx="35%" cy="25%" r="90%">
          <stop offset="0%" stopColor="#2A2C30" />
          <stop offset="100%" stopColor="#0E0F11" />
        </radialGradient>
        <radialGradient id="fe-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F18F10" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#F18F10" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="fe-sphere" cx="36%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#5A5D63" />
          <stop offset="45%" stopColor="#25272B" />
          <stop offset="100%" stopColor="#0B0C0D" />
        </radialGradient>
        <linearGradient id="fe-rim" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#F18F10" stopOpacity="0.9" />
          <stop offset="60%" stopColor="#F18F10" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="fe-ring-a" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFB45A" />
          <stop offset="55%" stopColor="#F18F10" />
          <stop offset="100%" stopColor="#B85F00" />
        </linearGradient>
        <linearGradient id="fe-ring-b" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#F3E6D3" />
          <stop offset="100%" stopColor="#B9A283" />
        </linearGradient>
        <radialGradient id="fe-sat" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFD9A6" />
          <stop offset="60%" stopColor="#F18F10" />
          <stop offset="100%" stopColor="#9A4E00" />
        </radialGradient>
        <clipPath id="fe-front">
          <rect x="0" y="80" width="160" height="80" />
        </clipPath>
        <clipPath id="fe-tile">
          <rect width="160" height="160" rx="28" />
        </clipPath>
      </defs>

      <g clipPath="url(#fe-tile)">
        <rect width="160" height="160" fill="url(#fe-bg)" />
        {/* Faint geometry: a hexagon, its inner triangle and a horizon line. */}
        <g fill="none" stroke="#F6F1E8" strokeOpacity="0.07" strokeWidth="0.8">
          <path d="M80 14 L137 47 L137 113 L80 146 L23 113 L23 47 Z" />
          <path d="M80 14 L137 113 L23 113 Z" />
          <path d="M0 124 H160" />
          <circle cx="80" cy="80" r="66" strokeDasharray="2 5" />
        </g>
        <circle cx="80" cy="80" r="56" fill="url(#fe-glow)" />

        {/* Back halves of the rings (behind the sphere). */}
        <g transform="rotate(-22 80 80)">
          <ellipse cx="80" cy="80" rx="60" ry="17" fill="none" stroke="url(#fe-ring-a)" strokeWidth="3" strokeOpacity="0.35" />
        </g>
        <g transform="rotate(34 80 80)">
          <ellipse cx="80" cy="80" rx="52" ry="12" fill="none" stroke="url(#fe-ring-b)" strokeWidth="1.6" strokeOpacity="0.3" />
        </g>

        {/* The sphere, lit from the top left, with a warm rim light. */}
        <circle cx="80" cy="80" r="29" fill="url(#fe-sphere)" />
        <circle cx="80" cy="80" r="28.2" fill="none" stroke="url(#fe-rim)" strokeWidth="1.6" />
        <ellipse cx="71" cy="69" rx="9" ry="5.5" fill="#FFFFFF" fillOpacity="0.12" transform="rotate(-30 71 69)" />

        {/* Front halves of the rings (over the sphere) and their satellites. */}
        <g transform="rotate(-22 80 80)">
          <ellipse cx="80" cy="80" rx="60" ry="17" fill="none" stroke="url(#fe-ring-a)" strokeWidth="3.2" clipPath="url(#fe-front)" />
          <circle cx="136" cy="86" r="5" fill="url(#fe-sat)" />
        </g>
        <g transform="rotate(34 80 80)">
          <ellipse cx="80" cy="80" rx="52" ry="12" fill="none" stroke="url(#fe-ring-b)" strokeWidth="1.8" clipPath="url(#fe-front)" />
          <circle cx="36" cy="86.5" r="3" fill="#F3E6D3" />
        </g>

        {/* Small geometric accents. */}
        <path d="M124 30 l4 4 -4 4 -4 -4 Z" fill="#F18F10" fillOpacity="0.8" />
        <path d="M34 128 l3 3 -3 3 -3 -3 Z" fill="#D8C3A5" fillOpacity="0.6" />
      </g>
    </svg>
  );
}
