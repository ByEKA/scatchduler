/** The chart colours a series, bar or rule can take (Release 2 spec R30, R31). */
export type ChartColor =
  | 'plan'
  | 'planLate'
  | 'actual'
  | 'forecast'
  | 'reference'
  | 'later'
  | 'earlier'
  | 'grid'
  | 'statusLine';

export interface ChartTheme extends Record<ChartColor, string> {
  card: string;
  foreground: string;
  mutedForeground: string;
  border: string;
}

/** The light palette with literal hex values, for the analysis PDF (Release 2 spec R30). */
export { LIGHT_CHART_THEME } from './chart-light-theme';

const TOKEN_NAMES: Record<keyof ChartTheme, string> = {
  plan: '--chart-plan',
  planLate: '--chart-plan-late',
  actual: '--chart-actual',
  forecast: '--chart-forecast',
  reference: '--chart-reference',
  later: '--chart-later',
  earlier: '--chart-earlier',
  grid: '--chart-grid',
  statusLine: '--gantt-status-line',
  card: '--card',
  foreground: '--foreground',
  mutedForeground: '--muted-foreground',
  border: '--border',
};

/**
 * Reads the chart colour tokens from CSS custom properties on `root` (defaults to
 * `document.documentElement`). Holds no hard-coded colour: a token that can't be read stays a
 * `var(...)` reference, as in the Gantt theme.
 */
export function readChartTheme(root?: Element): ChartTheme {
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : undefined);
  const style = target && typeof getComputedStyle === 'function' ? getComputedStyle(target) : null;

  const read = (token: string): string => {
    const value = style?.getPropertyValue(token).trim();
    return value && value.length > 0 ? value : `var(${token})`;
  };

  const theme = {} as ChartTheme;
  for (const field of Object.keys(TOKEN_NAMES) as Array<keyof ChartTheme>) {
    theme[field] = read(TOKEN_NAMES[field]);
  }
  return theme;
}
