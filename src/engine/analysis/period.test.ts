import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { activityDisplayDates } from '@/data/schedule-dates';
import type { ScheduleDocument } from '@/data/schedule-types';
import { versionDigest } from '@/engine/analysis/digest';
import { analyzePeriod, finishMovements } from '@/engine/analysis/period';
import {
  importedActivity,
  importedDocument,
  importedDocumentArbitrary,
} from '@/engine/analysis/testing';
import { makeRelationship, makeStandardCalendar } from '@/engine/testing';

const CALENDAR = makeStandardCalendar();
/** No activity is overdue against the member's own status date (S2 a, D22). */
function noOverdueWork(document: ScheduleDocument): boolean {
  const status = document.settings.statusDate;
  if (status === null) return true;
  return document.activities.every((a) => {
    const { start, finish } = activityDisplayDates(document, a);
    if (a.status === 'not_started' && start !== null && start < status) return false;
    return a.status === 'completed' || finish === null || finish >= status;
  });
}
const rel = (from: string, to: string, lagMinutes = 0) =>
  makeRelationship({ predecessorId: `act:${from}`, successorId: `act:${to}`, lagMinutes });

function fromDocument(): ScheduleDocument {
  return importedDocument(
    '2026-01-05T08:00',
    [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, { originalDuration: 2400 }),
      importedActivity('C', '2026-01-12T08:00', '2026-01-13T17:00', 1440, {
        originalDuration: 960,
      }),
      importedActivity('D', '2026-01-14T08:00', '2026-01-15T17:00', 2400, {
        originalDuration: 960,
      }),
      importedActivity('F', '2026-01-19T08:00', '2026-01-20T17:00', 0, { originalDuration: 960 }),
      importedActivity('R', '2026-01-05T08:00', '2026-01-06T17:00', 4800, {
        originalDuration: 960,
      }),
    ],
    { relationships: [rel('A', 'B'), rel('A', 'C'), rel('C', 'D')] },
  );
}

function toDocument(): ScheduleDocument {
  return importedDocument(
    '2026-01-13T08:00',
    [
      importedActivity('A', '2026-01-05T08:00', '2026-01-12T12:00', null, {
        originalDuration: 2400,
        remainingDuration: 0,
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-12T12:00',
      }),
      importedActivity('B', '2026-01-13T08:00', '2026-01-21T17:00', 0, { originalDuration: 3360 }),
      importedActivity('C', '2026-01-13T08:00', '2026-01-14T17:00', -480, {
        originalDuration: 960,
        status: 'in_progress',
        actualStart: '2026-01-13T08:00',
      }),
      importedActivity('D', '2026-01-19T08:00', '2026-01-20T17:00', 960, {
        originalDuration: 960,
        calendarId: 'cal:six',
        constraint: { type: 'start_on_or_after', date: '2026-01-19T08:00' },
      }),
      importedActivity('E', '2026-01-19T08:00', '2026-01-23T17:00', 0, { originalDuration: 2400 }),
      importedActivity('F', '2026-01-19T08:00', '2026-01-20T17:00', 480, { originalDuration: 960 }),
    ],
    {
      calendars: [makeStandardCalendar(), makeStandardCalendar('cal:six', { name: 'Six-day' })],
      relationships: [rel('A', 'B'), rel('A', 'C', 480), rel('C', 'D'), rel('B', 'E')],
    },
  );
}

const analysis = () =>
  analyzePeriod(versionDigest(fromDocument()), versionDigest(toDocument()), CALENDAR);

