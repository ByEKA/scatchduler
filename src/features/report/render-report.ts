import type { jsPDF } from 'jspdf';
import type { WallClock } from '@/data/schedule-types';
import {
  formatPercent,
  formatScheduleDate,
  formatScheduleDateTime,
  formatWorkingDays,
} from '@/features/schedule/format-schedule';
import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import {
  GANTT_HEADER_HEIGHT,
  GANTT_ROW_HEIGHT,
  renderGantt,
  renderTimescaleHeader,
  type GanttRow,
} from '@/features/schedule/gantt/renderer';
import { LIGHT_GANTT_THEME } from '@/features/schedule/gantt/theme';
import {
  createTimescale,
  PX_PER_DAY,
  type GanttZoom,
  type Timescale,
} from '@/features/schedule/gantt/timescale';
import {
  ACTIVITY_STATUS_LABELS,
  GRID_COLUMN_HEADERS,
  type GridColumnId,
} from '@/features/schedule/grid-views';
import type { VisibleRow } from '@/features/schedule/rows';
import { MINUTES_PER_DAY, wallClockToCivilMinutes } from '@/lib/civil-date';
import { PdfDraw2D } from './pdf-draw2d';
import {
  PAGE_SIZES_PT,
  REPORT_LAYOUT,
  rowsPerPage,
  type PaperSize,
  type ReportModel,
  type ReportPage,
  type ReportSummary,
} from './report-model';

/** What the report prints around its model: the header and footer lines (Release 1 spec R29). */
export interface ReportContext {
  paper: PaperSize;
  projectCode: string;
  projectName: string;
  scheduleName: string;
  scheduleCode: string;
  statusDate: WallClock | null;
  comparedWith: { name: string; code: string } | null;
  printedAt: WallClock;
  unsaved: boolean;
  brandName: string;
}

// Colours come from the light theme's tokens whatever theme is on screen (R31).
const THEME = LIGHT_GANTT_THEME;
const ELLIPSIS = '…';
const NO_COMPARISON = 'No schedule compared';

// Page chrome draws through a PdfDraw2D at scale 1, so a CSS `px` size is a point size.
function font(size: number, weight: 400 | 600 = 400): string {
  return `${weight} ${size}px Inter`;
}

const TITLE_FONT = font(11, 600);
const SUBTITLE_FONT = font(9);
const FIGURE_LABEL_FONT = font(9);
const FIGURE_VALUE_FONT = font(9, 600);
const SECTION_FONT = font(10, 600);
const SUMMARY_TABLE_FONT = font(8);
const SUMMARY_TABLE_HEADER_FONT = font(8, 600);
const TABLE_FONT = font(7);
const TABLE_BOLD_FONT = font(7, 600);
const FOOTER_FONT = font(7);
const FOOTER_BOLD_FONT = font(7, 600);
const RULE_WIDTH = 0.5;

// Table pages: the columns take up to 45 % of the content width, the Gantt the rest. The name
// column flexes, but keeps a readable minimum when the view's other columns need more than 45 %.
const TABLE_SHARE = 0.45;
const CODE_WIDTH = 60;
const COLUMN_WIDTH = 52;
const NAME_MIN_WIDTH = 96;
const CELL_PADDING = 2.5;
/** Right-aligned numbers keep a wider gap from the left-aligned column after them. */
const NUMBER_PADDING = 4;
const INDENT_PER_LEVEL = 6;
const MAX_INDENT = 24;
const HEADER_LINE_GAP = 8.5;
const RIGHT_ALIGNED: ReadonlySet<GridColumnId> = new Set<GridColumnId>([
  'duration',
  'totalFloat',
  'percent',
  'remaining',
  'startVariance',
  'finishVariance',
]);

// The Gantt rows are drawn at the table's row height. The timescale header is drawn at the
// screen's 44 px header height scaled into the 28 pt column header, so its labels print at 7 pt
// like the column headers; it gets its own timescale with the same origin and the same points per
// day as the rows.
const GANTT_SCALE = REPORT_LAYOUT.rowHeight / GANTT_ROW_HEIGHT;
const TIMESCALE_SCALE = REPORT_LAYOUT.tableHeaderHeight / GANTT_HEADER_HEIGHT;
/** Renderer pixels left free at each end of the span, so end milestones aren't clipped. */
const GANTT_EDGE_PX = 8;
/** Coarse first, so a tie picks the zoom with fewer tier labels. */
const ZOOMS: readonly GanttZoom[] = ['quarter', 'month', 'week', 'day'];

