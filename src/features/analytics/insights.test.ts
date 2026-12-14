import { describe, expect, it } from 'vitest';
import { buildInsights, insightInput, type InsightInput } from '@/features/analytics/insights';
import type { AnalysisMember } from '@/hooks/analysis-members';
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

describe('buildInsights (R29)', () => {
  it('writes the six sentences in order', () => {
    expect(buildInsights(base)).toEqual([
      'The forecast finish moved 18 days later from UP-01 to UP-02, to 30.11.2026.',
      'Progress moved it 5 days later and plan changes 13 days later.',
      'It is 31 days later than the baseline finish (19.10.2026).',
      '2 activities joined the critical path, among them A1020 Excavation and shoring.',
      'Progress (15.5 %) is 84.5 points behind the baseline plan, where the plan was on 07.10.2026.',
      'By the status date 6 activities were due and 1 is finished (BEI 0.17).',
    ]);
  });

  it('words standstills, earlier finishes and single counts', () => {
    const lines = buildInsights({
      ...base,
      movement: 0,
      sinceBaseline: 480,
      joined: [{ code: 'A1020', name: 'Excavation and shoring', slip: null }],
      deviation: { ...base.deviation!, actual: 15.5, difference: 0.04 },
      bei: { due: 1, finished: 1, value: 1 },
    });
    expect(lines).toEqual([
      "The forecast finish didn't move from UP-01 to UP-02 (30.11.2026).",
      'It is 1 day earlier than the baseline finish (19.10.2026).',
      '1 activity joined the critical path: A1020 Excavation and shoring.',
      'Progress (15.5 %) is on the baseline plan.',
      'By the status date 1 activity was due and 1 is finished (BEI 1.00).',
    ]);
  });

  it('words a part of the split that did not move', () => {
    const lines = buildInsights({
      ...base,
      movement: 960,
      split: { ok: true, progress: 0, planChanges: 960, engineFinishGap: 0 },
    });
    expect(lines[0]).toBe(
      'The forecast finish moved 2 days earlier from UP-01 to UP-02, to 30.11.2026.',
    );
    expect(lines[1]).toBe("Progress didn't move it and plan changes moved it 2 days earlier.");
  });

  it('words plan changes that round to 0 days as not moving it (R29)', () => {
    const lines = buildInsights({
      ...base,
      movement: -2400,
      split: { ok: true, progress: -2400, planChanges: -200, engineFinishGap: 0 },
    });
    expect(lines[1]).toBe("Progress moved it 5 days later and plan changes didn't move it.");
  });

  it('leaves out the split sentence when the split failed (R29)', () => {
    const lines = buildInsights({
      ...base,
      split: { ok: false, message: 'The calendar has no working time.' },
    });
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe('It is 31 days later than the baseline finish (19.10.2026).');
    expect(lines.some((l) => l.includes('NaN'))).toBe(false);
  });

  it('leaves out the split sentence when both parts round to 0 days', () => {
    // Our call (Task 10): the spec's three forms don't cover it, and "didn't move it" twice would
    // contradict sentence 1.
    const lines = buildInsights({
      ...base,
      movement: 400,
      split: { ok: true, progress: 200, planChanges: 200, engineFinishGap: 0 },
    });
    expect(lines[0]).toBe(
      'The forecast finish moved 1 day earlier from UP-01 to UP-02, to 30.11.2026.',
    );
    expect(lines[1]).toBe('It is 31 days later than the baseline finish (19.10.2026).');
  });

  it('matches the baseline finish when the gap rounds to 0 days (R29)', () => {
    for (const sinceBaseline of [0, 200, -200]) {
      expect(buildInsights({ ...base, sinceBaseline })[2]).toBe(
        'It matches the baseline finish (19.10.2026).',
      );
    }
  });

  it('leaves out the progress sentences without a status date', () => {
    const lines = buildInsights({ ...base, deviation: null, bei: null, split: null });
    expect(lines).toHaveLength(3);
    expect(lines.some((l) => l.startsWith('Progress ('))).toBe(false);
  });

  it('names a joined activity with a slip before one without (R29)', () => {
    const lines = buildInsights({
      ...base,
      joined: [
        { code: 'A1010', name: 'Site mobilization', slip: null },
        { code: 'A1030', name: 'Utility relocation', slip: -480 },
      ],
    });
    expect(lines[3]).toBe(
      '2 activities joined the critical path, among them A1030 Utility relocation.',
    );
  });

  it('names the lowest code when the slips tie (R29)', () => {
    for (const slip of [-480, null]) {
      const lines = buildInsights({
        ...base,
        joined: [
          { code: 'A1030', name: 'Utility relocation', slip },
          { code: 'A1020', name: 'Excavation and shoring', slip },
        ],
      });
      expect(lines[3]).toBe(
        '2 activities joined the critical path, among them A1020 Excavation and shoring.',
      );
    }
  });

  it('is on the baseline plan only below 0.05 points (R29)', () => {
    const sentence = (difference: number) =>
      buildInsights({ ...base, deviation: { ...base.deviation!, difference } })[4];
    expect(sentence(0.05)).toBe(
      'Progress (15.5 %) is 0.1 points ahead of the baseline plan, where the plan was on 07.10.2026.',
    );
    expect(sentence(-0.05)).toBe(
      'Progress (15.5 %) is 0.1 points behind the baseline plan, where the plan was on 07.10.2026.',
    );
  });

  it('leaves out the plan date without a schedule position date (R29)', () => {
    const lines = buildInsights({ ...base, deviation: { ...base.deviation!, positionDate: null } });
    expect(lines[4]).toBe('Progress (15.5 %) is 84.5 points behind the baseline plan.');
  });

  it('leaves out the BEI sentence when nothing was due (R29)', () => {
    // An activity finished before its baseline finish counts as finished even when none was due (D18).
    const lines = buildInsights({ ...base, bei: { due: 0, finished: 1, value: null } });
    expect(lines).toHaveLength(5);
    expect(lines.some((l) => l.startsWith('By the status date'))).toBe(false);
  });
});

describe('insightInput', () => {
  it("reads To, the reference and the period's analyses from the Dashboard data", async () => {
    const data = await seedDashboardData();
    const input = insightInput(data);
    expect(input).toMatchObject({
      fromCode: 'UP-01',
      toCode: 'UP-02',
      forecastFinish: '2026-11-30T17:00',
      baselineFinish: '2026-10-19T17:00',
      movement: -8640,
      // To's movement since the reference, not From's (-5760).
      sinceBaseline: -14400,
      hoursPerDay: 8,
    });
    // The joined activity's slip is matched by its code key.
    expect(input.joined).toEqual([{ code: 'A1020', name: 'Excavation and shoring', slip: -9120 }]);
    expect(input.split).toBe(data.split.split);
    expect(input.deviation).toBe(data.curves.curves!.deviation);
    expect(input.bei).toBe(data.curves.curves!.bei);
  });

  it("reads sinceBaseline at To's index when To isn't the latest member (R29)", async () => {
    const data = await seedDashboardData();
    const [reference, update1] = data.members as [AnalysisMember, AnalysisMember, AnalysisMember];
    const input = insightInput({ ...data, from: reference, to: update1 });
    expect(input.toCode).toBe('UP-01');
    // UP-01's movement since the reference, not the latest member's (-14400).
    expect(input.sinceBaseline).toBe(-5760);
  });
});
