// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIGHT_GANTT_THEME, type GanttTheme } from '@/features/schedule/gantt/theme';

// Mirrors TOKEN_NAMES in theme.ts; the Record type makes a new GanttTheme field a type error here.
const LIGHT_TOKENS: Record<keyof GanttTheme, string> = {
  card: '--card',
  foreground: '--foreground',
  mutedForeground: '--muted-foreground',
  accent: '--accent',
  border: '--border',
  bar: '--gantt-bar',
  barProgress: '--gantt-bar-progress',
  critical: '--gantt-critical',
  criticalProgress: '--gantt-critical-progress',
  summary: '--gantt-summary',
  milestone: '--gantt-milestone',
  link: '--gantt-link',
  linkDriving: '--gantt-link-driving',
  weekend: '--gantt-weekend',
  statusLine: '--gantt-status-line',
  todayLine: '--gantt-today-line',
  gridLine: '--gantt-grid-line',
  baseline: '--gantt-baseline',
};

describe('Gantt theme', () => {
  it('keeps the PDF light palette equal to the light tokens', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
    const value = (token: string) => new RegExp(`${token}:\\s*([^;]+);`).exec(root)?.[1]?.trim();
    expect(LIGHT_GANTT_THEME.bar).toBe(value('--gantt-bar'));
    expect(LIGHT_GANTT_THEME.baseline).toBe(value('--gantt-baseline'));
    expect(LIGHT_GANTT_THEME.card).toBe(value('--card'));
    expect(LIGHT_GANTT_THEME.statusLine).toBe(value('--gantt-status-line'));
    for (const field of Object.keys(LIGHT_TOKENS) as Array<keyof GanttTheme>) {
      expect(LIGHT_GANTT_THEME[field], field).toBe(value(LIGHT_TOKENS[field]));
    }
  });
});