// Summary page.
const FIGURE_ROW_HEIGHT = 18;
const FIGURE_VALUE_X = 150;
const FIGURE_TABLE_WIDTH = 460;
const SLIP_ROW_HEIGHT = 16;
const SLIP_TABLE_MAX_WIDTH = 620;
const SLIP_COLUMNS = [
  { label: GRID_COLUMN_HEADERS.code, width: 80, align: 'left' },
  { label: GRID_COLUMN_HEADERS.name, width: 0, align: 'left' },
  { label: GRID_COLUMN_HEADERS.blFinish, width: 72, align: 'left' },
  { label: GRID_COLUMN_HEADERS.finish, width: 72, align: 'left' },
  { label: GRID_COLUMN_HEADERS.finishVariance, width: 64, align: 'right' },
] as const;

const LEGEND = {
  current: 'Current',
  progress: 'Progress',
  critical: 'Critical',
  baseline: 'Baseline',
  summary: 'WBS summary',
  milestone: 'Milestone',
  statusDate: 'Status date',
} as const;
const LEGEND_SWATCH = 10;
const LEGEND_GAP = 4;
const LEGEND_ITEM_GAP = 10;
const FOOTER_GROUP_GAP = 16;

interface PageFrame {
  width: number;
  height: number;
  left: number;
  right: number;
  contentWidth: number;
  headerTop: number;
  tableTop: number;
  bodyTop: number;
  footerTop: number;
}

function pageFrame(paper: PaperSize): PageFrame {
  const { width, height } = PAGE_SIZES_PT[paper];
  const { margin, headerHeight, footerHeight, tableHeaderHeight } = REPORT_LAYOUT;
  return {
    width,
    height,
    left: margin,
    right: width - margin,
    contentWidth: width - 2 * margin,
    headerTop: margin,
    tableTop: margin + headerHeight,
    bodyTop: margin + headerHeight + tableHeaderHeight,
    footerTop: height - margin - footerHeight,
  };
}

/**
 * `value` as it fits in `width` at `fontSpec`: whole, or cut at a character and ended with "…".
 * It measures the embedded font, and cuts by code point, so Turkish letters stay whole.
 */
function fitText(draw: Draw2D, value: string, width: number, fontSpec: string): string {
  if (width <= 0 || value === '') return '';
  if (draw.measureText(value, fontSpec) <= width) return value;
  const chars = Array.from(value);
  const cut = (count: number) => `${chars.slice(0, count).join('').trimEnd()}${ELLIPSIS}`;
  let low = 0;
  let high = chars.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (draw.measureText(cut(middle), fontSpec) <= width) low = middle;
    else high = middle - 1;
  }
  if (low > 0) return cut(low);
  return draw.measureText(ELLIPSIS, fontSpec) <= width ? ELLIPSIS : '';
}

/** A column header on one line, or split at a space onto two, each line fitted to `width`. */
function headerLines(draw: Draw2D, label: string, width: number, fontSpec: string): string[] {
  if (draw.measureText(label, fontSpec) <= width) return [label];
  const words = label.split(' ');
  if (words.length < 2) return [fitText(draw, label, width, fontSpec)];
  let split = 1;
  while (
    split < words.length - 1 &&
    draw.measureText(words.slice(0, split + 1).join(' '), fontSpec) <= width
  ) {
    split += 1;
  }
  return [
    fitText(draw, words.slice(0, split).join(' '), width, fontSpec),
    fitText(draw, words.slice(split).join(' '), width, fontSpec),
  ];
}

function rule(draw: Draw2D, x1: number, y1: number, x2: number, y2: number, color: string): void {
  draw.line(x1, y1, x2, y2, color, { width: RULE_WIDTH });
}

// ---------------------------------------------------------------------------------------------
// Header and footer (R29), on every page.

