import { expect, it } from 'vitest';
import type { MemberDeviation, ProgressCurves, WallClock } from '@/data/schedule-types';
import type { LineSeries } from '@/features/analytics/charts/line-chart';
import {
  deviationFigures,
  dueRows,
  memberRows,
  progressCurveSpec,
} from '@/features/analytics/progress';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { MINUTES_PER_DAY, wallClockToCivilMinutes } from '@/lib/civil-date';
import { seedDashboardData } from '@/test/analytics';

/** The deviation of Task 6's `to` (curves.test.ts), with two activities due and both finished. */
const curvesFixture: ProgressCurves = {
  samples: [
    { t: '2026-01-05T00:00', early: 0, late: 0, forecast: null },
    { t: '2026-01-15T00:00', early: 80, late: 60, forecast: 55 },
    { t: '2026-01-22T00:00', early: 100, late: 100, forecast: 100 },
  ],
  hasLateDates: true,
  totalWeight: 4800,
  forecastStart: { t: '2026-01-14T12:00', value: 50 },
  deviation: {
    statusDate: '2026-01-14T12:00',
    plannedEarly: 75,
    plannedLate: 50,
    actual: 50,
    difference: -25,
    positionMinutes: -1200,
    positionDate: '2026-01-09T17:00',
  },
  members: [
    {
      scheduleId: 'to',
      statusDate: '2026-01-14T12:00',
      plannedEarly: 75,
      plannedLate: 50,
      actual: 50,
      difference: -25,
      positionMinutes: -1200,
      positionDate: '2026-01-09T17:00',
    },
  ],
  bei: { due: 2, finished: 2, value: 1 },
  dueNotFinished: [],
  dueNotFinishedTotal: 0,
};

it('lists the deviation figures (R22)', () => {
  expect(deviationFigures(curvesFixture, 8)).toEqual([
    ['Planned (early)', '75 %'],
    ['Planned (late)', '50 %'],
    ['Actual', '50 %'],
    ['Difference', '-25.0 pts'],
    ['Schedule position', '-2.5 d'],
    ['BEI', '1.00'],
  ]);
});

it('draws the curves in their own styles (R31 e)', async () => {
  const data = await seedDashboardData();
  const spec = progressCurveSpec(data.curves.curves!, data.members, data.to);
  expect(spec.series.map((s) => [s.label, s.color, s.dash, s.marker])).toEqual([
    ['Planned (early)', 'plan', null, null],
    ['Planned (late)', 'planLate', [2, 3], null],
    ['Actual', 'actual', null, 'circle'],
    ['Forecast', 'forecast', [6, 4], null],
  ]);
  expect(spec.rules).toEqual([
    expect.objectContaining({ axis: 'x', color: 'statusLine', label: 'Status date' }),
  ]);
});

/** A wall-clock time on the chart's x axis. */
function x(t: WallClock | null): number {
  const minutes = wallClockToCivilMinutes(t);
  if (minutes === null) throw new Error(`No time: ${String(t)}`);
  return minutes;
}

function xy(line: LineSeries | undefined): Array<[number, number | null]> {
  return (line?.points ?? []).map((point) => [point.x, point.y]);
}

function seriesNamed(spec: { series: LineSeries[] }, label: string): LineSeries | undefined {
  return spec.series.find((line) => line.label === label);
}

