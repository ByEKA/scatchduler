import type {
  PeriodSplit,
  ScheduleActivity,
  ScheduleCalendar,
  ScheduleDocument,
  WallClock,
} from '@/data/schedule-types';
import type { ISODateTime } from '@/data/types';
import { solve } from '@/engine';
import { compileCalendar, workingMinutesBetween, type CompiledCalendar } from '@/engine/calendar';
import { codeKey, latestShownFinish } from '@/engine/compare';
import { toMinutes } from '@/engine/time';

const NO_WORKING_TIME = 'The analysis calendar has no working time.';
const NO_FINISH = 'A schedule in this period has no finish date.';

/** The first activity of each code key, WBS summaries left out, as the analyses match them (R5). */
function firstByCode(document: ScheduleDocument): Map<string, ScheduleActivity> {
  const first = new Map<string, ScheduleActivity>();
  for (const activity of document.activities) {
    if (activity.type === 'wbs_summary') continue;
    const key = codeKey(activity.code);
    if (!first.has(key)) first.set(key, activity);
  }
  return first;
}

/**
 * From's `activity` with the progress of its match in To (R13, D17). Started or completed in To:
 * To's status, actual dates, remaining duration and both % values. Not started in To: not started,
 * no actual dates, the remaining duration From planned (its original duration) and both % at 0.
 * The % type and everything else stay From's.
 */
function withProgressOf(activity: ScheduleActivity, match: ScheduleActivity): ScheduleActivity {
  if (match.status === 'not_started') {
    return {
      ...activity,
      status: 'not_started',
      actualStart: null,
      actualFinish: null,
      remainingDuration: activity.originalDuration,
      percent: { ...activity.percent, duration: 0, physical: 0 },
    };
  }
  return {
    ...activity,
    status: match.status,
    actualStart: match.actualStart,
    actualFinish: match.actualFinish,
    remainingDuration: match.remainingDuration,
    percent: {
      ...activity.percent,
      duration: match.percent.duration,
      physical: match.percent.physical,
    },
  };
}

/**
 * The half-step H of a period (R13, D17): From with To's progress inserted and nothing of To's plan.
 * Activities match by code key, first occurrence on each side, WBS summaries left out (R5). Matched
 * activities take To's progress ({@link withProgressOf}); From's other activities keep their own,
 * and To's activities without a match aren't added. H takes To's status date (From's when To has
 * none, D23), keeps From's relationships, calendars and other settings, and has no stored
 * calculation.
 */
export function buildHalfStep(from: ScheduleDocument, to: ScheduleDocument): ScheduleDocument {
  const toByKey = firstByCode(to);
  const seen = new Set<string>();
  const activities = from.activities.map((activity) => {
    if (activity.type === 'wbs_summary') return activity;
    const key = codeKey(activity.code);
    if (seen.has(key)) return activity;
    seen.add(key);
    const match = toByKey.get(key);
    return match === undefined ? activity : withProgressOf(activity, match);
  });
  return {
    ...from,
    // To's status date, or From's when To has none, so H's unstarted work never loses its
    // status-date floor (D23).
    settings: { ...from.settings, statusDate: to.settings.statusDate ?? from.settings.statusDate },
    activities,
    computed: null,
  };
}

type Calculated = { ok: true; finish: WallClock | null } | { ok: false; message: string };

/**
 * `document` calculated by the engine with its own settings, and its finish: the latest early
 * finish over the activities the solve calculated (D23), level of effort included, as the shown
 * finish counts them (R8). WBS summaries get no result, so their imported dates never enter it.
 * Not the solve's `projectFinish`, which leaves level of effort out.
 */
function calculatedFinish(document: ScheduleDocument, calculatedAt: ISODateTime): Calculated {
  const result = solve(document, { calculatedAt });
  if (!result.ok) return { ok: false, message: result.error.message };
  let finish: WallClock | null = null;
  let finishMinute = Number.NEGATIVE_INFINITY;
  for (const activity of Object.values(result.summary.activities)) {
    const minute = toMinutes(activity.earlyFinish);
    if (minute > finishMinute) {
      finish = activity.earlyFinish;
      finishMinute = minute;
    }
  }
  return { ok: true, finish };
}

/** The working time from `current` to `before` on `calendar`: negative when `current` is later. */
function workingTime(calendar: CompiledCalendar, current: WallClock, before: WallClock): number {
  return workingMinutesBetween(calendar, toMinutes(current), toMinutes(before));
}

/**
 * Splits the finish movement of the period From → To into progress and plan changes (Release 2
 * R13, D11, D17), on `analysisCalendar` (R6). A* is From calculated with From's settings; H* is the
 * half-step ({@link buildHalfStep}) calculated with From's settings. Progress is the working time
 * from H*'s finish to A*'s, and plan changes are the movement (R8, from each document's latest
 * shown finish) minus progress, so the two always add up to the movement. `engineFinishGap` is the
 * working time from A*'s finish to the finish From shows. Not available when a solve fails (the
 * solver's message), when the analysis calendar has no working time, or when a finish is missing.
 */
export function splitPeriod(
  from: ScheduleDocument,
  to: ScheduleDocument,
  analysisCalendar: ScheduleCalendar,
  calculatedAt: ISODateTime,
): PeriodSplit {
  const calendar = compileCalendar(analysisCalendar);
  if ('code' in calendar) return { ok: false, message: NO_WORKING_TIME };

  const engine = calculatedFinish(from, calculatedAt);
  if (!engine.ok) return engine;
  const half = calculatedFinish(buildHalfStep(from, to), calculatedAt);
  if (!half.ok) return half;

  const fromFinish = latestShownFinish(from);
  const toFinish = latestShownFinish(to);
  if (fromFinish === null || toFinish === null || engine.finish === null || half.finish === null) {
    return { ok: false, message: NO_FINISH };
  }

  const movement = workingTime(calendar, toFinish, fromFinish);
  const progress = workingTime(calendar, half.finish, engine.finish);
  return {
    ok: true,
    progress,
    planChanges: movement - progress,
    engineFinishGap: workingTime(calendar, engine.finish, fromFinish),
  };
}
