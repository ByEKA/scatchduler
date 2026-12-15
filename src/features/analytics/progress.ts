// The Progress tab's figures (Release 2 spec §4.7 R18–R22; §4.10 R31 e): the "Progress curve"
// chart, the deviation at To's status date, the progress by update and what is due but not
// finished. Pure; no React.
import type { ProgressCurves, WallClock } from '@/data/schedule-types';
import type { LineChartSpec, LineSeries } from '@/features/analytics/charts/line-chart';
import {
  beiText,
  codeText,
  formatDays,
  formatPercentValue,
  formatPoints,
  memberLabel,
  MISSING,
  type AnalysisColumn,
} from '@/features/analytics/labels';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import { ACTIVITY_STATUS_LABELS } from '@/features/schedule/grid-views';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { MINUTES_PER_DAY, wallClockToCivilMinutes } from '@/lib/civil-date';

/** The deviation figures' labels, in order (R22). */
export const DEVIATION_LABELS = [
  'Planned (early)',
  'Planned (late)',
  'Actual',
  'Difference',
  'Schedule position',
  'BEI',
] as const;

/**
 * The per-member table's caption and columns (R22): on screen it is the chart's Table view, and
 * the analysis PDF prints it under the curve.
 */
export const PROGRESS_BY_UPDATE_CAPTION = 'Progress by update';
export const PROGRESS_BY_UPDATE_COLUMNS: readonly AnalysisColumn[] = [
  { label: 'Schedule', kind: 'name' },
  { label: 'Status date', kind: 'figure' },
  { label: 'Planned (early)', kind: 'figure' },
  { label: 'Planned (late)', kind: 'figure' },
  { label: 'Actual', kind: 'figure' },
  { label: 'Difference', kind: 'figure' },
  { label: 'Schedule position', kind: 'figure' },
];

/** "Due but not finished": its title and columns (R22). */
export const DUE_TITLE = 'Due but not finished';
export const DUE_COLUMNS: readonly AnalysisColumn[] = [
  { label: 'Code', kind: 'code' },
  { label: 'Name', kind: 'name' },
  { label: 'Baseline finish', kind: 'figure' },
  { label: 'Finish now', kind: 'figure' },
  { label: 'Status', kind: 'text' },
];

/** The Progress tab's notes (R18, R19, R22; plan call 8). */
export const WEIGHT_NOTE =
  'Weighted by original duration. Curves weighted by labour hours or cost will follow resource import.';
export const NO_LATE_DATES_NOTE =
  'The baseline has no late dates. Calculate it to see the late curve.';
export const NO_WEIGHT_NOTE = 'No planned curve: the baseline has no activities with a duration.';

/** "{To name} has no status date, so there is no deviation to show." (plan call 8). */
export function noStatusDateNote(toName: string): string {
  return `${toName} has no status date, so there is no deviation to show.`;
}

const LATE_DASH = [2, 3];
const FORECAST_DASH = [6, 4];

/**
 * The deviation figures at To's status date (R22): the planned values, the actual and the
 * difference in points, the schedule position in signed days on the analysis calendar, and BEI to
 * two decimals. "—" stands for a figure that doesn't exist.
 */
export function deviationFigures(
  curves: ProgressCurves,
  hoursPerDay: number,
): Array<[string, string]> {
  const deviation = curves.deviation;
  return [
    ['Planned (early)', formatPercentValue(deviation?.plannedEarly ?? null)],
    ['Planned (late)', formatPercentValue(deviation?.plannedLate ?? null)],
    ['Actual', formatPercentValue(deviation?.actual ?? null)],
    ['Difference', formatPoints(deviation?.difference ?? null)],
    ['Schedule position', formatDays(deviation?.positionMinutes ?? null, hoursPerDay)],
    ['BEI', beiText(curves.bei).value],
  ];
}

/**
 * The deviation figures as tiles (R22): BEI's carries "{finished} finished · {due} due" when
 * something was due; the others have no sub-line. Without the curves, every value is "—".
 */
export function deviationTiles(
  curves: ProgressCurves | null,
  hoursPerDay: number,
): Array<{ label: string; value: string; sub: string }> {
  if (curves === null) return DEVIATION_LABELS.map((label) => ({ label, value: MISSING, sub: '' }));
  const beiSub = beiText(curves.bei).sub;
  return deviationFigures(curves, hoursPerDay).map(([label, value]) => ({
    label,
    value,
    sub: label === 'BEI' ? beiSub : '',
  }));
}

/**
 * The "Progress curve" (R19–R22, R31 e) on a date axis. "Planned (early)" is solid in `plan`;
 * "Planned (late)" dashed [2, 3] in `planLate`, only with late dates, and the band between them is
 * filled in `plan`. "Actual" is solid in `actual` with a circle at each member's status date, in
 * series order. "Forecast" is dashed [6, 4] in `forecast`, from `forecastStart` through the samples
 * that have a forecast, up to the first sample at or after To's forecast finish (R21). A vertical
 * `statusLine` rule marks To's status date. A series without a line to draw (no weight, no point,
 * no forecast after the status date) is left out, so the legend names only what is drawn. The x
 * axis spans what is drawn; with nothing drawn, the members' status dates, else their forecast
 * finishes.
 */
