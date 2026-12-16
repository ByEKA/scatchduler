import { activityDisplayDates } from '@/data/schedule-dates';
import type {
  ActivityComparison,
  ScheduleActivity,
  ScheduleComparison,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';
import {
  compileCalendar,
  ELAPSED_CALENDAR,
  workingMinutesBetween,
  type CompiledCalendar,
} from '@/engine/calendar';
import { calendarResolver } from '@/engine/progress-update';
import { toMinutes } from '@/engine/time';

/** The key activities are matched by across schedules (R15, D9): the code, trimmed and lower-cased. */
export function codeKey(code: string): string {
  return code.trim().toLowerCase();
}

/**
 * The first activity of each code key, WBS summaries left out: how the Release 2 analyses match
 * activities across members (Release 2 R5).
 */
export function firstByCode(document: ScheduleDocument): Map<string, ScheduleActivity> {
  const first = new Map<string, ScheduleActivity>();
  for (const activity of document.activities) {
    if (activity.type === 'wbs_summary') continue;
    const key = codeKey(activity.code);
    if (!first.has(key)) first.set(key, activity);
  }
  return first;
}

/** Orders codes by their UTF-16 code units, the tie-break of the analyses' lists. */
export function compareCodes(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

interface CodeIndex {
  /** The first activity of each code key, in activity order. */
  first: Map<string, ScheduleActivity>;
  /** The code keys that appear more than once. */
  duplicated: Set<string>;
}

function indexByCode(document: ScheduleDocument): CodeIndex {
  const first = new Map<string, ScheduleActivity>();
  const duplicated = new Set<string>();
  for (const activity of document.activities) {
    const key = codeKey(activity.code);
    if (first.has(key)) duplicated.add(key);
    else first.set(key, activity);
  }
  return { first, duplicated };
}

/**
 * The project's default calendar, resolved as the solve does: the schedule's default calendar, else
 * the first one, else the 24-hour calendar. `null` when it has no working time.
 */
function defaultCalendar(document: ScheduleDocument): CompiledCalendar | null {
  const calendar =
    document.calendars.find((c) => c.id === document.settings.defaultCalendarId) ??
    document.calendars[0];
  if (calendar === undefined) return ELAPSED_CALENDAR;
  const compiled = compileCalendar(calendar);
  return 'code' in compiled ? null : compiled;
}

/**
 * The working time from the current date to the baseline date (R17, D8): negative when the current
 * date is later. `null` when either date is missing, or when the calendar has no working time to
 * measure with.
 */
function variance(
  calendar: CompiledCalendar | null,
  current: WallClock | null,
  baseline: WallClock | null,
): number | null {
  if (calendar === null || current === null || baseline === null) return null;
  return workingMinutesBetween(calendar, toMinutes(current), toMinutes(baseline));
}

/**
 * The latest shown finish of the document's activities (R18), WBS summaries left out (Release 2
 * D25): in Calculated mode a summary has no calculated result and would show its stale imported
 * dates. `null` when no other activity has a finish.
 */
export function latestShownFinish(document: ScheduleDocument): WallClock | null {
  let latest: WallClock | null = null;
  let latestMinute = Number.NEGATIVE_INFINITY;
  for (const activity of document.activities) {
    if (activity.type === 'wbs_summary') continue;
    const { finish } = activityDisplayDates(document, activity);
    if (finish === null) continue;
    const minute = toMinutes(finish);
    if (minute > latestMinute) {
      latest = finish;
      latestMinute = minute;
    }
  }
  return latest;
}

/**
 * Compares `current` with `other` by activity code (R15–R18, D8, D9). Codes match trimmed and
 * case-insensitive, and the first occurrence of a code on each side is the one compared. A matched
 * activity's baseline dates are `other`'s shown dates (`activityDisplayDates`), and its variances
 * are working minutes on the current activity's calendar, signed as in P6 (negative is later than
 * the baseline). The project figures compare the latest shown finish on each side, on the current
 * schedule's default calendar. Both documents are read as given; nothing is calculated.
 */
export function compareSchedules(
  current: ScheduleDocument,
  other: ScheduleDocument,
): ScheduleComparison {
  const mine = indexByCode(current);
  const theirs = indexByCode(other);
  const calendarOf = calendarResolver(current);
  const activities: Record<string, ActivityComparison> = {};
  let matched = 0;

  for (const [key, activity] of mine.first) {
    const match = theirs.first.get(key);
    if (match === undefined) continue;
    const shown = activityDisplayDates(current, activity);
    const baseline = activityDisplayDates(other, match);
    const calendar = calendarOf(activity);
    activities[activity.id] = {
      baselineStart: baseline.start,
      baselineFinish: baseline.finish,
      startVariance: variance(calendar, shown.start, baseline.start),
      finishVariance: variance(calendar, shown.finish, baseline.finish),
    };
    matched += 1;
  }

  let removed = 0;
  for (const key of theirs.first.keys()) {
    if (!mine.first.has(key)) removed += 1;
  }

  const baselineFinish = latestShownFinish(other);
  const forecastFinish = latestShownFinish(current);
  return {
    activities,
    // A later occurrence of a duplicated code isn't compared, so it counts as added (R15, R17).
    added: current.activities.length - matched,
    removed,
    duplicateCodes: new Set([...mine.duplicated, ...theirs.duplicated]).size,
    baselineFinish,
    forecastFinish,
    finishVariance: variance(defaultCalendar(current), forecastFinish, baselineFinish),
  };
}
