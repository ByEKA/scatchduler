import type { jsPDF } from 'jspdf';
import type { WallClock } from '@/data/schedule-types';
import {
  formatPercent,
  formatScheduleDate,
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
import {
  drawFooter,
  drawHeader,
  FIGURE_LABEL_FONT,
  FIGURE_VALUE_FONT,
  fitText,
  FOOTER_FONT,
  headerLines,
  pageFrame,
  rule,
  SECTION_FONT,
  SUMMARY_TABLE_FONT,
  SUMMARY_TABLE_HEADER_FONT,
  TABLE_BOLD_FONT,
  TABLE_FONT,
  type PageFrame,
} from './page-frame';
import { PdfDraw2D } from './pdf-draw2d';
import {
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
const NO_COMPARISON = 'No schedule compared';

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
    drawHeader(
      draw,
      frame,
      context,
      `${context.scheduleName} (${context.scheduleCode})`,
      context.comparedWith === null
        ? null
        : `Compared with ${context.comparedWith.name} (${context.comparedWith.code})`,
    );
    if (page.kind === 'summary') drawSummaryPage(draw, frame, model.summary);
    else drawTablePage(draw, frame, tableContext, page);
    // The last page carries the Gantt's legend when the report has table pages (R31).
    drawFooter(draw, frame, context, index + 1, total, {
      legend: hasTable && index === total - 1 ? drawLegend : null,
    });
    onProgress?.(index + 1, total);
  }
}
