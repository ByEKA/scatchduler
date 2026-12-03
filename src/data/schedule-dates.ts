import type { ScheduleActivity, ScheduleDocument, WallClock } from '@/data/schedule-types';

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
