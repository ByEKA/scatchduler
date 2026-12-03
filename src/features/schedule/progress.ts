import { deriveDurationPercent, type ProgressDates } from '@/data/schedule-dates';
import type {
  ActivityStatus,
  ProgressChanges,
  ScheduleActivity,
  ScheduleCalendar,
  WallClock,
} from '@/data/schedule-types';
import type { ISODate } from '@/data/types';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import {
  civilDaysFromYmd,
  dayOfWeekFromDays,
  MINUTES_PER_DAY,
  wallClockToCivilMinutes,
  ymdFromCivilDays,
} from '@/lib/civil-date';

export { activityDisplayDates, type ProgressDates } from '@/data/schedule-dates';

/** The result of a progress edit that can be refused; `error` is the user-facing copy (R6, R7). */
export type ProgressResult = { ok: true; changes: ProgressChanges } | { ok: false; error: string };

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /T(\d{2}):(\d{2})/;
/** Times of day used on a non-working day, or without a calendar (R7). */
const DEFAULT_START_MINUTE = 8 * 60;
const DEFAULT_FINISH_MINUTE = 17 * 60;

/** `a` is strictly later than `b`, by exact time (D16); an unreadable value never counts as later. */
function isAfter(a: WallClock, b: WallClock): boolean {
  return (
    (wallClockToCivilMinutes(a) ?? Number.NEGATIVE_INFINITY) >
    (wallClockToCivilMinutes(b) ?? Number.POSITIVE_INFINITY)
  );
}

