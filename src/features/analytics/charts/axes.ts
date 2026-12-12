import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import type { ChartColor, ChartTheme } from './chart-theme';
import type { Scale } from './scale';

export interface ChartBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChartPoint {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

/** The plot area and the points a tooltip can show, in reading order. */
export interface ChartLayout {
  plot: ChartBox;
  points: ChartPoint[];
}

export type MarkerShape = 'circle' | 'square' | 'diamond' | 'triangle';

export interface LegendEntry {
  label: string;
  color: ChartColor;
  dash: number[] | null;
  marker: MarkerShape | null;
  swatch: 'line' | 'box';
  /** A box swatch drawn as an outlined series is: half-transparent with a foreground outline. */
  outlined?: boolean;
}

// The Gantt's typeface (Release 2 plan Task 8: 600 11px for titles, 400 10px for ticks).
const FONT_FAMILY = 'Inter Variable, ui-sans-serif, system-ui, sans-serif';
export const TITLE_FONT = `600 11px ${FONT_FAMILY}`;
export const TICK_FONT = `400 10px ${FONT_FAMILY}`;

const TITLE_HEIGHT = 18;
const LEGEND_ROW_HEIGHT = 14;
const AXIS_TITLE_HEIGHT = 16;
const X_TICK_HEIGHT = 18;
const LINE_SWATCH_WIDTH = 18;
const BOX_SWATCH_SIZE = 10;
const RIGHT_GUTTER = 24;
/** Alpha of an outlined series' fill (plan Task 8, "Bars"). */
export const OUTLINED_FILL_ALPHA = 0.5;

/** Fills a rectangle at half alpha with a 1-pt foreground outline, so it never differs by colour alone. */
export function drawOutlinedRect(
  draw: Draw2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  theme: ChartTheme,
): void {
  draw.save();
  draw.setAlpha?.(OUTLINED_FILL_ALPHA);
  draw.fillRect(x, y, width, height, color);
  draw.restore();
  draw.strokeRect(x, y, width, height, theme.foreground, 1);
}

/** Stroke options for a series, rule or swatch: its width, and its dash when it has one. */
export function strokeOptions(
  width: number,
  dash: number[] | null,
): { width: number; dash?: number[] } {
  return dash === null ? { width } : { width, dash };
}

function drawSwatch(
  draw: Draw2D,
  entry: LegendEntry,
  x: number,
  centerY: number,
  theme: ChartTheme,
): number {
  const color = theme[entry.color];
  if (entry.swatch === 'line') {
    // A line, not a polyline: a legend swatch never counts as a drawn series.
    draw.line(x, centerY, x + LINE_SWATCH_WIDTH, centerY, color, strokeOptions(2, entry.dash));
    if (entry.marker !== null) {
      drawMarker(draw, entry.marker, x + LINE_SWATCH_WIDTH / 2, centerY, color);
    }
    return LINE_SWATCH_WIDTH;
  }
  const top = centerY - BOX_SWATCH_SIZE / 2;
  if (entry.outlined === true) {
    drawOutlinedRect(draw, x, top, BOX_SWATCH_SIZE, BOX_SWATCH_SIZE, color, theme);
  } else {
    draw.fillRect(x, top, BOX_SWATCH_SIZE, BOX_SWATCH_SIZE, color);
  }
  return BOX_SWATCH_SIZE;
}

/** Draws the legend in rows from `top`, wrapping at the box's width; returns the y below it. */
function drawLegend(
  draw: Draw2D,
  box: ChartBox,
  top: number,
  entries: readonly LegendEntry[],
  theme: ChartTheme,
): number {
  let x = box.x;
  let centerY = top + LEGEND_ROW_HEIGHT / 2;
  for (const entry of entries) {
    const swatchWidth = entry.swatch === 'line' ? LINE_SWATCH_WIDTH : BOX_SWATCH_SIZE;
    const width = swatchWidth + 4 + draw.measureText(entry.label, TICK_FONT);
    if (x > box.x && x + width > box.x + box.width) {
      x = box.x;
      centerY += LEGEND_ROW_HEIGHT;
    }
    drawSwatch(draw, entry, x, centerY, theme);
    draw.text(x + swatchWidth + 4, centerY, entry.label, {
      color: theme.foreground,
      font: TICK_FONT,
      align: 'left',
      baseline: 'middle',
    });
    x += width + 14;
  }
  return centerY + LEGEND_ROW_HEIGHT / 2 + 4;
}

/**
 * Fills the chart's card, draws its title, legend and axis titles, and returns the plot area left
 * for the data: the y title sits above the plot (Draw2D draws no rotated text), the x title below
 * the tick labels, and the left gutter fits a `DD.MM.YYYY` tick label.
 */
export function drawFrame(
  draw: Draw2D,
  box: ChartBox,
  options: { title: string; xTitle: string; yTitle: string; legend: LegendEntry[] },
  theme: ChartTheme,
): ChartBox {
  draw.fillRect(box.x, box.y, box.width, box.height, theme.card);

  let top = box.y;
  if (options.title !== '') {
    draw.text(box.x, top, options.title, {
      color: theme.foreground,
      font: TITLE_FONT,
      align: 'left',
      baseline: 'top',
    });
    top += TITLE_HEIGHT;
  }
  if (options.legend.length > 0) {
    top = drawLegend(draw, box, top, options.legend, theme);
  }
  if (options.yTitle !== '') {
    draw.text(box.x, top, options.yTitle, {
      color: theme.mutedForeground,
      font: TITLE_FONT,
      align: 'left',
      baseline: 'top',
    });
    top += AXIS_TITLE_HEIGHT;
  }
  // Room for half of the top tick label.
  top += 6;

  const left = box.x + draw.measureText('00.00.0000', TICK_FONT) + 10;
  const right = box.x + box.width - RIGHT_GUTTER;
  let bottom = box.y + box.height;
  if (options.xTitle !== '') {
    draw.text((left + right) / 2, bottom, options.xTitle, {
      color: theme.mutedForeground,
      font: TITLE_FONT,
      align: 'center',
      baseline: 'bottom',
    });
    bottom -= AXIS_TITLE_HEIGHT;
  }
  bottom -= X_TICK_HEIGHT;

  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * Draws the y grid lines with their labels, the x base line, and the x ticks with their labels;
 * an x label that would overlap the one before it is left out.
 */
export function drawAxes(
  draw: Draw2D,
  plot: ChartBox,
  x: Scale,
  y: Scale,
  theme: ChartTheme,
): void {
  const bottom = plot.y + plot.height;
  const right = plot.x + plot.width;

  for (const tick of y.ticks) {
    const py = y.map(tick.value);
    if (py < plot.y - 0.5 || py > bottom + 0.5) continue;
    draw.line(plot.x, py, right, py, theme.grid, { width: 1 });
    draw.text(plot.x - 6, py, tick.label, {
      color: theme.mutedForeground,
      font: TICK_FONT,
      align: 'right',
      baseline: 'middle',
    });
  }

  draw.line(plot.x, bottom, right, bottom, theme.mutedForeground, { width: 1 });

  let lastLabelEnd = Number.NEGATIVE_INFINITY;
  for (const tick of x.ticks) {
    const px = x.map(tick.value);
    if (px < plot.x - 0.5 || px > right + 0.5) continue;
    draw.line(px, bottom, px, bottom + 4, theme.mutedForeground, { width: 1 });
    const halfWidth = draw.measureText(tick.label, TICK_FONT) / 2;
    // A label at the plot's right edge moves left so it stays inside the chart's box.
    const center = Math.min(px, right + RIGHT_GUTTER - halfWidth);
    if (center - halfWidth < lastLabelEnd + 6) continue;
    draw.text(center, bottom + 6, tick.label, {
      color: theme.mutedForeground,
      font: TICK_FONT,
      align: 'center',
      baseline: 'top',
    });
    lastLabelEnd = center + halfWidth;
  }
}

const MARKER_RADIUS = 4;

function circlePoints(x: number, y: number, radius: number): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    points.push([x + radius * Math.cos(angle), y + radius * Math.sin(angle)]);
  }
  return points;
}

/** Draws a point marker; Draw2D has no arc, so a circle is a 12-sided polygon. */
export function drawMarker(
  draw: Draw2D,
  shape: MarkerShape,
  x: number,
  y: number,
  color: string,
): void {
  const r = MARKER_RADIUS;
  switch (shape) {
    case 'circle':
      draw.fillPolygon(circlePoints(x, y, r - 0.5), color);
      return;
    case 'square':
      draw.fillRect(x - r + 0.5, y - r + 0.5, 2 * r - 1, 2 * r - 1, color);
      return;
    case 'diamond':
      draw.fillPolygon(
        [
          [x, y - r - 0.5],
          [x + r + 0.5, y],
          [x, y + r + 0.5],
          [x - r - 0.5, y],
        ],
        color,
      );
      return;
    case 'triangle':
      draw.fillPolygon(
        [
          [x, y - r - 0.5],
          [x + r + 0.5, y + r - 0.5],
          [x - r - 0.5, y + r - 0.5],
        ],
        color,
      );
      return;
  }
}
