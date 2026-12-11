import fc from 'fast-check';
import { deriveDurationPercent } from '@/data/schedule-dates';
import type {
  ActivityStatus,
  ScheduleActivity,
  ScheduleDocument,
  SourceDateRecord,
  WallClock,
} from '@/data/schedule-types';
import { solve } from '@/engine';
import { makeActivity, makeDocument } from '@/engine/testing';
import { MINUTES_PER_DAY, toMinutes, toWallClock } from '@/engine/time';

/**
 * Imported dates for a test activity (Release 2 tests): the early and planned dates are `start` and
 * `finish`, the late dates are `late`, else `null`; remaining dates and free float are `null`.
 */
export function sourceDates(
  start: WallClock | null,
  finish: WallClock | null,
  totalFloat: number | null,
  late?: { start: WallClock; finish: WallClock },
): SourceDateRecord {
  return {
    planned: { start, finish },
    early: { start, finish },
    late: { start: late?.start ?? null, finish: late?.finish ?? null },
    remaining: { start: null, finish: null },
    totalFloat,
    freeFloat: null,
  };
}

/**
 * An activity as an import gives it, with id `act:${code}` and the imported dates of
 * {@link sourceDates}; `overrides` go to `makeActivity`, so its defaults follow them.
 */
export function importedActivity(
  code: string,
  start: WallClock,
  finish: WallClock,
  totalFloat: number | null,
  overrides?: Partial<ScheduleActivity>,
): ScheduleActivity {
  return makeActivity({
    id: `act:${code}`,
    code,
    sourceDates: sourceDates(start, finish, totalFloat),
    ...overrides,
  });
}

/** A document built on `makeDocument`, shown as imported, with the status date `statusDate`. */
export function importedDocument(
  statusDate: WallClock | null,
  activities: ScheduleActivity[],
  overrides?: Partial<ScheduleDocument>,
): ScheduleDocument {
  const document = makeDocument({ ...overrides, activities });
  return {
    ...document,
    settings: { ...document.settings, displayMode: 'as_imported', statusDate },
  };
}

/** `document` solved and shown in Calculated mode. Throws when the solve fails. */
export function calculatedDocument(document: ScheduleDocument): ScheduleDocument {
  const calculated: ScheduleDocument = {
    ...document,
    settings: { ...document.settings, displayMode: 'calculated' },
  };
  const result = solve(calculated, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!result.ok) throw new Error(result.error.message);
  return { ...calculated, computed: result.summary };
}

/** Monday 2026-01-05, 00:00: the first of the 60 working days (to Friday 2026-03-27). */
const FIRST_MONDAY = toMinutes('2026-01-05T00:00');
const WORKING_DAYS = 60;
const WEEKS = WORKING_DAYS / 5;

/** The start (00:00) of the working day `index` working days after Monday 2026-01-05. */
function workingDay(index: number): number {
  return FIRST_MONDAY + (Math.floor(index / 5) * 7 + (index % 5)) * MINUTES_PER_DAY;
}

const activityArbitrary = fc.record({
  code: fc.constantFrom('A', 'B', 'C', 'D', 'a', ' b '),
  startDay: fc.integer({ min: 0, max: WORKING_DAYS - 1 }),
  workingDays: fc.integer({ min: 0, max: 20 }),
  totalFloat: fc.option(
    fc.integer({ min: -5, max: 10 }).map((steps) => steps * 480),
    { nil: null },
  ),
  status: fc.constantFrom<ActivityStatus>('not_started', 'in_progress', 'completed'),
  originalDuration: fc.integer({ min: 0, max: 4800 }),
  /** The remaining share of the original duration of an activity in progress, in %. */
  remainingShare: fc.integer({ min: 0, max: 100 }),
});

type ActivitySpec = typeof activityArbitrary extends fc.Arbitrary<infer T> ? T : never;

function arbitraryActivity(spec: ActivitySpec, index: number): ScheduleActivity {
  const start = toWallClock(workingDay(spec.startDay) + 8 * 60);
  const finish = toWallClock(workingDay(spec.startDay + spec.workingDays) + 17 * 60);
  const { status, originalDuration } = spec;
  const remainingDuration =
    status === 'completed'
      ? 0
      : status === 'not_started'
        ? originalDuration
        : Math.round((originalDuration * spec.remainingShare) / 100);
  return importedActivity(spec.code, start, finish, spec.totalFloat, {
    // Codes repeat on purpose (R5); ids stay unique.
    id: `act:${index}`,
    status,
    originalDuration,
    remainingDuration,
    actualStart: status === 'not_started' ? null : start,
    actualFinish: status === 'completed' ? finish : null,
    percent: {
      duration: deriveDurationPercent({ status, originalDuration, remainingDuration }),
      physical: null,
      type: 'duration',
    },
  });
}

/**
 * Imported documents for the analyses' properties (Release 2 S2): 1–8 activities with codes from
 * `['A', 'B', 'C', 'D', 'a', ' b ']`, starting on a working day from 2026-01-05 to 2026-03-27 at
 * 08:00 and finishing 0–20 working days later at 17:00; total float `null` or −2400…4800 in steps
 * of 480; any status, with consistent actual dates; original durations 0–4800; a status date of
 * `null` or a Monday 08:00 in that range. Shown as imported, on the standard calendar.
 */
export function importedDocumentArbitrary(): fc.Arbitrary<ScheduleDocument> {
  return fc
    .record({
      statusDate: fc.option(
        fc
          .integer({ min: 0, max: WEEKS - 1 })
          .map((week) => toWallClock(FIRST_MONDAY + week * 7 * MINUTES_PER_DAY + 8 * 60)),
        { nil: null },
      ),
      activities: fc.array(activityArbitrary, { minLength: 1, maxLength: 8 }),
    })
    .map(({ statusDate, activities }) =>
      importedDocument(statusDate, activities.map(arbitraryActivity)),
    );
}
