import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import {
  drawAxes,
  drawFrame,
  drawMarker,
  strokeOptions,
  type ChartBox,
  type ChartLayout,
  type ChartPoint,
  type LegendEntry,
  type MarkerShape,
} from './axes';
import type { ChartColor, ChartTheme } from './chart-theme';
import { categoryScale, formatChartDate, linearScale, timeScale, type Scale } from './scale';

export interface LineSeries {
  label: string;
  color: ChartColor;
  dash: number[] | null;
  marker: MarkerShape | null;
  /** `y: null` breaks the line. */
  points: ReadonlyArray<{ x: number; y: number | null; tooltip: string[] }>;
}

export interface LineChartSpec {
  title: string;
  xTitle: string;
  yTitle: string;
  x: { kind: 'category'; labels: string[] } | { kind: 'time'; domain: [number, number] };
  y: { kind: 'percent' } | { kind: 'time'; domain: [number, number] };
  series: LineSeries[];
  /** Series indices; the area between them is filled at alpha 0.15 (R31 e). */
  band?: { lower: number; upper: number; color: ChartColor };
  rules?: Array<{
    axis: 'x' | 'y';
    at: number;
    color: ChartColor;
    dash: number[] | null;
    label: string;
  }>;
}

const BAND_ALPHA = 0.15;
const SERIES_WIDTH = 2;
const RULE_WIDTH = 1.5;
/** Room around the plot for markers on its edges. */
const CLIP_MARGIN = 6;

function xScaleOf(spec: LineChartSpec, plot: ChartBox): Scale {
  const range = [plot.x, plot.x + plot.width] as const;
  if (spec.x.kind === 'time') return timeScale(spec.x.domain, range);
  const categories = categoryScale(spec.x.labels.length, range);
  return {
    map: categories.map,
    ticks: spec.x.labels.map((label, index) => ({ value: index, label })),
  };
}

function yScaleOf(spec: LineChartSpec, plot: ChartBox): Scale {
  const range = [plot.y + plot.height, plot.y] as const;
  const maxTicks = Math.max(2, Math.min(6, Math.floor(plot.height / 28)));
  if (spec.y.kind === 'time') return timeScale(spec.y.domain, range, maxTicks);
  return linearScale([0, 100], range, (value) => `${value} %`, maxTicks);
}

function xLabel(spec: LineChartSpec, x: number): string {
  if (spec.x.kind === 'time') return formatChartDate(x);
  return spec.x.labels[x] ?? '';
}

function yLabel(spec: LineChartSpec, y: number): string {
  if (spec.y.kind === 'time') return formatChartDate(y);
  return `${Math.round(y * 10) / 10} %`;
}

function isValue(y: number | null): y is number {
  return y !== null && Number.isFinite(y);
}

/**
 * The band's polygons. Series sampled at the same x values make one polygon per run where both
 * have a value; otherwise one polygon joins the upper series' values to the lower's, reversed.
 */
function bandPolygons(
  upper: LineSeries,
  lower: LineSeries,
  x: Scale,
  y: Scale,
): Array<Array<[number, number]>> {
  const at = (point: { x: number; y: number }): [number, number] => [
    x.map(point.x),
    y.map(point.y),
  ];
  const aligned =
    upper.points.length === lower.points.length &&
    upper.points.every((point, index) => point.x === lower.points[index]!.x);

  if (!aligned) {
    const top = upper.points.filter((p): p is typeof p & { y: number } => isValue(p.y)).map(at);
    const below = lower.points.filter((p): p is typeof p & { y: number } => isValue(p.y)).map(at);
    const polygon = [...top, ...below.reverse()];
    return polygon.length >= 3 ? [polygon] : [];
  }

  const polygons: Array<Array<[number, number]>> = [];
  let top: Array<[number, number]> = [];
  let below: Array<[number, number]> = [];
  const flush = () => {
    if (top.length >= 2) polygons.push([...top, ...below.reverse()]);
    top = [];
    below = [];
  };
  upper.points.forEach((point, index) => {
    const other = lower.points[index]!;
    if (isValue(point.y) && isValue(other.y)) {
      top.push(at({ x: point.x, y: point.y }));
      below.push(at({ x: other.x, y: other.y }));
    } else {
      flush();
    }
  });
  flush();
  return polygons;
}