export function progressCurveSpec(
  curves: ProgressCurves,
  members: readonly AnalysisMember[],
  to: AnalysisMember,
): LineChartSpec {
  const sampleX = curves.samples.map((sample) => wallClockToCivilMinutes(sample.t) ?? 0);
  const series: LineSeries[] = [];
  let band: LineChartSpec['band'];

  if (curves.samples.length > 0) {
    series.push({
      label: 'Planned (early)',
      color: 'plan',
      dash: null,
      marker: null,
      points: curves.samples.map((sample, index) => ({
        x: sampleX[index]!,
        y: sample.early,
        tooltip: [],
      })),
    });
    if (curves.hasLateDates) {
      series.push({
        label: 'Planned (late)',
        color: 'planLate',
        dash: LATE_DASH,
        marker: null,
        points: curves.samples.map((sample, index) => ({
          x: sampleX[index]!,
          y: sample.late,
          tooltip: [],
        })),
      });
      band = { upper: 0, lower: 1, color: 'plan' };
    }
  }

  const byId = new Map(members.map((member) => [member.schedule.id, member]));
  const actual = curves.members.flatMap((point) => {
    const x = wallClockToCivilMinutes(point.statusDate);
    if (x === null) return [];
    const member = byId.get(point.scheduleId);
    return [
      {
        x,
        y: point.actual,
        tooltip:
          member === undefined ? [] : [memberLabel(member), formatPercentValue(point.actual)],
      },
    ];
  });
  if (actual.length > 0) {
    series.push({ label: 'Actual', color: 'actual', dash: null, marker: 'circle', points: actual });
  }

  const start = curves.forecastStart;
  const startX = start === null ? null : wallClockToCivilMinutes(start.t);
  const finishX = wallClockToCivilMinutes(to.digest.forecastFinish);
  const after: LineSeries['points'][number][] = [];
  for (const [index, sample] of curves.samples.entries()) {
    if (sample.forecast === null) continue;
    const x = sampleX[index]!;
    after.push({ x, y: sample.forecast, tooltip: [] });
    // The forecast runs to To's forecast finish (R21); past it, it would only stay at 100 %.
    if (finishX !== null && x >= finishX) break;
  }
  if (start !== null && startX !== null && after.length > 0) {
    series.push({
      label: 'Forecast',
      color: 'forecast',
      dash: FORECAST_DASH,
      marker: null,
      points: [{ x: startX, y: start.value, tooltip: [] }, ...after],
    });
  }

  const statusX = wallClockToCivilMinutes(to.digest.statusDate);
  const rules: NonNullable<LineChartSpec['rules']> =
    statusX === null
      ? []
      : [{ axis: 'x', at: statusX, color: 'statusLine', dash: null, label: 'Status date' }];

  const drawn = [
    ...series.flatMap((line) => line.points.map((point) => point.x)),
    ...rules.map((rule) => rule.at),
  ];
  // With nothing to draw, the axis spans the members' status dates, else their forecast finishes;
  // only a series without any of these dates gets a day of its own at the epoch.
  const datesOf = (pick: (member: AnalysisMember) => WallClock | null) =>
    members
      .map((member) => wallClockToCivilMinutes(pick(member)))
      .filter((value): value is number => value !== null);
  const statusDates = datesOf((member) => member.digest.statusDate);
  const finishes = datesOf((member) => member.digest.forecastFinish);
  const xs =
    drawn.length > 0
      ? drawn
      : statusDates.length > 0
        ? statusDates
        : finishes.length > 0
          ? finishes
          : [0];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  // A single moment gets a day on each side, so the axis has a width.
  const domain: [number, number] =
    lo === hi ? [lo - MINUTES_PER_DAY, hi + MINUTES_PER_DAY] : [lo, hi];

  return {
    title: 'Progress curve',
    xTitle: 'Date',
    yTitle: '% complete',
    x: { kind: 'time', domain },
    y: { kind: 'percent' },
    series,
    ...(band === undefined ? {} : { band }),
    rules,
  };
}

/**
 * "Progress by update" (R22), also the chart's Table view: one row per member in series order with
 * its status date and the deviation at it; "—" for a member without a point on the curve.
 */
export function memberRows(
  curves: ProgressCurves,
  members: readonly AnalysisMember[],
  hoursPerDay: number,
): string[][] {
  const byId = new Map(curves.members.map((deviation) => [deviation.scheduleId, deviation]));
  return members.map((member) => {
    const deviation = byId.get(member.schedule.id) ?? null;
    return [
      `${member.schedule.name} (${codeText(member.schedule.code)})`,
      formatScheduleDate(member.digest.statusDate),
      formatPercentValue(deviation?.plannedEarly ?? null),
      formatPercentValue(deviation?.plannedLate ?? null),
      formatPercentValue(deviation?.actual ?? null),
      formatPoints(deviation?.difference ?? null),
      formatDays(deviation?.positionMinutes ?? null, hoursPerDay),
    ];
  });
}

/**
 * "Due but not finished" (R22): code, name, the baseline's finish, To's finish and To's status,
 * in the engine's order (baseline finish, then code), at most 200.
 */
export function dueRows(curves: ProgressCurves): string[][] {
  return curves.dueNotFinished.map((activity) => [
    activity.code,
    activity.name,
    formatScheduleDate(activity.baselineFinish),
    formatScheduleDate(activity.finishNow),
    ACTIVITY_STATUS_LABELS[activity.status],
  ]);
}
