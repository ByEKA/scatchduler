// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { readChartTheme, type ChartTheme } from '@/features/analytics/charts/chart-theme';

// Mirrors TOKEN_NAMES in chart-theme.ts; the Record type makes a new ChartTheme field a type error here.
const LIGHT_TOKENS: Record<keyof ChartTheme, string> = {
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

describe('chart theme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the PDF light palette equal to the light tokens', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
    const value = (token: string) => new RegExp(`${token}:\\s*([^;]+);`).exec(root)?.[1]?.trim();
    for (const field of Object.keys(LIGHT_TOKENS) as Array<keyof ChartTheme>) {
      expect(LIGHT_CHART_THEME[field], field).toBe(value(LIGHT_TOKENS[field]));
    }
  });

  it('holds no hex literal in chart-theme.ts', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/features/analytics/charts/chart-theme.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('reads every chart colour from its token', () => {
    // Each token reads as its own name, so a field read from the wrong token shows.
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (token: string) => ` value of ${token} `,
    }));
    const theme = readChartTheme({} as Element);
    for (const field of Object.keys(LIGHT_TOKENS) as Array<keyof ChartTheme>) {
      expect(theme[field], field).toBe(`value of ${LIGHT_TOKENS[field]}`);
    }
    expect(Object.keys(theme).sort()).toEqual(Object.keys(LIGHT_TOKENS).sort());
  });
});