function drawRule(
  draw: Draw2D,
  plot: ChartBox,
  x: Scale,
  y: Scale,
  rule: NonNullable<LineChartSpec['rules']>[number],
  theme: ChartTheme,
): void {
  const options = strokeOptions(RULE_WIDTH, rule.dash);
  if (rule.axis === 'y') {
    const py = y.map(rule.at);
    if (py < plot.y - 0.5 || py > plot.y + plot.height + 0.5) return;
    draw.line(plot.x, py, plot.x + plot.width, py, theme[rule.color], options);
    return;
  }
  const px = x.map(rule.at);
  if (px < plot.x - 0.5 || px > plot.x + plot.width + 0.5) return;
  draw.line(px, plot.y, px, plot.y + plot.height, theme[rule.color], options);
}

/**
 * Draws a line chart (R30, R31 a and e): each series as a line in its colour and dash, broken
 * where `y` is null, with its markers; the band between two series; and the rules (a status date
 * or a baseline finish). Series and rules are named in the legend, so they never differ by colour
 * alone. Returns one point per drawn value, titled with its series' label.
 */
export function drawLineChart(
  draw: Draw2D,
  box: ChartBox,
  spec: LineChartSpec,
  theme: ChartTheme,
): ChartLayout {
  const rules = spec.rules ?? [];
  const legend: LegendEntry[] = [
    ...spec.series.map((series): LegendEntry => ({
      label: series.label,
      color: series.color,
      dash: series.dash,
      marker: series.marker,
      swatch: 'line',
    })),
    ...rules.map((rule): LegendEntry => ({
      label: rule.label,
      color: rule.color,
      dash: rule.dash,
      marker: null,
      swatch: 'line',
    })),
  ];
  const plot = drawFrame(
    draw,
    box,
    { title: spec.title, xTitle: spec.xTitle, yTitle: spec.yTitle, legend },
    theme,
  );
  const x = xScaleOf(spec, plot);
  const y = yScaleOf(spec, plot);
  drawAxes(draw, plot, x, y, theme);

  draw.save();
  draw.clipRect(
    plot.x - CLIP_MARGIN,
    plot.y - CLIP_MARGIN,
    plot.width + 2 * CLIP_MARGIN,
    plot.height + 2 * CLIP_MARGIN,
  );

  const upper = spec.band === undefined ? undefined : spec.series[spec.band.upper];
  const lower = spec.band === undefined ? undefined : spec.series[spec.band.lower];
  if (spec.band !== undefined && upper !== undefined && lower !== undefined && draw.setAlpha) {
    const polygons = bandPolygons(upper, lower, x, y);
    if (polygons.length > 0) {
      draw.save();
      draw.setAlpha(BAND_ALPHA);
      for (const polygon of polygons) draw.fillPolygon(polygon, theme[spec.band.color]);
      draw.restore();
    }
  }

  for (const rule of rules) drawRule(draw, plot, x, y, rule, theme);

  const points: ChartPoint[] = [];
  for (const series of spec.series) {
    const color = theme[series.color];
    const options = strokeOptions(SERIES_WIDTH, series.dash);
    let run: Array<[number, number]> = [];
    const flush = () => {
      if (run.length >= 2) draw.polyline(run, color, options);
      // A lone value of a series without markers still shows, as a dot.
      else if (run.length === 1 && series.marker === null) {
        drawMarker(draw, 'circle', run[0]![0], run[0]![1], color);
      }
      run = [];
    };
    for (const point of series.points) {
      if (!isValue(point.y)) {
        flush();
        continue;
      }
      const px = x.map(point.x);
      const py = y.map(point.y);
      run.push([px, py]);
      points.push({
        x: px,
        y: py,
        title: series.label,
        lines:
          point.tooltip.length > 0
            ? [...point.tooltip]
            : [xLabel(spec, point.x), yLabel(spec, point.y)],
      });
    }
    flush();
  }

  for (const series of spec.series) {
    if (series.marker === null) continue;
    for (const point of series.points) {
      if (!isValue(point.y)) continue;
      drawMarker(draw, series.marker, x.map(point.x), y.map(point.y), theme[series.color]);
    }
  }
  draw.restore();

  // Reading order: left to right, then top to bottom; ties keep the series order.
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return { plot, points };
}