describe('analyzePeriod (R8, R10–R12, R15, R17)', () => {
  it('measures the finish movement on the analysis calendar (R8)', () => {
    expect(analysis().movement).toBe(-1440);
  });

  it('tags each activity with its changes and counts them (R10, R11)', () => {
    const { activities, removed, counts } = analysis();
    expect(activities.map((a) => [a.code, a.tags])).toEqual([
      ['A', ['finished_late']],
      ['B', ['started_late', 'duration_changed']],
      ['C', ['started_late', 'logic_changed']],
      ['D', ['constraint_changed', 'calendar_changed']],
      ['E', ['added']],
      ['F', []],
    ]);
    expect(removed.map((a) => a.code)).toEqual(['R']);
    expect(counts).toEqual({
      added: 1,
      removed: 1,
      durationChanged: 1,
      logicChanged: 1,
      constraintChanged: 1,
      calendarChanged: 1,
      startedLate: 2,
      finishedLate: 1,
    });
  });

  it('tags an activity still in progress past its planned finish as finished late (R10)', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const to = importedDocument('2026-01-13T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-14T17:00', 0, {
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
      }),
    ]);
    const result = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    expect(result.activities[0]!.tags).toEqual(['finished_late']);
    expect(result.counts.finishedLate).toBe(1);
  });

  it("measures slips on To's activity calendar (R12)", () => {
    const slips = Object.fromEntries(analysis().activities.map((a) => [a.code, a.slip]));
    expect(slips).toEqual({ A: -240, B: -1440, C: -480, D: -1440, E: null, F: 0 });
  });

  it("measures an elapsed activity's slip on the 24-hour calendar (R6, R12)", () => {
    const flags = { manual: false, elapsed: true, resourceDependent: false };
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { flags }),
    ]);
    const to = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-12T17:00', 0, { flags }),
    ]);
    const [a] = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR).activities;
    // Friday 17:00 to Monday 17:00: 3 days of 24 hours, but 1 day on the standard calendar.
    expect(a!.slip).toBe(-4320);
    expect(a!.hoursPerDay).toBe(24);
  });

  it("measures a slip and hours per day on To's version of the activity's calendar (R6, R12)", () => {
    const workday = makeStandardCalendar().week[1]!;
    const fromSixDay = makeStandardCalendar('cal:six', { name: 'Six-day' });
    const toSixDay = makeStandardCalendar('cal:six', {
      name: 'Six-day',
      week: [[], workday, workday, workday, workday, workday, workday],
      hoursPerDay: 10,
    });
    const from = importedDocument(
      '2026-01-05T08:00',
      [importedActivity('A', '2026-01-12T08:00', '2026-01-16T17:00', 0, { calendarId: 'cal:six' })],
      { calendars: [makeStandardCalendar(), fromSixDay] },
    );
    const to = importedDocument(
      '2026-01-05T08:00',
      [importedActivity('A', '2026-01-12T08:00', '2026-01-19T17:00', 0, { calendarId: 'cal:six' })],
      { calendars: [makeStandardCalendar(), toSixDay] },
    );
    const [a] = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR).activities;
    // To's cal:six works on Saturdays, From's doesn't: Friday 17:00 to Monday 17:00 is 2 days in
    // To's and 1 day in From's.
    expect(a!.slip).toBe(-960);
    expect(a!.hoursPerDay).toBe(10);
  });

  it('lists what joined and left the critical path, with reasons (R15)', () => {
    const { critical } = analysis();
    expect(critical.before).toBe(3);
    expect(critical.now).toBe(3);
    expect(critical.joined.map((c) => [c.code, c.reason])).toEqual([
      ['C', 'now_critical'],
      ['E', 'added'],
    ]);
    expect(critical.left.map((c) => [c.code, c.reason, c.side])).toEqual([
      ['A', 'completed', 'to'],
      ['F', 'no_longer_critical', 'to'],
    ]);
    expect(critical.still.map((c) => c.code)).toEqual(['B']);
  });

  it('lists a removed critical activity after the rows with a finish (R15, R16)', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-06T17:00', 0),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const to = importedDocument('2026-01-05T08:00', [
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 480),
    ]);
    const { left } = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR).critical;
    // By code alone, A would come first.
    expect(left.map((c) => [c.code, c.reason, c.side])).toEqual([
      ['B', 'no_longer_critical', 'to'],
      ['A', 'removed', 'from'],
    ]);
  });

  it('lists float erosion, most negative first (R17)', () => {
    expect(analysis().floatErosion.map((f) => [f.code, f.change])).toEqual([
      ['C', -1920],
      ['D', -1440],
    ]);
  });

  it('orders equal float erosion by code (R17)', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('C', '2026-01-05T08:00', '2026-01-09T17:00', 960),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 960),
    ]);
    const to = importedDocument('2026-01-05T08:00', [
      importedActivity('C', '2026-01-05T08:00', '2026-01-09T17:00', 0),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const result = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    expect(result.floatErosion.map((f) => [f.code, f.change])).toEqual([
      ['B', -960],
      ['C', -960],
    ]);
  });

  it('lists at most the 20 most eroded activities (R17)', () => {
    const codes = Array.from({ length: 22 }, (_, i) => `A${String(i + 1).padStart(2, '0')}`);
    const from = importedDocument(
      '2026-01-05T08:00',
      codes.map((code) => importedActivity(code, '2026-01-05T08:00', '2026-01-09T17:00', 4800)),
    );
    const to = importedDocument(
      '2026-01-05T08:00',
      codes.map((code, i) =>
        importedActivity(code, '2026-01-05T08:00', '2026-01-09T17:00', 4800 - 480 * (i + 1)),
      ),
    );
    const { floatErosion } = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    expect(floatErosion).toHaveLength(20);
    expect(floatErosion[0]!.code).toBe('A22');
    expect(floatErosion.at(-1)!.code).toBe('A03');
  });

  it('leaves completed activities out of the float erosion (R17)', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 960),
    ]);
    const to = importedDocument('2026-01-13T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T17:00',
      }),
    ]);
    const result = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    // As imported, a completed activity keeps its imported float, so only its status leaves it out.
    expect(result.activities[0]!.floatNow).toBe(0);
    expect(result.floatErosion).toEqual([]);
  });

  it('matches a code that differs only in case and spaces', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const to = importedDocument('2026-01-05T08:00', [
      importedActivity(' b ', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const result = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    expect(result.activities[0]!.tags).toEqual([]);
    expect(result.removed).toEqual([]);
  });

  it('gives no movement when the analysis calendar has no working time', () => {
    const closed = makeStandardCalendar('cal:closed', { week: [[], [], [], [], [], [], []] });
    const result = analyzePeriod(
      versionDigest(fromDocument()),
      versionDigest(toDocument()),
      closed,
    );
    expect(result.movement).toBeNull();
    expect(result.activities.find((a) => a.code === 'B')!.slip).toBe(-1440);
  });

  it('finds nothing when a version is compared with itself (S2 a)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), (document) => {
        // An overdue activity is late even against itself (R10), so S2 a covers members
        // without overdue work (D22).
        fc.pre(noOverdueWork(document));
        const digest = versionDigest(document);
        const result = analyzePeriod(digest, digest, CALENDAR);
        expect(result.movement).toBe(0);
        expect(result.activities.every((a) => a.tags.length === 0)).toBe(true);
        expect(result.critical.joined).toEqual([]);
        expect(result.critical.left).toEqual([]);
      }),
    );
  });

  it('adds the period movements up to the movement from first to last (S2 b)', () => {
    fc.assert(
      fc.property(
        fc.array(importedDocumentArbitrary(), { minLength: 2, maxLength: 5 }),
        (documents) => {
          const digests = documents.map(versionDigest);
          let sum = 0;
          for (let i = 1; i < digests.length; i++) {
            sum += analyzePeriod(digests[i - 1]!, digests[i]!, CALENDAR).movement!;
          }
          expect(sum).toBe(analyzePeriod(digests[0]!, digests.at(-1)!, CALENDAR).movement);
        },
      ),
    );
  });
});

describe('finishMovements (R8, R31 b)', () => {
  it('measures each finish against the first one', () => {
    expect(
      finishMovements(['2026-01-16T17:00', '2026-01-21T17:00', null, '2026-01-14T17:00'], CALENDAR),
    ).toEqual([0, -1440, null, 960]);
  });
});
