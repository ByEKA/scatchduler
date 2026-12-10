import { describe, expect, it } from 'vitest';
import { solve } from '@/engine';
import {
  activityFloat,
  activityLateDates,
  deriveDurationPercent,
  normalizeScheduleDocument,
} from '@/data/schedule-dates';
import { makeActivity, makeDocument } from '@/engine/testing';

describe('deriveDurationPercent (R4)', () => {
  it('is 0 before the start and 100 once completed', () => {
    expect(
      deriveDurationPercent({
        status: 'not_started',
        originalDuration: 2400,
        remainingDuration: 2400,
      }),
    ).toBe(0);
    expect(
      deriveDurationPercent({
        status: 'completed',
        originalDuration: 2400,
        remainingDuration: 600,
      }),
    ).toBe(100);
  });
  it('is (OD − RD) / OD for an activity in progress, rounded to one decimal', () => {
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 4800,
        remainingDuration: 2400,
      }),
    ).toBe(50);
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 7200,
        remainingDuration: 4800,
      }),
    ).toBe(33.3);
  });
  it('clamps a remaining duration above the original to 0', () => {
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 480,
        remainingDuration: 960,
      }),
    ).toBe(0);
  });
  it('derives 0 for a zero original duration', () => {
    expect(
      deriveDurationPercent({ status: 'in_progress', originalDuration: 0, remainingDuration: 0 }),
    ).toBe(0);
  });
});

describe('normalizeScheduleDocument (R4, D15)', () => {
  it('fills only a missing duration % and keeps the document when nothing is missing', () => {
    const done = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          percent: { duration: 20, physical: null, type: 'duration' },
        }),
      ],
    });
    expect(normalizeScheduleDocument(done)).toBe(done);
    const old = makeDocument({
      activities: [
        makeActivity({
          id: 'b',
          code: 'B',
          status: 'in_progress',
          originalDuration: 4800,
          remainingDuration: 1200,
        }),
      ],
    });
    expect(normalizeScheduleDocument(old).activities[0]!.percent).toEqual({
      duration: 75,
      physical: null,
      type: 'duration',
    });
    expect(old.activities[0]!.percent.duration).toBeNull();
  });
});

describe('activityFloat and activityLateDates (Release 2 R5)', () => {
  const imported = makeDocument({
    settings: { ...makeDocument().settings, displayMode: 'as_imported' },
  });
  const source = {
    planned: { start: null, finish: null },
    early: { start: '2026-01-05T08:00', finish: '2026-01-09T17:00' },
    late: { start: '2026-01-12T08:00', finish: '2026-01-16T17:00' },
    remaining: { start: null, finish: null },
    totalFloat: 0,
    freeFloat: null,
  };

  it('reads the imported float against the thresholds and never marks completed work critical', () => {
    const act = makeActivity({ id: 'a', code: 'A', sourceDates: source });
    expect(activityFloat(imported, undefined, act)).toEqual({
      totalFloat: 0,
      isCritical: true,
      isNearCritical: false,
    });
    expect(activityFloat(imported, undefined, { ...act, status: 'completed' })).toEqual({
      totalFloat: 0,
      isCritical: false,
      isNearCritical: false,
    });
  });

  it('reads the imported late dates when nothing is calculated', () => {
    const act = makeActivity({ id: 'a', code: 'A', sourceDates: source });
    expect(activityLateDates(imported, act)).toEqual({
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    });
    expect(activityLateDates(imported, makeActivity({ id: 'b', code: 'B' }))).toEqual({
      start: null,
      finish: null,
    });
  });

  it("reads the solve's late dates in Calculated mode, and the imported ones otherwise", () => {
    const act = makeActivity({ id: 'a', code: 'A', originalDuration: 2400, sourceDates: source });
    const document = makeDocument({ activities: [act] });
    const solved = solve(document, { calculatedAt: '2026-01-01T00:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    const calculated = { ...document, computed: solved.summary };
    const result = solved.summary.activities.a!;
    expect(result.lateStart).not.toBe(source.late.start);
    expect(activityLateDates(calculated, act)).toEqual({
      start: result.lateStart,
      finish: result.lateFinish,
    });
    const shownAsImported = {
      ...calculated,
      settings: { ...calculated.settings, displayMode: 'as_imported' as const },
    };
    expect(activityLateDates(shownAsImported, act)).toEqual({
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    });
  });
});
