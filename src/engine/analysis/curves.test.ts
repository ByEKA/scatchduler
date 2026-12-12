import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { progressCurves } from '@/engine/analysis/curves';
import {
  importedActivity,
  importedDocument,
  importedDocumentArbitrary,
  sourceDates,
} from '@/engine/analysis/testing';
import type { ScheduleDocument, WallClock } from '@/data/schedule-types';
import { projectRollup } from '@/engine/rollup';
import { makeStandardCalendar } from '@/engine/testing';
import { MINUTES_PER_DAY, toMinutes, toWallClock } from '@/engine/time';

const CALENDAR = makeStandardCalendar();

const reference = importedDocument('2026-01-05T08:00', [
  importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
    originalDuration: 2400,
    sourceDates: sourceDates('2026-01-05T08:00', '2026-01-09T17:00', 0, {
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    }),
  }),
  importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, {
    originalDuration: 2400,
    sourceDates: sourceDates('2026-01-12T08:00', '2026-01-16T17:00', 0, {
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    }),
  }),
  importedActivity('M', '2026-01-09T17:00', '2026-01-09T17:00', 0, {
    type: 'finish_milestone',
    originalDuration: 0,
  }),
]);

const to = importedDocument('2026-01-14T12:00', [
  importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', null, {
    originalDuration: 2400,
    remainingDuration: 0,
    status: 'completed',
    actualStart: '2026-01-05T08:00',
    actualFinish: '2026-01-09T17:00',
  }),
  importedActivity('B', '2026-01-14T12:00', '2026-01-21T12:00', 0, { originalDuration: 2400 }),
  importedActivity('M', '2026-01-21T17:00', '2026-01-21T17:00', 0, {
    type: 'finish_milestone',
    originalDuration: 0,
  }),
]);

const curves = () =>
  progressCurves({
    reference,
    to,
    analysisCalendar: CALENDAR,
    points: [
      { scheduleId: 'ref', statusDate: '2026-01-05T08:00', percentComplete: 0 },
      { scheduleId: 'late', statusDate: '2026-01-07T08:00', percentComplete: 0 },
      { scheduleId: 'to', statusDate: '2026-01-14T12:00', percentComplete: 50 },
    ],
  });

