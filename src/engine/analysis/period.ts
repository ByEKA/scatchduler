import type {
  ChangeTag,
  CriticalChange,
  DigestActivity,
  FloatErosion,
  PeriodActivity,
  PeriodAnalysis,
  PeriodCounts,
  RemovedActivity,
  ScheduleCalendar,
  VersionDigest,
  WallClock,
} from '@/data/schedule-types';
import {
  compileCalendar,
  ELAPSED_CALENDAR,
  workingMinutesBetween,
  type CompiledCalendar,
} from '@/engine/calendar';
import { toMinutes } from '@/engine/time';

/** How many activities the float erosion lists at most (R17). */
const FLOAT_EROSION_LIMIT = 20;

/** `calendar` compiled; `null` when it has no working time. */
function compiled(calendar: ScheduleCalendar): CompiledCalendar | null {
  const result = compileCalendar(calendar);
  return 'code' in result ? null : result;
}

/**
 * The working time from `current` to `before` on `calendar` (R6, R8): negative when `current` is
 * later. `null` when either is missing or the calendar has no working time.
 */
function workingTime(
  calendar: CompiledCalendar | null,
  current: WallClock | null,
  before: WallClock | null,
): number | null {
  if (calendar === null || current === null || before === null) return null;
  return workingMinutesBetween(calendar, toMinutes(current), toMinutes(before));
}

/**
 * Each activity's own calendar in `digest`, compiled once per calendar (R6): the 24-hour calendar
 * when the activity is elapsed or has no calendar (`calendarId === null`), else its calendar among
 * the digest's, else the digest's default calendar. `null` when that calendar has no working time.
 */
function activityCalendars(
  digest: VersionDigest,
): (activity: DigestActivity) => CompiledCalendar | null {
  const byId = new Map(digest.calendars.map((calendar) => [calendar.id, calendar]));
  const cache = new Map<string, CompiledCalendar | null>();
  return (activity) => {
    if (activity.elapsed || activity.calendarId === null) return ELAPSED_CALENDAR;
    const calendar = byId.get(activity.calendarId) ?? digest.defaultCalendar;
    if (cache.has(calendar.id)) return cache.get(calendar.id) ?? null;
    const value = compiled(calendar);
    cache.set(calendar.id, value);
    return value;
  };
}

