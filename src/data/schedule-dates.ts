import type {
  ComputedActivityResult,
  ScheduleActivity,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';

/** The start and finish an activity shows to the user; `null` when it has none. */
export interface ProgressDates {
  start: WallClock | null;
  finish: WallClock | null;
}

/**
 * The dates the user sees for an activity, the one rule for the grid, the Gantt, the Details panel
 * and the engine (Release 1 spec §5.1): the calculated early dates in Calculated mode, else the
 * imported early dates, then the imported planned dates, then the actual dates, else nothing.
 * The engine's WBS rollup (`rollup.ts`) keeps its own order for summary dates (actual dates first
 * when nothing was calculated); it doesn't use this rule.
 */
export function activityDisplayDates(
  document: ScheduleDocument,
  activity: ScheduleActivity,
): ProgressDates {
  const computed =
    document.settings.displayMode === 'calculated'
      ? document.computed?.activities[activity.id]
      : undefined;
  return {
    start:
      computed?.earlyStart ??
      activity.sourceDates?.early.start ??
      activity.sourceDates?.planned.start ??
      activity.actualStart ??
      null,
    finish:
      computed?.earlyFinish ??
      activity.sourceDates?.early.finish ??
      activity.sourceDates?.planned.finish ??
      activity.actualFinish ??
      null,
  };
}

/**
 * An activity's late dates as the user sees them (Release 2 R5): the calculated late dates in
 * Calculated mode when the solve has a result for the activity, else the imported late dates, else
 * nothing.
 */
export function activityLateDates(
  document: ScheduleDocument,
  activity: ScheduleActivity,
): ProgressDates {
  const computed =
    document.settings.displayMode === 'calculated'
      ? document.computed?.activities[activity.id]
      : undefined;
  return {
    start: computed?.lateStart ?? activity.sourceDates?.late.start ?? null,
    finish: computed?.lateFinish ?? activity.sourceDates?.late.finish ?? null,
  };
}

/**
 * An activity's total float and criticality as the grid shows them: the solve's results when
 * there are any for it, else the imported total float against the schedule's thresholds (D11: a
 * completed activity is never critical or near-critical). The R23 filters and the Release 2
 * analysis (R5) use the same rule.
 */
export function activityFloat(
  document: ScheduleDocument,
  computed: ComputedActivityResult | undefined,
  act: ScheduleActivity,
): { totalFloat: number | null; isCritical: boolean; isNearCritical: boolean } {
  if (computed !== undefined) {
    return {
      totalFloat: computed.totalFloat,
      isCritical: computed.isCritical,
      isNearCritical: computed.isNearCritical,
    };
  }
  const totalFloat = act.sourceDates?.totalFloat ?? null;
  const completed = act.status === 'completed';
  const isCritical =
    !completed && totalFloat !== null && totalFloat <= document.settings.criticalThresholdMinutes;
  const isNearCritical =
    !completed &&
    !isCritical &&
    totalFloat !== null &&
    totalFloat <= document.settings.nearCriticalThresholdMinutes;
  return { totalFloat, isCritical, isNearCritical };
}

/**
 * The duration % as P6 defines it (R4): 0 when not started, 100 when completed, and for an activity
 * in progress `round1(clamp((OD − RD) / OD × 100, 0, 100))`, or 0 when the original duration is 0.
 */
export function deriveDurationPercent(
  activity: Pick<ScheduleActivity, 'status' | 'originalDuration' | 'remainingDuration'>,
): number {
  if (activity.status === 'not_started') return 0;
  if (activity.status === 'completed') return 100;
  const od = activity.originalDuration;
  if (!Number.isFinite(od) || od <= 0) return 0;
  const raw = ((od - activity.remainingDuration) / od) * 100;
  const clamped = Math.min(100, Math.max(0, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * The load-time normalization of R4 (D15): every activity whose duration % is `null` gets
 * `deriveDurationPercent`. It isn't an edit; the value is stored with the next save. Returns the
 * same document when no duration % is missing, else a copy that keeps the other activities as they
 * are.
 */
export function normalizeScheduleDocument(document: ScheduleDocument): ScheduleDocument {
  if (!document.activities.some((activity) => activity.percent.duration === null)) return document;
  return {
    ...document,
    activities: document.activities.map((activity) =>
      activity.percent.duration === null
        ? {
            ...activity,
            percent: { ...activity.percent, duration: deriveDurationPercent(activity) },
          }
        : activity,
    ),
  };
}
