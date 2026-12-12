import type { ChartTheme } from './chart-theme';

/**
 * The light theme's chart colours as literal hex values, for the analysis PDF: it uses the light
 * values whatever theme is on screen, and jsPDF takes hex (Release 2 spec R30). Each value equals
 * the token's `:root` value in src/index.css; chart-theme.test.ts fails when they drift. The
 * palette lives outside chart-theme.ts, which keeps zero hard-coded colours.
 */
export const LIGHT_CHART_THEME: ChartTheme = {
  plan: '#4f46e5',
  planLate: '#7c3aed',
  actual: '#047857',
  forecast: '#0369a1',
  reference: '#52525b',
  later: '#dc2626',
  earlier: '#15803d',
  grid: '#e4e4e7',
  statusLine: '#b45309',
  card: '#ffffff',
  foreground: '#18181b',
  mutedForeground: '#52525b',
  border: '#e4e4e7',
};
