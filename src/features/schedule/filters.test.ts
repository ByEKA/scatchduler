// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScheduleComparison, ScheduleDocument, WallClock } from '@/data/schedule-types';
import { solve } from '@/engine';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';
import {
  effectiveFilters,
  matchingActivityIds,
  shownScheduleRows,
  type FilterId,
} from '@/features/schedule/filters';

function doc(statusDate: WallClock | null): ScheduleDocument {
  const base = makeDocument({
    activities: [
      makeActivity({
        id: 'a',
        code: 'A',
        originalDuration: 2400,
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T17:00',
      }),
      makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
      makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
    ],
    relationships: [
      makeRelationship({ predecessorId: 'a', successorId: 'b' }),
      makeRelationship({ predecessorId: 'b', successorId: 'c' }),
    ],
  });
  const withDate = { ...base, settings: { ...base.settings, statusDate } };
  const solved = solve(withDate, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...withDate, computed: solved.summary };
}

describe('matchingActivityIds (R23)', () => {
  it('is null without filters', () => {
    expect(matchingActivityIds(doc('2026-01-12T08:00'), new Set(), null)).toBeNull();
  });
  it('ORs within a group and ANDs across groups', () => {
    const d = doc('2026-01-12T08:00');
    expect(
      [...matchingActivityIds(d, new Set(['notStarted', 'completed'] as const), null)!].sort(),
    ).toEqual(['a', 'b', 'c']);
    const moved = { ...d, settings: { ...d.settings, statusDate: '2026-01-14T08:00' } };
    expect([
      ...matchingActivityIds(moved, new Set(['notStarted', 'needsProgress'] as const), null)!,
    ]).toEqual(['b']);
    expect([
      ...matchingActivityIds(moved, new Set(['completed', 'needsProgress'] as const), null)!,
    ]).toEqual([]);
  });
  it('needs progress matches nothing without a status date', () => {
    expect([...matchingActivityIds(doc(null), new Set(['needsProgress'] as const), null)!]).toEqual(
      [],
    );
  });
  it('behind baseline reads the comparison’s finish variance', () => {
    const comparison = {
      activities: {
        b: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: -480 },
        c: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: 0 },
      },
      added: 0,
      removed: 0,
      duplicateCodes: 0,
      baselineFinish: null,
      forecastFinish: null,
      finishVariance: null,
    };
    expect([
      ...matchingActivityIds(
        doc('2026-01-12T08:00'),
        new Set(['behindBaseline'] as const),
        comparison,
      )!,
    ]).toEqual(['b']);
  });
});

describe('filters, controller decisions for Task 13', () => {
  it('critical and negative float follow the grid in As imported mode', () => {
    const imported = (totalFloat: number) => ({
      planned: { start: '2026-01-05T08:00', finish: '2026-01-09T17:00' },
      early: { start: '2026-01-05T08:00', finish: '2026-01-09T17:00' },
      late: { start: null, finish: null },
      remaining: { start: null, finish: null },
      totalFloat,
      freeFloat: null,
    });
    const base = makeDocument({
      activities: [
        makeActivity({ id: 'z', code: 'Z', sourceDates: imported(0) }),
        makeActivity({ id: 'n', code: 'N', sourceDates: imported(-480) }),
        makeActivity({ id: 'f', code: 'F', sourceDates: imported(4800 * 2) }),
      ],
    });
    const doc = { ...base, settings: { ...base.settings, displayMode: 'as_imported' as const } };
    expect([...matchingActivityIds(doc, new Set(['critical'] as const), null)!]).toEqual([
      'z',
      'n',
    ]);
    expect([...matchingActivityIds(doc, new Set(['negativeFloat'] as const), null)!]).toEqual([
      'n',
    ]);
  });

  it('sets Behind baseline aside while no comparison is ready', () => {
    const stored = new Set(['critical', 'behindBaseline'] as const);
    expect([...effectiveFilters(stored, false)]).toEqual(['critical']);
    expect(effectiveFilters(stored, true)).toBe(stored);
  });
});

describe('shownScheduleRows (R23, R28 "Rows shown now")', () => {
  /** Two unlinked activities: the longer one is critical. */
  function calculated(xDays: number, yDays: number): ScheduleDocument {
    const base = makeDocument({
      activities: [
        makeActivity({ id: 'x', code: 'X', originalDuration: xDays * 480, order: 0 }),
        makeActivity({ id: 'y', code: 'Y', originalDuration: yDays * 480, order: 1 }),
      ],
    });
    const solved = solve(base, { calculatedAt: '2026-01-01T00:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    return { ...base, computed: solved.summary };
  }
  function codes(
    document: ScheduleDocument,
    options: {
      summary?: ScheduleDocument['computed'];
      storedFilters?: ReadonlySet<FilterId>;
      searchIds?: ReadonlySet<string> | null;
      comparison?: ScheduleComparison | null;
    } = {},
  ): string[] {
    const summary = options.summary === undefined ? document.computed : options.summary;
    return shownScheduleRows({
      document,
      summary,
      rollups: summary?.wbsRollups ?? {},
      collapsedWbsIds: new Set(),
      storedFilters: options.storedFilters ?? new Set(),
      searchIds: options.searchIds ?? null,
      comparison: options.comparison ?? null,
    }).map((row) => row.code);
  }
  const critical = new Set<FilterId>(['critical']);

  it('matches the filters on the given dates, not on earlier ones', () => {
    const before = calculated(5, 3);
    const after = calculated(5, 8);
    expect(codes(before, { storedFilters: critical })).toEqual(['X']);
    expect(codes(after, { storedFilters: critical })).toEqual(['Y']);
    // The document's stored solve is older: the dates come from `summary`, as in the grid.
    expect(
      codes(
        { ...after, computed: before.computed },
        {
          summary: after.computed,
          storedFilters: critical,
        },
      ),
    ).toEqual(['Y']);
  });

  it('applies Behind baseline only with a comparison, and the search in filter mode', () => {
    const document = calculated(5, 3);
    const behind = new Set<FilterId>(['behindBaseline']);
    const comparison: ScheduleComparison = {
      activities: {
        x: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: 0 },
        y: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: -480 },
      },
      added: 0,
      removed: 0,
      duplicateCodes: 0,
      baselineFinish: null,
      forecastFinish: null,
      finishVariance: null,
    };
    expect(codes(document, { storedFilters: behind })).toEqual(['X', 'Y']);
    expect(codes(document, { storedFilters: behind, comparison })).toEqual(['Y']);
    expect(codes(document, { searchIds: new Set(['x']) })).toEqual(['X']);
    expect(codes(document, { storedFilters: critical, searchIds: new Set(['y']) })).toEqual([]);
  });
});