function drawHeader(draw: Draw2D, frame: PageFrame, context: ReportContext): void {
  const firstLine = frame.headerTop + 9;
  const secondLine = frame.headerTop + 25;
  const statusLine = `Status date ${formatScheduleDate(context.statusDate)}`;
  const comparedLine =
    context.comparedWith === null
      ? null
      : `Compared with ${context.comparedWith.name} (${context.comparedWith.code})`;

  const rightWidth = Math.min(
    frame.contentWidth / 2,
    Math.max(
      draw.measureText(statusLine, SUBTITLE_FONT),
      comparedLine === null ? 0 : draw.measureText(comparedLine, SUBTITLE_FONT),
    ),
  );
  const leftWidth = frame.contentWidth - rightWidth - FOOTER_GROUP_GAP;

  draw.text(
    frame.left,
    firstLine,
    fitText(draw, `${context.projectCode} ${context.projectName}`, leftWidth, TITLE_FONT),
    { color: THEME.foreground, font: TITLE_FONT },
  );
  draw.text(
    frame.left,
    secondLine,
    fitText(draw, `${context.scheduleName} (${context.scheduleCode})`, leftWidth, SUBTITLE_FONT),
    { color: THEME.mutedForeground, font: SUBTITLE_FONT },
  );
  draw.text(frame.right, firstLine, fitText(draw, statusLine, rightWidth, SUBTITLE_FONT), {
    color: THEME.foreground,
    font: SUBTITLE_FONT,
    align: 'right',
  });
  if (comparedLine !== null) {
    draw.text(frame.right, secondLine, fitText(draw, comparedLine, rightWidth, SUBTITLE_FONT), {
      color: THEME.mutedForeground,
      font: SUBTITLE_FONT,
      align: 'right',
    });
  }
  const ruleY = frame.tableTop - 2;
  rule(draw, frame.left, ruleY, frame.right, ruleY, THEME.border);
}

/** The bar kinds the Gantt draws (R31), as a row of swatches; returns its width. */
function drawLegend(draw: Draw2D, x: number, y: number, measureOnly = false): number {
  const items: Array<{ label: string; swatch: (left: number) => void }> = [
    {
      label: LEGEND.current,
      swatch: (left) => draw.fillRect(left, y - 2.5, LEGEND_SWATCH, 5, THEME.bar),
    },
    {
      label: LEGEND.progress,
      swatch: (left) => draw.fillRect(left, y - 2.5, LEGEND_SWATCH, 5, THEME.barProgress),
    },
    {
      label: LEGEND.critical,
      swatch: (left) => draw.fillRect(left, y - 2.5, LEGEND_SWATCH, 5, THEME.critical),
    },
    {
      label: LEGEND.baseline,
      swatch: (left) => draw.fillRect(left, y - 1, LEGEND_SWATCH, 2, THEME.baseline),
    },
    {
      label: LEGEND.summary,
      swatch: (left) => {
        draw.fillRect(left, y - 2.5, LEGEND_SWATCH, 2.5, THEME.summary);
        draw.fillPolygon(
          [
            [left, y],
            [left + 2.5, y],
            [left, y + 2.5],
          ],
          THEME.summary,
        );
        draw.fillPolygon(
          [
            [left + LEGEND_SWATCH, y],
            [left + LEGEND_SWATCH - 2.5, y],
            [left + LEGEND_SWATCH, y + 2.5],
          ],
          THEME.summary,
        );
      },
    },
    {
      label: LEGEND.milestone,
      swatch: (left) => {
        const cx = left + LEGEND_SWATCH / 2;
        draw.fillPolygon(
          [
            [cx, y - 3.5],
            [cx + 3.5, y],
            [cx, y + 3.5],
            [cx - 3.5, y],
          ],
          THEME.milestone,
        );
      },
    },
    {
      label: LEGEND.statusDate,
      swatch: (left) => {
        const cx = left + LEGEND_SWATCH / 2;
        draw.line(cx, y - 4, cx, y + 4, THEME.statusLine, { width: 0.75 });
      },
    },
  ];

  let left = x;
  items.forEach((item, index) => {
    if (index > 0) left += LEGEND_ITEM_GAP;
    if (!measureOnly) item.swatch(left);
    left += LEGEND_SWATCH + LEGEND_GAP;
    if (!measureOnly) {
      draw.text(left, y, item.label, { color: THEME.mutedForeground, font: FOOTER_FONT });
    }
    left += draw.measureText(item.label, FOOTER_FONT);
  });
  return left - x;
}