describe('progressCurves (R18–R22)', () => {
  it('samples the early and late curves daily over the range (R19)', () => {
    const { samples, hasLateDates, totalWeight } = curves();
    expect(totalWeight).toBe(4800);
    expect(hasLateDates).toBe(true);
    expect(samples[0]).toMatchObject({ t: '2026-01-05T00:00', early: 0, late: 0 });
    expect(samples.at(-1)).toMatchObject({ t: '2026-01-22T00:00', early: 100, late: 100 });
    expect(samples.find((s) => s.t === '2026-01-07T00:00')).toMatchObject({ early: 20, late: 0 });
  });

  it('draws the forecast from the status date (R21)', () => {
    const result = curves();
    expect(result.forecastStart).toEqual({ t: '2026-01-14T12:00', value: 50 });
    expect(result.samples.find((s) => s.t === '2026-01-14T00:00')!.forecast).toBeNull();
    expect(result.samples.find((s) => s.t === '2026-01-15T00:00')!.forecast).toBe(55);
  });

  it('measures the deviation and the schedule position at each status date (R22)', () => {
    const result = curves();
    expect(result.deviation).toEqual({
      statusDate: '2026-01-14T12:00',
      plannedEarly: 75,
      plannedLate: 50,
      actual: 50,
      difference: -25,
      positionMinutes: -1200,
      positionDate: '2026-01-09T17:00',
    });
    expect(result.members.map((m) => [m.scheduleId, m.positionMinutes, m.positionDate])).toEqual([
      ['ref', 0, '2026-01-05T08:00'],
      ['late', -960, '2026-01-05T08:00'],
      ['to', -1200, '2026-01-09T17:00'],
    ]);
  });

  it('reads a position ahead of the plan forwards from the status date', () => {
    const ahead = { ...to, settings: { ...to.settings, statusDate: '2026-01-07T08:00' } };
    const result = progressCurves({ reference, to: ahead, analysisCalendar: CALENDAR, points: [] });
    expect(result.deviation).toMatchObject({
      plannedEarly: 20,
      actual: 50,
      positionMinutes: 1440,
      positionDate: '2026-01-09T17:00',
    });
  });

  it('counts early finishes in BEI and lists what is due but not finished (R22, D18)', () => {
    const due = importedDocument('2026-01-12T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T17:00',
      }),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T12:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T12:00',
      }),
      importedActivity('M', '2026-01-13T17:00', '2026-01-13T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({ reference, to: due, analysisCalendar: CALENDAR, points: [] });
    expect(result.bei).toEqual({ due: 2, finished: 2, value: 1 });
    expect(result.dueNotFinished).toEqual([
      {
        key: 'm',
        id: 'act:M',
        code: 'M',
        name: 'M',
        baselineFinish: '2026-01-09T17:00',
        finishNow: '2026-01-13T17:00',
        status: 'not_started',
      },
    ]);
    expect(result.dueNotFinishedTotal).toBe(1);
  });

  it('returns no deviation, BEI or forecast without a status date', () => {
    const undated = { ...to, settings: { ...to.settings, statusDate: null } };
    const result = progressCurves({
      reference,
      to: undated,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.deviation).toBeNull();
    expect(result.bei).toBeNull();
    expect(result.forecastStart).toBeNull();
    expect(result.samples.every((s) => s.forecast === null)).toBe(true);
  });

  it('hides the late curve when the baseline has no late dates (R19)', () => {
    const early = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
    ]);
    const result = progressCurves({ reference: early, to, analysisCalendar: CALENDAR, points: [] });
    expect(result.hasLateDates).toBe(false);
    expect(result.samples.every((s) => s.late === null)).toBe(true);
  });

  it('gives no planned curve when nothing has a duration', () => {
    const milestones = importedDocument('2026-01-05T08:00', [
      importedActivity('M', '2026-01-09T17:00', '2026-01-09T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({
      reference: milestones,
      to,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.totalWeight).toBe(0);
    expect(result.samples).toEqual([]);
    expect(result.deviation).toMatchObject({
      plannedEarly: null,
      difference: null,
      positionMinutes: null,
    });
  });

  it('samples weekly beyond 4,000 days (R19)', () => {
    const long = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2037-01-05T17:00', 0, { originalDuration: 2400 }),
    ]);
    const { samples } = progressCurves({
      reference: long,
      to: long,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(toMinutes(samples[1]!.t) - toMinutes(samples[0]!.t)).toBe(7 * 1440);
  });

  it('keeps every curve within 0–100 and never falling (S2 d)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), importedDocumentArbitrary(), (ref, now) => {
        const { samples } = progressCurves({
          reference: ref,
          to: now,
          analysisCalendar: CALENDAR,
          points: [],
        });
        for (const key of ['early', 'late', 'forecast'] as const) {
          const values = samples.map((s) => s[key]).filter((v): v is number => v !== null);
          values.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
            if (i > 0) expect(v).toBeGreaterThanOrEqual(values[i - 1]! - 1e-9);
          });
        }
      }),
    );
  });

  it('starts the forecast at the actual % (S2 e)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), importedDocumentArbitrary(), (ref, now) => {
        const weight = now.activities.reduce((sum, a) => sum + Math.max(0, a.originalDuration), 0);
        fc.pre(now.settings.statusDate !== null && weight > 0);
        const result = progressCurves({
          reference: ref,
          to: now,
          analysisCalendar: CALENDAR,
          points: [],
        });
        const actual = projectRollup(now, null)!.percentComplete!;
        expect(Math.abs(result.forecastStart!.value - actual)).toBeLessThanOrEqual(0.05);
      }),
    );
  });
});

/**
 * `importedDocumentArbitrary()` with imported late dates: each activity's late start and late
 * finish are its early dates moved 0–15 days later, and either one may be missing.
 */
function lateDatesArbitrary(): fc.Arbitrary<ScheduleDocument> {
  return importedDocumentArbitrary().chain((document) =>
    fc
      .array(
        fc.record({
          days: fc.integer({ min: 0, max: 15 }),
          start: fc.boolean(),
          finish: fc.boolean(),
        }),
        { minLength: document.activities.length, maxLength: document.activities.length },
      )
      .map((lates) => ({
        ...document,
        activities: document.activities.map((activity, index) => {
          const late = lates[index]!;
          const dates = activity.sourceDates!;
          const moved = (t: WallClock | null): WallClock | null =>
            t === null ? null : toWallClock(toMinutes(t) + late.days * MINUTES_PER_DAY);
          return {
            ...activity,
            sourceDates: {
              ...dates,
              late: {
                start: late.start ? moved(dates.early.start) : null,
                finish: late.finish ? moved(dates.early.finish) : null,
              },
            },
          };
        }),
      })),
  );
}