it('draws the curves on a date axis, the actual points at the status dates and the forecast from S (R19–R22)', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const spec = progressCurveSpec(curves, data.members, data.to);
  expect(spec.title).toBe('Progress curve');
  expect(spec.xTitle).toBe('Date');
  expect(spec.yTitle).toBe('% complete');
  expect(spec.y).toEqual({ kind: 'percent' });
  expect(spec.x).toEqual({
    kind: 'time',
    domain: [x(curves.samples[0]!.t), x(curves.samples.at(-1)!.t)],
  });

  expect(spec.series[0]!.label).toBe('Planned (early)');
  expect(spec.series[1]!.label).toBe('Planned (late)');
  expect(spec.band).toEqual({ upper: 0, lower: 1, color: 'plan' });
  expect(xy(spec.series[0])).toEqual(curves.samples.map((sample) => [x(sample.t), sample.early]));
  expect(xy(spec.series[1])).toEqual(curves.samples.map((sample) => [x(sample.t), sample.late]));

  // Each member's % complete at its own status date, in series order (R20).
  expect(xy(seriesNamed(spec, 'Actual'))).toEqual([
    [x('2026-09-26T08:00'), 0],
    [x('2026-10-26T08:00'), 9.1],
    [x('2026-11-18T08:00'), 15.5],
  ]);

  // The forecast starts on To's actual point at its status date (R21).
  const forecast = seriesNamed(spec, 'Forecast')!;
  expect(curves.forecastStart).toEqual({ t: '2026-11-18T08:00', value: 15.5 });
  expect(forecast.points[0]).toMatchObject({ x: x('2026-11-18T08:00'), y: 15.5 });
  expect(xy(forecast).slice(1)).toEqual(
    curves.samples.flatMap((sample) =>
      sample.forecast === null ? [] : [[x(sample.t), sample.forecast]],
    ),
  );

  // The status line is To's status date, not the reference's.
  expect(data.members[0]!.digest.statusDate).not.toBe(data.to.digest.statusDate);
  expect(spec.rules).toHaveLength(1);
  expect(spec.rules![0]!.at).toBe(x(data.to.digest.statusDate));
});

it("ends the forecast at To's forecast finish (R21)", async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  expect(data.to.digest.forecastFinish).toBe('2026-11-30T17:00');
  // Two more days, as when the baseline's late finish is after To's forecast finish.
  const samples = [
    ...curves.samples,
    { t: '2026-12-02T00:00', early: 100, late: 100, forecast: 100 },
    { t: '2026-12-03T00:00', early: 100, late: 100, forecast: 100 },
  ];
  const spec = progressCurveSpec({ ...curves, samples }, data.members, data.to);
  expect(seriesNamed(spec, 'Forecast')!.points.at(-1)).toMatchObject({
    x: x('2026-12-01T00:00'),
    y: 100,
  });
  expect(seriesNamed(spec, 'Planned (early)')!.points.at(-1)!.x).toBe(x('2026-12-03T00:00'));
  expect(spec.x).toEqual({
    kind: 'time',
    domain: [x(curves.samples[0]!.t), x('2026-12-03T00:00')],
  });
});

it('leaves out the late curve and the band when the baseline has no late dates (R19)', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const noLate: ProgressCurves = {
    ...curves,
    hasLateDates: false,
    samples: curves.samples.map((sample) => ({ ...sample, late: null })),
  };
  const spec = progressCurveSpec(noLate, data.members, data.to);
  expect(spec.series.map((line) => line.label)).toEqual(['Planned (early)', 'Actual', 'Forecast']);
  expect(spec.band).toBeUndefined();
});

it('draws no forecast and keeps the axis on the series dates for a baseline without weight', async () => {
  const data = await seedDashboardData();
  const weightless: ProgressCurves = { ...data.curves.curves!, totalWeight: 0, samples: [] };
  // To has a status date and weight: the forecast would be only its start point.
  expect(
    progressCurveSpec(weightless, data.members, data.to).series.map((line) => line.label),
  ).toEqual(['Actual']);

  // Nothing to draw: no actual point and To without a status date.
  const withoutStatus = (member: AnalysisMember): AnalysisMember => ({
    ...member,
    digest: { ...member.digest, statusDate: null },
  });
  const nothing: ProgressCurves = {
    ...weightless,
    forecastStart: null,
    deviation: null,
    members: [],
    bei: null,
  };
  const [reference, update1, to] = data.members as [AnalysisMember, AnalysisMember, AnalysisMember];
  const empty = progressCurveSpec(
    nothing,
    [reference, update1, withoutStatus(to)],
    withoutStatus(to),
  );
  expect(empty.series).toEqual([]);
  expect(empty.rules).toEqual([]);
  expect(empty.x).toEqual({
    kind: 'time',
    domain: [x('2026-09-26T08:00'), x('2026-10-26T08:00')],
  });

  // No member has a status date: the axis spans their forecast finishes.
  const undated = data.members.map(withoutStatus);
  expect(progressCurveSpec(nothing, undated, undated[2]!).x).toEqual({
    kind: 'time',
    domain: [x(reference.digest.forecastFinish), x(to.digest.forecastFinish)],
  });
});