function compareCodes(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Orders rows by their finish now, earliest first, then by code; rows without a finish last. */
function byFinishNowThenCode(a: CriticalChange, b: CriticalChange): number {
  if (a.finishNow !== b.finishNow) {
    if (a.finishNow === null) return 1;
    if (b.finishNow === null) return -1;
    const difference = toMinutes(a.finishNow) - toMinutes(b.finishNow);
    if (difference !== 0) return difference;
  }
  return compareCodes(a.code, b.code);
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/**
 * The R10 tags of To's activity `now` against its match `before` in From, in `ChangeTag`'s order.
 * Times compare exactly. Without To's status date there is no "Started late" or "Finished late".
 */
function changeTags(
  before: DigestActivity | undefined,
  now: DigestActivity,
  statusDate: number | null,
): ChangeTag[] {
  if (before === undefined) return ['added'];
  const tags: ChangeTag[] = [];
  if (statusDate !== null && before.start !== null) {
    const plannedStart = toMinutes(before.start);
    if (
      plannedStart < statusDate &&
      (now.status === 'not_started' ||
        (now.actualStart !== null && toMinutes(now.actualStart) > plannedStart))
    ) {
      tags.push('started_late');
    }
  }
  if (statusDate !== null && before.finish !== null) {
    const plannedFinish = toMinutes(before.finish);
    if (
      plannedFinish < statusDate &&
      (now.status !== 'completed' ||
        (now.actualFinish !== null && toMinutes(now.actualFinish) > plannedFinish))
    ) {
      tags.push('finished_late');
    }
  }
  if (before.originalDuration !== now.originalDuration) tags.push('duration_changed');
  if (!sameKeys(before.predecessorKeys, now.predecessorKeys)) tags.push('logic_changed');
  if (before.constraintKey !== now.constraintKey) tags.push('constraint_changed');
  if (before.calendarName !== now.calendarName) tags.push('calendar_changed');
  return tags;
}

function countTags(activities: readonly PeriodActivity[], removed: number): PeriodCounts {
  const counts: PeriodCounts = {
    added: 0,
    removed,
    durationChanged: 0,
    logicChanged: 0,
    constraintChanged: 0,
    calendarChanged: 0,
    startedLate: 0,
    finishedLate: 0,
  };
  for (const activity of activities) {
    for (const tag of activity.tags) {
      switch (tag) {
        case 'added':
          counts.added += 1;
          break;
        case 'started_late':
          counts.startedLate += 1;
          break;
        case 'finished_late':
          counts.finishedLate += 1;
          break;
        case 'duration_changed':
          counts.durationChanged += 1;
          break;
        case 'logic_changed':
          counts.logicChanged += 1;
          break;
        case 'constraint_changed':
          counts.constraintChanged += 1;
          break;
        case 'calendar_changed':
          counts.calendarChanged += 1;
          break;
      }
    }
  }
  return counts;
}

/** A critical-path row for To's activity `now`, with its float in From (R15, R16). */
function changeOnTo(
  before: DigestActivity | undefined,
  now: DigestActivity,
  reason: CriticalChange['reason'],
): CriticalChange {
  return {
    key: now.key,
    side: 'to',
    id: now.id,
    code: now.code,
    name: now.name,
    floatBefore: before?.totalFloat ?? null,
    floatNow: now.totalFloat,
    finishNow: now.finish,
    reason,
    hoursPerDay: now.hoursPerDay,
  };
}

/**
 * Analyses one period, From → To (Release 2 R8, R10–R12, R15, R17), on the members' digests.
 * Activities match by code key (R5). The movement is measured on `analysisCalendar`, each slip on
 * To's activity calendar (R6). Nothing is calculated: every figure reads the digests' shown values.
 */
export function analyzePeriod(
  from: VersionDigest,
  to: VersionDigest,
  analysisCalendar: ScheduleCalendar,
): PeriodAnalysis {
  const movement = workingTime(compiled(analysisCalendar), to.forecastFinish, from.forecastFinish);
  const fromByKey = new Map(from.activities.map((activity) => [activity.key, activity]));
  const toKeys = new Set(to.activities.map((activity) => activity.key));
  const calendarOf = activityCalendars(to);
  const statusDate = to.statusDate === null ? null : toMinutes(to.statusDate);

  const activities: PeriodActivity[] = to.activities.map((now) => {
    const before = fromByKey.get(now.key);
    return {
      key: now.key,
      id: now.id,
      code: now.code,
      name: now.name,
      type: now.type,
      status: now.status,
      finishBefore: before?.finish ?? null,
      finishNow: now.finish,
      slip: before === undefined ? null : workingTime(calendarOf(now), now.finish, before.finish),
      floatBefore: before?.totalFloat ?? null,
      floatNow: now.totalFloat,
      criticalBefore: before?.isCritical ?? false,
      criticalNow: now.isCritical,
      nearCriticalNow: now.isNearCritical,
      hoursPerDay: now.hoursPerDay,
      tags: changeTags(before, now, statusDate),
    };
  });

  const removed: RemovedActivity[] = from.activities
    .filter((before) => !toKeys.has(before.key))
    .map((before) => ({
      key: before.key,
      id: before.id,
      code: before.code,
      name: before.name,
      finishBefore: before.finish,
      floatBefore: before.totalFloat,
      criticalBefore: before.isCritical,
      hoursPerDay: before.hoursPerDay,
    }));

  const joined: CriticalChange[] = [];
  const left: CriticalChange[] = [];
  const still: CriticalChange[] = [];
  const toByKey = new Map(to.activities.map((activity) => [activity.key, activity]));
  for (const now of to.activities) {
    if (!now.isCritical) continue;
    const before = fromByKey.get(now.key);
    if (before === undefined) joined.push(changeOnTo(before, now, 'added'));
    else if (!before.isCritical) joined.push(changeOnTo(before, now, 'now_critical'));
    else still.push(changeOnTo(before, now, null));
  }
  for (const before of from.activities) {
    if (!before.isCritical) continue;
    const now = toByKey.get(before.key);
    if (now === undefined) {
      left.push({
        key: before.key,
        side: 'from',
        id: before.id,
        code: before.code,
        name: before.name,
        floatBefore: before.totalFloat,
        floatNow: null,
        finishNow: null,
        reason: 'removed',
        hoursPerDay: before.hoursPerDay,
      });
    } else if (!now.isCritical) {
      left.push(
        changeOnTo(before, now, now.status === 'completed' ? 'completed' : 'no_longer_critical'),
      );
    }
  }
  joined.sort(byFinishNowThenCode);
  left.sort(byFinishNowThenCode);
  still.sort(byFinishNowThenCode);

  const floatErosion: FloatErosion[] = [];
  for (const now of to.activities) {
    const before = fromByKey.get(now.key);
    if (before === undefined || now.status === 'completed') continue;
    if (before.totalFloat === null || now.totalFloat === null) continue;
    const change = now.totalFloat - before.totalFloat;
    if (change >= 0) continue;
    floatErosion.push({
      key: now.key,
      id: now.id,
      code: now.code,
      name: now.name,
      floatBefore: before.totalFloat,
      floatNow: now.totalFloat,
      change,
      criticalNow: now.isCritical,
      hoursPerDay: now.hoursPerDay,
    });
  }
  floatErosion.sort((a, b) => a.change - b.change || compareCodes(a.code, b.code));

  return {
    movement,
    activities,
    removed,
    counts: countTags(activities, removed.length),
    critical: {
      before: from.activities.filter((activity) => activity.isCritical).length,
      now: to.activities.filter((activity) => activity.isCritical).length,
      joined,
      left,
      still,
    },
    floatErosion: floatErosion.slice(0, FLOAT_EROSION_LIMIT),
  };
}

/**
 * Each finish measured against the first one on `analysisCalendar` (R8, R31 b): entry i is the
 * working time from `finishes[i]` to `finishes[0]`, negative when later. An entry is `null` when
 * its finish or the first is missing, or when the calendar has no working time.
 */
export function finishMovements(
  finishes: ReadonlyArray<WallClock | null>,
  analysisCalendar: ScheduleCalendar,
): Array<number | null> {
  const calendar = compiled(analysisCalendar);
  const first = finishes[0] ?? null;
  return finishes.map((finish) => workingTime(calendar, finish, first));
}
