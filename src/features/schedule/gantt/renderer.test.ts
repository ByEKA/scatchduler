// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';
import {
  GANTT_ROW_HEIGHT,
  renderGantt,
  renderTimescaleHeader,
  type GanttRow,
  type GanttScene,
} from '@/features/schedule/gantt/renderer';
import type { GanttTheme } from '@/features/schedule/gantt/theme';
import { createTimescale } from '@/features/schedule/gantt/timescale';
import { civilDaysFromYmd, dayOfWeekFromDays, MINUTES_PER_DAY } from '@/lib/civil-date';

const TEST_THEME: GanttTheme = {
  card: 'var(--card)',
  foreground: 'var(--foreground)',
  mutedForeground: 'var(--muted-foreground)',
  accent: 'var(--accent)',
  border: 'var(--border)',
  bar: 'var(--gantt-bar)',
  barProgress: 'var(--gantt-bar-progress)',
  critical: 'var(--gantt-critical)',
  criticalProgress: 'var(--gantt-critical-progress)',
  summary: 'var(--gantt-summary)',
  milestone: 'var(--gantt-milestone)',
  link: 'var(--gantt-link)',
  linkDriving: 'var(--gantt-link-driving)',
  weekend: 'var(--gantt-weekend)',
  statusLine: 'var(--gantt-status-line)',
  todayLine: 'var(--gantt-today-line)',
  gridLine: 'var(--gantt-grid-line)',
  baseline: 'var(--gantt-baseline)',
};

const origin = civilDaysFromYmd(2026, 1, 5) * MINUTES_PER_DAY; // Mon Jan 5, 2026

function isWeekend(dayMinute: number): boolean {
  const dow = dayOfWeekFromDays(Math.floor(dayMinute / MINUTES_PER_DAY));
  return dow === 0 || dow === 6;
}

