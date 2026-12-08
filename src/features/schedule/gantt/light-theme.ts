import type { GanttTheme } from './theme';

/**
 * The light theme's Gantt colours as literal hex values, for the PDF report: its colours come from
 * the light theme's tokens whatever theme is on screen, and jsPDF takes hex (Release 1 spec R31).
 * Each value equals the token's `:root` value in src/index.css; theme.test.ts fails when they
 * drift. The palette lives outside theme.ts and renderer.ts, which keep zero hard-coded colours
 * (P4 core spec S10, renderer.test.ts); theme.ts re-exports it.
 */
export const LIGHT_GANTT_THEME: GanttTheme = {
  card: '#ffffff',
  foreground: '#18181b',
  mutedForeground: '#52525b',
  accent: '#ececef',
  border: '#e4e4e7',
  bar: '#4f46e5',
  barProgress: '#312e81',
  critical: '#dc2626',
  criticalProgress: '#991b1b',
  summary: '#3f3f46',
  milestone: '#4338ca',
  link: '#71717a',
  linkDriving: '#dc2626',
  weekend: '#f4f4f5',
  statusLine: '#b45309',
  todayLine: '#4f46e5',
  gridLine: '#e4e4e7',
  baseline: '#78716c',
};
