import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import {
  drawAxes,
  drawFrame,
  drawOutlinedRect,
  TICK_FONT,
  type ChartBox,
  type ChartLayout,
  type ChartPoint,
  type LegendEntry,
} from './axes';
import type { ChartColor, ChartTheme } from './chart-theme';
import { categoryScale, linearScale, niceExtent, type Scale } from './scale';

export interface WaterfallSpec {
  title: string;
  xTitle: string;
  yTitle: string;
  labels: string[];
  /** Days since the reference per member; [0] is 0. */
  cumulative: ReadonlyArray<number | null>;
  /** The chosen period's bars, `first` through `last` inclusive, are outlined (D27). */
  highlight: { first: number; last: number } | null;
  format(days: number): string;
}

export interface StackedBarSpec {
  title: string;
  xTitle: string;
  yTitle: string;
  labels: string[];
  series: Array<{ label: string; color: ChartColor; outlined: boolean; values: number[] }>;
}

export interface SplitBarSpec {
  title: string;
  parts: Array<{ label: string; value: number; color: ChartColor; text: string }>;
}

const MAX_BAR_WIDTH = 48;
const LABEL_GAP = 3;
const HIGHLIGHT_INSET = 2;

function isValue(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

/** The categories as an x scale whose ticks are the labels. */
function categoryAxis(labels: readonly string[], plot: ChartBox) {
  const categories = categoryScale(labels.length, [plot.x, plot.x + plot.width]);
  const scale: Scale = {
    map: categories.map,
    ticks: labels.map((label, index) => ({ value: index, label })),
  };
  return { scale, band: categories.band };
}

function yTickLimit(plot: ChartBox): number {
  return Math.max(2, Math.min(6, Math.floor(plot.height / 28)));
}

/**
 * A value domain that holds 0 and every value, with room for the value labels, widened to the
 * ticks; a domain without width becomes -1 to 1.
 */
function valueExtent(values: readonly number[], maxTicks: number): [number, number] {
  let lo = Math.min(0, ...values);
  let hi = Math.max(0, ...values);
  if (hi - lo === 0) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.15;
  return niceExtent([lo < 0 ? lo - pad : lo, hi > 0 ? hi + pad : hi], maxTicks);
}

const boxEntry = (entry: Omit<LegendEntry, 'dash' | 'marker' | 'swatch'>): LegendEntry => ({
  ...entry,
  dash: null,
  marker: null,
  swatch: 'box',
});

/**
 * The finish movement by update (R31 b). Bar i (i ≥ 1) runs from `cumulative[i − 1]` to
 * `cumulative[i]`: a negative step (later) in `later`, a positive one (earlier) in `earlier`, a
 * zero step as a 1-pt rule, each labelled with `format(step)`. No bar is drawn where either end is
 * null. The bars of the highlighted period are outlined. One point per bar, at the bar's end.
 */
export function drawWaterfallChart(
  draw: Draw2D,
  frameBox: ChartBox,
  spec: WaterfallSpec,
  theme: ChartTheme,
): ChartLayout {
  const plot = drawFrame(
    draw,
    frameBox,
    {
      title: spec.title,
      xTitle: spec.xTitle,
      yTitle: spec.yTitle,
      legend: [
        boxEntry({ label: 'Later', color: 'later' }),
        boxEntry({ label: 'Earlier', color: 'earlier' }),
      ],
    },
    theme,
  );
  const maxTicks = yTickLimit(plot);
  const extent = valueExtent(spec.cumulative.filter(isValue), maxTicks);
  const y = linearScale(
    extent,
    [plot.y + plot.height, plot.y],
    (days) => spec.format(days),
    maxTicks,
  );
  const x = categoryAxis(spec.labels, plot);
  drawAxes(draw, plot, x.scale, y, theme);

  const zero = y.map(0);
  draw.line(plot.x, zero, plot.x + plot.width, zero, theme.foreground, { width: 1 });

  const barWidth = Math.max(2, Math.min(MAX_BAR_WIDTH, x.band * 0.6));
  const reference = spec.labels[0] ?? '';
  const points: ChartPoint[] = [];
  for (let i = 1; i < spec.cumulative.length; i++) {
    const start = spec.cumulative[i - 1];
    const end = spec.cumulative[i];
    if (!isValue(start) || !isValue(end)) continue;
    const step = end - start;
    const left = x.scale.map(i) - barWidth / 2;
    const y0 = y.map(start);
    const y1 = y.map(end);
    const top = Math.min(y0, y1);
    const height = Math.abs(y1 - y0);

    if (step === 0) {
      draw.line(left, y1, left + barWidth, y1, theme.reference, { width: 1 });
    } else {
      draw.fillRect(left, top, barWidth, height, step < 0 ? theme.later : theme.earlier);
    }
    if (spec.highlight !== null && i >= spec.highlight.first && i <= spec.highlight.last) {
      const outline = Math.max(height, 2);
      draw.strokeRect(
        left - HIGHLIGHT_INSET,
        (step === 0 ? y1 - 1 : top) - HIGHLIGHT_INSET,
        barWidth + 2 * HIGHLIGHT_INSET,
        outline + 2 * HIGHLIGHT_INSET,
        theme.foreground,
        1.5,
      );
    }
    // The label sits past the bar's end: below a step down, above a step up.
    const below = step < 0;
    draw.text(x.scale.map(i), below ? y1 + LABEL_GAP + 1 : y1 - LABEL_GAP - 1, spec.format(step), {
      color: theme.foreground,
      font: TICK_FONT,
      align: 'center',
      baseline: below ? 'top' : 'bottom',
    });
    points.push({
      x: x.scale.map(i),
      y: y1,
      title: spec.labels[i] ?? '',
      lines: [spec.format(step), `${spec.format(end)} since ${reference}`],
    });
  }
  return { plot, points };
}

/**
 * Stacked bars per category (R31 d). A series with `outlined: true` is filled at alpha 0.5 with a
 * 1-pt foreground outline, so bars don't differ by colour alone. One point per category, at the
 * top of its stack.
 */
export function drawStackedBarChart(
  draw: Draw2D,
  frameBox: ChartBox,
  spec: StackedBarSpec,
  theme: ChartTheme,
): ChartLayout {
  const plot = drawFrame(
    draw,
    frameBox,
    {
      title: spec.title,
      xTitle: spec.xTitle,
      yTitle: spec.yTitle,
      legend: spec.series.map((series) =>
        boxEntry({ label: series.label, color: series.color, outlined: series.outlined }),
      ),
    },
    theme,
  );
  const value = (series: StackedBarSpec['series'][number], index: number): number => {
    const raw = series.values[index];
    return isValue(raw) && raw > 0 ? raw : 0;
  };
  const totals = spec.labels.map((_, index) =>
    spec.series.reduce((sum, series) => sum + value(series, index), 0),
  );
  const max = Math.max(1, ...totals);
  // Counts: a tick limit of at most max + 1 keeps the ticks on whole numbers.
  const maxTicks = Math.max(2, Math.min(yTickLimit(plot), Math.ceil(max) + 1));
  const extent = niceExtent([0, max], maxTicks);
  const y = linearScale(extent, [plot.y + plot.height, plot.y], (count) => String(count), maxTicks);
  const x = categoryAxis(spec.labels, plot);
  drawAxes(draw, plot, x.scale, y, theme);

  const barWidth = Math.max(2, Math.min(MAX_BAR_WIDTH, x.band * 0.6));
  const points: ChartPoint[] = [];
  spec.labels.forEach((label, index) => {
    const left = x.scale.map(index) - barWidth / 2;
    let base = 0;
    for (const series of spec.series) {
      const count = value(series, index);
      if (count === 0) continue;
      const bottom = y.map(base);
      const top = y.map(base + count);
      const color = theme[series.color];
      if (series.outlined) {
        drawOutlinedRect(draw, left, top, barWidth, bottom - top, color, theme);
      } else {
        draw.fillRect(left, top, barWidth, bottom - top, color);
      }
      base += count;
    }
    points.push({
      x: x.scale.map(index),
      y: y.map(base),
      title: label,
      lines: spec.series.map((series) => `${series.label}: ${value(series, index)}`),
    });
  });
  return { plot, points };
}

const SPLIT_BAR_HEIGHT = 24;
const SPLIT_SIDE_MARGIN = 12;

/**
 * One horizontal bar (R31 c): the parts stack from zero, part after part, so the bar ends at
 * their sum. A part that turns back over the one before it is drawn at half height, so both stay
 * visible. Parts after the first are outlined, so they never differ by colour alone (R30). Each
 * part's text sits at its end, above and below the bar in turn. One point per part.
 */
export function drawSplitBar(
  draw: Draw2D,
  frameBox: ChartBox,
  spec: SplitBarSpec,
  theme: ChartTheme,
): ChartLayout {
  const frame = drawFrame(
    draw,
    frameBox,
    {
      title: spec.title,
      xTitle: '',
      yTitle: '',
      legend: spec.parts.map((part, index) =>
        boxEntry({ label: part.label, color: part.color, outlined: index > 0 }),
      ),
    },
    theme,
  );
  // The bar has no value axis, so it takes the frame's full width.
  const plot: ChartBox = {
    x: frameBox.x + SPLIT_SIDE_MARGIN,
    y: frame.y,
    width: Math.max(0, frameBox.width - 2 * SPLIT_SIDE_MARGIN),
    height: frame.height,
  };

  const ends: number[] = [];
  let sum = 0;
  for (const part of spec.parts) {
    sum += isValue(part.value) ? part.value : 0;
    ends.push(sum);
  }
  let lo = Math.min(0, ...ends);
  let hi = Math.max(0, ...ends);
  if (hi - lo === 0) {
    lo = -1;
    hi = 1;
  }
  const pad = (hi - lo) * 0.1;
  const x = linearScale([lo - pad, hi + pad], [plot.x, plot.x + plot.width], String);

  const barHeight = Math.min(SPLIT_BAR_HEIGHT, plot.height / 2);
  const centerY = plot.y + plot.height / 2;
  const barTop = centerY - barHeight / 2;
  const zero = x.map(0);
  draw.line(zero, barTop - 6, zero, barTop + barHeight + 6, theme.foreground, { width: 1 });

  const points: ChartPoint[] = [];
  spec.parts.forEach((part, index) => {
    const start = index === 0 ? 0 : ends[index - 1]!;
    const end = ends[index]!;
    const x0 = x.map(start);
    const x1 = x.map(end);
    const color = theme[part.color];
    const previous = index === 0 ? 0 : (spec.parts[index - 1]?.value ?? 0);
    const turnsBack = previous * part.value < 0;
    const height = turnsBack ? barHeight / 2 : barHeight;
    const top = centerY - height / 2;
    if (end === start) {
      draw.line(x1, top, x1, top + height, color, { width: 1 });
    } else if (index > 0) {
      drawOutlinedRect(draw, Math.min(x0, x1), top, Math.abs(x1 - x0), height, color, theme);
    } else {
      draw.fillRect(Math.min(x0, x1), top, Math.abs(x1 - x0), height, color);
    }

    const above = index % 2 === 0;
    const halfWidth = draw.measureText(part.text, TICK_FONT) / 2;
    const textX = Math.min(
      Math.max(x1, frameBox.x + halfWidth),
      frameBox.x + frameBox.width - halfWidth,
    );
    draw.text(textX, above ? barTop - LABEL_GAP : barTop + barHeight + LABEL_GAP, part.text, {
      color: theme.foreground,
      font: TICK_FONT,
      align: 'center',
      baseline: above ? 'bottom' : 'top',
    });
    points.push({ x: x1, y: centerY, title: part.label, lines: [part.text] });
  });
  return { plot, points };
}