function drawFooter(
  draw: Draw2D,
  frame: PageFrame,
  context: ReportContext,
  pageNumber: number,
  pageCount: number,
  withLegend: boolean,
): void {
  rule(draw, frame.left, frame.footerTop, frame.right, frame.footerTop, THEME.border);
  const y = frame.footerTop + REPORT_LAYOUT.footerHeight / 2;

  // Left: when it was printed, and whether unsaved edits are in it (R27).
  const printed = `Printed ${formatScheduleDateTime(context.printedAt).replace(' · ', ' ')}`;
  draw.text(frame.left, y, printed, { color: THEME.mutedForeground, font: FOOTER_FONT });
  let leftEnd = frame.left + draw.measureText(printed, FOOTER_FONT);
  if (context.unsaved) {
    const unsavedX = leftEnd + FOOTER_GROUP_GAP;
    const unsaved = 'Includes unsaved changes';
    draw.text(unsavedX, y, unsaved, { color: THEME.foreground, font: FOOTER_BOLD_FONT });
    leftEnd = unsavedX + draw.measureText(unsaved, FOOTER_BOLD_FONT);
  }

  // Right: the brand, then the page number. On the last page the brand takes only the space the
  // legend leaves, so a long brand name is cut short instead of running into the legend.
  const pageLabel = `Page ${pageNumber} of ${pageCount}`;
  draw.text(frame.right, y, pageLabel, {
    color: THEME.mutedForeground,
    font: FOOTER_FONT,
    align: 'right',
  });
  const brandRight = frame.right - draw.measureText(pageLabel, FOOTER_FONT) - FOOTER_GROUP_GAP;
  const legendWidth = withLegend ? drawLegend(draw, 0, y, true) : 0;
  const legendSpace = withLegend ? legendWidth + FOOTER_GROUP_GAP : 0;
  const brand = fitText(
    draw,
    context.brandName,
    Math.max(0, brandRight - leftEnd - FOOTER_GROUP_GAP - legendSpace),
    FOOTER_FONT,
  );
  draw.text(brandRight, y, brand, {
    color: THEME.mutedForeground,
    font: FOOTER_FONT,
    align: 'right',
  });

  // The legend sits between the two groups on the last page (R31).
  if (withLegend) {
    const rightStart = brandRight - draw.measureText(brand, FOOTER_FONT);
    const free = rightStart - leftEnd - 2 * FOOTER_GROUP_GAP;
    const x = leftEnd + FOOTER_GROUP_GAP + Math.max(0, (free - legendWidth) / 2);
    drawLegend(draw, x, y);
  }
}

// ---------------------------------------------------------------------------------------------
// Summary page (R30).

function summaryFigures(summary: ReportSummary): Array<[string, string]> {
  const compared = summary.behindBaseline !== null;
  const { total, completed, inProgress, notStarted } = summary.counts;
  return [
    ['Project start', formatScheduleDate(summary.projectStart)],
    ['Forecast finish', formatScheduleDate(summary.forecastFinish)],
    ['Baseline finish', compared ? formatScheduleDate(summary.baselineFinish) : NO_COMPARISON],
    [
      'Finish variance',
      compared
        ? formatWorkingDays(summary.finishVariance, summary.hoursPerDay, { signed: true })
        : NO_COMPARISON,
    ],
    ['Duration % complete', formatPercent(summary.durationPercent)],
    [
      'Activities',
      `${total} · ${completed} completed · ${inProgress} in progress · ${notStarted} not started`,
    ],
    ['Behind baseline', compared ? String(summary.behindBaseline) : NO_COMPARISON],
    ['Negative float', String(summary.negativeFloat)],
    ['Calculation warnings', String(summary.warnings)],
  ];
}