describe('Gantt headless renderer (S10, S12)', () => {
  it('draws task bars, progress fill, critical coloring, milestones, WBS brackets, LOE bars, weekends, status and today lines', () => {
    const rows: GanttRow[] = [
      {
        key: 'wbs:w1',
        kind: 'wbs',
        activityType: null,
        start: origin,
        finish: origin + 10 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: true,
        isNearCritical: false,
        label: 'Phase 1',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a1',
        kind: 'activity',
        activityType: 'task',
        start: origin,
        finish: origin + 5 * MINUTES_PER_DAY,
        progressFinish: origin + 2 * MINUTES_PER_DAY,
        isCritical: true,
        isNearCritical: false,
        label: 'Excavation',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a2',
        kind: 'activity',
        activityType: 'finish_milestone',
        start: origin + 5 * MINUTES_PER_DAY,
        finish: origin + 5 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: false,
        isNearCritical: false,
        label: 'Handover',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a3',
        kind: 'activity',
        activityType: 'level_of_effort',
        start: origin,
        finish: origin + 8 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: false,
        isNearCritical: false,
        label: 'Site supervision',
        baselineStart: null,
        baselineFinish: null,
      },
    ];

    const scene: GanttScene = {
      rows,
      links: [],
      timescale: createTimescale('day', origin),
      scrollTop: 0,
      scrollLeft: 0,
      statusMinute: origin + 3 * MINUTES_PER_DAY,
      todayMinute: origin + 4 * MINUTES_PER_DAY,
      nonWorkingDays: isWeekend,
      show: { critical: true, links: true, drivingPath: null, baseline: false },
      selectedKey: 'act:a1',
      theme: TEST_THEME,
    };

    const draw = createRecordingDraw2D(640, 320);
    renderGantt(draw, scene);

    // Weekend band drawn
    expect(draw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.weekend)).toBe(
      true,
    );
    // Selected row accent drawn
    expect(draw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.accent)).toBe(
      true,
    );
    // Critical task bar + progress fill
    expect(draw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.critical)).toBe(
      true,
    );
    expect(
      draw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.criticalProgress),
    ).toBe(true);
    // Milestone 4-point diamond polygon
    expect(
      draw.calls.some(
        (c) =>
          c.op === 'fillPolygon' &&
          Array.isArray(c.args[0]) &&
          (c.args[0] as unknown[]).length === 4 &&
          c.args[1] === TEST_THEME.milestone,
      ),
    ).toBe(true);
    // WBS summary bracket end-caps
    expect(draw.calls.some((c) => c.op === 'fillPolygon' && c.args[1] === TEST_THEME.summary)).toBe(
      true,
    );
    // Status line (solid) and today line (dashed)
    expect(draw.calls.some((c) => c.op === 'line' && c.args[4] === TEST_THEME.statusLine)).toBe(
      true,
    );
    expect(
      draw.calls.some(
        (c) =>
          c.op === 'line' &&
          c.args[4] === TEST_THEME.todayLine &&
          Array.isArray((c.args[5] as { dash?: number[] } | undefined)?.dash),
      ),
    ).toBe(true);

    // Turning off show.critical switches critical task bar back to standard theme.bar
    const nonCritDraw = createRecordingDraw2D(640, 320);
    renderGantt(nonCritDraw, { ...scene, show: { ...scene.show, critical: false } });
    expect(
      nonCritDraw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.critical),
    ).toBe(false);
    expect(nonCritDraw.calls.some((c) => c.op === 'fillRect' && c.args[4] === TEST_THEME.bar)).toBe(
      true,
    );

    // Header renders two tiers cleanly
    const headerDraw = createRecordingDraw2D(640, 44);
    renderTimescaleHeader(headerDraw, scene.timescale, 0, TEST_THEME);
    expect(headerDraw.calls.some((c) => c.op === 'text' && c.args[2] === 'Jan 2026')).toBe(true);
  });

  it('culls 10,000 rows to the visible viewport in O(viewport rows)', () => {
    const rows: GanttRow[] = [];
    for (let i = 0; i < 10_000; i++) {
      rows.push({
        key: `act:${i}`,
        kind: 'activity',
        activityType: 'task',
        start: origin + (i % 20) * MINUTES_PER_DAY,
        finish: origin + ((i % 20) + 5) * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: i % 10 === 0,
        isNearCritical: false,
        label: `Activity ${i}`,
        baselineStart: null,
        baselineFinish: null,
      });
    }

    const draw = createRecordingDraw2D(800, 10 * GANTT_ROW_HEIGHT);
    renderGantt(draw, {
      rows,
      links: [],
      timescale: createTimescale('week', origin),
      scrollTop: 5000 * GANTT_ROW_HEIGHT,
      scrollLeft: 0,
      statusMinute: null,
      todayMinute: null,
      nonWorkingDays: isWeekend,
      show: { critical: true, links: true, drivingPath: null, baseline: false },
      selectedKey: null,
      theme: TEST_THEME,
    });

    expect(draw.calls.length).toBeLessThan(200);
  });

  it('contains zero hard-coded hex color literals in renderer.ts and theme.ts (S10)', () => {
    const rendererSrc = readFileSync(
      resolve(process.cwd(), 'src/features/schedule/gantt/renderer.ts'),
      'utf8',
    );
    const themeSrc = readFileSync(
      resolve(process.cwd(), 'src/features/schedule/gantt/theme.ts'),
      'utf8',
    );
    expect(rendererSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(themeSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('draws solid driving links, dashed non-driving links, and dims items outside driving-path spotlight', () => {
    const rows: GanttRow[] = [
      {
        key: 'act:a1',
        kind: 'activity',
        activityType: 'task',
        start: origin,
        finish: origin + 3 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: true,
        isNearCritical: false,
        label: 'A1',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a2',
        kind: 'activity',
        activityType: 'task',
        start: origin + 3 * MINUTES_PER_DAY,
        finish: origin + 6 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: true,
        isNearCritical: false,
        label: 'A2',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a3',
        kind: 'activity',
        activityType: 'task',
        start: origin + 1 * MINUTES_PER_DAY,
        finish: origin + 4 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: false,
        isNearCritical: false,
        label: 'A3',
        baselineStart: null,
        baselineFinish: null,
      },
    ];

    const links = [
      {
        id: 'r1',
        fromRow: 0,
        toRow: 1,
        type: 'FS' as const,
        fromMinute: origin + 3 * MINUTES_PER_DAY,
        toMinute: origin + 3 * MINUTES_PER_DAY,
        isDriving: true,
        isCritical: true,
      },
      {
        id: 'r2',
        fromRow: 0,
        toRow: 2,
        type: 'SS' as const,
        fromMinute: origin,
        toMinute: origin + 1 * MINUTES_PER_DAY,
        isDriving: false,
        isCritical: false,
      },
    ];

    const draw = createRecordingDraw2D(640, 200);
    renderGantt(draw, {
      rows,
      links,
      timescale: createTimescale('day', origin),
      scrollTop: 0,
      scrollLeft: 0,
      statusMinute: null,
      todayMinute: null,
      nonWorkingDays: isWeekend,
      show: {
        critical: true,
        links: true,
        drivingPath: new Set(['act:a1', 'act:a2', 'rel:r1']),
        baseline: false,
      },
      selectedKey: 'act:a2',
      theme: TEST_THEME,
    });

    // Driving link drawn solid with linkDriving color
    expect(
      draw.calls.some(
        (c) =>
          c.op === 'polyline' &&
          c.args[1] === TEST_THEME.linkDriving &&
          (c.args[2] as { dash?: number[] } | undefined)?.dash === undefined,
      ),
    ).toBe(true);

    // Non-driving link drawn dashed with link color
    expect(
      draw.calls.some(
        (c) =>
          c.op === 'polyline' &&
          c.args[1] === TEST_THEME.link &&
          Array.isArray((c.args[2] as { dash?: number[] } | undefined)?.dash),
      ),
    ).toBe(true);

    // Off-spotlight row and link dimmed via setAlpha
    expect(draw.calls.some((c) => c.op === 'setAlpha' && Number(c.args[0]) < 0.5)).toBe(true);

    // Hiding links skips all polyline draws
    const noLinksDraw = createRecordingDraw2D(640, 200);
    renderGantt(noLinksDraw, {
      rows,
      links,
      timescale: createTimescale('day', origin),
      scrollTop: 0,
      scrollLeft: 0,
      statusMinute: null,
      todayMinute: null,
      nonWorkingDays: isWeekend,
      show: { critical: true, links: false, drivingPath: null, baseline: false },
      selectedKey: null,
      theme: TEST_THEME,
    });
    expect(noLinksDraw.calls.some((c) => c.op === 'polyline')).toBe(false);
  });

  it('draws connector ports in Edit mode, ghost bar + badge on move/resize/progress, and rubber-band line + relationship badge on link-draw', () => {
    const rows: GanttRow[] = [
      {
        key: 'act:a1',
        kind: 'activity',
        activityType: 'task',
        start: origin,
        finish: origin + 3 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: false,
        isNearCritical: false,
        label: 'A1',
        baselineStart: null,
        baselineFinish: null,
      },
      {
        key: 'act:a2',
        kind: 'activity',
        activityType: 'task',
        start: origin + 3 * MINUTES_PER_DAY,
        finish: origin + 6 * MINUTES_PER_DAY,
        progressFinish: null,
        isCritical: false,
        isNearCritical: false,
        label: 'A2',
        baselineStart: null,
        baselineFinish: null,
      },
    ];

    const baseScene: GanttScene = {
      rows,
      links: [],
      timescale: createTimescale('day', origin),
      scrollTop: 0,
      scrollLeft: 0,
      statusMinute: null,
      todayMinute: null,
      nonWorkingDays: isWeekend,
      show: { critical: true, links: true, drivingPath: null, baseline: false },
      selectedKey: 'act:a1',
      hoveredRowKey: 'act:a2',
      editMode: true,
      theme: TEST_THEME,
    };

    // 1. Connector ports drawn on selected and hovered rows in Edit mode
    const portDraw = createRecordingDraw2D(640, 200);
    renderGantt(portDraw, baseScene);
    expect(
      portDraw.calls.filter((c) => c.op === 'strokeRect' && c.args[4] === TEST_THEME.linkDriving)
        .length,
    ).toBe(4);

    // 2. Ghost bar + badge label on bar-ghost overlay
    const ghostDraw = createRecordingDraw2D(640, 200);
    renderGantt(ghostDraw, {
      ...baseScene,
      interactionOverlay: {
        kind: 'bar-ghost',
        mode: 'bar-resize',
        rowIndex: 0,
        startMinute: origin,
        finishMinute: origin + 5 * MINUTES_PER_DAY,
        progressMinute: origin + 2 * MINUTES_PER_DAY,
        badgeLabel: '5 d',
      },
    });
    expect(ghostDraw.calls.some((c) => c.op === 'setAlpha' && c.args[0] === 0.45)).toBe(true);
    expect(ghostDraw.calls.some((c) => c.op === 'text' && c.args[2] === '5 d')).toBe(true);

    // 3. Rubber-band line + FS badge on link-draw overlay
    const linkDraw = createRecordingDraw2D(640, 200);
    renderGantt(linkDraw, {
      ...baseScene,
      interactionOverlay: {
        kind: 'link-draw',
        sourceRowIndex: 0,
        sourcePort: 'finish',
        fromX: 104,
        fromY: 16,
        toX: 88,
        toY: 48,
        targetRowIndex: 1,
        targetPort: 'start',
        relType: 'FS',
      },
    });
    expect(
      linkDraw.calls.some(
        (c) =>
          c.op === 'line' &&
          c.args[4] === TEST_THEME.linkDriving &&
          Array.isArray((c.args[5] as { dash?: number[] } | undefined)?.dash),
      ),
    ).toBe(true);
    expect(linkDraw.calls.some((c) => c.op === 'text' && c.args[2] === 'FS')).toBe(true);
  });
});

const THEME = TEST_THEME;
const DAY = MINUTES_PER_DAY;

function taskRow(overrides: Partial<GanttRow>): GanttRow {
  return {
    key: 'act:t1',
    kind: 'activity',
    activityType: 'task',
    start: 0,
    finish: DAY,
    progressFinish: null,
    isCritical: false,
    isNearCritical: false,
    label: 'Task',
    baselineStart: null,
    baselineFinish: null,
    ...overrides,
  };
}

function sceneWith(overrides: Partial<GanttScene>): GanttScene {
  return {
    rows: [],
    links: [],
    timescale: createTimescale('day', 0),
    scrollTop: 0,
    scrollLeft: 0,
    statusMinute: null,
    todayMinute: null,
    nonWorkingDays: () => false,
    show: { critical: true, links: false, drivingPath: null, baseline: false },
    selectedKey: null,
    theme: THEME,
    ...overrides,
  };
}

describe('Gantt baseline bars (R26)', () => {
  it('draws a 4 px baseline bar under a 12 px current bar while comparing (R26)', () => {
    const draw = createRecordingDraw2D(400, 64);
    renderGantt(
      draw,
      sceneWith({
        rows: [
          taskRow({ start: DAY, finish: 3 * DAY, baselineStart: DAY, baselineFinish: 2 * DAY }),
        ],
        show: { critical: true, links: false, drivingPath: null, baseline: true },
      }),
    );
    const rects = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args);
    expect(rects).toContainEqual([expect.any(Number), 5, expect.any(Number), 12, THEME.bar]);
    expect(rects).toContainEqual([expect.any(Number), 22, expect.any(Number), 4, THEME.baseline]);
  });
  it('draws rows as before when not comparing', () => {
    const draw = createRecordingDraw2D(400, 64);
    renderGantt(
      draw,
      sceneWith({
        rows: [
          taskRow({ start: DAY, finish: 3 * DAY, baselineStart: DAY, baselineFinish: 2 * DAY }),
        ],
      }),
    );
    const rects = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args);
    expect(rects).toContainEqual([expect.any(Number), 8, expect.any(Number), 16, THEME.bar]);
    expect(rects.some((r) => r[4] === THEME.baseline)).toBe(false);
  });
});

