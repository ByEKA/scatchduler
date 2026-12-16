import { activityDisplayDates } from '@/data/schedule-dates';
import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  ScheduleComparison,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';
import { matchingActivityIds, type FilterId } from '@/features/schedule/filters';
import { GRID_VIEWS, type GridColumnId, type GridViewId } from '@/features/schedule/grid-views';
import { buildVisibleRows, type VisibleRow } from '@/features/schedule/rows';
import { wallClockToCivilMinutes } from '@/lib/civil-date';

// The progress report's content, computed without jsPDF, React or the DOM (Release 1 spec R28–R31):
// the summary figures, the table rows and columns, and how they split into pages for a paper size.

export type PaperSize = 'a3' | 'a4';

/** Landscape page sizes in points (1/72 in), as jsPDF lays out `'a3'` and `'a4'`. */
export const PAGE_SIZES_PT: Record<PaperSize, { width: number; height: number }> = {
  a3: { width: 1190.55, height: 841.89 },
  a4: { width: 841.89, height: 595.28 },
};

/** The page bands of the report, in points. */
export const REPORT_LAYOUT = {
  margin: 28,
  headerHeight: 40,
  footerHeight: 24,
  tableHeaderHeight: 28,
  rowHeight: 14,
} as const;

/** The table rows a page of `paper` holds under its header, column header and footer. */
export function rowsPerPage(paper: PaperSize): number {
  const { margin, headerHeight, footerHeight, tableHeaderHeight, rowHeight } = REPORT_LAYOUT;
  const height = PAGE_SIZES_PT[paper].height;
  return Math.floor(
    (height - 2 * margin - headerHeight - footerHeight - tableHeaderHeight) / rowHeight,
  );
}

export interface ReportOptions {
  paper: PaperSize;
  summaryPage: boolean;
  tablePages: boolean;
  /** `'all'`: every activity, nothing filtered or collapsed; `'shown'`: the rows on screen now. */
  rows: 'all' | 'shown';
}

/** One of the "Largest finish slips" (R30). `hoursPerDay` is its calendar's, to show `variance` in days. */
export interface ReportSlip {
  code: string;
  name: string;
  baselineFinish: WallClock | null;
  finish: WallClock | null;
  /** Working minutes, signed as in P6: negative means later than the compared schedule (R17). */
  variance: number;
  hoursPerDay: number;
}

/**
 * The summary page's key figures (R30). The baseline figures are `null` (and `largestSlips` empty)
 * without a comparison; `behindBaseline === null` means nothing is compared. `hoursPerDay` is the
 * project's default calendar's, on which `finishVariance` is measured (R18).
 */
export interface ReportSummary {
  projectStart: WallClock | null;
  forecastFinish: WallClock | null;
  baselineFinish: WallClock | null;
  finishVariance: number | null;
  durationPercent: number | null;
  counts: { total: number; completed: number; inProgress: number; notStarted: number };
  behindBaseline: number | null;
  negativeFloat: number;
  warnings: number;
  largestSlips: ReportSlip[];
  hoursPerDay: number;
}

/** A page of the report: the summary, or the table rows `rowStart` (inclusive) to `rowEnd` (exclusive). */
export type ReportPage = { kind: 'summary' } | { kind: 'table'; rowStart: number; rowEnd: number };

export interface ReportModel {
  summary: ReportSummary;
  rows: readonly VisibleRow[];
  /** The grid view's columns without `index` ("#"), in the view's order (R28). */
  columns: readonly GridColumnId[];
  pages: readonly ReportPage[];
}

export interface ReportInput {
  document: ScheduleDocument;
  /** The solve the dates come from, as the grid takes it; `null` before any calculation. */
  summary: ComputedScheduleSummary | null;
  rollups: Record<string, ComputedWbsRollup>;
  comparison: ScheduleComparison | null;
  /** The rows on screen now, with the filters and collapsed WBS applied, for `rows: 'shown'`. */
  shownRows: readonly VisibleRow[];
  view: GridViewId;
}

const LARGEST_SLIPS = 10;
const DEFAULT_HOURS_PER_DAY = 8;

/** The ids of the activities one R23 filter lists for `document` (its dates as shown). */
function listedBy(
  filter: FilterId,
  document: ScheduleDocument,
  comparison: ScheduleComparison | null,
): ReadonlySet<string> {
  return matchingActivityIds(document, new Set([filter]), comparison) ?? new Set();
}

/**
 * The summary figures (R18, R30) over every activity of the document, whatever rows the table
 * shows. "Behind baseline" and "Negative float" count the activities the R23 filters of those names
 * list, and the largest slips come from the activities behind baseline. The activity counts leave
 * WBS summary activities out, as the project rollup behind duration % does. Project start and
 * forecast finish are the earliest shown start and the latest shown finish (R18), the finish
 * leaving WBS summaries out (Release 2 D25), and duration % is the solve's project rollup
 * (`summary.projectRollup`).
 */
