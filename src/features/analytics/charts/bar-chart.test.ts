import { describe, expect, it } from 'vitest';
import {
  drawSplitBar,
  drawStackedBarChart,
  drawWaterfallChart,
} from '@/features/analytics/charts/bar-chart';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';

const box = { x: 0, y: 0, width: 640, height: 320 };

describe('bar charts (R31 b–d)', () => {
  it('draws each waterfall step from the cumulative movement before it to the one after it', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(
      draw,
      box,
      {
        title: 'Finish movement by update',
        xTitle: 'Update',
        yTitle: 'Days since baseline',
        labels: ['BL-01', 'UP-01', 'UP-02'],
        cumulative: [0, -3, -1],
        highlight: { first: 2, last: 2 },
        format: (d) => `${d > 0 ? '+' : ''}${d} d`,
      },
      LIGHT_CHART_THEME,
    );
    // One point per bar, at the bar's end: -3 days sits lower on screen than -1 day.
    expect(layout.points.map((p) => p.title)).toEqual(['UP-01', 'UP-02']);
    expect(layout.points[0]!.y).toBeGreaterThan(layout.points[1]!.y);
    const fills = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args[4]);
    expect(fills).toEqual(
      expect.arrayContaining([LIGHT_CHART_THEME.later, LIGHT_CHART_THEME.earlier]),
    );
    const labels = draw.calls.filter((c) => c.op === 'text').map((c) => c.args[2]);
    expect(labels).toEqual(expect.arrayContaining(['-3 d', '+2 d']));
    expect(draw.calls.some((c) => c.op === 'strokeRect')).toBe(true);
  });

  it('outlines a stacked series so bars never differ by colour alone', () => {
    const draw = createRecordingDraw2D(640, 320);
    drawStackedBarChart(
      draw,
      box,
      {
        title: 'Critical activities by update',
        xTitle: 'Update',
        yTitle: 'Activities',
        labels: ['BL-01', 'UP-01'],
        series: [
          { label: 'Critical', color: 'later', outlined: false, values: [3, 4] },
          { label: 'Near critical', color: 'plan', outlined: true, values: [2, 1] },
        ],
      },
      LIGHT_CHART_THEME,
    );
    // Both near-critical segments are outlined (the legend swatch may add one more).
    expect(
      draw.calls.filter((c) => c.op === 'strokeRect' && c.args[4] === LIGHT_CHART_THEME.foreground)
        .length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('stacks the split from zero, part after part', () => {
    const draw = createRecordingDraw2D(640, 120);
    const layout = drawSplitBar(
      draw,
      { x: 0, y: 0, width: 640, height: 120 },
      {
        title: 'Progress and plan changes',
        parts: [
          { label: 'Progress', value: -5, color: 'actual', text: '-5 d' },
          { label: 'Plan changes', value: 2, color: 'plan', text: '+2 d' },
        ],
      },
      LIGHT_CHART_THEME,
    );
    expect(layout.points.map((p) => p.title)).toEqual(['Progress', 'Plan changes']);
  });

  it('colours a step down in later and a step up in earlier', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(
      draw,
      box,
      {
        title: 'Finish movement by update',
        xTitle: 'Update',
        yTitle: 'Days since baseline',
        labels: ['BL-01', 'UP-01', 'UP-02'],
        cumulative: [0, -3, -1],
        highlight: { first: 2, last: 2 },
        format: (d) => `${d > 0 ? '+' : ''}${d} d`,
      },
      LIGHT_CHART_THEME,
    );
    const barColors = [LIGHT_CHART_THEME.later, LIGHT_CHART_THEME.earlier];
    // Each bar is centred on its point; the legend swatches sit elsewhere.
    const bars = layout.points.map((point) =>
      draw.calls.find(
        (c) =>
          c.op === 'fillRect' &&
          barColors.includes(c.args[4] as string) &&
          Math.abs((c.args[0] as number) + (c.args[2] as number) / 2 - point.x) < 0.5,
      ),
    );
    expect(bars.map((c) => c?.args[4])).toEqual([
      LIGHT_CHART_THEME.later,
      LIGHT_CHART_THEME.earlier,
    ]);
  });

  it('draws no waterfall bar where either end is missing', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(
      draw,
      box,
      {
        title: 'Finish movement by update',
        xTitle: 'Update',
        yTitle: 'Days since baseline',
        labels: ['BL-01', 'UP-01', 'UP-02'],
        cumulative: [0, null, -2],
        highlight: { first: 2, last: 2 },
        format: (d) => `${d > 0 ? '+' : ''}${d} d`,
      },
      LIGHT_CHART_THEME,
    );
    expect(layout.points).toEqual([]);
    // Only the 'Later' and 'Earlier' legend swatches are filled in the bar colours.
    const barColors = [LIGHT_CHART_THEME.later, LIGHT_CHART_THEME.earlier];
    expect(
      draw.calls.filter((c) => c.op === 'fillRect' && barColors.includes(c.args[4] as string)),
    ).toHaveLength(2);
    expect(draw.calls.some((c) => c.op === 'strokeRect')).toBe(false);
  });

  it('starts each split part where the part before it ends', () => {
    const draw = createRecordingDraw2D(640, 120);
    const parts = [
      { label: 'Progress', value: -5, color: 'actual' as const, text: '-5 d' },
      { label: 'Plan changes', value: 2, color: 'plan' as const, text: '+2 d' },
    ];
    const layout = drawSplitBar(
      draw,
      { x: 0, y: 0, width: 640, height: 120 },
      { title: 'Progress and plan changes', parts },
      LIGHT_CHART_THEME,
    );
    // Each part's bar is centred on the bar's line; the legend swatches sit above it.
    const barOf = (index: number) =>
      draw.calls.find(
        (c) =>
          c.op === 'fillRect' &&
          c.args[4] === LIGHT_CHART_THEME[parts[index]!.color] &&
          Math.abs((c.args[1] as number) + (c.args[3] as number) / 2 - layout.points[index]!.y) <
            0.5,
      )!;
    const zero = draw.calls.find(
      (c) =>
        c.op === 'line' && c.args[0] === c.args[2] && c.args[4] === LIGHT_CHART_THEME.foreground,
    )!;
    const progress = barOf(0);
    const plan = barOf(1);
    const left = (c: typeof progress) => c.args[0] as number;
    const right = (c: typeof progress) => (c.args[0] as number) + (c.args[2] as number);
    // Progress runs from 0 to -5 days.
    expect(right(progress)).toBeCloseTo(zero.args[0] as number, 1);
    expect(left(progress)).toBeCloseTo(layout.points[0]!.x, 1);
    // Plan changes runs from -5 days, where Progress ends, to the sum, -3 days.
    expect(left(plan)).toBeCloseTo(layout.points[0]!.x, 1);
    expect(right(plan)).toBeCloseTo(layout.points[1]!.x, 1);
  });
});

