import { expect, it } from 'vitest';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { driverRows } from '@/features/analytics/delays';
import { finishTrendSpec } from '@/features/analytics/overview';
import { buildAnalysisReportModel } from '@/features/report/analysis-report-model';
import { analysisFileName } from '@/features/report/export-pdf';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { seedDashboardData, withPeriodLists } from '@/test/analytics';

it('builds the chosen pages, with at most 25 rows per list (R32)', async () => {
  const data = await seedDashboardData();
  const model = buildAnalysisReportModel(data, ['a1050'], ['overview', 'progress']);
  expect(model.pages.map((p) => p.id)).toEqual(['overview', 'progress']);
  const all = buildAnalysisReportModel(
    data,
    [],
    ['progress', 'delays', 'critical-path', 'overview'],
  );
  expect(all.pages.map((p) => p.id)).toEqual(['overview', 'delays', 'critical-path', 'progress']);
  const delays = all.pages.find((p) => p.id === 'delays')!;
  expect(delays.kind === 'delays' && delays.drivers.length).toBeLessThanOrEqual(25);
});

it('names the file after the project and the status date (R32)', () => {
  expect(analysisFileName('003', '2026-11-18T08:00')).toBe('003_analysis_2026-11-18.pdf');
  expect(analysisFileName('003', null)).toBe('003_analysis_nodate.pdf');
});

// Beyond the plan's tests: the caps with longer lists than the seed's.

it('keeps the first 25 drivers, Joined and Left, and counts them all (R32)', async () => {
  const seed = await seedDashboardData();
  const critical = { criticalOnly: true, tags: new Set<never>() };
  const seedDrivers = driverRows(seed.period.analysis!, critical).total;
  const data = withPeriodLists(seed, {
    extraCriticalDrivers: 30,
    joined: 30,
    left: 27,
    floatErosion: 1,
  });
  const model = buildAnalysisReportModel(data, [], ['delays', 'critical-path']);
  const [delays, path] = model.pages;
  expect(delays).toMatchObject({ kind: 'delays', driverTotal: seedDrivers + 30 });
  expect(delays?.kind === 'delays' && delays.drivers).toHaveLength(25);
  expect(path).toMatchObject({ kind: 'critical-path', joinedTotal: 30, leftTotal: 27 });
  expect(path?.kind === 'critical-path' && path.joined).toHaveLength(25);
  expect(path?.kind === 'critical-path' && path.left).toHaveLength(25);
  expect(path?.kind === 'critical-path' && path.joined.map((row) => row[0])).toEqual(
    Array.from({ length: 25 }, (_, index) => `X${String(index).padStart(3, '0')}`),
  );
});

it('draws the chosen milestones in the finish trend (R9, R32)', async () => {
  const data = await seedDashboardData();
  const [overview] = buildAnalysisReportModel(data, ['a1050'], ['overview']).pages;
  expect(overview?.kind === 'overview' && overview.trend).toEqual(
    finishTrendSpec(data.members, ['a1050']),
  );
  expect(overview?.kind === 'overview' && overview.trend.series).toHaveLength(2);
});

it('notes a To without a status date on the Progress page, and only then (R22, R32)', async () => {
  const data = await seedDashboardData();
  const [dated] = buildAnalysisReportModel(data, [], ['progress']).pages;
  expect(dated).toMatchObject({ kind: 'progress', statusNote: null });

  // What the engine returns without To's status date: no forecast, deviation or BEI.
  const curves = data.curves.curves!;
  const to: AnalysisMember = { ...data.to, digest: { ...data.to.digest, statusDate: null } };
  const undated: DashboardData = {
    ...data,
    members: [data.members[0]!, data.members[1]!, to],
    to,
    curves: {
      status: 'ready',
      curves: {
        ...curves,
        samples: curves.samples.map((sample) => ({ ...sample, forecast: null })),
        forecastStart: null,
        deviation: null,
        members: curves.members.slice(0, 2),
        bei: null,
        dueNotFinished: [],
        dueNotFinishedTotal: 0,
      },
    },
  };
  const [page] = buildAnalysisReportModel(undated, [], ['progress']).pages;
  expect(page).toMatchObject({
    kind: 'progress',
    statusNote: 'Update 2 has no status date, so there is no deviation to show.',
  });
});

it("outlines the chosen period's bars in the Delays waterfall, as the tab does (R31 b, R32, D27)", async () => {
  const data = await seedDashboardData();
  expect(data.members.indexOf(data.from)).toBe(1);
  expect(data.members.indexOf(data.to)).toBe(2);
  const [delays] = buildAnalysisReportModel(data, [], ['delays']).pages;
  expect(delays?.kind === 'delays' && delays.waterfall.highlight).toEqual({ first: 2, last: 2 });
  const wide = { ...data, from: data.members[0]! };
  const [widePage] = buildAnalysisReportModel(wide, [], ['delays']).pages;
  expect(widePage?.kind === 'delays' && widePage.waterfall.highlight).toEqual({
    first: 1,
    last: 2,
  });
});

it("names From in the split's note on this app's finish (R13, R32)", async () => {
  const data = await seedDashboardData();
  expect(data.from.schedule.name).not.toBe(data.to.schedule.name);
  const gap: DashboardData = {
    ...data,
    split: {
      status: 'ready',
      split: { ok: true, progress: -2400, planChanges: -6240, engineFinishGap: -960 },
    },
  };
  const [delays] = buildAnalysisReportModel(gap, [], ['delays']).pages;
  expect(delays).toMatchObject({
    kind: 'delays',
    split: {
      kind: 'ready',
      note: `This app calculates ${data.from.schedule.name}'s finish 2 days later than the dates it shows, so the split is approximate.`,
    },
  });
});
