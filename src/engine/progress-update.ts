import { activityDisplayDates, deriveDurationPercent } from '@/data/schedule-dates';
import type {
  ProgressAsPlannedResult,
  ProgressChanges,
  ScheduleActivity,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';
import {
  compileCalendar,
  ELAPSED_CALENDAR,
  workingMinutesBetween,
  type CompiledCalendar,
} from '@/engine/calendar';
import { toMinutes } from '@/engine/time';

/**
 * The calendar an activity's working time is measured on, as the solve resolves it: the 24-hour
 * calendar for elapsed activities, else its own calendar, the schedule's default calendar, or the
 * first one. Each calendar is compiled once per call. `null` when the calendar has no working time.
 * Also used by `compare.ts` for the variances (R17).
 */
export function calendarResolver(
  document: ScheduleDocument,
): (activity: ScheduleActivity) => CompiledCalendar | null {
  const byId = new Map(document.calendars.map((calendar) => [calendar.id, calendar]));
  const compiled = new Map<string, CompiledCalendar | null>();
  const compile = (id: string): CompiledCalendar | null | undefined => {
    if (compiled.has(id)) return compiled.get(id);
    const calendar = byId.get(id);
    if (calendar === undefined) return undefined;
    const result = compileCalendar(calendar);
    const value = 'code' in result ? null : result;
    compiled.set(id, value);
    return value;
  };
  return (activity) => {
    if (activity.flags.elapsed) return ELAPSED_CALENDAR;
    const own = compile(activity.calendarId);
    if (own !== undefined) return own;
    const fallback = compile(document.settings.defaultCalendarId);
    if (fallback !== undefined) return fallback;
    const first = document.calendars[0];
    return first === undefined ? ELAPSED_CALENDAR : (compile(first.id) ?? null);
  };
}

function isMilestone(activity: ScheduleActivity): boolean {
  return activity.type === 'start_milestone' || activity.type === 'finish_milestone';
}

function sameProgress(activity: ScheduleActivity, changes: ProgressChanges): boolean {
  return (
    changes.status === activity.status &&
    changes.actualStart === activity.actualStart &&
    changes.actualFinish === activity.actualFinish &&
    changes.remainingDuration === activity.remainingDuration &&
    changes.percent.duration === activity.percent.duration &&
    changes.percent.physical === activity.percent.physical &&
    changes.percent.type === activity.percent.type
  );
}

/**
 * Progresses activities "as planned" up to the new status date `statusDate` (R11, D10, D14), against
 * their shown dates as last calculated (`activityDisplayDates`); it never calculates. WBS summaries
 * and level-of-effort activities (which the engine derives) and completed activities are left
 * alone. Shown finish ≤ S: completed, with the actual finish at the shown finish, RD 0 and both %
 * values 100. Shown start < S < shown finish: in progress, with RD the working time from S to the
 * shown finish on the activity's calendar and both % values `round1((OD − RD) / OD × 100)`, or 0
 * when OD is 0. An existing actual start is kept, else it is the shown start. A milestone completes
 * when its date is reached, with both actual dates at that date. Activities without a shown start
 * or finish, and those the rules leave as they are, are unchanged.
 */
export function progressAsPlanned(
  document: ScheduleDocument,
  activityIds: readonly string[] | 'all',
  statusDate: WallClock,
): ProgressAsPlannedResult {
  const chosen = activityIds === 'all' ? null : new Set(activityIds);
  const calendarOf = calendarResolver(document);
  const status = toMinutes(statusDate);
  const changes: Record<string, ProgressChanges> = {};
  const counts = { completed: 0, inProgress: 0, unchanged: 0 };

  for (const activity of document.activities) {
    if (chosen !== null && !chosen.has(activity.id)) continue;
    const next = plannedProgress(document, activity, status, calendarOf);
    if (next === null || sameProgress(activity, next)) {
      counts.unchanged += 1;
      continue;
    }
    changes[activity.id] = next;
    if (next.status === 'completed') counts.completed += 1;
    else counts.inProgress += 1;
  }

  return { changes, counts };
}

/** The activity's progress as planned at the civil minute `status`; `null` leaves it unchanged. */
function plannedProgress(
  document: ScheduleDocument,
  activity: ScheduleActivity,
  status: number,
  calendarOf: (activity: ScheduleActivity) => CompiledCalendar | null,
): ProgressChanges | null {
  if (activity.type === 'wbs_summary' || activity.type === 'level_of_effort') return null;
  if (activity.status === 'completed') return null;
  const shown = activityDisplayDates(document, activity);
  if (shown.start === null || shown.finish === null) return null;
  // Controller decision (Task 5): an activity that actually started after its shown finish is
  // left alone; the plan is out of date for it, and completing it "as planned" would put the
  // actual finish before the actual start (R7).
  const actualStartMinute = activity.actualStart === null ? null : toMinutes(activity.actualStart);

  if (isMilestone(activity)) {
    const date = activity.type === 'start_milestone' ? shown.start : shown.finish;
    if (toMinutes(date) > status) return null;
    if (actualStartMinute !== null && actualStartMinute > toMinutes(date)) return null;
    return {
      status: 'completed',
      actualStart: activity.actualStart ?? date,
      actualFinish: date,
      remainingDuration: 0,
      percent: { ...activity.percent, duration: 100, physical: 100 },
    };
  }

  const start = toMinutes(shown.start);
  const finish = toMinutes(shown.finish);
  if (finish <= status) {
    if (actualStartMinute !== null && actualStartMinute > finish) return null;
    return {
      status: 'completed',
      actualStart: activity.actualStart ?? shown.start,
      actualFinish: shown.finish,
      remainingDuration: 0,
      percent: { ...activity.percent, duration: 100, physical: 100 },
    };
  }
  if (start < status) {
    const calendar = calendarOf(activity);
    // A calendar without working time has none left before the shown finish.
    const remainingDuration =
      calendar === null ? 0 : Math.max(0, workingMinutesBetween(calendar, status, finish));
    // Controller decision (Task 5): nothing has progressed for an activity already in progress
    // with the same remaining duration, so an entered physical % is kept (D10 needs progress).
    if (activity.status === 'in_progress' && remainingDuration === activity.remainingDuration) {
      return null;
    }
    const percent = deriveDurationPercent({
      status: 'in_progress',
      originalDuration: activity.originalDuration,
      remainingDuration,
    });
    return {
      status: 'in_progress',
      actualStart: activity.actualStart ?? shown.start,
      actualFinish: null,
      remainingDuration,
      percent: { ...activity.percent, duration: percent, physical: percent },
    };
  }
  return null;
}