it('lists the progress by update, one row per member (R22)', async () => {
  const data = await seedDashboardData();
  expect(memberRows(data.curves.curves!, data.members, data.analysisCalendar.hoursPerDay)).toEqual([
    ['Baseline (BL-01)', '26.09.2026', '0 %', '0 %', '0 %', '0.0 pts', '0 d'],
    ['Update 1 (UP-01)', '26.10.2026', '100 %', '100 %', '9.1 %', '-90.9 pts', '-13.9 d'],
    ['Update 2 (UP-02)', '18.11.2026', '100 %', '100 %', '15.5 %', '-84.5 pts', '-30.5 d'],
  ]);
});

it("keeps each member's early and late plan apart, and a member without a point reads — (R22)", async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const [, update1, update2] = curves.members as [
    MemberDeviation,
    MemberDeviation,
    MemberDeviation,
  ];
  const members = [{ ...update1, plannedEarly: 80, plannedLate: 60, difference: -70.9 }, update2];
  expect(memberRows({ ...curves, members }, data.members, 8)).toEqual([
    ['Baseline (BL-01)', '26.09.2026', '—', '—', '—', '—', '—'],
    ['Update 1 (UP-01)', '26.10.2026', '80 %', '60 %', '9.1 %', '-70.9 pts', '-13.9 d'],
    ['Update 2 (UP-02)', '18.11.2026', '100 %', '100 %', '15.5 %', '-84.5 pts', '-30.5 d'],
  ]);
});

it("lists what is due but not finished with the baseline's finish and To's (R22)", async () => {
  const data = await seedDashboardData();
  expect(dueRows(data.curves.curves!)).toEqual([
    ['A1010', 'Site mobilization', '07.10.2026', '18.11.2026', 'In progress'],
    ['A1030', 'Utility relocation', '07.10.2026', '19.11.2026', 'Not started'],
    ['A1020', 'Excavation and shoring', '14.10.2026', '25.11.2026', 'Not started'],
    ['A1040', 'Foundation concrete pour', '19.10.2026', '30.11.2026', 'Not started'],
    ['A1050', 'Substructure complete', '19.10.2026', '30.11.2026', 'Not started'],
  ]);
});

it("names each actual point's member and status date in its tooltip (R20)", async () => {
  const data = await seedDashboardData();
  const spec = progressCurveSpec(data.curves.curves!, data.members, data.to);
  expect(seriesNamed(spec, 'Actual')!.points.map((point) => point.tooltip)).toEqual([
    ['Baseline (BL-01) · 26.09.2026', '0 %'],
    ['Update 1 (UP-01) · 26.10.2026', '9.1 %'],
    ['Update 2 (UP-02) · 18.11.2026', '15.5 %'],
  ]);
});

it('gives a single moment a day on each side of the date axis', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  // A baseline without weight where only To has a point: the point and the status line share x.
  const onlyTo: ProgressCurves = {
    ...curves,
    totalWeight: 0,
    samples: [],
    members: curves.members.filter((point) => point.scheduleId === data.to.schedule.id),
  };
  const spec = progressCurveSpec(onlyTo, data.members, data.to);
  const status = x(data.to.digest.statusDate);
  expect(xy(seriesNamed(spec, 'Actual'))).toEqual([[status, 15.5]]);
  expect(spec.x).toEqual({
    kind: 'time',
    domain: [status - MINUTES_PER_DAY, status + MINUTES_PER_DAY],
  });
});
