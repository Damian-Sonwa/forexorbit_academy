/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        /**
         * Midnight & Carrot brand palette (docs/audits/FOREXORBIT_PREMIUM_BRAND_COLOUR_MIGRATION.md).
         * Core: Black #0F1012 (text), Warm Ivory #F6F1E8, Carrot Orange #F18F10, Champagne Sand #D8C3A5;
         * dark charcoal #141517 for the dark theme and dark cards.
         *
         * primary / orange = the Carrot Orange scale (500 is the brand carrot).
         *   400/500 are fills carrying black text (500 + #0F1012 = 7.9:1, 400 = 9.4:1) and the
         *   orange on dark surfaces (400 on #1B1D20 = 8.3:1). 600/700 carry white text (600 = 5.5:1) and
         *   are the orange for text on light surfaces: 600 #BC3F0B, a vivid flame orange (4.8:1 on #F6F1E8). 500 itself is too light
         *   for text or thin lines on light surfaces (2.4:1 on white).
         * gray / neutral / secondary = one warm neutral ramp from ivory to black, built on the
         *   supporting neutrals (200 #E9E5DD soft neutral, 400 #A6A29B muted grey, 700 #292D33 deep
         *   charcoal, 950 #0F1012 black). Prefer the semantic tokens below for new UI.
         */
        primary: {
          50: '#FFF7EC',
          100: '#FEEBD2',
          200: '#FCD3A3',
          300: '#F7B260',
          400: '#F5A540',
          500: '#F18F10',
          600: '#BC3F0B',
          700: '#993209',
          800: '#5F3300',
          900: '#3F2200',
          950: '#241300',
        },
        secondary: {
          50: '#FAF7F1',
          100: '#F2EDE4',
          200: '#E9E5DD',
          300: '#D6D0C5',
          400: '#A6A29B',
          500: '#6B675F',
          600: '#55524D',
          700: '#292D33',
          800: '#212327',
          900: '#1B1D20',
          950: '#0F1012',
        },
        /** Destructive / error accent. Kept separate from brand orange. */
        accent: {
          50: '#FEF2F2',
          100: '#FEE2E2',
          200: '#FECACA',
          300: '#FCA5A5',
          400: '#F87171',
          500: '#DC2626',
          600: '#B91C1C',
          700: '#991B1B',
          800: '#7F1D1D',
          900: '#450A0A',
        },
        orange: {
          50: '#FFF7EC',
          100: '#FEEBD2',
          200: '#FCD3A3',
          300: '#F7B260',
          400: '#F5A540',
          500: '#F18F10',
          600: '#BC3F0B',
          700: '#993209',
          800: '#5F3300',
          900: '#3F2200',
          950: '#241300',
        },
        gray: {
          50: '#FAF7F1',
          100: '#F2EDE4',
          200: '#E9E5DD',
          300: '#D6D0C5',
          400: '#A6A29B',
          500: '#6B675F',
          600: '#55524D',
          700: '#292D33',
          800: '#212327',
          900: '#1B1D20',
          950: '#0F1012',
        },
        neutral: {
          50: '#FAF7F1',
          100: '#F2EDE4',
          200: '#E9E5DD',
          300: '#D6D0C5',
          400: '#A6A29B',
          500: '#6B675F',
          600: '#55524D',
          700: '#292D33',
          800: '#212327',
          900: '#1B1D20',
          950: '#0F1012',
        },
        /** Header / footer chrome */
        nav: {
          bg: '#0F1012',
          text: '#FFFFFF',
          muted: '#A6A29B',
        },
        /** The four core brand colours by name, for the rare place a fixed brand colour is right. */
        brand: {
          black: '#0F1012',
          /** Dark charcoal: dark-theme page and the cards that stay dark in both themes. */
          charcoal: '#141517',
          ivory: '#F6F1E8',
          carrot: '#F18F10',
          sand: '#D8C3A5',
          dark: '#0F1012',
          darker: '#0C0D0F',
          deep: '#1B1D20',
          bg: '#F6F1E8',
          surface: '#FFFFFF',
        },
        canvas: 'var(--fo-bg)',
        shell: 'var(--fo-shell)',
        surface: {
          1: 'var(--fo-surface-1)',
          2: 'var(--fo-surface-2)',
          3: 'var(--fo-surface-3)',
        },
        line: {
          DEFAULT: 'var(--fo-line)',
          strong: 'var(--fo-line-strong)',
        },
        ink: {
          DEFAULT: 'var(--fo-text)',
          muted: 'var(--fo-text-muted)',
          subtle: 'var(--fo-text-subtle)',
        },
        tint: 'var(--fo-brand-tint)',
        /** Semantic tokens (light and dark values in styles/globals.css). */
        action: {
          DEFAULT: 'var(--fo-action)',
          hover: 'var(--fo-action-hover)',
          on: 'var(--fo-on-action)',
        },
        accentline: 'var(--fo-accent-line)',
        selected: 'var(--fo-selected)',
        success: 'var(--fo-success)',
        warning: 'var(--fo-warn)',
        danger: 'var(--fo-danger)',
        info: 'var(--fo-info)',
        /** Market meaning only (candles, P&L, buy/sell). Never the brand accent. */
        up: 'var(--fo-up)',
        down: 'var(--fo-down)',
        caution: 'var(--fo-warn)',
        'level-basic': {
          DEFAULT: '#F18F10',
          light: '#FFF7EC',
          dark: '#993209',
        },
        'level-intermediate': {
          DEFAULT: '#D8C3A5',
          light: '#FAF7F1',
          dark: '#55524D',
        },
        'level-advanced': {
          DEFAULT: '#292D33',
          light: '#F2EDE4',
          dark: '#0F1012',
        },
      },
      /**
       * Orbit Instrument design tokens (styles/globals.css defines the variables per theme).
       * Use these for new UI: bg-surface-1, border-line, text-ink-muted, bg-brand-tint ...
       */
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Poppins', 'Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.01em' }],
      },
      borderRadius: {
        panel: '1.125rem',
      },
      transitionTimingFunction: {
        orbit: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      spacing: {
        18: '4.5rem',
        88: '22rem',
        128: '32rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(15, 16, 18, 0.05)',
        card: '0 1px 2px rgba(15, 16, 18, 0.05), 0 8px 24px rgba(15, 16, 18, 0.05)',
        raised: '0 1px 2px rgba(15, 16, 18, 0.06), 0 12px 32px -12px rgba(15, 16, 18, 0.2)',
        panel: 'var(--fo-shadow-panel)',
        lift: 'var(--fo-shadow-lift)',
        glow: '0 0 0 1px rgba(241, 143, 16, 0.35), 0 8px 24px -12px rgba(241, 143, 16, 0.35)',
      },
      animation: {
        'spin-slow': 'spin 3s linear infinite',
        'slide-up': 'slideUp 0.3s ease-out',
        'rise-in': 'riseIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in-fast': 'fadeInFast 0.2s ease-out both',
      },
      keyframes: {
        slideUp: {
          '0%': { transform: 'translateY(100%)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        riseIn: {
          '0%': { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeInFast: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
