import type { WallClock } from '@/data/schedule-types';
import type { SplitBarSpec, WaterfallSpec } from '@/features/analytics/charts/bar-chart';
import type { LineChartSpec } from '@/features/analytics/charts/line-chart';
import { criticalRows, criticalSummary, floatErosionRows } from '@/features/analytics/critical';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import {
  countItems,
  driverCells,
  driverRows,
  splitBarSpec,
  splitNote,
  splitText,
  splitUnavailableText,
  waterfallSpec,
} from '@/features/analytics/delays';
import { buildInsights } from '@/features/analytics/insights';
import { finishTrendSpec, overviewTileInput, overviewTiles } from '@/features/analytics/overview';
import {
  deviationTiles,
  memberRows,
  NO_LATE_DATES_NOTE,
  NO_WEIGHT_NOTE,
  noStatusDateNote,
  progressCurveSpec,
  WEIGHT_NOTE,
} from '@/features/analytics/progress';
import type { PaperSize } from './report-model';

// The analysis PDF's content (Release 2 spec §4.11 R32), computed without jsPDF, React or the DOM:
// the pages the user chose, each built from the Dashboard's data with the builders its tabs use, for
// the period chosen on the page.

/** The analysis PDF's pages (R32), each named after its Dashboard tab. */
export type AnalysisPageId = 'overview' | 'delays' | 'critical-path' | 'progress';

/** The pages in the order they print (R32). */
export const ANALYSIS_PAGE_IDS: readonly AnalysisPageId[] = [
  'overview',
  'delays',
  'critical-path',
  'progress',
];

/** Each page's name: its checkbox in the export dialog and its title in the PDF (R23, R32). */
export const ANALYSIS_PAGE_LABELS: Record<AnalysisPageId, string> = {
  overview: 'Overview',
  delays: 'Delays',
  'critical-path': 'Critical path',
  progress: 'Progress',
};

/** What the analysis PDF prints around its model: the header and footer lines (R32). */
export interface AnalysisReportContext {
  paper: PaperSize;
  projectCode: string;
  projectName: string;
  /** The members of the series (R1), for "Analysis of {n} schedules". */
  memberCount: number;
  fromCode: string;
  toCode: string;
  /** To's status date. */
  statusDate: WallClock | null;
  printedAt: WallClock;
  brandName: string;
}

/** A key figure: its label, its value and a sub-line, `''` for none (R22, R27). */
export interface AnalysisFigure {
  label: string;
  value: string;
  sub: string;
}

/**
 * The split of the period (R13) as the Delays page prints it: the words, the bar and any note once
 * the engine made it; why it isn't available; or `missing` when its analysis failed ("—").
 */
export type AnalysisSplit =
  | { kind: 'ready'; text: string; bar: SplitBarSpec; note: string | null }
  | { kind: 'unavailable'; text: string }
  | { kind: 'missing' };

/** Overview (R32): the tiles as a two-column table, the sentences and the finish trend. */
export interface OverviewPageModel {
  id: 'overview';
  kind: 'overview';
  tiles: AnalysisFigure[];
  sentences: string[];
  trend: LineChartSpec;
}

/**
 * Delays (R32): the waterfall, the split, the change counts and the first rows of the drivers
 * table with "Critical activities only" on. `counts` is `null` when the period analysis failed.
 */
export interface DelaysPageModel {
  id: 'delays';
  kind: 'delays';
  waterfall: WaterfallSpec;
  split: AnalysisSplit;
  counts: string | null;
  /** The drivers table's cells, at most 25 rows. */
  drivers: string[][];
  /** The drivers table's rows before the cap. */
  driverTotal: number;
}

/**
 * Critical path (R32): the summary line, up to 25 Joined and 25 Left, and the float erosion
 * table. `summary` is `null` (and the lists empty) when the period analysis failed.
 */
export interface CriticalPathPageModel {
  id: 'critical-path';
  kind: 'critical-path';
  summary: string | null;
  joined: string[][];
  joinedTotal: number;
  left: string[][];
  leftTotal: number;
  erosion: string[][];
}

/**
 * Progress (R32): the deviation figures, the curve with its notes, and the per-member table.
 * `curve` and `members` are `null` when the curves failed.
 */
export interface ProgressPageModel {
  id: 'progress';
  kind: 'progress';
  figures: AnalysisFigure[];
  /** "{To name} has no status date, so there is no deviation to show.", when it has none. */
  statusNote: string | null;
  curve: LineChartSpec | null;
  /** What the curve is weighted by (R18). */
  weightNote: string;
  /** The baseline without weight, or without late dates (R19). */
  curveNotes: string[];
  members: string[][] | null;
}

export type AnalysisPageModel =
  OverviewPageModel | DelaysPageModel | CriticalPathPageModel | ProgressPageModel;