describe('progressCurves at the edges (R19, R21, R22)', () => {
  it('forecasts work in progress from the status date, not from its start (R21)', () => {
    const started = importedDocument('2026-01-07T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
        originalDuration: 2400,
        remainingDuration: 1440,
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
        percent: { duration: 40, physical: null, type: 'duration' },
      }),
    ]);
    const result = progressCurves({
      reference,
      to: started,
      analysisCalendar: CALENDAR,
      points: [],
    });
    const forecastAt = (t: WallClock) => result.samples.find((s) => s.t === t)!.forecast;
    expect(result.forecastStart).toEqual({ t: '2026-01-07T08:00', value: 40 });
    expect(forecastAt('2026-01-07T00:00')).toBeNull();
    // The remaining 60 % spreads over the 3 working days from S, not the 5 from the start.
    expect(forecastAt('2026-01-08T00:00')).toBe(60);
    expect(forecastAt('2026-01-09T00:00')).toBe(80);
    expect(forecastAt('2026-01-10T00:00')).toBe(100);
  });

  it('starts the forecast on the rounded actual % and never draws it below that (R21, S2 d)', () => {
    const twoThirds = importedDocument('2026-01-07T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-06T17:00', null, {
        originalDuration: 960,
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-06T17:00',
      }),
      importedActivity('B', '2026-01-12T08:00', '2026-01-12T17:00', 0, { originalDuration: 480 }),
    ]);
    const result = progressCurves({
      reference,
      to: twoThirds,
      analysisCalendar: CALENDAR,
      points: [],
    });
    // F is 66.66… until B starts on the 12th; the rollup rounds it to 66.7.
    expect(result.deviation!.actual).toBe(66.7);
    expect(result.forecastStart).toEqual({ t: '2026-01-07T08:00', value: 66.7 });
    expect(result.samples.find((s) => s.t === '2026-01-08T00:00')!.forecast).toBe(66.7);
    expect(result.samples.at(-1)!.forecast).toBe(100);
  });

  it('samples from before a span with only a finish to after one with only a start (R19)', () => {
    const open = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
      importedActivity('Y', '2026-01-02T17:00', '2026-01-02T17:00', 0, {
        originalDuration: 480,
        sourceDates: sourceDates(null, '2026-01-02T17:00', 0),
      }),
      importedActivity('Z', '2026-02-20T08:00', '2026-02-20T08:00', 0, {
        originalDuration: 2400,
        sourceDates: sourceDates('2026-02-20T08:00', null, 0),
      }),
    ]);
    const { samples } = progressCurves({
      reference: open,
      to: open,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(samples[0]).toMatchObject({ t: '2026-01-02T00:00', early: 0 });
    expect(samples.at(-1)).toMatchObject({ t: '2026-02-21T00:00', early: 100 });
  });

  it('keeps the late curve within 0–100 and never falling, and ends every curve at 100 (S2 d)', () => {
    fc.assert(
      fc.property(lateDatesArbitrary(), importedDocumentArbitrary(), (ref, now) => {
        const { samples, hasLateDates } = progressCurves({
          reference: ref,
          to: now,
          analysisCalendar: CALENDAR,
          points: [],
        });
        fc.pre(hasLateDates && samples.length > 0);
        for (const key of ['early', 'late', 'forecast'] as const) {
          const values = samples.map((s) => s[key]).filter((v): v is number => v !== null);
          values.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
            if (i > 0) expect(v).toBeGreaterThanOrEqual(values[i - 1]! - 1e-9);
          });
          if (values.length > 0) expect(values.at(-1)).toBeCloseTo(100, 9);
        }
        expect(samples.every((s) => s.late !== null)).toBe(true);
      }),
    );
  });

  it('leaves level of effort out of BEI (R22)', () => {
    const effort = importedDocument('2026-01-05T08:00', [
      ...reference.activities,
      importedActivity('L', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
        type: 'level_of_effort',
        originalDuration: 2400,
      }),
    ]);
    const now = importedDocument('2026-01-12T08:00', [
      to.activities[0]!,
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, { originalDuration: 2400 }),
      importedActivity('M', '2026-01-13T17:00', '2026-01-13T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
      importedActivity('L', '2026-01-05T08:00', '2026-01-16T17:00', 0, {
        type: 'level_of_effort',
        originalDuration: 2400,
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
      }),
    ]);
    const result = progressCurves({
      reference: effort,
      to: now,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.bei).toEqual({ due: 2, finished: 1, value: 0.5 });
    expect(result.dueNotFinished.map((row) => row.code)).toEqual(['M']);
  });

  it('matches BEI codes that differ only in case and spaces, first occurrence (R5, R22)', () => {
    const now = importedDocument('2026-01-12T08:00', [
      importedActivity(' a ', '2026-01-05T08:00', '2026-01-09T17:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T17:00',
      }),
      importedActivity('A', '2026-01-12T08:00', '2026-01-16T17:00', 0),
      importedActivity('b', '2026-01-05T08:00', '2026-01-09T12:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T12:00',
      }),
      importedActivity(' m', '2026-01-13T17:00', '2026-01-13T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({ reference, to: now, analysisCalendar: CALENDAR, points: [] });
    expect(result.bei).toEqual({ due: 2, finished: 2, value: 1 });
    expect(result.dueNotFinished).toEqual([
      {
        key: 'm',
        id: 'act: m',
        code: ' m',
        name: ' m',
        baselineFinish: '2026-01-09T17:00',
        finishNow: '2026-01-13T17:00',
        status: 'not_started',
      },
    ]);
  });

  it('lists at most 200 activities that are due but not finished, and counts them all (R22)', () => {
    const codes = Array.from({ length: 205 }, (_, i) => `T${String(i).padStart(3, '0')}`).reverse();
    const many = importedDocument(
      '2026-01-05T08:00',
      codes.map((code) => importedActivity(code, '2026-01-05T08:00', '2026-01-09T17:00', 0)),
    );
    const behind = importedDocument(
      '2026-01-12T08:00',
      codes.map((code) => importedActivity(code, '2026-01-12T08:00', '2026-01-12T17:00', 0)),
    );
    const result = progressCurves({
      reference: many,
      to: behind,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.bei).toEqual({ due: 205, finished: 0, value: 0 });
    expect(result.dueNotFinishedTotal).toBe(205);
    expect(result.dueNotFinished).toHaveLength(200);
    expect(result.dueNotFinished[0]!.code).toBe('T000');
    expect(result.dueNotFinished.at(-1)!.code).toBe('T199');
  });

  it('keeps the position date but no position when the analysis calendar has no working time', () => {
    const closed = makeStandardCalendar('cal:closed', { week: [[], [], [], [], [], [], []] });
    const result = progressCurves({
      reference,
      to,
      analysisCalendar: closed,
      points: [{ scheduleId: 'to', statusDate: '2026-01-14T12:00', percentComplete: 50 }],
    });
    expect(result.deviation).toMatchObject({
      plannedEarly: 75,
      difference: -25,
      positionMinutes: null,
      positionDate: '2026-01-09T17:00',
    });
    expect(result.members[0]).toMatchObject({
      positionMinutes: null,
      positionDate: '2026-01-09T17:00',
    });
  });

  it('counts an activity due exactly at the status date (R22)', () => {
    const atStatus = importedDocument('2026-01-09T17:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-12T17:00', 0, {
        originalDuration: 2400,
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
      }),
      importedActivity('B', '2026-01-13T08:00', '2026-01-19T17:00', 0, { originalDuration: 2400 }),
      importedActivity('M', '2026-01-12T17:00', '2026-01-12T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({
      reference,
      to: atStatus,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.bei).toEqual({ due: 2, finished: 0, value: 0 });
    expect(result.dueNotFinished.map((row) => row.code)).toEqual(['A', 'M']);
    expect(result.dueNotFinishedTotal).toBe(2);
  });

  it('counts start milestones in BEI (R22)', () => {
    const withStart = importedDocument('2026-01-05T08:00', [
      ...reference.activities,
      importedActivity('K', '2026-01-05T08:00', '2026-01-05T08:00', 0, {
        type: 'start_milestone',
        originalDuration: 0,
      }),
    ]);
    const now = importedDocument('2026-01-12T08:00', [
      to.activities[0]!,
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, { originalDuration: 2400 }),
      importedActivity('M', '2026-01-13T17:00', '2026-01-13T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
      importedActivity('K', '2026-01-13T08:00', '2026-01-13T08:00', 0, {
        type: 'start_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({
      reference: withStart,
      to: now,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.bei).toEqual({ due: 3, finished: 1, value: 1 / 3 });
    expect(result.dueNotFinished.map((row) => [row.code, row.baselineFinish])).toEqual([
      ['K', '2026-01-05T08:00'],
      ['M', '2026-01-09T17:00'],
    ]);
  });

  it('lists what is due by baseline finish, earliest first, then by code (R22)', () => {
    const behind = importedDocument('2026-01-19T08:00', [
      importedActivity('A', '2026-01-19T08:00', '2026-01-23T17:00', 0, { originalDuration: 2400 }),
      importedActivity('B', '2026-01-26T08:00', '2026-01-30T17:00', 0, { originalDuration: 2400 }),
      importedActivity('M', '2026-01-23T17:00', '2026-01-23T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({
      reference,
      to: behind,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.bei).toEqual({ due: 3, finished: 0, value: 0 });
    expect(result.dueNotFinished.map((row) => [row.code, row.baselineFinish])).toEqual([
      ['A', '2026-01-09T17:00'],
      ['M', '2026-01-09T17:00'],
      ['B', '2026-01-16T17:00'],
    ]);
  });

  it('draws the forecast from a status date at midnight, the sample at S included (R21)', () => {
    const midnight = { ...to, settings: { ...to.settings, statusDate: '2026-01-14T00:00' } };
    const result = progressCurves({
      reference,
      to: midnight,
      analysisCalendar: CALENDAR,
      points: [],
    });
    const forecastAt = (t: WallClock) => result.samples.find((s) => s.t === t)!.forecast;
    expect(result.forecastStart).toEqual({ t: '2026-01-14T00:00', value: 50 });
    expect(forecastAt('2026-01-13T00:00')).toBeNull();
    expect(forecastAt('2026-01-14T00:00')).toBe(50);
    expect(forecastAt('2026-01-15T00:00')).toBe(55);
  });

  it('reads a position of 0 where the plan is flat at the actual % (R22)', () => {
    const gap = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
      importedActivity('B', '2026-01-14T08:00', '2026-01-20T17:00', 0, { originalDuration: 2400 }),
    ]);
    const result = progressCurves({
      reference: gap,
      to: gap,
      analysisCalendar: CALENDAR,
      points: [{ scheduleId: 'flat', statusDate: '2026-01-13T08:00', percentComplete: 50 }],
    });
    expect(result.members[0]).toMatchObject({
      plannedEarly: 50,
      actual: 50,
      difference: 0,
      positionMinutes: 0,
      positionDate: '2026-01-13T08:00',
    });
  });

  it("samples from To's earliest shown start (R19)", () => {
    const earlyTo = importedDocument('2026-01-14T12:00', [
      importedActivity('A', '2026-01-01T08:00', '2026-01-07T17:00', null, {
        originalDuration: 2400,
        remainingDuration: 0,
        status: 'completed',
        actualStart: '2026-01-01T08:00',
        actualFinish: '2026-01-07T17:00',
      }),
      importedActivity('B', '2026-01-14T12:00', '2026-01-21T12:00', 0, { originalDuration: 2400 }),
    ]);
    const { samples } = progressCurves({
      reference,
      to: earlyTo,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(samples[0]).toMatchObject({ t: '2026-01-01T00:00', early: 0, late: 0, forecast: null });
    expect(samples.at(-1)).toMatchObject({ t: '2026-01-22T00:00', early: 100 });
  });

  it('leaves WBS summaries out of the planned weights (R18)', () => {
    const withSummary = importedDocument('2026-01-05T08:00', [
      importedActivity('W', '2026-01-05T08:00', '2026-01-16T17:00', 0, {
        type: 'wbs_summary',
        originalDuration: 4800,
      }),
      ...reference.activities,
    ]);
    const result = progressCurves({
      reference: withSummary,
      to,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.totalWeight).toBe(4800);
    expect(result.samples.find((s) => s.t === '2026-01-07T00:00')).toMatchObject({ early: 20 });
  });

  it('samples daily over a range of exactly 4,000 days (R19)', () => {
    const finish = toWallClock(toMinutes('2026-01-05T08:00') + 4000 * MINUTES_PER_DAY);
    const long = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', finish, 0, { originalDuration: 2400 }),
    ]);
    const { samples } = progressCurves({
      reference: long,
      to: long,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(toMinutes(samples[1]!.t) - toMinutes(samples[0]!.t)).toBe(MINUTES_PER_DAY);
  });

  it('steps an activity whose start equals its finish exactly at that time (R19, R22)', () => {
    const stepped = importedDocument('2026-01-05T08:00', [
      reference.activities[0]!,
      importedActivity('Z', '2026-01-07T08:00', '2026-01-07T08:00', 0, { originalDuration: 2400 }),
    ]);
    const atStep = { ...to, settings: { ...to.settings, statusDate: '2026-01-07T08:00' } };
    const result = progressCurves({
      reference: stepped,
      to: atStep,
      analysisCalendar: CALENDAR,
      points: [],
    });
    expect(result.deviation).toMatchObject({ plannedEarly: 70 });
  });
});
