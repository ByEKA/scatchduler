import { describe, expect, it } from 'vitest';
import type { PeriodActivity, PeriodAnalysis } from '@/data/schedule-types';
import {
  countItems,
  driverRows,
  splitBarSpec,
  splitBarTable,
  splitNote,
  splitText,
  splitUnavailableText,
  waterfallSpec,
  waterfallTable,
} from '@/features/analytics/delays';
import type { AnalysisMember } from '@/hooks/analysis-members';

const act = (overrides: Partial<PeriodActivity> & { code: string }): PeriodActivity => ({
  key: overrides.code.toLowerCase(),
  id: `act:${overrides.code}`,
  name: overrides.code,
  type: 'task',
  status: 'not_started',
  finishBefore: null,
  finishNow: null,
  slip: 0,
  floatBefore: 0,
  floatNow: 0,
  criticalBefore: false,
  criticalNow: false,
  nearCriticalNow: false,
  hoursPerDay: 8,
  tags: [],
  ...overrides,
});
const analysisOf = (activities: PeriodActivity[]) => ({ activities }) as unknown as PeriodAnalysis;
const sample = analysisOf([
  act({ code: 'B', criticalNow: true, slip: -1440 }),
  act({ code: 'A', slip: -240 }),
  act({ code: 'E', criticalNow: true, slip: null, tags: ['added'] }),
  act({ code: 'C', criticalNow: true, slip: -480, tags: ['logic_changed'] }),
  act({ code: 'F', slip: 0 }),
  act({ code: 'D', slip: -1440, tags: ['constraint_changed'] }),
]);
const codes = (result: { rows: PeriodActivity[] }) => result.rows.map((r) => r.code);

describe('driverRows (R12, D19)', () => {
  it('lists critical, slipped and added activities, critical first, then by slip', () => {
    expect(codes(driverRows(sample, { criticalOnly: false, tags: new Set() }))).toEqual([
      'B',
      'C',
      'E',
      'D',
      'A',
    ]);
    expect(codes(driverRows(sample, { criticalOnly: true, tags: new Set() }))).toEqual([
      'B',
      'C',
      'E',
    ]);
  });

  it('lists every activity with a chosen tag', () => {
    expect(
      codes(driverRows(sample, { criticalOnly: false, tags: new Set(['constraint_changed']) })),
    ).toEqual(['D']);
  });

  it('shows at most 500 rows', () => {
    const many = analysisOf(
      Array.from({ length: 600 }, (_, i) => act({ code: `X${i}`, criticalNow: true })),
    );
    const result = driverRows(many, { criticalOnly: false, tags: new Set() });
    expect(result.rows).toHaveLength(500);
    expect(result.total).toBe(600);
  });

  it('lists an added activity that is neither critical nor slipped', () => {
    const added = analysisOf([
      act({ code: 'G', slip: null, tags: ['added'] }),
      act({ code: 'H', slip: 0 }),
    ]);
    expect(codes(driverRows(added, { criticalOnly: false, tags: new Set() }))).toEqual(['G']);
  });

  it('breaks ties on slip by code', () => {
    const tied = analysisOf([
      act({ code: 'B2', criticalNow: true, slip: -480 }),
      act({ code: 'C2', criticalNow: true, slip: null }),
      act({ code: 'A2', criticalNow: true, slip: -480 }),
      act({ code: 'B3', criticalNow: true, slip: null }),
    ]);
    expect(codes(driverRows(tied, { criticalOnly: false, tags: new Set() }))).toEqual([
      'A2',
      'B2',
      'B3',
      'C2',
    ]);
  });
});

