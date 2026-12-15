import type { jsPDF } from 'jspdf';
import type { ChartBox } from '@/features/analytics/charts/axes';
import {
  drawSplitBar,
  drawWaterfallChart,
  type SplitBarSpec,
  type WaterfallSpec,
} from '@/features/analytics/charts/bar-chart';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-theme';
import { drawLineChart, type LineChartSpec } from '@/features/analytics/charts/line-chart';
import {
  CRITICAL_SEGMENT_LABELS,
  criticalColumns,
  FLOAT_EROSION_COLUMNS,
} from '@/features/analytics/critical';
import { DRIVER_COLUMNS } from '@/features/analytics/delays';
import { MISSING, type AnalysisColumn, type AnalysisColumnKind } from '@/features/analytics/labels';
import {
  PROGRESS_BY_UPDATE_CAPTION,
  PROGRESS_BY_UPDATE_COLUMNS,
} from '@/features/analytics/progress';
import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import {
  ANALYSIS_PAGE_LABELS,
  type AnalysisFigure,
  type AnalysisPageModel,
  type AnalysisReportContext,
  type AnalysisReportModel,
  type CriticalPathPageModel,
  type DelaysPageModel,
  type OverviewPageModel,
  type ProgressPageModel,
} from './analysis-report-model';
import {
  drawFooter,
  drawHeader,
  FIGURE_LABEL_FONT,
  FIGURE_VALUE_FONT,
  fitText,
  font,
  headerLines,
  pageFrame,
  rule,
  SECTION_FONT,
  SUMMARY_TABLE_FONT,
  SUMMARY_TABLE_HEADER_FONT,
  TITLE_FONT,
  type PageFrame,
} from './page-frame';
import { PdfDraw2D } from './pdf-draw2d';

// The analysis PDF (Release 2 spec §4.11 R32): one section per chosen page, in the Release 1 frame
// (header, footer, "Page n of m"). Each section starts on a new sheet; a section longer than a
// sheet continues on the next one, under its title again, and a table split across sheets repeats
// its caption and column header. The charts are the Dashboard's own, drawn with the light chart
// theme through PdfDraw2D (R30).

/** Colours come from the light theme's tokens whatever theme is on screen (R30). */
const THEME = LIGHT_CHART_THEME;

const BODY_FONT = font(9);
const BODY_BOLD_FONT = font(9, 600);
const NOTE_FONT = font(8);
const FIGURE_STRIP_VALUE_FONT = font(11, 600);
const CELL_FONT = SUMMARY_TABLE_FONT;
const CELL_HEADER_FONT = SUMMARY_TABLE_HEADER_FONT;

/** The charts print at 80 % of their screen size, so their 10–11 px labels read as 8–9 pt. */
const CHART_SCALE = 0.8;

// Vertical rhythm, in points.
const BODY_TOP_GAP = 8;
const BODY_BOTTOM_GAP = 8;
const PAGE_TITLE_HEIGHT = 22;
const SECTION_GAP = 16;
const LINE_GAP = 6;
const HEADING_HEIGHT = 16;
const BODY_LINE_HEIGHT = 13;
const NOTE_LINE_HEIGHT = 11;
const SENTENCE_GAP = 3;
const BULLET_INDENT = 10;
const FIGURE_ROW_HEIGHT = 18;
const FIGURE_STRIP_HEIGHT = 46;
const TABLE_CAPTION_HEIGHT = 16;
const TABLE_HEADER_HEIGHT = 18;
const TABLE_HEADER_LINE_GAP = 8;
const ROW_HEIGHT = 14;
const CELL_PADDING = 3;
const COLUMN_GAP = 20;

