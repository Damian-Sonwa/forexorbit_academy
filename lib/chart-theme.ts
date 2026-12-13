/**
 * Chart colours per theme (Midnight & Carrot). recharts takes literal colours rather than CSS
 * classes, so charts pick their palette from the current theme instead of relying on the dark-mode
 * class remaps. accent = the brand series (carrot orange; a deeper carrot in light so it holds 3:1 on white); strong / muted = neutral series; up / down are
 * market or pass/fail meaning only and must never be swapped for the brand accent.
 */
export const CHART_THEME = {
  light: {
    grid: '#e6dccb',
    axis: '#6b675f',
    tooltipBg: '#ffffff',
    tooltipBorder: '#d8c3a5',
    tooltipText: '#111b27',
    accent: '#c96f00', // deeper carrot: 3.6:1 as a graphic on white (the #f18f10 fill is 2.4:1)
    strong: '#111b27',
    muted: '#a6a29b',
    up: '#0f7a55',
    down: '#b4323b',
  },
  dark: {
    grid: 'rgba(216,195,165,0.12)',
    axis: '#a6a29b',
    tooltipBg: '#212327',
    tooltipBorder: 'rgba(216,195,165,0.2)',
    tooltipText: '#f3eee5',
    accent: '#F5A540',
    strong: '#f3eee5',
    muted: '#6e7682',
    up: '#3cc48f',
    down: '#f2656f',
  },
} as const;

export type ChartPalette = (typeof CHART_THEME)['light' | 'dark'];

export function chartPalette(isDark: boolean): ChartPalette {
  return CHART_THEME[isDark ? 'dark' : 'light'];
}

export function chartTooltipStyle(c: ChartPalette) {
  return { backgroundColor: c.tooltipBg, border: `1px solid ${c.tooltipBorder}`, borderRadius: '8px', color: c.tooltipText };
}