describe('waterfallSpec (R31 b)', () => {
  const member = (code: string) =>
    ({ schedule: { code, name: code } }) as unknown as AnalysisMember;

  it("gives each member's finish movement in days of the analysis calendar", () => {
    const spec = waterfallSpec(
      [member('BL'), member('UP-01'), member('UP-02')],
      [0, -2400, null],
      0,
      1,
      8,
    );
    expect(spec.labels).toEqual(['BL', 'UP-01', 'UP-02']);
    expect(spec.cumulative).toEqual([0, -5, null]);
    expect(spec.highlight).toEqual({ first: 1, last: 1 });
    expect(spec.format(-5)).toBe('-5 d');
    expect(waterfallSpec([member('BL')], [-1200], 0, 0, 10).cumulative).toEqual([-2]);
  });

  it('outlines every bar of the chosen period, from the member after From through To (D27)', () => {
    const members = ['BL', 'UP-01', 'UP-02', 'UP-03'].map(member);
    const movements = [0, -2400, -1440, -2880];
    expect(waterfallSpec(members, movements, 0, 3, 8).highlight).toEqual({ first: 1, last: 3 });
    expect(waterfallSpec(members, movements, 1, 2, 8).highlight).toEqual({ first: 2, last: 2 });
    expect(waterfallSpec(members, movements, 2, 2, 8).highlight).toBeNull();
    expect(waterfallSpec(members, movements, -1, 2, 8).highlight).toBeNull();
  });

  it("tabulates each period's step and the movement since the reference (R30)", () => {
    const dated = (code: string, statusDate: string) =>
      ({
        schedule: { code, name: `Schedule ${code}` },
        digest: { statusDate },
      }) as unknown as AnalysisMember;
    const table = waterfallTable(
      [
        dated('BL', '2026-09-26T08:00'),
        dated('UP-01', '2026-10-26T08:00'),
        dated('UP-02', '2026-11-18T08:00'),
      ],
      [0, -2400, -1440],
      8,
    );
    expect(table.columns).toEqual(['Schedule', 'Status date', 'Finish movement', 'Since baseline']);
    expect(table.rows).toEqual([
      ['Schedule BL (BL)', '26.09.2026', '—', '0 d'],
      ['Schedule UP-01 (UP-01)', '26.10.2026', '-5 d', '-5 d'],
      ['Schedule UP-02 (UP-02)', '18.11.2026', '+2 d', '-3 d'],
    ]);
  });
});

describe('countItems (R11)', () => {
  it('counts the changes, singular for one', () => {
    expect(
      countItems({
        added: 1,
        removed: 2,
        durationChanged: 1,
        logicChanged: 3,
        constraintChanged: 0,
        calendarChanged: 1,
        startedLate: 1,
        finishedLate: 2,
      }).map((c) => c.text),
    ).toEqual([
      '1 added',
      '2 removed',
      '1 duration change',
      '3 logic changes',
      '0 constraint changes',
      '1 calendar change',
      '1 started late',
      '2 finished late',
    ]);
  });
});

describe('the split (R13)', () => {
  it('words the two parts and notes a finish this app calculates differently', () => {
    const split = { ok: true as const, progress: -2400, planChanges: 960, engineFinishGap: -960 };
    expect(splitText(split, 8)).toBe('Progress -5 d · Plan changes +2 d');
    expect(splitNote(split, 'Update 1', 8)).toBe(
      "This app calculates Update 1's finish 2 days later than the dates it shows, so the split is approximate.",
    );
    expect(splitNote({ ...split, engineFinishGap: -480 }, 'Update 1', 8)).toBeNull();
  });

  it("says why the split isn't available, with one full stop (R13)", () => {
    expect(splitUnavailableText('The analysis calendar has no working time.')).toBe(
      "The split isn't available: The analysis calendar has no working time.",
    );
    expect(splitUnavailableText('No finish')).toBe("The split isn't available: No finish.");
  });

  it('draws Progress in the actual colour, then Plan changes in the plan colour (R31 c)', () => {
    const split = { ok: true as const, progress: -2400, planChanges: 960, engineFinishGap: 0 };
    expect(splitBarSpec(split, 8)).toEqual({
      title: 'Progress split',
      parts: [
        { label: 'Progress', value: -5, color: 'actual', text: '-5 d' },
        { label: 'Plan changes', value: 2, color: 'plan', text: '+2 d' },
      ],
    });
    expect(splitBarTable(split, 8)).toEqual({
      columns: ['Part', 'Finish movement'],
      rows: [
        ['Progress', '-5 d'],
        ['Plan changes', '+2 d'],
      ],
    });
  });
});
