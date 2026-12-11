import { activityDisplayDates, activityFloat, activityLateDates } from '@/data/schedule-dates';
import type {
  ComputedActivityResult,
  DigestActivity,
  ScheduleActivity,
  ScheduleCalendar,
  ScheduleDocument,
  VersionDigest,
} from '@/data/schedule-types';
import { codeKey, latestShownFinish } from '@/engine/compare';
import { activityRollupPercent, projectRollup } from '@/engine/rollup';

/**
 * The calendar the solve falls back to when a schedule has no calendar at all, and the one elapsed
 * activities run on: every day from 00:00 to 24:00 (Release 2 R6).
 */
export const TWENTY_FOUR_HOUR_CALENDAR: ScheduleCalendar = {
  id: 'analysis:24h',
  name: '24 hours',
  kind: 'global',
  week: Array.from({ length: 7 }, () => [{ start: 0, finish: 1440 }]),
  exceptions: [],
  hoursPerDay: 24,
  hoursPerWeek: 168,
  hoursPerMonth: null,
  hoursPerYear: null,
};

/**
 * The schedule's default calendar, resolved as the solve resolves it (R6): the calendar named by
 * `settings.defaultCalendarId`, else the first calendar, else {@link TWENTY_FOUR_HOUR_CALENDAR}.
 */
export function resolveDefaultCalendar(document: ScheduleDocument): ScheduleCalendar {
  return (
    document.calendars.find((calendar) => calendar.id === document.settings.defaultCalendarId) ??
    document.calendars[0] ??
    TWENTY_FOUR_HOUR_CALENDAR
  );
}

type Constraint = ScheduleActivity['constraint'];

function constraintPart(constraint: Constraint): string {
  return constraint === null ? '' : `${constraint.type}@${constraint.date ?? ''}`;
}

/** Both constraints in one comparable string (§5.1); `null` when the activity has neither. */
function constraintKey(activity: ScheduleActivity): string | null {
  if (activity.constraint === null && activity.secondaryConstraint === null) return null;
  return `${constraintPart(activity.constraint)}|${constraintPart(activity.secondaryConstraint)}`;
}

/**
 * Each successor's incoming links as `${codeKey(predecessor code)}:${type}:${lagMinutes}`, keyed by
 * the successor's id. Links whose predecessor isn't in the document are left out.
 */
function predecessorKeysBySuccessor(document: ScheduleDocument): Map<string, string[]> {
  const byId = new Map<string, ScheduleActivity>();
  for (const activity of document.activities) {
    if (!byId.has(activity.id)) byId.set(activity.id, activity);
  }
  const keys = new Map<string, string[]>();
  for (const relationship of document.relationships) {
    const predecessor = byId.get(relationship.predecessorId);
    if (predecessor === undefined) continue;
    const key = `${codeKey(predecessor.code)}:${relationship.type}:${relationship.lagMinutes}`;
    const list = keys.get(relationship.successorId);
    if (list === undefined) keys.set(relationship.successorId, [key]);
    else list.push(key);
  }
  return keys;
}

/**
 * Reduces one version to what the period and trend figures need (Release 2 R5, R6, spec §5.1), so
 * the full document can be dropped once the digest exists. Every value is the shown value, as the
 * editor and Compare read it: the dates of `activityDisplayDates`, the late dates of
 * `activityLateDates` and the float of `activityFloat`, which read the calculated results only in
 * Calculated mode. The % complete is the project rollup's. Activities are keyed by `codeKey`; WBS
 * summaries are left out, and of a code key that appears more than once only the first occurrence
 * is kept. The forecast finish is the latest shown finish over every activity, WBS summaries
 * included (Release 1 R18). Calendars resolve as the solve resolves them: elapsed activities and
 * schedules without calendars run on the 24-hour calendar (`calendarId: null`), and an unknown
 * calendar id falls back to the default calendar.
 */
export function versionDigest(document: ScheduleDocument): VersionDigest {
  const defaultCalendar = resolveDefaultCalendar(document);
  const fallback = defaultCalendar === TWENTY_FOUR_HOUR_CALENDAR ? null : defaultCalendar;
  const calendarsById = new Map<string, ScheduleCalendar>();
  for (const calendar of document.calendars) calendarsById.set(calendar.id, calendar);
  const results: Record<string, ComputedActivityResult> | undefined =
    document.settings.displayMode === 'calculated' ? document.computed?.activities : undefined;
  const predecessorKeys = predecessorKeysBySuccessor(document);

  const seen = new Set<string>();
  const duplicated = new Set<string>();
  const activities: DigestActivity[] = [];
  for (const activity of document.activities) {
    if (activity.type === 'wbs_summary') continue;
    const key = codeKey(activity.code);
    if (seen.has(key)) {
      duplicated.add(key);
      continue;
    }
    seen.add(key);

    const elapsed = activity.flags.elapsed;
    const calendar = elapsed ? null : (calendarsById.get(activity.calendarId) ?? fallback);
    const shown = activityDisplayDates(document, activity);
    const late = activityLateDates(document, activity);
    const float = activityFloat(document, results?.[activity.id], activity);
    const predecessors = predecessorKeys.get(activity.id);
    activities.push({
      id: activity.id,
      key,
      code: activity.code,
      name: activity.name,
      type: activity.type,
      status: activity.status,
      calendarId: calendar?.id ?? null,
      calendarName: calendar?.name ?? null,
      elapsed,
      hoursPerDay: calendar?.hoursPerDay ?? TWENTY_FOUR_HOUR_CALENDAR.hoursPerDay,
      originalDuration: activity.originalDuration,
      remainingDuration: activity.remainingDuration,
      percent: activityRollupPercent(activity),
      actualStart: activity.actualStart,
      actualFinish: activity.actualFinish,
      start: shown.start,
      finish: shown.finish,
      lateStart: late.start,
      lateFinish: late.finish,
      totalFloat: float.totalFloat,
      isCritical: float.isCritical,
      isNearCritical: float.isNearCritical,
      constraintKey: constraintKey(activity),
      predecessorKeys: predecessors === undefined ? [] : [...predecessors].sort(),
    });
  }

  return {
    statusDate: document.settings.statusDate,
    forecastFinish: latestShownFinish(document),
    percentComplete: projectRollup(document, document.computed)?.percentComplete ?? null,
    calendars: document.calendars,
    defaultCalendar,
    activities,
    duplicateCodes: duplicated.size,
  };
}
