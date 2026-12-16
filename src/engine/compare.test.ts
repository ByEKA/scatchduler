// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScheduleActivity, ScheduleDocument } from '@/data/schedule-types';
import { solve } from '@/engine';
import { importedActivity } from '@/engine/analysis/testing';
import { compareSchedules, latestShownFinish } from '@/engine/compare';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';

function calculated(activities: ScheduleActivity[]): ScheduleDocument {
  const ids = activities.map((a) => a.id);
  const doc = makeDocument({
    activities,
    relationships: ids
      .slice(1)
      .map((id, i) => makeRelationship({ predecessorId: ids[i]!, successorId: id })),
  });
  const solved = solve(doc, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...doc, computed: solved.summary };
}

const current = () =>
  calculated([
    makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
    makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
    makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
  ]);
const baseline = () =>
  calculated([
    makeActivity({ id: 'x1', code: ' a ', originalDuration: 2400 }),
    makeActivity({ id: 'x2', code: 'b', originalDuration: 1920 }),
    makeActivity({ id: 'x3', code: 'C', originalDuration: 2400 }),
  ]);

describe('compareSchedules (R15–R18)', () => {
  it('gives zero variances against itself', () => {
    const doc = current();
    const result = compareSchedules(doc, doc);
    expect(
      Object.values(result.activities).every(
        (a) => a.startVariance === 0 && a.finishVariance === 0,
      ),
    ).toBe(true);
    expect(result).toMatchObject({ added: 0, removed: 0, duplicateCodes: 0, finishVariance: 0 });
  });
  it('signs variances as P6 does: negative is later than the baseline (D8)', () => {
    const result = compareSchedules(current(), baseline());
    expect(result.activities.a).toEqual({
      baselineStart: '2026-01-05T08:00',
      baselineFinish: '2026-01-09T17:00',
      startVariance: 0,
      finishVariance: 0,
    });
    expect(result.activities.b).toMatchObject({
      baselineFinish: '2026-01-15T17:00',
      startVariance: 0,
      finishVariance: -480,
    });
    expect(result.activities.c).toMatchObject({
      baselineStart: '2026-01-16T08:00',
      startVariance: -480,
      finishVariance: -480,
    });
    expect(result).toMatchObject({
      baselineFinish: '2026-01-22T17:00',
      forecastFinish: '2026-01-23T17:00',
      finishVariance: -480,
    });
  });
  it('matches codes trimmed and case-insensitive and counts duplicates once', () => {
    const cur = current();
    const withExtra = {
      ...cur,
      activities: [
        ...cur.activities,
        makeActivity({ id: 'd', code: 'D' }),
        makeActivity({ id: 'a2', code: 'a' }),
      ],
    };
    const other = baseline();
    const withRemoved = {
      ...other,
      activities: [...other.activities, makeActivity({ id: 'x9', code: 'Z' })],
    };
    const result = compareSchedules(withExtra, withRemoved);
    expect(result).toMatchObject({ added: 2, removed: 1, duplicateCodes: 1 });
    expect(result.activities.a2).toBeUndefined();
    expect(result.activities.a).toBeDefined();
  });
});

describe('compareSchedules properties (spec §6)', () => {
  const chainOf = (days: readonly number[]) =>
    calculated(
      days.map((d, i) => makeActivity({ id: `t${i}`, code: `T${i}`, originalDuration: d * 480 })),
    );

  it('gives zero variances when a schedule is compared with itself', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 1, maxLength: 8 }),
        (days) => {
          const doc = chainOf(days);
          const result = compareSchedules(doc, doc);
          for (const entry of Object.values(result.activities)) {
            expect(entry.startVariance).toBe(0);
            expect(entry.finishVariance).toBe(0);
          }
          expect(result.finishVariance).toBe(0);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('gives negative finish variances from a lengthened activity onwards (R17)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 2, maxLength: 8 }),
        fc.nat(),
        fc.integer({ min: 1, max: 5 }),
        (days, pick, extra) => {
          const k = pick % days.length;
          const longer = days.map((d, i) => (i === k ? d + extra : d));
          const result = compareSchedules(chainOf(longer), chainOf(days));
          days.forEach((_, i) => {
            const entry = result.activities[`t${i}`]!;
            expect(entry.finishVariance).toBe(i < k ? 0 : -extra * 480);
          });
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('latestShownFinish (Release 1 R18, Release 2 D25)', () => {
  it("leaves out a WBS summary's stale imported finish in Calculated mode", () => {
    const doc = current();
    // A summary has no calculated result, so it would show its imported dates (Release 1 §5.1).
    const withSummary = {
      ...doc,
      activities: [
        ...doc.activities,
        importedActivity('S', '2026-01-05T08:00', '2026-03-31T17:00', 0, { type: 'wbs_summary' }),
      ],
    };
    expect(latestShownFinish(withSummary)).toBe('2026-01-23T17:00');
    expect(compareSchedules(withSummary, baseline())).toMatchObject({
      forecastFinish: '2026-01-23T17:00',
      finishVariance: -480,
    });
    expect(compareSchedules(baseline(), withSummary)).toMatchObject({
      baselineFinish: '2026-01-23T17:00',
    });
  });
  it('is null when only WBS summaries have a finish', () => {
    const doc = makeDocument({
      activities: [
        importedActivity('S', '2026-01-05T08:00', '2026-03-31T17:00', 0, { type: 'wbs_summary' }),
      ],
    });
    expect(latestShownFinish(doc)).toBeNull();
  });
});

describe('compareSchedules edge cases', () => {
  it('gives null variances for a matched activity without shown dates', () => {
    const bare = makeDocument({ activities: [makeActivity({ id: 'n', code: 'N' })] });
    const result = compareSchedules(bare, current());
    expect(result.activities.n).toBeUndefined();
    const other = makeDocument({ activities: [makeActivity({ id: 'm', code: 'n' })] });
    expect(compareSchedules(bare, other).activities.n).toEqual({
      baselineStart: null,
      baselineFinish: null,
      startVariance: null,
      finishVariance: null,
    });
  });

  it('counts a code repeated on both sides once', () => {
    const cur = current();
    const other = baseline();
    const result = compareSchedules(
      { ...cur, activities: [...cur.activities, makeActivity({ id: 'b2', code: 'B' })] },
      { ...other, activities: [...other.activities, makeActivity({ id: 'x8', code: 'b ' })] },
    );
    expect(result.duplicateCodes).toBe(1);
    expect(result.activities.b).toMatchObject({ baselineFinish: '2026-01-15T17:00' });
  });
});