function drawSummaryPage(draw: Draw2D, frame: PageFrame, summary: ReportSummary): void {
  let y = frame.tableTop + 10;
  const figuresWidth = Math.min(frame.contentWidth, FIGURE_TABLE_WIDTH);
  const valueX = frame.left + FIGURE_VALUE_X;
  const valueWidth = figuresWidth - FIGURE_VALUE_X - CELL_PADDING;
  for (const [label, value] of summaryFigures(summary)) {
    const middle = y + FIGURE_ROW_HEIGHT / 2;
    draw.text(frame.left, middle, label, { color: THEME.mutedForeground, font: FIGURE_LABEL_FONT });
    draw.text(valueX, middle, fitText(draw, value, valueWidth, FIGURE_VALUE_FONT), {
      color: THEME.foreground,
      font: FIGURE_VALUE_FONT,
    });
    y += FIGURE_ROW_HEIGHT;
    rule(draw, frame.left, y, frame.left + figuresWidth, y, THEME.gridLine);
  }

  // Largest finish slips: code, name, BL finish, finish and variance.
  y += 22;
  draw.text(frame.left, y, 'Largest finish slips', { color: THEME.foreground, font: SECTION_FONT });
  y += 12;

  const tableWidth = Math.min(frame.contentWidth, SLIP_TABLE_MAX_WIDTH);
  const fixed = SLIP_COLUMNS.reduce((sum, column) => sum + column.width, 0);
  const widths = SLIP_COLUMNS.map((column) =>
    column.width === 0 ? tableWidth - fixed : column.width,
  );
  const lefts = widths.map((_, index) =>
    widths.slice(0, index).reduce((sum, width) => sum + width, frame.left),
  );
  const drawRow = (cells: readonly string[], fontSpec: string, color: string) => {
    const middle = y + SLIP_ROW_HEIGHT / 2;
    cells.forEach((cell, index) => {
      const align = SLIP_COLUMNS[index]!.align;
      const x =
        align === 'right'
          ? lefts[index]! + widths[index]! - NUMBER_PADDING
          : lefts[index]! + CELL_PADDING;
      const width =
        widths[index]! - CELL_PADDING - (align === 'right' ? NUMBER_PADDING : CELL_PADDING);
      draw.text(x, middle, fitText(draw, cell, width, fontSpec), { color, font: fontSpec, align });
    });
    y += SLIP_ROW_HEIGHT;
    rule(draw, frame.left, y, frame.left + tableWidth, y, THEME.gridLine);
  };
  /** A muted line across the whole table, in place of its rows. */
  const drawNote = (note: string) => {
    draw.text(
      frame.left + CELL_PADDING,
      y + SLIP_ROW_HEIGHT / 2,
      fitText(draw, note, tableWidth - 2 * CELL_PADDING, SUMMARY_TABLE_FONT),
      { color: THEME.mutedForeground, font: SUMMARY_TABLE_FONT },
    );
    y += SLIP_ROW_HEIGHT;
    rule(draw, frame.left, y, frame.left + tableWidth, y, THEME.gridLine);
  };

  drawRow(
    SLIP_COLUMNS.map((column) => column.label),
    SUMMARY_TABLE_HEADER_FONT,
    THEME.mutedForeground,
  );
  if (summary.behindBaseline === null) {
    drawNote(NO_COMPARISON);
    return;
  }
  if (summary.largestSlips.length === 0) {
    drawNote('—');
    return;
  }
  for (const slip of summary.largestSlips) {
    drawRow(
      [
        slip.code,
        slip.name,
        formatScheduleDate(slip.baselineFinish),
        formatScheduleDate(slip.finish),
        formatWorkingDays(slip.variance, slip.hoursPerDay, { signed: true }),
      ],
      SUMMARY_TABLE_FONT,
      THEME.foreground,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Table and Gantt pages (R31).

interface TableColumn {
  id: GridColumnId;
  x: number;
  width: number;
  align: 'left' | 'right';
}

function tableLayout(
  columns: readonly GridColumnId[],
  frame: PageFrame,
): { columns: TableColumn[]; width: number } {
  const widthOf = (id: GridColumnId) => (id === 'code' ? CODE_WIDTH : COLUMN_WIDTH);
  const fixed = columns.reduce((sum, id) => (id === 'name' ? sum : sum + widthOf(id)), 0);
  const nameWidth = Math.max(NAME_MIN_WIDTH, frame.contentWidth * TABLE_SHARE - fixed);
  let x = frame.left;
  const laidOut = columns.map((id): TableColumn => {
    const width = id === 'name' ? nameWidth : widthOf(id);
    const column: TableColumn = { id, x, width, align: RIGHT_ALIGNED.has(id) ? 'right' : 'left' };
    x += width;
    return column;
  });
  return { columns: laidOut, width: x - frame.left };
}

/** Where a cell's text anchors (its alignment edge) and how wide it may be, after `indent`. */
function cellBox(column: TableColumn, indent: number): { x: number; width: number } {
  if (column.align === 'right') {
    return {
      x: column.x + column.width - NUMBER_PADDING,
      width: column.width - CELL_PADDING - NUMBER_PADDING,
    };
  }
  return {
    x: column.x + CELL_PADDING + indent,
    width: column.width - 2 * CELL_PADDING - indent,
  };
}

/** A cell as the grid shows it (ScheduleGrid.tsx). */
function cellText(row: VisibleRow, column: GridColumnId): string {
  switch (column) {
    case 'index':
      return String(row.rowIndex);
    case 'code':
      return row.code;
    case 'name':
      return row.name;
    case 'duration':
      return formatWorkingDays(row.durationMinutes, row.hoursPerDay);
    case 'start':
      return formatScheduleDate(row.start);
    case 'finish':
      return formatScheduleDate(row.finish);
    case 'totalFloat':
      return formatWorkingDays(row.totalFloat, row.hoursPerDay, { signed: true });
    case 'percent':
      return formatPercent(row.percentComplete);
    case 'predecessors':
      return row.predecessorsLabel || '—';
    case 'status':
      return row.status === null ? '—' : ACTIVITY_STATUS_LABELS[row.status];
    case 'actualStart':
      return formatScheduleDate(row.actualStart);
    case 'actualFinish':
      return formatScheduleDate(row.actualFinish);
    case 'remaining':
      return formatWorkingDays(row.remainingMinutes, row.hoursPerDay);
    case 'blStart':
      return formatScheduleDate(row.baselineStart);
    case 'blFinish':
      return formatScheduleDate(row.baselineFinish);
    case 'startVariance':
      return formatWorkingDays(row.startVariance, row.hoursPerDay, { signed: true });
    case 'finishVariance':
      return formatWorkingDays(row.finishVariance, row.hoursPerDay, { signed: true });
  }
}

/** A table row as the Gantt draws it, with the progress fill and baseline dates (ScheduleGantt.tsx). */
function ganttRowOf(row: VisibleRow): GanttRow {
  const start = wallClockToCivilMinutes(row.start);
  const finish = wallClockToCivilMinutes(row.finish);
  let progressFinish: number | null = null;
  if (
    row.kind === 'activity' &&
    start !== null &&
    finish !== null &&
    finish > start &&
    row.percentComplete !== null &&
    row.percentComplete > 0
  ) {
    progressFinish =
      start + Math.round(((finish - start) * Math.min(100, row.percentComplete)) / 100);
  }
  return {
    key: row.key,
    kind: row.kind,
    activityType: row.activityType,
    start,
    finish,
    progressFinish,
    isCritical: row.isCritical,
    isNearCritical: row.isNearCritical,
    label: row.name,
    baselineStart: wallClockToCivilMinutes(row.baselineStart),
    baselineFinish: wallClockToCivilMinutes(row.baselineFinish),
  };
}

/**
 * The zoom whose screen scale is closest to `pxPerDay`, a tie going to the coarser zoom; it picks
 * the tier labels. Exported for its tests.
 */
export function closestZoom(pxPerDay: number): GanttZoom {
  let best: GanttZoom = ZOOMS[0]!;
  for (const zoom of ZOOMS) {
    if (Math.abs(PX_PER_DAY[zoom] - pxPerDay) < Math.abs(PX_PER_DAY[best] - pxPerDay)) {
      best = zoom;
    }
  }
  return best;
}

/**
 * The timescales of the Gantt rows and of its header, fitted so the span from the earliest start to
 * the latest finish of the report's rows, baseline dates included, fills the Gantt width (R31). The
 * span also covers the status date, so the status-date line is always on the page. `ganttWidth` is
 * in points. Exported for its tests.
 */
export function fitTimescales(
  rows: readonly GanttRow[],
  ganttWidth: number,
  statusMinute: number | null,
): { body: Timescale; header: Timescale } {
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    for (const minute of [row.start, row.finish, row.baselineStart, row.baselineFinish]) {
      if (minute === null) continue;
      if (minute < first) first = minute;
      if (minute > last) last = minute;
    }
  }
  if (!Number.isFinite(first) || !Number.isFinite(last)) {
    // Nothing is dated: any span will do; start it at the status date.
    first = statusMinute ?? 0;
    last = first + 28 * MINUTES_PER_DAY;
  } else if (statusMinute !== null) {
    first = Math.min(first, statusMinute);
    last = Math.max(last, statusMinute);
  }
  const spanDays = Math.max(1, (last - first) / MINUTES_PER_DAY);
  const widthPx = ganttWidth / GANTT_SCALE;
  const pxPerDay = Math.max(widthPx - 2 * GANTT_EDGE_PX, 1) / spanDays;
  const origin = first - (GANTT_EDGE_PX / pxPerDay) * MINUTES_PER_DAY;
  const headerPxPerDay = (pxPerDay * GANTT_SCALE) / TIMESCALE_SCALE;
  const zoom = closestZoom(headerPxPerDay);
  return {
    body: createTimescale(zoom, origin, pxPerDay),
    header: createTimescale(zoom, origin, headerPxPerDay),
  };
}

interface TablePageContext {
  doc: jsPDF;
  model: ReportModel;
  table: { columns: TableColumn[]; width: number };
  ganttRows: readonly GanttRow[];
  timescales: { body: Timescale; header: Timescale };
  statusMinute: number | null;
  compared: boolean;
}

function drawColumnHeaders(draw: Draw2D, frame: PageFrame, table: TablePageContext['table']): void {
  const middle = frame.tableTop + REPORT_LAYOUT.tableHeaderHeight / 2;
  for (const column of table.columns) {
    const { x, width } = cellBox(column, 0);
    const lines = headerLines(draw, GRID_COLUMN_HEADERS[column.id], width, TABLE_BOLD_FONT);
    lines.forEach((line, index) => {
      const y = middle + (index - (lines.length - 1) / 2) * HEADER_LINE_GAP;
      draw.text(x, y, line, {
        color: THEME.mutedForeground,
        font: TABLE_BOLD_FONT,
        align: column.align,
      });
    });
  }
  rule(draw, frame.left, frame.bodyTop, frame.left + table.width, frame.bodyTop, THEME.border);
}

function drawTableRows(
  draw: Draw2D,
  frame: PageFrame,
  context: TablePageContext,
  page: Extract<ReportPage, { kind: 'table' }>,
): void {
  const { rowHeight } = REPORT_LAYOUT;
  for (let index = page.rowStart; index < page.rowEnd; index++) {
    const row = context.model.rows[index]!;
    const top = frame.bodyTop + (index - page.rowStart) * rowHeight;
    const middle = top + rowHeight / 2;
    const rowFont = row.kind === 'wbs' ? TABLE_BOLD_FONT : TABLE_FONT;
    for (const column of context.table.columns) {
      const indent = column.id === 'name' ? Math.min(MAX_INDENT, row.depth * INDENT_PER_LEVEL) : 0;
      const { x, width } = cellBox(column, indent);
      const value = fitText(draw, cellText(row, column.id), width, rowFont);
      if (value === '') continue;
      const critical = column.id === 'totalFloat' && row.kind === 'activity' && row.isCritical;
      draw.text(x, middle, value, {
        color: critical ? THEME.critical : THEME.foreground,
        font: critical ? TABLE_BOLD_FONT : rowFont,
        align: column.align,
      });
    }
    rule(
      draw,
      frame.left,
      top + rowHeight,
      frame.left + context.table.width,
      top + rowHeight,
      THEME.gridLine,
    );
  }
}

/**
 * The Gantt beside the page's rows, drawn by the screen's renderer (R31, R32). Each draw is
 * clipped to its band, which cuts off the extra row the renderer draws below the viewport.
 */
function drawGantt(
  frame: PageFrame,
  context: TablePageContext,
  page: Extract<ReportPage, { kind: 'table' }>,
): void {
  const ganttX = frame.left + context.table.width;
  const ganttWidth = frame.right - ganttX;
  if (ganttWidth <= 0) return;

  const header = new PdfDraw2D(context.doc, {
    x: ganttX,
    y: frame.tableTop,
    width: ganttWidth,
    height: REPORT_LAYOUT.tableHeaderHeight,
    scale: TIMESCALE_SCALE,
  });
  header.save();
  header.clipRect(0, 0, header.width, header.height);
  // Print labels the edge cells too, so a fitted span names its first and last months.
  renderTimescaleHeader(header, context.timescales.header, 0, THEME, { labelPartialCells: true });
  header.restore();

  const rowCount = page.rowEnd - page.rowStart;
  if (rowCount === 0) return;
  const body = new PdfDraw2D(context.doc, {
    x: ganttX,
    y: frame.bodyTop,
    width: ganttWidth,
    height: rowCount * REPORT_LAYOUT.rowHeight,
    scale: GANTT_SCALE,
  });
  body.save();
  body.clipRect(0, 0, body.width, body.height);
  renderGantt(body, {
    rows: context.ganttRows,
    links: [],
    timescale: context.timescales.body,
    scrollTop: page.rowStart * GANTT_ROW_HEIGHT,
    scrollLeft: 0,
    statusMinute: context.statusMinute,
    todayMinute: null,
    nonWorkingDays: () => false,
    show: { critical: true, links: false, drivingPath: null, baseline: context.compared },
    selectedKey: null,
    theme: THEME,
  });
  body.restore();
}

function drawTablePage(
  draw: Draw2D,
  frame: PageFrame,
  context: TablePageContext,
  page: Extract<ReportPage, { kind: 'table' }>,
): void {
  drawColumnHeaders(draw, frame, context.table);
  drawTableRows(draw, frame, context, page);
  drawGantt(frame, context, page);
  const ganttX = frame.left + context.table.width;
  const bottom = frame.bodyTop + (page.rowEnd - page.rowStart) * REPORT_LAYOUT.rowHeight;
  rule(draw, ganttX, frame.tableTop, ganttX, bottom, THEME.border);
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Draws the progress report into `doc` (a landscape document in points with `registerPdfFonts`
 * applied): one page per `model.pages` entry, the first on the document's own page. Every page has
 * the header and footer of R29; table pages repeat the column header and the timescale, and the
 * last page carries the legend (R31). It yields to the browser between pages (R33) and calls
 * `onProgress(page, total)` after each one.
 */
export async function renderReport(
  doc: jsPDF,
  model: ReportModel,
  context: ReportContext,
  onProgress?: (page: number, total: number) => void,
): Promise<void> {
  const perPage = rowsPerPage(context.paper);
  for (const page of model.pages) {
    if (page.kind === 'table' && page.rowEnd - page.rowStart > perPage) {
      throw new RangeError(`A table page holds at most ${perPage} rows on ${context.paper}.`);
    }
  }

  const frame = pageFrame(context.paper);
  const statusMinute = wallClockToCivilMinutes(context.statusDate);
  const hasTable = model.pages.some((page) => page.kind === 'table');
  const ganttRows = hasTable ? model.rows.map(ganttRowOf) : [];
  const table = tableLayout(model.columns, frame);
  const tableContext: TablePageContext = {
    doc,
    model,
    table,
    ganttRows,
    timescales: fitTimescales(ganttRows, frame.right - frame.left - table.width, statusMinute),
    statusMinute,
    compared: model.summary.behindBaseline !== null,
  };

  const total = model.pages.length;
  for (let index = 0; index < total; index++) {
    if (index > 0) {
      await nextTask();
      doc.addPage(context.paper, 'landscape');
    }
    const page = model.pages[index]!;
    const draw = new PdfDraw2D(doc, {
      x: 0,
      y: 0,
      width: frame.width,
      height: frame.height,
      scale: 1,
    });
    drawHeader(draw, frame, context);
    if (page.kind === 'summary') drawSummaryPage(draw, frame, model.summary);
    else drawTablePage(draw, frame, tableContext, page);
    drawFooter(draw, frame, context, index + 1, total, hasTable && index === total - 1);
    onProgress?.(index + 1, total);
  }
}