export interface AnalysisReportModel {
  /** In `ANALYSIS_PAGE_IDS` order. */
  pages: AnalysisPageModel[];
}

/** The most rows each list prints (R32). */
export const MAX_LIST_ROWS = 25;

function overviewPage(data: DashboardData, milestones: readonly string[]): OverviewPageModel {
  const input = overviewTileInput(data);
  return {
    id: 'overview',
    kind: 'overview',
    tiles: overviewTiles(input),
    sentences: buildInsights(input),
    trend: finishTrendSpec(data.members, milestones),
  };
}

function splitOf(data: DashboardData): AnalysisSplit {
  const split = data.split.split;
  const hoursPerDay = data.analysisCalendar.hoursPerDay;
  if (split === null) return { kind: 'missing' };
  if (!split.ok) return { kind: 'unavailable', text: splitUnavailableText(split.message) };
  return {
    kind: 'ready',
    text: splitText(split, hoursPerDay),
    bar: splitBarSpec(split, hoursPerDay),
    note: splitNote(split, data.from.schedule.name, hoursPerDay),
  };
}

function delaysPage(data: DashboardData): DelaysPageModel {
  const { members, movements } = data;
  const indexOf = (id: string) => members.findIndex((member) => member.schedule.id === id);
  const analysis = data.period.analysis;
  const drivers =
    analysis === null ? null : driverRows(analysis, { criticalOnly: true, tags: new Set() });
  return {
    id: 'delays',
    kind: 'delays',
    waterfall: waterfallSpec(
      members,
      movements,
      indexOf(data.from.schedule.id),
      indexOf(data.to.schedule.id),
      data.analysisCalendar.hoursPerDay,
    ),
    split: splitOf(data),
    counts:
      analysis === null
        ? null
        : countItems(analysis.counts)
            .map((item) => item.text)
            .join(' · '),
    drivers: (drivers?.rows ?? []).slice(0, MAX_LIST_ROWS).map(driverCells),
    driverTotal: drivers?.total ?? 0,
  };
}

function criticalPathPage(data: DashboardData): CriticalPathPageModel {
  const analysis = data.period.analysis;
  if (analysis === null) {
    return {
      id: 'critical-path',
      kind: 'critical-path',
      summary: null,
      joined: [],
      joinedTotal: 0,
      left: [],
      leftTotal: 0,
      erosion: [],
    };
  }
  const joined = criticalRows(analysis, 'joined');
  const left = criticalRows(analysis, 'left');
  return {
    id: 'critical-path',
    kind: 'critical-path',
    summary: criticalSummary(analysis),
    joined: joined.slice(0, MAX_LIST_ROWS),
    joinedTotal: joined.length,
    left: left.slice(0, MAX_LIST_ROWS),
    leftTotal: left.length,
    erosion: floatErosionRows(analysis),
  };
}

function progressPage(data: DashboardData): ProgressPageModel {
  const { members, to } = data;
  const curves = data.curves.curves;
  const hoursPerDay = data.analysisCalendar.hoursPerDay;
  const curveNotes: string[] = [];
  if (curves !== null && curves.totalWeight === 0) curveNotes.push(NO_WEIGHT_NOTE);
  if (curves !== null && !curves.hasLateDates) curveNotes.push(NO_LATE_DATES_NOTE);
  return {
    id: 'progress',
    kind: 'progress',
    figures: deviationTiles(curves, hoursPerDay),
    statusNote: to.digest.statusDate === null ? noStatusDateNote(to.schedule.name) : null,
    curve: curves === null ? null : progressCurveSpec(curves, members, to),
    weightNote: WEIGHT_NOTE,
    curveNotes,
    members: curves === null ? null : memberRows(curves, members, hoursPerDay),
  };
}

/**
 * The analysis PDF's model (R32) for the Dashboard's period: one page per chosen page, in
 * `ANALYSIS_PAGE_IDS` order whatever order `pages` lists them in. `milestones` are the code keys the
 * finish trend draws (R9), as the Overview's picker keeps them. An analysis that failed prints as
 * missing, as on screen.
 */
export function buildAnalysisReportModel(
  data: DashboardData,
  milestones: readonly string[],
  pages: readonly AnalysisPageId[],
): AnalysisReportModel {
  const chosen = new Set(pages);
  return {
    pages: ANALYSIS_PAGE_IDS.filter((id) => chosen.has(id)).map((id): AnalysisPageModel => {
      switch (id) {
        case 'overview':
          return overviewPage(data, milestones);
        case 'delays':
          return delaysPage(data);
        case 'critical-path':
          return criticalPathPage(data);
        case 'progress':
          return progressPage(data);
      }
    }),
  };
}