describe('Gantt timescale header labels', () => {
  const at = (year: number, month: number, day: number) =>
    civilDaysFromYmd(year, month, day) * MINUTES_PER_DAY;
  /** The bottom tier's labels (centred) and the top tier's (left-aligned), with their x. */
  function headerLabels(draw: ReturnType<typeof createRecordingDraw2D>) {
    const texts = draw.calls
      .filter((c) => c.op === 'text')
      .map((c) => ({
        x: c.args[0] as number,
        label: c.args[2] as string,
        align: (c.args[3] as { align?: string }).align,
      }));
    return {
      top: texts.filter((t) => t.align === 'left'),
      bottom: texts.filter((t) => t.align === 'center'),
    };
  }

  it('skips a bottom-tier label wider than its cell, and still labels every screen cell', () => {
    // Quarter cells about 9 px wide can't hold "Q1" (13 px + 4).
    const narrow = createRecordingDraw2D(400, 44);
    renderTimescaleHeader(narrow, createTimescale('quarter', at(2026, 1, 1), 0.1), 0, TEST_THEME);
    expect(headerLabels(narrow).bottom).toEqual([]);

    // On screen the cells are wide enough: 640 px of day zoom label all 20 days.
    const screen = createRecordingDraw2D(640, 44);
    renderTimescaleHeader(screen, createTimescale('day', at(2026, 1, 5)), 0, TEST_THEME);
    expect(headerLabels(screen).bottom).toHaveLength(20);
  });

  it('labels the cells only partly in view when asked, centred in their visible part', () => {
    // 04.01–14.03.2026 at 5 px a day: Jan −15…140, Feb 140…280, Mar 280…435 in a 345 px view.
    const timescale = createTimescale('month', at(2026, 1, 4), 5);
    const screen = createRecordingDraw2D(345, 44);
    renderTimescaleHeader(screen, timescale, 0, TEST_THEME);
    expect(headerLabels(screen).bottom.map((t) => t.label)).toEqual(['Jan', 'Feb']);

    const print = createRecordingDraw2D(345, 44);
    renderTimescaleHeader(print, timescale, 0, TEST_THEME, { labelPartialCells: true });
    expect(headerLabels(print).bottom).toEqual([
      { x: 70, label: 'Jan', align: 'center' },
      { x: 210, label: 'Feb', align: 'center' },
      { x: 312.5, label: 'Mar', align: 'center' },
    ]);

    // A left edge cell whose centre is out of view: Jan −95…60 from 20.01.
    const left = createRecordingDraw2D(345, 44);
    renderTimescaleHeader(left, createTimescale('month', at(2026, 1, 20), 5), 0, TEST_THEME, {
      labelPartialCells: true,
    });
    expect(headerLabels(left).bottom[0]).toEqual({ x: 30, label: 'Jan', align: 'center' });
  });

  it('leaves out a top-tier label that does not fit its visible part when labelling partial cells', () => {
    // Week zoom from 29.12.2025: "Dec 2025" (52 px) has only 36 px before January.
    const timescale = createTimescale('week', at(2025, 12, 29));
    const screen = createRecordingDraw2D(400, 44);
    renderTimescaleHeader(screen, timescale, 0, TEST_THEME);
    expect(headerLabels(screen).top.map((t) => t.label)).toEqual(['Dec 2025', 'Jan 2026']);

    const print = createRecordingDraw2D(400, 44);
    renderTimescaleHeader(print, timescale, 0, TEST_THEME, { labelPartialCells: true });
    expect(headerLabels(print).top).toEqual([{ x: 42, label: 'Jan 2026', align: 'left' }]);
  });
});