function summarize({ document, summary, comparison }: ReportInput): ReportSummary {
  // The shown dates and floats follow `summary`, as in the grid (rows.ts) and its filters.
  const datesDocument: ScheduleDocument =
    summary === document.computed ? document : { ...document, computed: summary };
  const calendarsById = new Map(document.calendars.map((calendar) => [calendar.id, calendar]));
  const defaultCalendar =
    calendarsById.get(document.settings.defaultCalendarId) ?? document.calendars[0];
  const defaultHoursPerDay = defaultCalendar?.hoursPerDay ?? DEFAULT_HOURS_PER_DAY;
  const behind = comparison === null ? null : listedBy('behindBaseline', datesDocument, comparison);

  let projectStart: WallClock | null = null;
  let projectStartMinute = Number.POSITIVE_INFINITY;
  let forecastFinish: WallClock | null = null;
  let forecastFinishMinute = Number.NEGATIVE_INFINITY;
  const counts = { total: 0, completed: 0, inProgress: 0, notStarted: 0 };
  const slips: ReportSlip[] = [];

  for (const activity of document.activities) {
    const shown = activityDisplayDates(datesDocument, activity);
    const startMinute = wallClockToCivilMinutes(shown.start);
    if (startMinute !== null && startMinute < projectStartMinute) {
      projectStart = shown.start;
      projectStartMinute = startMinute;
    }
    // Release 2 D25: a WBS summary's finish never sets the forecast finish, as in Compare.
    const finishMinute =
      activity.type === 'wbs_summary' ? null : wallClockToCivilMinutes(shown.finish);
    if (finishMinute !== null && finishMinute > forecastFinishMinute) {
      forecastFinish = shown.finish;
      forecastFinishMinute = finishMinute;
    }

    const compared = comparison?.activities[activity.id];
    if (compared !== undefined && compared.finishVariance !== null && behind?.has(activity.id)) {
      slips.push({
        code: activity.code,
        name: activity.name,
        baselineFinish: compared.baselineFinish,
        finish: shown.finish,
        variance: compared.finishVariance,
        hoursPerDay: calendarsById.get(activity.calendarId)?.hoursPerDay ?? defaultHoursPerDay,
      });
    }

    if (activity.type === 'wbs_summary') continue;
    counts.total += 1;
    if (activity.status === 'completed') counts.completed += 1;
    else if (activity.status === 'in_progress') counts.inProgress += 1;
    else counts.notStarted += 1;
  }

  slips.sort((a, b) => a.variance - b.variance || a.code.localeCompare(b.code));

  return {
    projectStart,
    forecastFinish,
    baselineFinish: comparison?.baselineFinish ?? null,
    finishVariance: comparison?.finishVariance ?? null,
    durationPercent: summary?.projectRollup?.percentComplete ?? null,
    counts,
    behindBaseline: behind === null ? null : behind.size,
    negativeFloat: listedBy('negativeFloat', datesDocument, comparison).size,
    warnings: summary?.warnings.length ?? 0,
    largestSlips: slips.slice(0, LARGEST_SLIPS),
    hoursPerDay: defaultHoursPerDay,
  };
}

/**
 * The summary page first when asked for, then the table rows in pages of `rowsPerPage(paper)`. A
 * table with no rows still gets one page, so its header and column header print.
 */
function paginate(rowCount: number, options: ReportOptions): ReportPage[] {
  const pages: ReportPage[] = [];
  if (options.summaryPage) pages.push({ kind: 'summary' });
  if (options.tablePages) {
    const perPage = rowsPerPage(options.paper);
    if (rowCount === 0) pages.push({ kind: 'table', rowStart: 0, rowEnd: 0 });
    for (let rowStart = 0; rowStart < rowCount; rowStart += perPage) {
      pages.push({ kind: 'table', rowStart, rowEnd: Math.min(rowCount, rowStart + perPage) });
    }
  }
  return pages;
}

/**
 * The progress report's model (R28–R31). `rows: 'all'` builds every row with no filter and no WBS
 * collapsed, with the comparison's baseline dates and variances; `'shown'` takes `shownRows`. The
 * columns are the grid view's without "#".
 */
export function buildReportModel(input: ReportInput, options: ReportOptions): ReportModel {
  const rows =
    options.rows === 'all'
      ? buildVisibleRows(
          input.document,
          input.summary,
          input.rollups,
          new Set<string>(),
          null,
          input.comparison,
        )
      : input.shownRows;
  return {
    summary: summarize(input),
    rows,
    columns: GRID_VIEWS[input.view].columns.filter((column) => column !== 'index'),
    pages: paginate(rows.length, options),
  };
}