/** The earlier of the value and `limit`; `limit` `null` leaves the value as it is. */
function capAt(wc: WallClock, limit: WallClock | null): WallClock {
  return limit !== null && isAfter(wc, limit) ? limit : wc;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatCivilMinutes(minutes: number): WallClock {
  const days = Math.floor(minutes / MINUTES_PER_DAY);
  const rem = minutes - days * MINUTES_PER_DAY;
  const { year, month, day } = ymdFromCivilDays(days);
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}T${pad2(Math.floor(rem / 60))}:${pad2(rem % 60)}`;
}

/** `YYYY-MM-DD` naming a real calendar day (no 31 February). */
function isCivilDate(date: string): boolean {
  const match = ISO_DATE_RE.exec(date);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const back = ymdFromCivilDays(civilDaysFromYmd(year, month, day));
  return back.year === year && back.month === month && back.day === day;
}

/** The status date's time of day as `HH:mm`, as the R7 error shows it. */
function timeOfDay(wc: WallClock): string {
  const match = TIME_RE.exec(wc);
  return match ? `${match[1]}:${match[2]}` : '00:00';
}

/** The fields of an activity a progress edit can change, as they are now. */
function currentProgress(activity: ScheduleActivity): ProgressChanges {
  return {
    status: activity.status,
    actualStart: activity.actualStart,
    actualFinish: activity.actualFinish,
    remainingDuration: activity.remainingDuration,
    percent: activity.percent,
  };
}

/** R9's clear of the actual start, and R10's "Not started": no actual dates, RD = OD, both % 0. */
function notStartedChanges(activity: ScheduleActivity): ProgressChanges {
  return {
    status: 'not_started',
    actualStart: null,
    actualFinish: null,
    remainingDuration: activity.originalDuration,
    percent: { ...activity.percent, duration: 0, physical: 0 },
  };
}

/**
 * The one progress helper every % complete edit goes through (R5, D7; status and actual dates as in
 * P4 core D13). 0 % makes the activity not started with both actual dates cleared, 100 % completed,
 * anything between in progress. Leaving 0 % fills an empty actual start from the shown start; 100 %
 * also fills an empty actual finish from the shown finish; neither is ever after the status date,
 * and existing actual dates are kept.
 *
 * The edit follows the activity's % type. Duration type: sets the duration % and
 * `RD = round(OD × (1 − pct / 100))`; the physical % stays. Physical and units types: sets the
 * physical %; RD and the duration % stay. For every type, 0 % sets both percentages to 0 and
 * RD = OD, and 100 % sets both to 100 and RD = 0. `percentComplete` must already be checked to be
 * 0–100.
 */
/** R7: the message for an actual date that would be entered without a status date. */
export const STATUS_DATE_NEEDED = 'Set the status date in Settings before entering actual dates.';

/**
 * True when `changes` fill an actual date the activity didn't have (R7, controller decision for
 * Task 4): a Status select change that does so needs a status date, as a date entry does. A % edit
 * keeps P4 core D13, which fills uncapped dates when there is no status date.
 */
export function fillsActualDate(activity: ScheduleActivity, changes: ProgressChanges): boolean {
  return (
    (changes.actualStart !== null && activity.actualStart === null) ||
    (changes.actualFinish !== null && activity.actualFinish === null)
  );
}

export function progressChanges(
  activity: ScheduleActivity,
  percentComplete: number,
  dates: ProgressDates,
  statusDate: WallClock | null,
): ProgressChanges {
  const pct = Math.round(percentComplete * 10) / 10;
  const status: ActivityStatus =
    pct <= 0 ? 'not_started' : pct >= 100 ? 'completed' : 'in_progress';
  if (status === 'not_started') return notStartedChanges(activity);

  let remainingDuration: number;
  let percent: ScheduleActivity['percent'];
  if (status === 'completed') {
    remainingDuration = 0;
    percent = { ...activity.percent, duration: 100, physical: 100 };
  } else if (activity.percent.type === 'duration') {
    remainingDuration = Math.round(activity.originalDuration * (1 - pct / 100));
    percent = { ...activity.percent, duration: pct };
  } else if (activity.actualFinish !== null || activity.status === 'completed') {
    // R9 (controller decision for Task 4): reopening a completed activity restarts its remaining
    // work, as clearing the actual finish does, so it never sits in progress with nothing left.
    remainingDuration = activity.originalDuration;
    percent = { ...activity.percent, duration: 0, physical: pct };
  } else {
    remainingDuration = activity.remainingDuration;
    percent = { ...activity.percent, physical: pct };
  }

  const actualStart =
    activity.actualStart ?? (dates.start === null ? null : capAt(dates.start, statusDate));
  if (status === 'in_progress') {
    return { status, actualStart, actualFinish: null, remainingDuration, percent };
  }
  let actualFinish = activity.actualFinish;
  if (actualFinish === null && dates.finish !== null) {
    actualFinish = capAt(dates.finish, statusDate);
    if (actualStart !== null && isAfter(actualStart, actualFinish)) actualFinish = actualStart;
  }
  return { status, actualStart, actualFinish, remainingDuration, percent };
}

/**
 * The time an actual date picked as a calendar day gets (R7): the first working period's start (for
 * a start) or the last working period's finish (for a finish) of the calendar on that weekday, and
 * 08:00 / 17:00 on a non-working day or without a calendar. The day is read from the `YYYY-MM-DD`
 * string itself, never through `Date`, so it is the picked day in every time zone. A period that ends
 * at 24:00 gives 00:00 of the next day, the same instant the engine uses.
 */
export function actualTimeOfDay(
  calendar: ScheduleCalendar | undefined,
  date: ISODate,
  edge: 'start' | 'finish',
): WallClock {
  const match = ISO_DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid ISO date: ${date}`);
  const days = civilDaysFromYmd(Number(match[1]), Number(match[2]), Number(match[3]));
  const periods = calendar?.week[dayOfWeekFromDays(days)] ?? [];
  let minute = edge === 'start' ? DEFAULT_START_MINUTE : DEFAULT_FINISH_MINUTE;
  if (periods.length > 0) {
    minute =
      edge === 'start'
        ? Math.min(...periods.map((period) => period.start))
        : Math.max(...periods.map((period) => period.finish));
  }
  return formatCivilMinutes(days * MINUTES_PER_DAY + minute);
}

/**
 * An actual start or finish typed or picked as a day, or cleared with `null` (R7–R9).
 *
 * - Entering a date needs a status date and a real `YYYY-MM-DD` day. The date at its calendar time
 *   of day (R7) must not be after the status date, compared by exact time (D16). The actual finish
 *   can't be before the actual start.
 * - An actual start makes a not-started activity in progress; RD and the % values stay (R8).
 * - An actual finish completes the activity with RD 0 and both % values 100. An empty actual start
 *   is filled from the shown start (or that day's working start when nothing is shown), capped at
 *   the actual finish (R8).
 * - Clearing the actual start makes the activity not started: no actual dates, RD = OD, both % 0.
 *   Clearing the actual finish makes it in progress with RD = OD and duration % 0; the physical %
 *   stays (R9). Clearing a finish that isn't there returns the progress as it is, which the
 *   command turns into an empty result that isn't an undo step.
 */
