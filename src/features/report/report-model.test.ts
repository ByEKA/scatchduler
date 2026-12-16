// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type {
  ActivityComparison,
  ScheduleComparison,
  ScheduleDocument,
  SourceDateRecord,
} from '@/data/schedule-types';
import { solve } from '@/engine';
import { importedActivity } from '@/engine/analysis/testing';
import { generateLargeDocument, makeActivity, makeDocument } from '@/engine/testing';
import {
  buildReportModel,
  rowsPerPage,
  type ReportInput,
  type ReportOptions,
} from '@/features/report/report-model';
import { matchingActivityIds } from '@/features/schedule/filters';
import { buildVisibleRows } from '@/features/schedule/rows';

const CALCULATED_AT = '2026-01-05T09:00:00.000Z';

function calculated(document: ScheduleDocument): ScheduleDocument {
  const solved = solve(document, { calculatedAt: CALCULATED_AT });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...document, computed: solved.summary };
}

function inputFor(document: ScheduleDocument, comparison: ScheduleComparison | null): ReportInput {
  const summary = document.computed;
  const rollups = summary?.wbsRollups ?? {};
  return {
    document,
    summary,
    rollups,
    comparison,
    shownRows: buildVisibleRows(document, summary, rollups, new Set(), null, comparison),
    view: 'planning',
  };
}

/**
 * A calculated document of `n` activities from `generateLargeDocument(n, 0)`, without its generated
 * WBS nodes, so `rows: 'all'` gives exactly `n` table rows.
 */
function inputWithActivities(n: number): ReportInput {
  const generated = generateLargeDocument(n, 0);
  const document = calculated({
    ...generated,
    wbs: [],
    activities: generated.activities.map((activity) => ({ ...activity, wbsId: null })),
  });
  return inputFor(document, null);
}

// A completed, B in progress and C not started, with a hand-made comparison: A on time, B a day
// late (−480) and C two days late (−960).
const SLIPPING_DOCUMENT = calculated(
  makeDocument({
    activities: [
      makeActivity({
        id: 'act:a',
        code: 'A',
        order: 0,
        status: 'completed',
        actualStart: '2025-12-29T08:00',
        actualFinish: '2025-12-29T17:00',
        percent: { duration: 100, physical: null, type: 'duration' },
      }),
      makeActivity({
        id: 'act:b',
        code: 'B',
        order: 1,
        originalDuration: 960,
        remainingDuration: 480,
        status: 'in_progress',
        actualStart: '2026-01-02T08:00',
        percent: { duration: 50, physical: null, type: 'duration' },
      }),
      makeActivity({ id: 'act:c', code: 'C', order: 2, originalDuration: 960 }),
    ],
  }),
);

const SLIPPING_COMPARISON: ScheduleComparison = {
  activities: {
    'act:a': {
      baselineStart: '2025-12-29T08:00',
      baselineFinish: '2025-12-29T17:00',
      startVariance: 0,
      finishVariance: 0,
    },
    'act:b': {
      baselineStart: '2026-01-01T08:00',
      baselineFinish: '2026-01-02T17:00',
      startVariance: -480,
      finishVariance: -480,
    },
    'act:c': {
      baselineStart: '2026-01-01T08:00',
      baselineFinish: '2026-01-02T17:00',
      startVariance: -480,
      finishVariance: -960,
    },
  },
  added: 0,
  removed: 0,
  duplicateCodes: 0,
  baselineFinish: '2026-01-02T17:00',
  forecastFinish: '2026-01-06T17:00',
  finishVariance: -960,
};

const SLIPPING_INPUT = inputFor(SLIPPING_DOCUMENT, SLIPPING_COMPARISON);

const OPTIONS: ReportOptions = { paper: 'a4', summaryPage: true, tablePages: true, rows: 'all' };

/** A comparison entry whose finish is `finishVariance` working minutes off the baseline. */
function compared(finishVariance: number): ActivityComparison {
  return {
    baselineStart: '2026-01-05T08:00',
    baselineFinish: '2026-01-05T17:00',
    startVariance: 0,
    finishVariance,
  };
}

function comparisonOf(activities: Record<string, ActivityComparison>): ScheduleComparison {
  return {
    activities,
    added: 0,
    removed: 0,
    duplicateCodes: 0,
    baselineFinish: '2026-01-05T17:00',
    forecastFinish: '2026-01-05T17:00',
    finishVariance: 0,
  };
}

/** Imported dates 05.01.2026 with `totalFloat`, for a document shown as imported. */
function importedDates(totalFloat: number): SourceDateRecord {
  const span = { start: '2026-01-05T08:00', finish: '2026-01-05T17:00' };
  return { planned: span, early: span, late: span, remaining: span, totalFloat, freeFloat: 0 };
}