// Overview: the tiles' table beside "What changed", the finish trend under them.
const TILE_TABLE_MAX_WIDTH = 340;
const TILE_TABLE_SHARE = 0.42;
const TILE_LABEL_WIDTH = 112;
const TILE_SUB_GAP = 8;
const TREND_MIN_HEIGHT = 200;
// Delays: the waterfall beside the split, the drivers table under them.
const WATERFALL_SHARE = 0.58;
const WATERFALL_HEIGHT_SHARE = 0.42;
const SPLIT_BAR_HEIGHT = 96;
// Progress: the curve's share of a sheet's body.
const CURVE_HEIGHT_SHARE = 0.5;

// Each table column is set by its kind, which comes with the column from the tab's pure builder
// (delays.ts, critical.ts, progress.ts), as on screen: the `name` column takes the free width, and
// gives up width first when the columns don't fit.
/** How narrow a column may get when the columns don't fit; its cells are cut with "…". */
const MIN_COLUMN_WIDTH: Record<AnalysisColumnKind, number> = {
  code: 40,
  name: 120,
  figure: 40,
  text: 60,
};
/** The order in which columns give up width when they don't fit. */
const SHRINK_ORDER: readonly AnalysisColumnKind[] = ['name', 'text', 'code'];

/** Where a block draws: the jsPDF document, a Draw2D over the whole page, and the page's bands. */
interface Canvas {
  doc: jsPDF;
  draw: Draw2D;
  frame: PageFrame;
}

/** A horizontal piece of a section, laid out top to bottom across the content width. */
interface Block {
  /** Space above the block; left out at the top of a sheet. */
  gap: number;
  height: number;
  /** Takes the rest of the sheet, at least `height`. */
  fill?: boolean;
  /** Starts on the same sheet as the block after it (a heading, a caption, a column header). */
  keepWithNext?: boolean;
  /** Drawn first when this block starts a sheet: a table's caption and column header. */
  repeat?: readonly Block[];
  draw(canvas: Canvas, top: number, height: number): void;
}

interface Section {
  title: string;
  blocks: Block[];
}

interface Sheet {
  title: string;
  placed: Array<{ block: Block; top: number; height: number }>;
}

// ---------------------------------------------------------------------------------------------
// Text.

/**
 * `text` broken at spaces into lines that fit `width` at `fontSpec`; a word wider than a line is
 * cut with "…".
 */
function wrapText(draw: Draw2D, text: string, width: number, fontSpec: string): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (current !== '' && draw.measureText(candidate, fontSpec) > width) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current !== '') lines.push(current);
  return lines.map((line) => fitText(draw, line, width, fontSpec));
}

function textBlock(
  measure: Draw2D,
  frame: PageFrame,
  text: string,
  options: { font: string; color: string; lineHeight: number; gap: number; keepWithNext?: boolean },
): Block {
  const lines = wrapText(measure, text, frame.contentWidth, options.font);
  return {
    gap: options.gap,
    height: lines.length * options.lineHeight,
    keepWithNext: options.keepWithNext ?? false,
    draw: ({ draw }, top) => {
      lines.forEach((line, index) => {
        draw.text(frame.left, top + (index + 0.5) * options.lineHeight, line, {
          color: options.color,
          font: options.font,
        });
      });
    },
  };
}

function headingBlock(frame: PageFrame, text: string, gap: number): Block {
  return {
    gap,
    height: HEADING_HEIGHT,
    keepWithNext: true,
    draw: ({ draw }, top) => {
      draw.text(frame.left, top + HEADING_HEIGHT / 2, text, {
        color: THEME.foreground,
        font: SECTION_FONT,
      });
    },
  };
}

function mutedLine(measure: Draw2D, frame: PageFrame, text: string, gap: number): Block {
  return textBlock(measure, frame, text, {
    font: NOTE_FONT,
    color: THEME.mutedForeground,
    lineHeight: NOTE_LINE_HEIGHT,
    gap,
  });
}

function noteLine(measure: Draw2D, frame: PageFrame, text: string, gap: number): Block {
  return textBlock(measure, frame, text, {
    font: NOTE_FONT,
    color: THEME.foreground,
    lineHeight: NOTE_LINE_HEIGHT,
    gap,
  });
}

