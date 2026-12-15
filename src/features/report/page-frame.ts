// The frame every PDF report page shares (Release 1 spec R29; Release 2 spec R32): the page bands,
// the fonts, text fitting, the header and the footer. It draws through Draw2D, so it holds no jsPDF;
// render-report.ts and render-analysis-report.ts draw it through a PdfDraw2D at scale 1.
import type { WallClock } from '@/data/schedule-types';
import { formatScheduleDate, formatScheduleDateTime } from '@/features/schedule/format-schedule';
import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import { LIGHT_GANTT_THEME } from '@/features/schedule/gantt/theme';
import { PAGE_SIZES_PT, REPORT_LAYOUT, type PaperSize } from './report-model';

// Colours come from the light theme's tokens whatever theme is on screen (Release 1 R31).
const THEME = LIGHT_GANTT_THEME;
const ELLIPSIS = '…';

// Page chrome draws through a PdfDraw2D at scale 1, so a CSS `px` size is a point size.
export function font(size: number, weight: 400 | 600 = 400): string {
  return `${weight} ${size}px Inter`;
}

export const TITLE_FONT = font(11, 600);
export const SUBTITLE_FONT = font(9);
export const FIGURE_LABEL_FONT = font(9);
export const FIGURE_VALUE_FONT = font(9, 600);
export const SECTION_FONT = font(10, 600);
export const SUMMARY_TABLE_FONT = font(8);
export const SUMMARY_TABLE_HEADER_FONT = font(8, 600);
export const TABLE_FONT = font(7);
export const TABLE_BOLD_FONT = font(7, 600);
export const FOOTER_FONT = font(7);
export const FOOTER_BOLD_FONT = font(7, 600);
const RULE_WIDTH = 0.5;
/** The gap between the footer's groups, and between the header's left and right sides. */
export const FOOTER_GROUP_GAP = 16;

/** A page's bands, in points. */
export interface PageFrame {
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

export function pageFrame(paper: PaperSize): PageFrame {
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
export function fitText(draw: Draw2D, value: string, width: number, fontSpec: string): string {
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
export function headerLines(
  draw: Draw2D,
  label: string,
  width: number,
  fontSpec: string,
): string[] {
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

export function rule(
  draw: Draw2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
): void {
  draw.line(x1, y1, x2, y2, color, { width: RULE_WIDTH });
}

// ---------------------------------------------------------------------------------------------
// Header and footer (Release 1 R29), on every page.

/** What the header's first line and its right side print. */
export interface HeaderContext {
  projectCode: string;
  projectName: string;
  statusDate: WallClock | null;
}

/**
 * The header: "{project code} {project name}" with `secondLine` under it on the left, and
 * "Status date {date}" with `rightSecondLine` (if any) under it on the right, over a rule.
 */
export function drawHeader(
  draw: Draw2D,
  frame: PageFrame,
  context: HeaderContext,
  secondLine: string,
  rightSecondLine: string | null = null,
): void {
  const firstLine = frame.headerTop + 9;
  const secondLineY = frame.headerTop + 25;
  const statusLine = `Status date ${formatScheduleDate(context.statusDate)}`;

  const rightWidth = Math.min(
    frame.contentWidth / 2,
    Math.max(
      draw.measureText(statusLine, SUBTITLE_FONT),
      rightSecondLine === null ? 0 : draw.measureText(rightSecondLine, SUBTITLE_FONT),
    ),
  );
  const leftWidth = frame.contentWidth - rightWidth - FOOTER_GROUP_GAP;

  draw.text(
    frame.left,
    firstLine,
    fitText(draw, `${context.projectCode} ${context.projectName}`, leftWidth, TITLE_FONT),
    { color: THEME.foreground, font: TITLE_FONT },
  );
  draw.text(frame.left, secondLineY, fitText(draw, secondLine, leftWidth, SUBTITLE_FONT), {
    color: THEME.mutedForeground,
    font: SUBTITLE_FONT,
  });
  draw.text(frame.right, firstLine, fitText(draw, statusLine, rightWidth, SUBTITLE_FONT), {
    color: THEME.foreground,
    font: SUBTITLE_FONT,
    align: 'right',
  });
  if (rightSecondLine !== null) {
    draw.text(frame.right, secondLineY, fitText(draw, rightSecondLine, rightWidth, SUBTITLE_FONT), {
      color: THEME.mutedForeground,
      font: SUBTITLE_FONT,
      align: 'right',
    });
  }
  const ruleY = frame.tableTop - 2;
  rule(draw, frame.left, ruleY, frame.right, ruleY, THEME.border);
}

/** What the footer prints besides the page number. */
export interface FooterContext {
  printedAt: WallClock;
  brandName: string;
  /** Adds "Includes unsaved changes" after the print time (Release 1 R27). */
  unsaved?: boolean;
}

/**
 * A legend the footer places between its groups: it draws at (`x`, `y`), or with `measureOnly`
 * only measures; either way it returns its width.
 */
export type FooterLegend = (draw: Draw2D, x: number, y: number, measureOnly: boolean) => number;

export function drawFooter(
  draw: Draw2D,
  frame: PageFrame,
  context: FooterContext,
  pageNumber: number,
  pageCount: number,
  options: { legend?: FooterLegend | null } = {},
): void {
  const legend = options.legend ?? null;
  rule(draw, frame.left, frame.footerTop, frame.right, frame.footerTop, THEME.border);
  const y = frame.footerTop + REPORT_LAYOUT.footerHeight / 2;

  // Left: when it was printed, and whether unsaved edits are in it (Release 1 R27).
  const printed = `Printed ${formatScheduleDateTime(context.printedAt).replace(' · ', ' ')}`;
  draw.text(frame.left, y, printed, { color: THEME.mutedForeground, font: FOOTER_FONT });
  let leftEnd = frame.left + draw.measureText(printed, FOOTER_FONT);
  if (context.unsaved === true) {
    const unsavedX = leftEnd + FOOTER_GROUP_GAP;
    const unsaved = 'Includes unsaved changes';
    draw.text(unsavedX, y, unsaved, { color: THEME.foreground, font: FOOTER_BOLD_FONT });
    leftEnd = unsavedX + draw.measureText(unsaved, FOOTER_BOLD_FONT);
  }

  // Right: the brand, then the page number. With a legend the brand takes only the space the
  // legend leaves, so a long brand name is cut short instead of running into the legend.
  const pageLabel = `Page ${pageNumber} of ${pageCount}`;
  draw.text(frame.right, y, pageLabel, {
    color: THEME.mutedForeground,
    font: FOOTER_FONT,
    align: 'right',
  });
  const brandRight = frame.right - draw.measureText(pageLabel, FOOTER_FONT) - FOOTER_GROUP_GAP;
  const legendWidth = legend === null ? 0 : legend(draw, 0, y, true);
  const legendSpace = legend === null ? 0 : legendWidth + FOOTER_GROUP_GAP;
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

  // The legend sits between the two groups.
  if (legend !== null) {
    const rightStart = brandRight - draw.measureText(brand, FOOTER_FONT);
    const free = rightStart - leftEnd - 2 * FOOTER_GROUP_GAP;
    const x = leftEnd + FOOTER_GROUP_GAP + Math.max(0, (free - legendWidth) / 2);
    legend(draw, x, y, false);
  }
}