describe('bar chart details (R30, R31)', () => {
  it("outlines the highlighted waterfall bar, the To member's", () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(
      draw,
      box,
      {
        title: 'Finish movement by update',
        xTitle: 'Update',
        yTitle: 'Days since baseline',
        labels: ['BL-01', 'UP-01', 'UP-02'],
        cumulative: [0, -3, -1],
        highlight: { first: 2, last: 2 },
        format: (d) => `${d} d`,
      },
      LIGHT_CHART_THEME,
    );
    const outlines = draw.calls.filter((c) => c.op === 'strokeRect' && c.args[5] === 1.5);
    expect(outlines).toHaveLength(1);
    const [x, , width] = outlines[0]!.args as number[];
    expect(x! + width! / 2).toBeCloseTo(layout.points[1]!.x);
  });

  it('outlines every bar of the chosen period and no other (D27)', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(
      draw,
      box,
      {
        title: 'Finish movement by update',
        xTitle: 'Update',
        yTitle: 'Days since baseline',
        labels: ['BL-01', 'UP-01', 'UP-02', 'UP-03'],
        cumulative: [0, -3, -1, -4],
        highlight: { first: 2, last: 3 },
        format: (d) => `${d} d`,
      },
      LIGHT_CHART_THEME,
    );
    const centres = draw.calls
      .filter((c) => c.op === 'strokeRect' && c.args[5] === 1.5)
      .map((c) => {
        const [x, , width] = c.args as number[];
        return x! + width! / 2;
      });
    expect(centres).toHaveLength(2);
    expect(centres[0]).toBeCloseTo(layout.points[1]!.x);
    expect(centres[1]).toBeCloseTo(layout.points[2]!.x);
  });

  it('outlines split parts after the first, so they never differ by colour alone (R30)', () => {
    const draw = createRecordingDraw2D(640, 160);
    drawSplitBar(
      draw,
      { x: 0, y: 0, width: 640, height: 160 },
      {
        title: 'Finish movement this period',
        parts: [
          { label: 'Progress', value: -2, color: 'actual', text: '-2 d' },
          { label: 'Plan changes', value: -5, color: 'plan', text: '-5 d' },
        ],
      },
      LIGHT_CHART_THEME,
    );
    const ops = draw.calls.map((c) => c.op);
    const planFill = draw.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[4] === LIGHT_CHART_THEME.plan && c.args[2] !== 10,
    );
    expect(planFill).toBeGreaterThan(-1);
    expect(draw.calls[planFill - 1]).toEqual({ op: 'setAlpha', args: [0.5] });
    expect(ops[planFill + 2]).toBe('strokeRect');
    expect(draw.calls[planFill + 2]!.args.slice(0, 4)).toEqual(
      draw.calls[planFill]!.args.slice(0, 4),
    );
    expect(draw.calls[planFill + 2]!.args[4]).toBe(LIGHT_CHART_THEME.foreground);
    const actualFill = draw.calls.findIndex(
      (c) => c.op === 'fillRect' && c.args[4] === LIGHT_CHART_THEME.actual && c.args[2] !== 10,
    );
    expect(draw.calls[actualFill - 1]!.op).not.toBe('setAlpha');
  });
});