/** "—" or "No activities match." in place of a missing figure or an empty list, as on screen. */
function placeholderBlock(frame: PageFrame, text: string, gap: number): Block {
  return {
    gap,
    height: BODY_LINE_HEIGHT,
    draw: ({ draw }, top) => {
      draw.text(frame.left, top + BODY_LINE_HEIGHT / 2, text, {
        color: THEME.mutedForeground,
        font: BODY_FONT,
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Charts.

/** Draws a chart into the box at `scale` points per chart pixel, clipped to the box. */
function drawChart(
  canvas: Canvas,
  box: ChartBox,
  paint: (draw: Draw2D, box: ChartBox) => void,
): void {
  const draw = new PdfDraw2D(canvas.doc, { ...box, scale: CHART_SCALE });
  draw.save();
  draw.clipRect(0, 0, draw.width, draw.height);
  paint(draw, { x: 0, y: 0, width: draw.width, height: draw.height });
  draw.restore();
}

function lineChartBlock(
  frame: PageFrame,
  spec: LineChartSpec,
  height: number,
  gap: number,
  fill: boolean,
): Block {
  return {
    gap,
    height,
    fill,
    draw: (canvas, top, placedHeight) => {
      drawChart(
        canvas,
        { x: frame.left, y: top, width: frame.contentWidth, height: placedHeight },
        (draw, box) => drawLineChart(draw, box, spec, THEME),
      );
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Tables.

/**
 * The columns' widths across `width`: each column as wide as its widest cell or header, and the
 * `name` column takes the width left over. When they don't fit, names, then text, then codes give
 * up width down to their minimum, and past that every column shrinks in proportion.
 */
function columnWidths(
  measure: Draw2D,
  columns: readonly AnalysisColumn[],
  rows: readonly string[][],
  width: number,
): number[] {
  const kinds = columns.map((column) => column.kind);
  const widths = columns.map(
    ({ label }, index) =>
      Math.max(
        measure.measureText(label, CELL_HEADER_FONT),
        ...rows.map((row) => measure.measureText(row[index] ?? '', CELL_FONT)),
      ) +
      2 * CELL_PADDING,
  );
  const total = widths.reduce((sum, value) => sum + value, 0);
  if (total <= width) {
    const nameIndex = kinds.indexOf('name');
    const flexIndex = nameIndex >= 0 ? nameIndex : widths.length - 1;
    widths[flexIndex] = (widths[flexIndex] ?? 0) + width - total;
    return widths;
  }
  let excess = total - width;
  for (const kind of SHRINK_ORDER) {
    const minimum = MIN_COLUMN_WIDTH[kind];
    const indices = kinds.flatMap((candidate, index) => (candidate === kind ? [index] : []));
    const room = indices.reduce((sum, index) => sum + Math.max(0, widths[index]! - minimum), 0);
    if (room <= 0) continue;
    const share = Math.min(excess, room) / room;
    for (const index of indices) {
      widths[index] = widths[index]! - Math.max(0, widths[index]! - minimum) * share;
    }
    excess -= Math.min(excess, room);
    if (excess <= 0) return widths;
  }
  const scale = width / (width + excess);
  return widths.map((value) => value * scale);
}

/**
 * A table as blocks: its caption (when given), its column header and one block per row, each row
 * repeating the caption and header when it starts a sheet; "Showing {rows} of {total}." after the
 * rows when the list was cut. An empty table prints "No activities match." under its caption.
 */
function tableBlocks(
  measure: Draw2D,
  frame: PageFrame,
  table: {
    caption: string | null;
    columns: readonly AnalysisColumn[];
    rows: readonly string[][];
    total: number;
    gap: number;
  },
): Block[] {
  const caption: Block | null =
    table.caption === null
      ? null
      : {
          gap: table.gap,
          height: TABLE_CAPTION_HEIGHT,
          keepWithNext: true,
          draw: ({ draw }, top) => {
            draw.text(frame.left, top + TABLE_CAPTION_HEIGHT / 2, table.caption ?? '', {
              color: THEME.foreground,
              font: SECTION_FONT,
            });
          },
        };
  if (table.rows.length === 0) {
    const empty = placeholderBlock(frame, 'No activities match.', caption === null ? table.gap : 2);
    return caption === null ? [empty] : [caption, empty];
  }

  const widths = columnWidths(measure, table.columns, table.rows, frame.contentWidth);
  const lefts = widths.map((_, index) =>
    widths.slice(0, index).reduce((sum, value) => sum + value, frame.left),
  );
  const right = frame.left + widths.reduce((sum, value) => sum + value, 0);
  const cellWidth = (index: number) => widths[index]! - 2 * CELL_PADDING;

  const header: Block = {
    gap: caption === null ? table.gap : 0,
    height: TABLE_HEADER_HEIGHT,
    keepWithNext: true,
    draw: ({ draw }, top) => {
      const middle = top + TABLE_HEADER_HEIGHT / 2;
      table.columns.forEach(({ label }, index) => {
        const lines = headerLines(draw, label, cellWidth(index), CELL_HEADER_FONT);
        lines.forEach((line, lineIndex) => {
          const y = middle + (lineIndex - (lines.length - 1) / 2) * TABLE_HEADER_LINE_GAP;
          draw.text(lefts[index]! + CELL_PADDING, y, line, {
            color: THEME.mutedForeground,
            font: CELL_HEADER_FONT,
          });
        });
      });
      rule(
        draw,
        frame.left,
        top + TABLE_HEADER_HEIGHT,
        right,
        top + TABLE_HEADER_HEIGHT,
        THEME.border,
      );
    },
  };
  const repeat = caption === null ? [header] : [{ ...caption, gap: 0 }, header];
  const cut = table.total > table.rows.length;

  const rows = table.rows.map((cells, rowIndex): Block => ({
    gap: 0,
    height: ROW_HEIGHT,
    repeat,
    // The last row stays with "Showing {rows} of {total}.".
    keepWithNext: cut && rowIndex === table.rows.length - 1,
    draw: ({ draw }, top) => {
      cells.forEach((cell, index) => {
        if (index >= widths.length) return;
        const value = fitText(draw, cell, cellWidth(index), CELL_FONT);
        if (value === '') return;
        draw.text(lefts[index]! + CELL_PADDING, top + ROW_HEIGHT / 2, value, {
          color: THEME.foreground,
          font: CELL_FONT,
        });
      });
      rule(draw, frame.left, top + ROW_HEIGHT, right, top + ROW_HEIGHT, THEME.grid);
    },
  }));
  const blocks = [...(caption === null ? [] : [caption]), header, ...rows];
  if (cut) {
    blocks.push(mutedLine(measure, frame, `Showing ${table.rows.length} of ${table.total}.`, 4));
  }
  return blocks;
}

// ---------------------------------------------------------------------------------------------
// Overview (R27, R29, R9).

/** The tiles as a two-column table: the label, then the value with its sub-line after it. */
function drawFigureTable(
  draw: Draw2D,
  figures: readonly AnalysisFigure[],
  x: number,
  top: number,
  width: number,
): void {
  figures.forEach((figure, index) => {
    const middle = top + (index + 0.5) * FIGURE_ROW_HEIGHT;
    draw.text(
      x,
      middle,
      fitText(draw, figure.label, TILE_LABEL_WIDTH - CELL_PADDING, FIGURE_LABEL_FONT),
      {
        color: THEME.mutedForeground,
        font: FIGURE_LABEL_FONT,
      },
    );
    const valueX = x + TILE_LABEL_WIDTH;
    const value = fitText(draw, figure.value, width - TILE_LABEL_WIDTH, FIGURE_VALUE_FONT);
    draw.text(valueX, middle, value, { color: THEME.foreground, font: FIGURE_VALUE_FONT });
    if (figure.sub !== '') {
      const subX = valueX + draw.measureText(value, FIGURE_VALUE_FONT) + TILE_SUB_GAP;
      const sub = fitText(draw, figure.sub, x + width - subX, NOTE_FONT);
      draw.text(subX, middle, sub, { color: THEME.mutedForeground, font: NOTE_FONT });
    }
    const ruleY = top + (index + 1) * FIGURE_ROW_HEIGHT;
    rule(draw, x, ruleY, x + width, ruleY, THEME.grid);
  });
}

function overviewBlocks(measure: Draw2D, frame: PageFrame, page: OverviewPageModel): Block[] {
  const tilesWidth = Math.min(TILE_TABLE_MAX_WIDTH, frame.contentWidth * TILE_TABLE_SHARE);
  const sentencesX = frame.left + tilesWidth + COLUMN_GAP;
  const sentencesWidth = frame.right - sentencesX;
  const sentences = page.sentences.map((sentence) =>
    wrapText(measure, sentence, sentencesWidth - BULLET_INDENT, BODY_FONT),
  );
  const sentencesHeight =
    HEADING_HEIGHT +
    sentences.reduce((sum, lines) => sum + lines.length * BODY_LINE_HEIGHT + SENTENCE_GAP, 0);
  const band: Block = {
    gap: 0,
    height: Math.max(page.tiles.length * FIGURE_ROW_HEIGHT, sentencesHeight),
    draw: ({ draw }, top) => {
      drawFigureTable(draw, page.tiles, frame.left, top, tilesWidth);
      draw.text(sentencesX, top + HEADING_HEIGHT / 2, 'What changed', {
        color: THEME.foreground,
        font: SECTION_FONT,
      });
      let y = top + HEADING_HEIGHT;
      for (const lines of sentences) {
        draw.text(sentencesX, y + BODY_LINE_HEIGHT / 2, '•', {
          color: THEME.mutedForeground,
          font: BODY_FONT,
        });
        lines.forEach((line, index) => {
          draw.text(sentencesX + BULLET_INDENT, y + (index + 0.5) * BODY_LINE_HEIGHT, line, {
            color: THEME.foreground,
            font: BODY_FONT,
          });
        });
        y += lines.length * BODY_LINE_HEIGHT + SENTENCE_GAP;
      }
    },
  };
  return [band, lineChartBlock(frame, page.trend, TREND_MIN_HEIGHT, SECTION_GAP, true)];
}

// ---------------------------------------------------------------------------------------------
// Delays (R13, R11, R12, R31 b–c).

/** The split's column beside the waterfall: its heading, words, bar, muted line and note (R13). */
function splitColumn(
  measure: Draw2D,
  page: DelaysPageModel,
  width: number,
): { height: number; draw(canvas: Canvas, x: number, top: number): void } {
  const parts: Array<{ height: number; draw(canvas: Canvas, x: number, top: number): void }> = [
    {
      height: HEADING_HEIGHT,
      draw: ({ draw }, x, top) =>
        draw.text(x, top + HEADING_HEIGHT / 2, 'Progress and plan changes', {
          color: THEME.foreground,
          font: SECTION_FONT,
        }),
    },
  ];
  const lines = (text: string, fontSpec: string, color: string, lineHeight: number) => {
    const wrapped = wrapText(measure, text, width, fontSpec);
    parts.push({
      height: wrapped.length * lineHeight,
      draw: ({ draw }, x, top) =>
        wrapped.forEach((line, index) =>
          draw.text(x, top + (index + 0.5) * lineHeight, line, { color, font: fontSpec }),
        ),
    });
  };
  const split = page.split;
  if (split.kind === 'missing') {
    lines(MISSING, BODY_FONT, THEME.mutedForeground, BODY_LINE_HEIGHT);
  } else if (split.kind === 'unavailable') {
    lines(split.text, BODY_FONT, THEME.foreground, BODY_LINE_HEIGHT);
  } else {
    lines(split.text, BODY_BOLD_FONT, THEME.foreground, BODY_LINE_HEIGHT);
    const bar: SplitBarSpec = split.bar;
    parts.push({
      height: SPLIT_BAR_HEIGHT,
      draw: (canvas, x, top) =>
        drawChart(canvas, { x, y: top + 2, width, height: SPLIT_BAR_HEIGHT - 4 }, (draw, box) =>
          drawSplitBar(draw, box, bar, THEME),
        ),
    });
    parts.push({
      height: NOTE_LINE_HEIGHT,
      draw: ({ draw }, x, top) =>
        draw.text(
          x,
          top + NOTE_LINE_HEIGHT / 2,
          fitText(draw, "Estimated with this app's calculation.", width, NOTE_FONT),
          { color: THEME.mutedForeground, font: NOTE_FONT },
        ),
    });
    if (split.note !== null) {
      parts.push({ height: LINE_GAP, draw: () => {} });
      lines(split.note, NOTE_FONT, THEME.foreground, NOTE_LINE_HEIGHT);
    }
  }
  return {
    height: parts.reduce((sum, part) => sum + part.height, 0),
    draw: (canvas, x, top) => {
      let y = top;
      for (const part of parts) {
        part.draw(canvas, x, y);
        y += part.height;
      }
    },
  };
}

function delaysBlocks(
  measure: Draw2D,
  frame: PageFrame,
  page: DelaysPageModel,
  bodyHeight: number,
): Block[] {
  const waterfallWidth = frame.contentWidth * WATERFALL_SHARE;
  const splitX = frame.left + waterfallWidth + COLUMN_GAP;
  const split = splitColumn(measure, page, frame.right - splitX);
  const waterfall: WaterfallSpec = page.waterfall;
  const waterfallHeight = bodyHeight * WATERFALL_HEIGHT_SHARE;
  const band: Block = {
    gap: 0,
    height: Math.max(waterfallHeight, split.height),
    draw: (canvas, top) => {
      drawChart(
        canvas,
        { x: frame.left, y: top, width: waterfallWidth, height: waterfallHeight },
        (draw, box) => drawWaterfallChart(draw, box, waterfall, THEME),
      );
      split.draw(canvas, splitX, top);
    },
  };

  const blocks: Block[] = [band, headingBlock(frame, 'Activities that moved', SECTION_GAP)];
  if (page.counts === null) {
    blocks.push(placeholderBlock(frame, MISSING, 2));
    return blocks;
  }
  blocks.push(
    textBlock(measure, frame, page.counts, {
      font: BODY_FONT,
      color: THEME.foreground,
      lineHeight: BODY_LINE_HEIGHT,
      gap: 2,
      keepWithNext: true,
    }),
    { ...mutedLine(measure, frame, 'Critical activities only', 2), keepWithNext: true },
    ...tableBlocks(measure, frame, {
      caption: null,
      columns: DRIVER_COLUMNS,
      rows: page.drivers,
      total: page.driverTotal,
      gap: LINE_GAP,
    }),
  );
  return blocks;
}

// ---------------------------------------------------------------------------------------------
// Critical path (R15–R17).

function criticalPathBlocks(
  measure: Draw2D,
  frame: PageFrame,
  page: CriticalPathPageModel,
): Block[] {
  const blocks: Block[] = [headingBlock(frame, 'Critical path change', 0)];
  if (page.summary === null) {
    blocks.push(placeholderBlock(frame, MISSING, 2));
    blocks.push(headingBlock(frame, 'Float erosion', SECTION_GAP));
    blocks.push(placeholderBlock(frame, MISSING, 2));
    return blocks;
  }
  blocks.push(
    textBlock(measure, frame, page.summary, {
      font: BODY_BOLD_FONT,
      color: THEME.foreground,
      lineHeight: BODY_LINE_HEIGHT,
      gap: 2,
    }),
    ...tableBlocks(measure, frame, {
      caption: CRITICAL_SEGMENT_LABELS.joined,
      columns: criticalColumns('joined'),
      rows: page.joined,
      total: page.joinedTotal,
      gap: LINE_GAP,
    }),
    ...tableBlocks(measure, frame, {
      caption: CRITICAL_SEGMENT_LABELS.left,
      columns: criticalColumns('left'),
      rows: page.left,
      total: page.leftTotal,
      gap: SECTION_GAP,
    }),
    ...tableBlocks(measure, frame, {
      caption: 'Float erosion',
      columns: FLOAT_EROSION_COLUMNS,
      rows: page.erosion,
      total: page.erosion.length,
      gap: SECTION_GAP,
    }),
  );
  return blocks;
}

// ---------------------------------------------------------------------------------------------
// Progress (R18–R22, R31 e).

/** The deviation figures in a row (R22): each label over its value, BEI's sub-line under it. */
function figureStripBlock(frame: PageFrame, figures: readonly AnalysisFigure[]): Block {
  return {
    gap: 0,
    height: FIGURE_STRIP_HEIGHT,
    draw: ({ draw }, top) => {
      const width = frame.contentWidth / Math.max(1, figures.length);
      figures.forEach((figure, index) => {
        const x = frame.left + index * width;
        const textWidth = width - COLUMN_GAP / 2;
        draw.text(x, top + 6, fitText(draw, figure.label, textWidth, NOTE_FONT), {
          color: THEME.mutedForeground,
          font: NOTE_FONT,
        });
        draw.text(x, top + 21, fitText(draw, figure.value, textWidth, FIGURE_STRIP_VALUE_FONT), {
          color: THEME.foreground,
          font: FIGURE_STRIP_VALUE_FONT,
        });
        if (figure.sub !== '') {
          draw.text(x, top + 36, fitText(draw, figure.sub, textWidth, NOTE_FONT), {
            color: THEME.mutedForeground,
            font: NOTE_FONT,
          });
        }
      });
      const ruleY = top + FIGURE_STRIP_HEIGHT;
      rule(draw, frame.left, ruleY, frame.right, ruleY, THEME.grid);
    },
  };
}

function progressBlocks(
  measure: Draw2D,
  frame: PageFrame,
  page: ProgressPageModel,
  bodyHeight: number,
): Block[] {
  const blocks: Block[] = [figureStripBlock(frame, page.figures)];
  if (page.statusNote !== null) blocks.push(noteLine(measure, frame, page.statusNote, LINE_GAP));
  blocks.push(
    page.curve === null
      ? placeholderBlock(frame, MISSING, SECTION_GAP)
      : lineChartBlock(frame, page.curve, bodyHeight * CURVE_HEIGHT_SHARE, SECTION_GAP, false),
    mutedLine(measure, frame, page.weightNote, LINE_GAP),
    ...page.curveNotes.map((note) => noteLine(measure, frame, note, 2)),
  );
  if (page.members !== null) {
    blocks.push(
      ...tableBlocks(measure, frame, {
        caption: PROGRESS_BY_UPDATE_CAPTION,
        columns: PROGRESS_BY_UPDATE_COLUMNS,
        rows: page.members,
        total: page.members.length,
        gap: SECTION_GAP,
      }),
    );
  }
  return blocks;
}

// ---------------------------------------------------------------------------------------------
// Pages.

function sectionOf(
  measure: Draw2D,
  frame: PageFrame,
  page: AnalysisPageModel,
  bodyHeight: number,
): Section {
  const title = ANALYSIS_PAGE_LABELS[page.id];
  switch (page.kind) {
    case 'overview':
      return { title, blocks: overviewBlocks(measure, frame, page) };
    case 'delays':
      return { title, blocks: delaysBlocks(measure, frame, page, bodyHeight) };
    case 'critical-path':
      return { title, blocks: criticalPathBlocks(measure, frame, page) };
    case 'progress':
      return { title, blocks: progressBlocks(measure, frame, page, bodyHeight) };
  }
}

/** The height `blocks[index]` needs on the sheet, with the blocks it keeps with. */
function chainHeight(blocks: readonly Block[], index: number): number {
  let height = 0;
  for (let i = index; i < blocks.length; i++) {
    const block = blocks[i]!;
    height += block.gap + block.height;
    if (!block.keepWithNext) break;
  }
  return height;
}

/**
 * Lays the sections out on sheets: each section starts a sheet under its title; a block that
 * doesn't fit (with the blocks it keeps with) starts the next sheet, after its `repeat` blocks.
 */
function paginate(sections: readonly Section[], top: number, bottom: number): Sheet[] {
  const sheets: Sheet[] = [];
  for (const section of sections) {
    let sheet: Sheet = { title: section.title, placed: [] };
    let y = top + PAGE_TITLE_HEIGHT;
    let fresh = true;
    const place = (block: Block, height: number) => {
      const blockTop = fresh ? y : y + block.gap;
      sheet.placed.push({ block, top: blockTop, height });
      y = blockTop + height;
      fresh = false;
    };
    section.blocks.forEach((block, index) => {
      if (!fresh && y + chainHeight(section.blocks, index) > bottom) {
        sheets.push(sheet);
        sheet = { title: section.title, placed: [] };
        y = top + PAGE_TITLE_HEIGHT;
        fresh = true;
        for (const repeated of block.repeat ?? []) place(repeated, repeated.height);
      }
      const available = bottom - (fresh ? y : y + block.gap);
      place(block, block.fill === true ? Math.max(block.height, available) : block.height);
    });
    sheets.push(sheet);
  }
  return sheets;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Draws the analysis report into `doc` (a landscape document in points with `registerPdfFonts`
 * applied), the first sheet on the document's own page. Each page of `model` starts a sheet with
 * its title; one that doesn't fit continues on the next. Every sheet has Release 1's header, with
 * "Analysis of {n} schedules · {from code} → {to code}" as its second line and To's status date,
 * and its footer without the legend (R32). It yields to the browser between sheets and calls
 * `onProgress(sheet, total)` after each one.
 */
export async function renderAnalysisReport(
  doc: jsPDF,
  model: AnalysisReportModel,
  context: AnalysisReportContext,
  onProgress?: (page: number, total: number) => void,
): Promise<void> {
  const frame = pageFrame(context.paper);
  const top = frame.tableTop + BODY_TOP_GAP;
  const bottom = frame.footerTop - BODY_BOTTOM_GAP;
  const bodyHeight = bottom - top - PAGE_TITLE_HEIGHT;
  const pageDraw = () =>
    new PdfDraw2D(doc, { x: 0, y: 0, width: frame.width, height: frame.height, scale: 1 });

  const measure = pageDraw();
  const sections = model.pages.map((page) => sectionOf(measure, frame, page, bodyHeight));
  const sheets = paginate(sections, top, bottom);
  const secondLine = `Analysis of ${context.memberCount} schedules · ${context.fromCode} → ${context.toCode}`;

  const total = sheets.length;
  for (let index = 0; index < total; index++) {
    if (index > 0) {
      await nextTask();
      doc.addPage(context.paper, 'landscape');
    }
    const sheet = sheets[index]!;
    const canvas: Canvas = { doc, draw: pageDraw(), frame };
    drawHeader(canvas.draw, frame, context, secondLine);
    canvas.draw.text(frame.left, top + PAGE_TITLE_HEIGHT / 2 - 2, sheet.title, {
      color: THEME.foreground,
      font: TITLE_FONT,
    });
    for (const { block, top: blockTop, height } of sheet.placed) {
      block.draw(canvas, blockTop, height);
    }
    drawFooter(
      canvas.draw,
      frame,
      { printedAt: context.printedAt, brandName: context.brandName },
      index + 1,
      total,
    );
    onProgress?.(index + 1, total);
  }
}
