import { describe, expect, it } from 'vitest';
import { drawLineChart, type LineChartSpec } from '@/features/analytics/charts/line-chart';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';

const box = { x: 0, y: 0, width: 640, height: 320 };

describe('drawLineChart (R30, R31)', () => {
  it('draws each series with its dash and markers, breaks lines at gaps, and fills the band', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawLineChart(
      draw,
      box,
      {
        title: 'Progress curve',
        xTitle: 'Date',
        yTitle: '% complete',
        x: { kind: 'category', labels: ['BL-01', 'UP-01', 'UP-02'] },
        y: { kind: 'percent' },
        series: [
          {
            label: 'Planned (early)',
            color: 'plan',
            dash: null,
            marker: null,
            points: [
              { x: 0, y: 0, tooltip: [] },
              { x: 1, y: 50, tooltip: [] },
              { x: 2, y: 100, tooltip: [] },
            ],
          },
          {
            label: 'Planned (late)',
            color: 'planLate',
            dash: [2, 3],
            marker: null,
            points: [
              { x: 0, y: 0, tooltip: [] },
              { x: 1, y: 20, tooltip: [] },
              { x: 2, y: 90, tooltip: [] },
            ],
          },
          {
            label: 'Actual',
            color: 'actual',
            dash: null,
            marker: 'circle',
            points: [
              { x: 0, y: 0, tooltip: ['0 %'] },
              { x: 1, y: null, tooltip: [] },
              { x: 2, y: 40, tooltip: ['40 %'] },
            ],
          },
        ],
        band: { lower: 1, upper: 0, color: 'plan' },
      },
      LIGHT_CHART_THEME,
    );
    const polylines = draw.calls.filter((c) => c.op === 'polyline');
    expect(
      polylines.some(
        (c) =>
          c.args[1] === LIGHT_CHART_THEME.planLate &&
          (c.args[2] as { dash?: number[] })?.dash?.join() === '2,3',
      ),
    ).toBe(true);
    // The actual line breaks at the missing point, so it has no segment of its own.
    expect(polylines.filter((c) => c.args[1] === LIGHT_CHART_THEME.actual)).toHaveLength(0);
    expect(draw.calls.some((c) => c.op === 'setAlpha' && c.args[0] === 0.15)).toBe(true);
    expect(draw.calls.some((c) => c.op === 'fillPolygon')).toBe(true);
    expect(draw.calls.some((c) => c.op === 'text' && c.args[2] === 'Progress curve')).toBe(true);
    expect(layout.points.filter((p) => p.title === 'Actual')).toHaveLength(2);
  });

  it('returns the points in reading order, left to right, then top to bottom', () => {
    const spec: LineChartSpec = {
      title: 'Progress curve',
      xTitle: 'Date',
      yTitle: '% complete',
      x: { kind: 'category', labels: ['BL-01', 'UP-01', 'UP-02'] },
      y: { kind: 'percent' },
      series: [
        {
          label: 'Actual',
          color: 'actual',
          dash: null,
          marker: 'circle',
          points: [
            { x: 0, y: 0, tooltip: [] },
            { x: 1, y: 10, tooltip: [] },
            { x: 2, y: 40, tooltip: [] },
          ],
        },
        {
          label: 'Planned (early)',
          color: 'plan',
          dash: null,
          marker: null,
          points: [
            { x: 0, y: 5, tooltip: [] },
            { x: 1, y: 50, tooltip: [] },
            { x: 2, y: 100, tooltip: [] },
          ],
        },
      ],
    };
    const layout = drawLineChart(createRecordingDraw2D(640, 320), box, spec, LIGHT_CHART_THEME);
    expect(layout.points).toHaveLength(6);
    layout.points.slice(1).forEach((point, index) => {
      const before = layout.points[index]!;
      expect(point.x).toBeGreaterThanOrEqual(before.x);
      if (point.x === before.x) expect(point.y).toBeGreaterThan(before.y);
    });
  });
});
