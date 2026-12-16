import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScheduleActivity, ScheduleDocument } from '@/data/schedule-types';
import { versionDigest } from '@/engine/analysis/digest';
import { analyzePeriod } from '@/engine/analysis/period';
import { buildHalfStep, splitPeriod } from '@/engine/analysis/split';
import { calculatedDocument, importedActivity, sourceDates } from '@/engine/analysis/testing';
import {
  makeActivity,
  makeDocument,
  makeRelationship,
  makeStandardCalendar,
} from '@/engine/testing';

const CALENDAR = makeStandardCalendar();
const CALCULATED_AT = '2026-01-20T00:00:00.000Z';

/** A (5 d) and B (5 d, or `bDuration`); B after A when linked. Nothing started. */
function plan(options: { linked: boolean; bDuration?: number }): ScheduleDocument {
  const b = options.bDuration ?? 2400;
  return makeDocument({
    activities: [
      makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
      makeActivity({ id: 'b', code: 'B', originalDuration: b }),
    ],
    relationships: options.linked
      ? [makeRelationship({ predecessorId: 'a', successorId: 'b' })]
      : [],
  });
}

function withProgress(
  document: ScheduleDocument,
  statusDate: string,
  changes: Record<string, Partial<ScheduleActivity>>,
): ScheduleDocument {
  return {
    ...document,
    settings: { ...document.settings, statusDate },
    activities: document.activities.map((a) => ({ ...a, ...changes[a.code] })),
  };
}

const movement = (from: ScheduleDocument, to: ScheduleDocument) =>
  analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR).movement!;

describe('buildHalfStep (R13, D17)', () => {
  it("inserts only To's progress into From", () => {
    const from = plan({ linked: true });
    const to = withProgress(plan({ linked: true, bDuration: 4800 }), '2026-01-12T08:00', {
      A: {
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
        remainingDuration: 1200,
        percent: { duration: 50, physical: 40, type: 'duration' },
      },
    });
    const half = buildHalfStep(from, to);
    expect(half.settings.statusDate).toBe('2026-01-12T08:00');
    expect(half.activities[0]).toMatchObject({
      status: 'in_progress',
      actualStart: '2026-01-05T08:00',
      remainingDuration: 1200,
      percent: { duration: 50, physical: 40, type: 'duration' },
    });
    expect(half.activities[1]).toMatchObject({
      status: 'not_started',
      actualStart: null,
      originalDuration: 2400,
      remainingDuration: 2400,
      percent: { duration: 0, physical: 0, type: 'duration' },
    });
    expect(half.relationships).toEqual(from.relationships);
    expect(half.computed).toBeNull();
  });
});

