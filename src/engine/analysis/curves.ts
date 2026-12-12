import { activityDisplayDates, activityLateDates, type ProgressDates } from '@/data/schedule-dates';
import type {
  ActivityType,
  CurveDeviation,
  CurveSample,
  DueNotFinished,
  ProgressCurves,
  ProgressCurvesInput,
  ScheduleActivity,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';
import {
  compileCalendar,
  snapForwardToWorkStart,
  workingMinutesBetween,
  type CompiledCalendar,
} from '@/engine/calendar';
import { compareCodes, firstByCode, latestShownFinish } from '@/engine/compare';
import { calendarResolver } from '@/engine/progress-update';
import { activityRollupPercent, projectRollup } from '@/engine/rollup';
import { MINUTES_PER_DAY, startOfCivilDay, toMinutes, toWallClock } from '@/engine/time';

/** Ranges longer than this many days are sampled every 7th day (R19). */
const WEEKLY_BEYOND_DAYS = 4000;
/** How many rows "Due but not finished" lists at most (R22). */
const DUE_NOT_FINISHED_LIMIT = 200;
/** The activity types BEI counts: tasks and milestones (R22). */
const BEI_TYPES: ReadonlySet<ActivityType> = new Set<ActivityType>([
  'task',
  'start_milestone',
  'finish_milestone',
]);
/** Curve values within this many points of each other compare as equal (floating point). */
const EPSILON = 1e-9;

/**
 * One activity's part of a curve, in civil minutes: 0 up to `start`, `amount` from `finish`, and in
 * between `amount` × the share of the working time from `start` to `finish` that has passed. When
 * `working` is 0 (no working time in the span, or no calendar), it steps from 0 to `amount` at
 * `finish`.
 */
interface Span {
  amount: number;
  start: number;
  finish: number;
  calendar: CompiledCalendar | null;
  working: number;
}

function makeSpan(
  amount: number,
  start: number,
  finish: number,
  calendar: CompiledCalendar | null,
): Span {
  const working =
    calendar !== null && finish > start ? workingMinutesBetween(calendar, start, finish) : 0;
  return { amount, start, finish, calendar, working: Math.max(0, working) };
}

/**
 * The moment `span` starts to move: its first working moment from its start when it has working
 * time, else its finish, where it steps.
 */
function spanBegin(span: Span): number {
  return span.working > 0 && span.calendar !== null
    ? snapForwardToWorkStart(span.calendar, span.start)
    : span.finish;
}

/** `span`'s value at the minute `t`. */
function spanAt(span: Span, t: number): number {
  if (t >= span.finish) return span.amount;
  if (t <= span.start || span.working <= 0 || span.calendar === null) return 0;
  return (span.amount * workingMinutesBetween(span.calendar, span.start, t)) / span.working;
}

/** Σ of the spans' values at the minute `t`. */
function spansAt(spans: readonly Span[], t: number): number {
  let sum = 0;
  for (const span of spans) sum += spanAt(span, t);
  return sum;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

/**
 * A planned curve of the reference (R19): P(t) = Σ wᵢ fᵢ(t) / Σ wᵢ, in %. `begin` is the plan's
 * start, the moment the curve first moves: P(t) is 0 for every t < begin and for t = begin unless a
 * step falls there, and positive just after it. `end` is the latest finish. Both `null` without
 * spans.
 */
interface PlannedCurve {
  spans: Span[];
  weight: number;
  begin: number | null;
  end: number | null;
}

/** P(t) in %, computed exactly; `weight` must be positive. */
function plannedAt(curve: PlannedCurve, t: number): number {
  return spansAt(curve.spans, t) / curve.weight;
}

/**
 * The planned curve over `activities` with `datesOf` (R18, R19). Weights are the original
 * durations (≥ 0); activities without one weigh nothing. An activity with only one date steps at
 * it, and one without dates never moves (it still weighs).
 */
function plannedCurve(
  activities: readonly ScheduleActivity[],
  weight: number,
  datesOf: (activity: ScheduleActivity) => ProgressDates,
  calendarOf: (activity: ScheduleActivity) => CompiledCalendar | null,
): PlannedCurve {
  const spans: Span[] = [];
  let begin: number | null = null;
  let end: number | null = null;
  for (const activity of activities) {
    const w = Math.max(0, activity.originalDuration);
    if (w <= 0) continue;
    const dates = datesOf(activity);
    const startDate = dates.start ?? dates.finish;
    const finishDate = dates.finish ?? dates.start;
    if (startDate === null || finishDate === null) continue;
    const span = makeSpan(
      100 * w,
      toMinutes(startDate),
      toMinutes(finishDate),
      calendarOf(activity),
    );
    spans.push(span);
    const first = spanBegin(span);
    if (begin === null || first < begin) begin = first;
    if (end === null || span.finish > end) end = span.finish;
  }
  return { spans, weight, begin, end };
}

/** The sample times (R19): `count` day starts from `first`, `step` minutes apart. */
interface Grid {
  first: number;
  step: number;
  count: number;
}

/** The index of the first sample at or after `t`, within 0–count. */
function indexAtOrAfter(grid: Grid, t: number): number {
  const index = Math.ceil((t - grid.first) / grid.step);
  return Math.min(grid.count, Math.max(0, index));
}

/** The index of the first sample after `t`, within 0–count. */
function indexAfter(grid: Grid, t: number): number {
  const index = Math.floor((t - grid.first) / grid.step) + 1;
  return Math.min(grid.count, Math.max(0, index));
}

/**
 * Σ of the spans' values at every sample. Each span adds its full amount from its finish on, and
 * accumulates its share one sample (one day of working time) at a time across its span, so the
 * cost follows the number of samples each span covers.
 */
function sampleSpans(spans: readonly Span[], grid: Grid): Float64Array {
  const partial = new Float64Array(grid.count);
  const full = new Float64Array(grid.count);
  for (const span of spans) {
    const fullFrom = indexAtOrAfter(grid, span.finish);
    if (fullFrom < grid.count) full[fullFrom]! += span.amount;
    if (span.working <= 0 || span.calendar === null) continue;
    let previous = span.start;
    let worked = 0;
    for (let index = indexAfter(grid, span.start); index < fullFrom; index++) {
      const t = grid.first + index * grid.step;
      worked += workingMinutesBetween(span.calendar, previous, t);
      previous = t;
      partial[index]! += (span.amount * worked) / span.working;
    }
  }
  const totals = new Float64Array(grid.count);
  let running = 0;
  for (let index = 0; index < grid.count; index++) {
    running += full[index]!;
    totals[index] = running + partial[index]!;
  }
  return totals;
}

/**
 * The sampling range (R19; the plan's call 3): from the earliest of `starts` to the latest of
 * `finishes`, at 00:00 of each day, weekly when longer than 4,000 days. The first sample is the
 * day start of the range start, the last the first sample after the range end. `null` without
 * any date.
 */
function sampleGrid(starts: readonly number[], finishes: readonly number[]): Grid | null {
  let earliest = Number.POSITIVE_INFINITY;
  let latest = Number.NEGATIVE_INFINITY;
  for (const t of starts) earliest = Math.min(earliest, t);
  for (const t of finishes) latest = Math.max(latest, t);
  if (earliest === Number.POSITIVE_INFINITY && latest === Number.NEGATIVE_INFINITY) return null;
  const rangeStart = earliest === Number.POSITIVE_INFINITY ? latest : earliest;
  const rangeEnd = Math.max(rangeStart, latest);
  const days = rangeEnd - rangeStart > WEEKLY_BEYOND_DAYS * MINUTES_PER_DAY ? 7 : 1;
  const step = days * MINUTES_PER_DAY;
  const first = startOfCivilDay(rangeStart);
  return { first, step, count: Math.floor((rangeEnd - first) / step) + 2 };
}

/**
 * T, the time the early curve reaches `actual` (R22; the plan's call 2), to the minute:
 * - A ≥ P(S): the earliest t ≥ S with P(t) ≥ A, so a plan that is flat at A reads 0;
 * - A < P(S) and A > 0: the earliest t with P(t) ≥ A;
 * - A = 0 < P(S): the last time P(t) is 0, which is the plan's start (`begin`): its first working
 *   moment, or the time of its first step.
 * `null` when the plan never reaches A.
 */
function positionTime(
  curve: PlannedCurve,
  status: number,
  atStatus: number,
  actual: number,
): number | null {
  const reaches = (t: number): boolean => plannedAt(curve, t) + EPSILON >= actual;
  if (atStatus + EPSILON < actual) {
    // Ahead of the plan: search forwards from S to the plan's last finish.
    if (curve.end === null || curve.end <= status || !reaches(curve.end)) return null;
    return firstMinute(status, curve.end, reaches);
  }
  if (atStatus <= actual + EPSILON) return status;
  // Behind the plan, so a span moves by S: P(begin − 1) is 0, and P(S) > A.
  const begin = curve.begin ?? status;
  if (actual <= EPSILON) return Math.min(begin, status);
  return firstMinute(begin - 1, status, reaches);
}

/** The first minute in (low, high] where `test` holds; `test(high)` holds and `test(low)` doesn't. */
function firstMinute(low: number, high: number, test: (t: number) => boolean): number {
  let lo = low;
  let hi = high;
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (test(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Orders rows by baseline finish, earliest first, then by code; rows without one last. */
function byBaselineFinishThenCode(a: DueNotFinished, b: DueNotFinished): number {
  if (a.baselineFinish !== b.baselineFinish) {
    if (a.baselineFinish === null) return 1;
    if (b.baselineFinish === null) return -1;
    const difference = toMinutes(a.baselineFinish) - toMinutes(b.baselineFinish);
    if (difference !== 0) return difference;
  }
  return compareCodes(a.code, b.code);
}

/**
 * BEI and "Due but not finished" at To's status date `status` (R22, D18). Tasks and milestones of
 * the reference (by its type) matched in To by code key, first occurrence on each side. Due: the
 * reference's shown finish is at or before S. Finished: completed in To, whatever the reference
 * finish, so early finishes count and BEI can exceed 1.
 */
function baselineExecution(
  reference: ScheduleDocument,
  to: ScheduleDocument,
  status: number,
): Pick<ProgressCurves, 'bei' | 'dueNotFinished' | 'dueNotFinishedTotal'> {
  const toByKey = firstByCode(to);
  let due = 0;
  let finished = 0;
  const rows: DueNotFinished[] = [];
  for (const [key, planned] of firstByCode(reference)) {
    if (!BEI_TYPES.has(planned.type)) continue;
    const now = toByKey.get(key);
    if (now === undefined) continue;
    const completed = now.status === 'completed';
    if (completed) finished += 1;
    const baselineFinish = activityDisplayDates(reference, planned).finish;
    if (baselineFinish === null || toMinutes(baselineFinish) > status) continue;
    due += 1;
    if (completed) continue;
    rows.push({
      key,
      id: now.id,
      code: now.code,
      name: now.name,
      baselineFinish,
      finishNow: activityDisplayDates(to, now).finish,
      status: now.status,
    });
  }
  rows.sort(byBaselineFinishThenCode);
  return {
    bei: { due, finished, value: due === 0 ? null : finished / due },
    dueNotFinished: rows.slice(0, DUE_NOT_FINISHED_LIMIT),
    dueNotFinishedTotal: rows.length,
  };
}

/**
 * The progress curves of a period's To against the reference (Release 2 R18–R22, D18), on the
 * members' shown values (R5).
 * - **Planned (R18, R19).** The reference's early and late curves, weighted by original duration,
 *   WBS summaries left out; fᵢ is measured on the activity's own calendar. The late curve uses the
 *   shown late dates, each falling back to the shown date; without any late date in the reference
 *   it is `null`.
 * - **Forecast (R21).** From To's status date S: F(t) = Σ wᵢ (pᵢ + (1 − pᵢ) gᵢ(t)) / Σ wᵢ over To's
 *   activities, gᵢ being the share of working time from max(S, shown start) to the shown finish
 *   that has passed (1 just after S when that span has no working time). `forecastStart` is F(S)
 *   with Σ wᵢ pᵢ / Σ wᵢ read as the rollup's % complete (one decimal), so the forecast starts
 *   exactly on To's actual point (S2 e). The samples follow F and never fall below that start, so
 *   the rounding never makes the drawn forecast dip.
 * - **Deviation (R22).** At To's status date with To's rollup %, and at each point with its %,
 *   computed exactly: the planned values, the difference and the schedule position on
 *   `analysisCalendar`.
 * - **BEI (R22, D18)** and "Due but not finished" at To's status date.
 */
export function progressCurves(input: ProgressCurvesInput): ProgressCurves {
  const { reference, to, points } = input;
  const analysis = compileCalendar(input.analysisCalendar);
  const analysisCalendar = 'code' in analysis ? null : analysis;
  const statusDate = to.settings.statusDate;
  const status = statusDate === null ? null : toMinutes(statusDate);

  // Planned curves (R18, R19).
  const planned = reference.activities.filter((activity) => activity.type !== 'wbs_summary');
  const totalWeight = planned.reduce((sum, a) => sum + Math.max(0, a.originalDuration), 0);
  const referenceCalendar = calendarResolver(reference);
  const shownOf = (activity: ScheduleActivity) => activityDisplayDates(reference, activity);
  const lateOf = (activity: ScheduleActivity): ProgressDates => {
    const late = activityLateDates(reference, activity);
    const shown = shownOf(activity);
    return { start: late.start ?? shown.start, finish: late.finish ?? shown.finish };
  };
  const hasLateDates = planned.some((activity) => {
    const late = activityLateDates(reference, activity);
    return late.start !== null || late.finish !== null;
  });
  const early = plannedCurve(planned, totalWeight, shownOf, referenceCalendar);
  const late = hasLateDates ? plannedCurve(planned, totalWeight, lateOf, referenceCalendar) : null;

  // Forecast (R21).
  const current = to.activities.filter((activity) => activity.type !== 'wbs_summary');
  const toWeight = current.reduce((sum, a) => sum + Math.max(0, a.originalDuration), 0);
  const toPercent = projectRollup(to, to.computed)?.percentComplete ?? null;
  const toCalendar = calendarResolver(to);
  const hasForecast = status !== null && toWeight > 0;
  let forecastBase = 0;
  const forecastSpans: Span[] = [];
  if (hasForecast) {
    for (const activity of current) {
      const w = Math.max(0, activity.originalDuration);
      if (w <= 0) continue;
      const percent = activityRollupPercent(activity);
      forecastBase += w * percent;
      const remaining = w * (100 - percent);
      if (remaining <= 0) continue;
      const shown = activityDisplayDates(to, activity);
      const startDate = shown.start ?? shown.finish;
      const finishDate = shown.finish ?? shown.start;
      const span =
        startDate === null || finishDate === null
          ? null
          : makeSpan(
              remaining,
              Math.max(status, toMinutes(startDate)),
              toMinutes(finishDate),
              toCalendar(activity),
            );
      // Without working time in its span, gᵢ is 1 from just after S.
      forecastSpans.push(
        span !== null && span.working > 0 ? span : makeSpan(remaining, status, status + 1, null),
      );
    }
  }

  // F(S), with Σ wᵢ pᵢ / Σ wᵢ read as the rollup's % so that it equals To's actual point (S2 e).
  // The spans' part is 0, since every gᵢ(S) is 0.
  const forecastStart =
    statusDate !== null && hasForecast && toPercent !== null
      ? {
          t: statusDate,
          value: clampPercent(toPercent + spansAt(forecastSpans, status) / toWeight),
        }
      : null;

  // Samples (R19; the plan's call 3).
  let samples: CurveSample[] = [];
  if (totalWeight > 0) {
    const starts: number[] = [];
    const finishes: number[] = [];
    for (const activity of planned) {
      // The activity's span on each planned curve runs from its start to its finish; with only
      // one date it steps there, so that date counts as both (R19).
      for (const dates of [shownOf(activity), lateOf(activity)]) {
        const begin = dates.start ?? dates.finish;
        const end = dates.finish ?? dates.start;
        if (begin !== null) starts.push(toMinutes(begin));
        if (end !== null) finishes.push(toMinutes(end));
      }
    }
    for (const activity of current) {
      const { start } = activityDisplayDates(to, activity);
      if (start !== null) starts.push(toMinutes(start));
    }
    const forecastFinish = latestShownFinish(to);
    if (forecastFinish !== null) finishes.push(toMinutes(forecastFinish));
    const statusDates = points.map((point) => toMinutes(point.statusDate));
    if (status !== null) statusDates.push(status);
    starts.push(...statusDates);
    finishes.push(...statusDates);

    const grid = sampleGrid(starts, finishes);
    if (grid !== null) {
      const earlyTotals = sampleSpans(early.spans, grid);
      const lateTotals = late === null ? null : sampleSpans(late.spans, grid);
      const forecastTotals = hasForecast ? sampleSpans(forecastSpans, grid) : null;
      const forecastFrom = status === null ? grid.count : indexAtOrAfter(grid, status);
      samples = Array.from({ length: grid.count }, (_, index) => ({
        t: toWallClock(grid.first + index * grid.step),
        early: clampPercent(earlyTotals[index]! / totalWeight),
        late: lateTotals === null ? null : clampPercent(lateTotals[index]! / totalWeight),
        forecast:
          forecastTotals === null || forecastStart === null || index < forecastFrom
            ? null
            : Math.max(
                forecastStart.value,
                clampPercent((forecastBase + forecastTotals[index]!) / toWeight),
              ),
      }));
    }
  }

  // Deviation (R22).
  const deviationAt = (at: WallClock, actual: number): CurveDeviation => {
    if (totalWeight <= 0) {
      return {
        statusDate: at,
        plannedEarly: null,
        plannedLate: null,
        actual,
        difference: null,
        positionMinutes: null,
        positionDate: null,
      };
    }
    const minute = toMinutes(at);
    const plannedEarly = clampPercent(plannedAt(early, minute));
    const position = positionTime(early, minute, plannedEarly, actual);
    return {
      statusDate: at,
      plannedEarly,
      plannedLate: late === null ? null : clampPercent(plannedAt(late, minute)),
      actual,
      difference: actual - plannedEarly,
      positionMinutes:
        position === null || analysisCalendar === null
          ? null
          : workingMinutesBetween(analysisCalendar, minute, position),
      positionDate: position === null ? null : toWallClock(position),
    };
  };

  const execution =
    status === null
      ? { bei: null, dueNotFinished: [], dueNotFinishedTotal: 0 }
      : baselineExecution(reference, to, status);

  return {
    samples,
    hasLateDates,
    totalWeight,
    forecastStart,
    deviation:
      statusDate === null || toPercent === null ? null : deviationAt(statusDate, toPercent),
    members: points.map((point) => ({
      scheduleId: point.scheduleId,
      ...deviationAt(point.statusDate, point.percentComplete),
    })),
    ...execution,
  };
}