describe('report model (R28–R31)', () => {
  it('fits 31 rows on A4 and 49 on A3', () => {
    expect(rowsPerPage('a4')).toBe(31);
    expect(rowsPerPage('a3')).toBe(49);
  });
  it('paginates a summary page and table pages', () => {
    const model = buildReportModel(inputWithActivities(100), {
      paper: 'a4',
      summaryPage: true,
      tablePages: true,
      rows: 'all',
    });
    expect(model.pages[0]).toEqual({ kind: 'summary' });
    expect(model.pages.slice(1)).toEqual([
      { kind: 'table', rowStart: 0, rowEnd: 31 },
      { kind: 'table', rowStart: 31, rowEnd: 62 },
      { kind: 'table', rowStart: 62, rowEnd: 93 },
      { kind: 'table', rowStart: 93, rowEnd: 100 },
    ]);
    expect(
      buildReportModel(inputWithActivities(5000), {
        paper: 'a3',
        summaryPage: false,
        tablePages: true,
        rows: 'all',
      }).pages,
    ).toHaveLength(103);
  });
  it('drops the index column and keeps the view’s order', () => {
    expect(
      buildReportModel({ ...inputWithActivities(1), view: 'progress' }, OPTIONS).columns[0],
    ).toBe('code');
  });
  it('summarises counts, slips and the project %', () => {
    const model = buildReportModel(SLIPPING_INPUT, OPTIONS);
    expect(model.summary.counts).toEqual({ total: 3, completed: 1, inProgress: 1, notStarted: 1 });
    expect(model.summary.largestSlips.map((s) => [s.code, s.variance])).toEqual([
      ['C', -960],
      ['B', -480],
    ]);
    expect(model.summary.behindBaseline).toBe(2);
    expect(model.summary.durationPercent).toBe(
      SLIPPING_INPUT.summary!.projectRollup!.percentComplete,
    );
  });
  it("leaves a WBS summary's stale finish out of the forecast finish (Release 2 D25)", () => {
    const plain = buildReportModel(inputFor(SLIPPING_DOCUMENT, null), OPTIONS).summary;
    // A summary has no calculated result, so it would show its imported dates (Release 1 §5.1).
    const stale: ScheduleDocument = {
      ...SLIPPING_DOCUMENT,
      activities: [
        ...SLIPPING_DOCUMENT.activities,
        importedActivity('S', '2026-01-05T08:00', '2026-12-31T17:00', 0, { type: 'wbs_summary' }),
      ],
    };
    expect(plain.forecastFinish).not.toBeNull();
    expect(buildReportModel(inputFor(stale, null), OPTIONS).summary.forecastFinish).toBe(
      plain.forecastFinish,
    );
  });
  it('reports no baseline figures without a comparison', () => {
    const model = buildReportModel({ ...SLIPPING_INPUT, comparison: null }, OPTIONS);
    expect(model.summary).toMatchObject({
      baselineFinish: null,
      finishVariance: null,
      behindBaseline: null,
      largestSlips: [],
    });
  });
  it('takes the rows shown now for rows: shown, and still sums up every activity', () => {
    const shownRows = SLIPPING_INPUT.shownRows.slice(0, 2);
    const model = buildReportModel({ ...SLIPPING_INPUT, shownRows }, { ...OPTIONS, rows: 'shown' });
    expect(model.rows).toBe(shownRows);
    expect(model.pages).toEqual([{ kind: 'summary' }, { kind: 'table', rowStart: 0, rowEnd: 2 }]);
    expect(model.summary.counts.total).toBe(3);
    expect(buildReportModel(SLIPPING_INPUT, OPTIONS).rows).toHaveLength(3);
  });
  it('keeps the 10 largest slips, ties broken by code', () => {
    // Activity order runs S12 … S01; S03 and S09 slip two days, the rest one.
    const activities = Array.from({ length: 12 }, (_, index) =>
      makeActivity({
        id: `act:${index}`,
        code: `S${String(12 - index).padStart(2, '0')}`,
        order: index,
      }),
    );
    const document = calculated(makeDocument({ activities }));
    const comparison = comparisonOf(
      Object.fromEntries(
        activities.map((activity) => [
          activity.id,
          compared(['S03', 'S09'].includes(activity.code) ? -960 : -480),
        ]),
      ),
    );
    const model = buildReportModel(inputFor(document, comparison), OPTIONS);
    expect(model.summary.largestSlips.map((slip) => slip.code)).toEqual([
      'S03',
      'S09',
      'S01',
      'S02',
      'S04',
      'S05',
      'S06',
      'S07',
      'S08',
      'S10',
    ]);
    expect(model.summary.behindBaseline).toBe(12);
  });
  it('counts behind baseline and negative float as the R23 filters list them', () => {
    // Shown as imported: a WBS summary activity and a task with negative float, and a task with
    // positive float; the WBS summary and the second task finish later than the baseline.
    const document = makeDocument({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
      activities: [
        makeActivity({ id: 'act:t1', code: 'T1', order: 0, sourceDates: importedDates(-480) }),
        makeActivity({
          id: 'act:s1',
          code: 'S1',
          type: 'wbs_summary',
          order: 1,
          sourceDates: importedDates(-480),
        }),
        makeActivity({ id: 'act:t2', code: 'T2', order: 2, sourceDates: importedDates(480) }),
      ],
    });
    const comparison = comparisonOf({
      'act:t1': compared(0),
      'act:s1': compared(-480),
      'act:t2': compared(-240),
    });
    const model = buildReportModel(inputFor(document, comparison), OPTIONS);
    const listed = (filter: 'negativeFloat' | 'behindBaseline') =>
      matchingActivityIds(document, new Set([filter]), comparison)!.size;

    expect(model.summary.negativeFloat).toBe(listed('negativeFloat'));
    expect(model.summary.negativeFloat).toBe(2);
    expect(model.summary.behindBaseline).toBe(listed('behindBaseline'));
    expect(model.summary.behindBaseline).toBe(2);
    expect(model.summary.largestSlips.map((slip) => slip.code)).toEqual(['S1', 'T2']);
    // The activity counts leave WBS summary activities out, as the project rollup does (R30).
    expect(model.summary.counts).toEqual({ total: 2, completed: 0, inProgress: 0, notStarted: 2 });
  });
});