describe('splitPeriod (R13)', () => {
  it('gives slower progress alone to progress', () => {
    const from = calculatedDocument(plan({ linked: true }));
    const to = calculatedDocument(
      withProgress(plan({ linked: true }), '2026-01-12T08:00', {
        A: { status: 'in_progress', actualStart: '2026-01-05T08:00', remainingDuration: 2400 },
      }),
    );
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toEqual({
      ok: true,
      progress: moved,
      planChanges: 0,
      engineFinishGap: 0,
    });
  });

  it('gives a logic change alone to plan changes', () => {
    const from = calculatedDocument(plan({ linked: false }));
    const to = calculatedDocument(plan({ linked: true }));
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toMatchObject({
      ok: true,
      progress: 0,
      planChanges: moved,
    });
  });

  it('gives a longer duration of work not yet started to plan changes (D17)', () => {
    const from = calculatedDocument(plan({ linked: true }));
    const to = calculatedDocument(plan({ linked: true, bDuration: 4800 }));
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toMatchObject({
      ok: true,
      progress: 0,
      planChanges: moved,
    });
  });

  it("reports how far this app's finish is from the dates From shows", () => {
    const shown = makeDocument({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
      activities: [
        importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
          originalDuration: 2400,
        }),
        importedActivity('B', '2026-01-12T08:00', '2026-01-14T17:00', 0, {
          originalDuration: 2400,
          sourceDates: sourceDates('2026-01-12T08:00', '2026-01-14T17:00', 0),
        }),
      ],
      relationships: [makeRelationship({ predecessorId: 'act:A', successorId: 'act:B' })],
    });
    const split = splitPeriod(
      shown,
      calculatedDocument(plan({ linked: true })),
      CALENDAR,
      CALCULATED_AT,
    );
    expect(split.ok && split.engineFinishGap).toBeLessThan(-480);
  });

  it('says why the split is not available', () => {
    const cyclic = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A' }), makeActivity({ id: 'b', code: 'B' })],
      relationships: [
        makeRelationship({ predecessorId: 'a', successorId: 'b' }),
        makeRelationship({ predecessorId: 'b', successorId: 'a' }),
      ],
    });
    const split = splitPeriod(
      cyclic,
      calculatedDocument(plan({ linked: true })),
      CALENDAR,
      CALCULATED_AT,
    );
    expect(split.ok).toBe(false);
    expect(!split.ok && split.message.length).toBeGreaterThan(0);
  });

  it('splits into two parts that add up to the movement (S2 c)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 480, max: 4800 }),
        fc.integer({ min: 480, max: 4800 }),
        fc.integer({ min: 0, max: 2400 }),
        (bBefore, bAfter, remaining) => {
          const from = calculatedDocument(plan({ linked: true, bDuration: bBefore }));
          const to = calculatedDocument(
            withProgress(plan({ linked: true, bDuration: bAfter }), '2026-01-08T08:00', {
              A: {
                status: 'in_progress',
                actualStart: '2026-01-05T08:00',
                remainingDuration: remaining,
              },
            }),
          );
          const split = splitPeriod(from, to, CALENDAR, CALCULATED_AT);
          if (!split.ok) throw new Error(split.message);
          expect(split.progress + split.planChanges).toBe(movement(from, to));
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe('splitPeriod details (Task 5 review, D23)', () => {
  /** From shown as imported: A (5 d) then B (5 d), optionally with a WBS summary over both. */
  function importedPlan(withSummary: boolean): ScheduleDocument {
    const activities = [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, { originalDuration: 2400 }),
    ];
    if (withSummary) {
      activities.push(
        importedActivity('W', '2026-01-05T08:00', '2026-01-16T17:00', 0, { type: 'wbs_summary' }),
      );
    }
    return makeDocument({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
      activities,
      relationships: [makeRelationship({ predecessorId: 'act:A', successorId: 'act:B' })],
    });
  }

  it('measures progress on the calculated project finish, never on imported WBS summary dates', () => {
    const to = calculatedDocument(
      withProgress(plan({ linked: true }), '2026-01-08T08:00', {
        A: {
          status: 'completed',
          actualStart: '2026-01-05T08:00',
          actualFinish: '2026-01-07T17:00',
          remainingDuration: 0,
        },
      }),
    );
    const withSummary = splitPeriod(importedPlan(true), to, CALENDAR, CALCULATED_AT);
    const withoutSummary = splitPeriod(importedPlan(false), to, CALENDAR, CALCULATED_AT);
    expect(withSummary).toEqual(withoutSummary);
    expect(withSummary.ok && withSummary.progress).toBe(960);
  });

  it("never calls this app's finish approximate over a WBS summary's stale dates (D25)", () => {
    const from = calculatedDocument(plan({ linked: true }));
    const stale = {
      ...from,
      activities: [
        ...from.activities,
        importedActivity('W', '2026-01-05T08:00', '2026-03-31T17:00', 0, { type: 'wbs_summary' }),
      ],
    };
    const split = splitPeriod(stale, stale, CALENDAR, CALCULATED_AT);
    expect(split).toEqual(splitPeriod(from, from, CALENDAR, CALCULATED_AT));
    expect(split).toMatchObject({ ok: true, engineFinishGap: 0 });
  });

  it("keeps From's status date in the half-step when To has none", () => {
    const from = calculatedDocument(withProgress(plan({ linked: true }), '2026-02-02T08:00', {}));
    const to = { ...from, settings: { ...from.settings, statusDate: null } };
    expect(buildHalfStep(from, to).settings.statusDate).toBe('2026-02-02T08:00');
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toMatchObject({
      ok: true,
      progress: 0,
      planChanges: 0,
    });
  });

  it("keeps From's % type, takes a completed activity's dates, and leaves unmatched activities alone", () => {
    const from = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          originalDuration: 2400,
          percent: { duration: 0, physical: 0, type: 'physical' },
        }),
        makeActivity({
          id: 'r',
          code: 'R',
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          remainingDuration: 240,
          originalDuration: 480,
        }),
      ],
    });
    const to = makeDocument({
      settings: { ...makeDocument().settings, statusDate: '2026-01-12T08:00' },
      activities: [
        makeActivity({
          id: 'a2',
          code: ' a ',
          originalDuration: 4800,
          status: 'completed',
          actualStart: '2026-01-05T08:00',
          actualFinish: '2026-01-09T17:00',
          remainingDuration: 0,
          percent: { duration: 100, physical: 90, type: 'duration' },
        }),
        makeActivity({ id: 'n', code: 'N', originalDuration: 480 }),
      ],
    });
    const half = buildHalfStep(from, to);
    expect(half.activities.map((a) => a.code)).toEqual(['A', 'R']);
    expect(half.activities[0]).toMatchObject({
      status: 'completed',
      actualStart: '2026-01-05T08:00',
      actualFinish: '2026-01-09T17:00',
      remainingDuration: 0,
      originalDuration: 2400,
      percent: { duration: 100, physical: 90, type: 'physical' },
    });
    expect(half.activities[1]).toEqual(from.activities[1]);
  });

  /**
   * A (5 d) then B (5 d); D (1 d) completed on Friday 2026-01-02. LOE L runs from A's start (SS) to
   * 15 days after D's finish (FF), Friday 2026-01-23 17:00, after every other activity.
   */
  function withLevelOfEffort(document: ScheduleDocument): ScheduleDocument {
    return {
      ...document,
      activities: [
        ...document.activities,
        makeActivity({
          id: 'd',
          code: 'D',
          originalDuration: 480,
          status: 'completed',
          actualStart: '2026-01-02T08:00',
          actualFinish: '2026-01-02T17:00',
          remainingDuration: 0,
        }),
        makeActivity({ id: 'l', code: 'L', type: 'level_of_effort' }),
      ],
      relationships: [
        ...document.relationships,
        makeRelationship({ predecessorId: 'a', successorId: 'l', type: 'SS' }),
        makeRelationship({ predecessorId: 'd', successorId: 'l', type: 'FF', lagMinutes: 7200 }),
      ],
    };
  }

  it('counts level of effort in the engine finish, as the shown finish does (D23)', () => {
    const from = calculatedDocument(
      withLevelOfEffort(withProgress(plan({ linked: true }), '2026-01-05T08:00', {})),
    );
    expect(splitPeriod(from, from, CALENDAR, CALCULATED_AT)).toEqual({
      ok: true,
      progress: 0,
      planChanges: 0,
      engineFinishGap: 0,
    });
  });

  it('finds no plan change when slower progress hides behind a level of effort (D23)', () => {
    const from = calculatedDocument(
      withLevelOfEffort(withProgress(plan({ linked: true }), '2026-01-05T08:00', {})),
    );
    const to = calculatedDocument(
      withLevelOfEffort(
        withProgress(plan({ linked: true }), '2026-01-12T08:00', {
          A: { status: 'in_progress', actualStart: '2026-01-05T08:00', remainingDuration: 960 },
        }),
      ),
    );
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toEqual({
      ok: true,
      progress: 0,
      planChanges: 0,
      engineFinishGap: 0,
    });
  });

  it('splits a period with both progress and a plan change', () => {
    const from = calculatedDocument(withProgress(plan({ linked: true }), '2026-01-05T08:00', {}));
    const to = calculatedDocument(
      withProgress(plan({ linked: true, bDuration: 4800 }), '2026-01-08T08:00', {
        A: {
          status: 'completed',
          actualStart: '2026-01-05T08:00',
          actualFinish: '2026-01-07T17:00',
          remainingDuration: 0,
        },
      }),
    );
    // A finished two days early (H* 2026-01-14, A* 2026-01-16) and B grew by five days, so To
    // finishes 2026-01-21, three days after From: +2 days of progress, -5 days of plan changes.
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toEqual({
      ok: true,
      progress: 960,
      planChanges: -2400,
      engineFinishGap: 0,
    });
  });

  it('matches a code once, on its first occurrence on each side (R5)', () => {
    const completed = {
      status: 'completed' as const,
      actualStart: '2026-01-05T08:00',
      actualFinish: '2026-01-07T17:00',
      remainingDuration: 0,
    };
    const from = makeDocument({
      activities: [
        makeActivity({ id: 'a1', code: 'A', originalDuration: 2400 }),
        makeActivity({ id: 'a2', code: 'a ', originalDuration: 2400 }),
      ],
    });
    const to = makeDocument({
      activities: [
        makeActivity({ id: 't1', code: ' a ', originalDuration: 2400, ...completed }),
        makeActivity({ id: 't2', code: 'A', originalDuration: 2400 }),
      ],
    });
    const half = buildHalfStep(from, to);
    expect(half.activities[0]).toMatchObject(completed);
    expect(half.activities[1]).toEqual(from.activities[1]);
  });

  it("clears From's actual dates when To has the activity not started", () => {
    const from = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          originalDuration: 2400,
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          remainingDuration: 960,
        }),
      ],
    });
    const to = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 4800 })],
    });
    expect(buildHalfStep(from, to).activities[0]).toMatchObject({
      status: 'not_started',
      actualStart: null,
      actualFinish: null,
      remainingDuration: 2400,
    });
  });

  it('says when the analysis calendar has no working time or a finish is missing', () => {
    const closed = makeStandardCalendar('cal:closed', { week: [[], [], [], [], [], [], []] });
    const from = calculatedDocument(plan({ linked: true }));
    expect(splitPeriod(from, from, closed, CALCULATED_AT)).toEqual({
      ok: false,
      message: 'The analysis calendar has no working time.',
    });
    const undated = makeDocument({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
      activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })],
    });
    expect(splitPeriod(undated, from, CALENDAR, CALCULATED_AT)).toEqual({
      ok: false,
      message: 'A schedule in this period has no finish date.',
    });
  });
});
