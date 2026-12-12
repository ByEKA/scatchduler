import { expect, it } from 'vitest';
import { drawAxes, TICK_FONT } from '@/features/analytics/charts/axes';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';

it("keeps an x label at the plot's right edge inside the chart box (R30)", () => {
  // The frame leaves a 24-pt gutter right of the plot; a date label is wider than twice that.
  const draw = createRecordingDraw2D(640, 240);
  const plot = { x: 40, y: 20, width: 576, height: 180 };
  const x = {
    map: (value: number) => plot.x + value * plot.width,
    ticks: [
      { value: 0, label: '05.01.2026' },
      { value: 1, label: '09.01.2026' },
    ],
  };
  const y = { map: (value: number) => plot.y + plot.height - value, ticks: [] };
  drawAxes(draw, plot, x, y, LIGHT_CHART_THEME);
  const labels = draw.calls.filter((c) => c.op === 'text');
  expect(labels.map((c) => c.args[2])).toEqual(['05.01.2026', '09.01.2026']);
  for (const label of labels) {
    const [center, , text] = label.args as [number, number, string];
    expect(center + draw.measureText(text, TICK_FONT) / 2).toBeLessThanOrEqual(640);
  }
});