export function actualDateChanges(
  activity: ScheduleActivity,
  field: 'start' | 'finish',
  date: ISODate | null,
  ctx: {
    calendar: ScheduleCalendar | undefined;
    dates: ProgressDates;
    statusDate: WallClock | null;
  },
): ProgressResult {
  if (date === null) {
    if (field === 'start') return { ok: true, changes: notStartedChanges(activity) };
    if (activity.actualFinish === null && activity.status !== 'completed') {
      return { ok: true, changes: currentProgress(activity) };
    }
    return {
      ok: true,
      changes: {
        status: 'in_progress',
        actualStart: activity.actualStart,
        actualFinish: null,
        remainingDuration: activity.originalDuration,
        percent: { ...activity.percent, duration: 0 },
      },
    };
  }

  const { statusDate } = ctx;
  if (statusDate === null) {
    return { ok: false, error: STATUS_DATE_NEEDED };
  }
  // A native date input accepts a five-digit year, which isn't `YYYY-MM-DD` (P1 core D12).
  if (!isCivilDate(date)) return { ok: false, error: 'Enter a valid date' };
  const value = actualTimeOfDay(ctx.calendar, date, field);
  if (isAfter(value, statusDate)) {
    return {
      ok: false,
      error: `Actual dates can't be after the status date (${formatScheduleDate(statusDate)} ${timeOfDay(statusDate)}).`,
    };
  }

  if (field === 'start') {
    if (activity.actualFinish !== null && isAfter(value, activity.actualFinish)) {
      return { ok: false, error: "Actual finish can't be before actual start." };
    }
    return {
      ok: true,
      changes: {
        ...currentProgress(activity),
        status: activity.status === 'not_started' ? 'in_progress' : activity.status,
        actualStart: value,
      },
    };
  }

  if (activity.actualStart !== null && isAfter(activity.actualStart, value)) {
    return { ok: false, error: "Actual finish can't be before actual start." };
  }
  const actualStart =
    activity.actualStart ??
    capAt(ctx.dates.start ?? actualTimeOfDay(ctx.calendar, date, 'start'), value);
  return {
    ok: true,
    changes: {
      status: 'completed',
      actualStart,
      actualFinish: value,
      remainingDuration: 0,
      percent: { ...activity.percent, duration: 100, physical: 100 },
    },
  };
}

/**
 * A remaining-duration edit (R6). Only an activity in progress takes one, and RD can't be negative.
 * The duration % becomes `round1(clamp((OD − RD) / OD × 100, 0, 100))`, so an RD above the original
 * duration gives 0 %, as in P6; the physical %, the status and the actual dates stay.
 */
export function remainingDurationChanges(
  activity: ScheduleActivity,
  minutes: number,
): ProgressResult {
  if (activity.status !== 'in_progress') {
    return {
      ok: false,
      error: 'Remaining duration can be changed only on an activity in progress.',
    };
  }
  if (!Number.isFinite(minutes) || minutes < 0) {
    return { ok: false, error: "Remaining duration can't be negative." };
  }
  const remainingDuration = Math.round(minutes);
  return {
    ok: true,
    changes: {
      ...currentProgress(activity),
      remainingDuration,
      percent: {
        ...activity.percent,
        duration: deriveDurationPercent({
          status: 'in_progress',
          originalDuration: activity.originalDuration,
          remainingDuration,
        }),
      },
    },
  };
}

/**
 * The Status select (R10). "Not started" clears the progress as R9 does. "In progress" fills an
 * empty actual start from the shown start, capped at the status date, and clears an actual finish
 * as R9 does (RD = OD, duration % 0, physical % kept). "Completed" is a 100 % edit (R5).
 */
export function statusChanges(
  activity: ScheduleActivity,
  status: ActivityStatus,
  ctx: { dates: ProgressDates; statusDate: WallClock | null },
): ProgressChanges {
  if (status === 'not_started') return notStartedChanges(activity);
  if (status === 'completed') return progressChanges(activity, 100, ctx.dates, ctx.statusDate);
  const actualStart =
    activity.actualStart ??
    (ctx.dates.start === null ? null : capAt(ctx.dates.start, ctx.statusDate));
  const finished = activity.actualFinish !== null || activity.status === 'completed';
  return {
    status: 'in_progress',
    actualStart,
    actualFinish: null,
    remainingDuration: finished ? activity.originalDuration : activity.remainingDuration,
    percent: finished ? { ...activity.percent, duration: 0 } : activity.percent,
  };
}
