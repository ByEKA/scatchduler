import { expect, it } from 'vitest';
import type { InsightInput } from '@/features/analytics/insights';
import { finishTrendSpec, overviewTiles } from '@/features/analytics/overview';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { wallClockToCivilMinutes } from '@/lib/civil-date';
import { seedDashboardData } from '@/test/analytics';

const base: InsightInput = {
  fromCode: 'UP-01',
  toCode: 'UP-02',
  forecastFinish: '2026-11-30T17:00',
  baselineFinish: '2026-10-19T17:00',
  movement: -8640,
  sinceBaseline: -14880,
  split: { ok: true, progress: -2400, planChanges: -6240, engineFinishGap: 0 },
  joined: [
    { code: 'A1030', name: 'Utility relocation', slip: -480 },
    { code: 'A1020', name: 'Excavation and shoring', slip: -2400 },
  ],
  deviation: {
    statusDate: '2026-11-18T08:00',
    plannedEarly: 100,
    plannedLate: 100,
    actual: 15.5,
    difference: -84.5,
    positionMinutes: -12000,
    positionDate: '2026-10-07T12:00',
  },
  bei: { due: 6, finished: 1, value: 1 / 6 },
  hoursPerDay: 8,
};

it('fills the six tiles (R27)', () => {
  expect(overviewTiles({ ...base, criticalNow: 3, joinedCount: 1, leftCount: 1 })).toEqual([
    { label: 'Forecast finish', value: '30.11.2026', sub: '-31 d vs baseline' },
    { label: 'Period', value: '-18 d', sub: 'UP-01 → UP-02' },
    { label: 'Progress', value: '15.5 %', sub: 'Plan 100 %' },
    { label: 'Schedule position', value: '-25 d', sub: 'vs baseline plan' },
    { label: 'BEI', value: '0.17', sub: '1 finished · 6 due' },
    { label: 'Critical activities', value: '3', sub: '1 joined · 1 left' },
  ]);
});

it('counts the joined and left critical activities in order (R27)', () => {
  const tiles = overviewTiles({ ...base, criticalNow: 5, joinedCount: 2, leftCount: 1 });
  expect(tiles.find((t) => t.label === 'Critical activities')).toEqual({
    label: 'Critical activities',
    value: '5',
    sub: '2 joined · 1 left',
  });
});

it("shows a dash for figures that don't exist", () => {
  const tiles = overviewTiles({
    ...base,
    movement: null,
    deviation: null,
    bei: null,
    criticalNow: null,
    joinedCount: 0,
    leftCount: 0,
  });
  expect(tiles.find((t) => t.label === 'Period')!.value).toBe('—');
  expect(tiles.find((t) => t.label === 'BEI')!.value).toBe('—');
  expect(tiles.find((t) => t.label === 'Schedule position')!.value).toBe('—');
});

it("takes the Progress tile's plan from the early curve (R27)", () => {
  const tiles = overviewTiles({
    ...base,
    deviation: { ...base.deviation!, plannedEarly: 62.5, plannedLate: 40 },
    criticalNow: 3,
    joinedCount: 1,
    leftCount: 1,
  });
  expect(tiles.find((t) => t.label === 'Progress')).toEqual({
    label: 'Progress',
    value: '15.5 %',
    sub: 'Plan 62.5 %',
  });
});

it('draws a start milestone at its start (R9)', async () => {
  const data = await seedDashboardData();
  // A1000 Notice to proceed as a start milestone without a finish date.
  const members = data.members.map((member) => ({
    ...member,
    digest: {
      ...member.digest,
      activities: member.digest.activities.map((activity) =>
        activity.key === 'a1000' ? { ...activity, finish: null } : activity,
      ),
    },
  }));
  const line = finishTrendSpec(members, ['a1000']).series[1]!;
  expect(line.label).toBe('A1000 Notice to proceed');
  expect(line.points.map((p) => p.y)).toEqual(
    Array(3).fill(wallClockToCivilMinutes('2026-10-05T08:00')),
  );
});

it('breaks a milestone line where a member lacks it (R9)', async () => {
  const data = await seedDashboardData();
  const spec = finishTrendSpec(data.members, ['a1050']);
  expect(spec.series.map((s) => s.label)).toEqual([
    'Forecast finish',
    'A1050 Substructure complete',
  ]);
  expect(spec.series[1]!.points).toHaveLength(3);
  expect(spec.rules![0]).toMatchObject({ axis: 'y', color: 'reference' });
});

it('gives a member without the milestone no point and no tooltip (R9)', async () => {
  const data = await seedDashboardData();
  const [first, ...rest] = data.members as [AnalysisMember, ...AnalysisMember[]];
  const without: AnalysisMember = {
    ...first,
    digest: {
      ...first.digest,
      activities: first.digest.activities.filter((activity) => activity.key !== 'a1050'),
    },
  };
  const line = finishTrendSpec([without, ...rest], ['a1050']).series[1]!;
  expect(line.points.map((p) => p.y === null)).toEqual([true, false, false]);
  expect(line.points[0]!.tooltip).toEqual([]);
});

it('cycles the milestone markers, then the dashes, for at most eight milestones (R9)', async () => {
  const data = await seedDashboardData();
  const template = data.members.at(-1)!.digest.activities.find((a) => a.key === 'a1050')!;
  const extra = Array.from({ length: 9 }, (_, i) => ({
    ...template,
    id: `m${i}`,
    key: `m${i}`,
    code: `M${i}`,
    name: `Milestone ${i}`,
  }));
  const members = data.members.map((member) => ({
    ...member,
    digest: { ...member.digest, activities: [...member.digest.activities, ...extra] },
  }));
  const spec = finishTrendSpec(
    members,
    extra.map((activity) => activity.key),
  );
  expect(spec.series[0]).toMatchObject({
    label: 'Forecast finish',
    color: 'plan',
    dash: null,
    marker: 'circle',
  });
  expect(spec.series.slice(1).map((s) => [s.label, s.color, s.marker, s.dash])).toEqual([
    ['M0 Milestone 0', 'planLate', 'square', null],
    ['M1 Milestone 1', 'planLate', 'diamond', null],
    ['M2 Milestone 2', 'planLate', 'triangle', null],
    ['M3 Milestone 3', 'planLate', 'square', [4, 3]],
    ['M4 Milestone 4', 'planLate', 'diamond', [4, 3]],
    ['M5 Milestone 5', 'planLate', 'triangle', [4, 3]],
    ['M6 Milestone 6', 'planLate', 'square', [1, 3]],
    ['M7 Milestone 7', 'planLate', 'diamond', [1, 3]],
  ]);
});

it('labels the updates and pads the date axis by a day around the dates and the baseline (R9)', async () => {
  const data = await seedDashboardData();
  const spec = finishTrendSpec(data.members, ['a1000', 'a1050']);
  expect(spec.x).toEqual({
    kind: 'category',
    labels: ['BL-01 · 26.09.2026', 'UP-01 · 26.10.2026', 'UP-02 · 18.11.2026'],
  });
  // A1000 Notice to proceed is the earliest date drawn, UP-02's forecast finish the latest.
  expect(spec.y).toEqual({
    kind: 'time',
    domain: [
      wallClockToCivilMinutes('2026-10-05T08:00')! - 1440,
      wallClockToCivilMinutes('2026-11-30T17:00')! + 1440,
    ],
  });
  expect(spec.rules).toEqual([
    {
      axis: 'y',
      at: wallClockToCivilMinutes('2026-10-19T17:00'),
      color: 'reference',
      dash: [6, 4],
      label: 'Baseline finish',
    },
  ]);
});
