import { describe, expect, it } from 'vitest';
import type { CriticalChange, PeriodAnalysis } from '@/data/schedule-types';
import {
  criticalByUpdateSpec,
  criticalByUpdateTable,
  criticalRows,
  criticalSummary,
  floatErosionRows,
} from '@/features/analytics/critical';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { seedDashboardData } from '@/test/analytics';

const change = (overrides: Partial<CriticalChange> & { code: string }): CriticalChange => ({
  key: overrides.code.toLowerCase(),
  side: 'to',
  id: `act:${overrides.code}`,
  name: overrides.code,
  floatBefore: 0,
  floatNow: 0,
  finishNow: '2026-01-16T17:00',
  reason: null,
  hoursPerDay: 8,
  ...overrides,
});
const analysis = {
  critical: {
    before: 3,
    now: 3,
    joined: [
      change({ code: 'C', floatBefore: 1440, floatNow: -480, reason: 'now_critical' }),
      change({ code: 'E', floatBefore: null, reason: 'added' }),
    ],
    left: [change({ code: 'R', side: 'from', floatNow: null, finishNow: null, reason: 'removed' })],
    still: [change({ code: 'B' })],
  },
} as unknown as PeriodAnalysis;

describe('critical path change (R15, R16)', () => {
  it('summarises the change', () => {
    expect(criticalSummary(analysis)).toBe('Critical activities: 3 → 3 · 2 joined · 1 left');
  });

  it('fills the lists, with a dash for values that do not exist', () => {
    expect(criticalRows(analysis, 'joined')).toEqual([
      ['C', 'C', '+3 d', '-1 d', '16.01.2026', 'Now critical'],
      ['E', 'E', '—', '0 d', '16.01.2026', 'Added'],
    ]);
    expect(criticalRows(analysis, 'left')).toEqual([['R', 'R', '0 d', '—', '—', 'Removed']]);
    expect(criticalRows(analysis, 'still')).toEqual([['B', 'B', '0 d', '0 d', '16.01.2026']]);
  });
});

describe('critical path change, order and units (R6, R16)', () => {
  it('reads the count before, then the count now (R16)', () => {
    const changed = {
      critical: { ...analysis.critical, before: 4, now: 2 },
    } as unknown as PeriodAnalysis;
    expect(criticalSummary(changed)).toBe('Critical activities: 4 → 2 · 2 joined · 1 left');
  });

  it("writes floats in days of the activity's own calendar (R6)", () => {
    const tenHour = {
      critical: {
        ...analysis.critical,
        still: [change({ code: 'B', floatBefore: -1200, floatNow: -3000, hoursPerDay: 10 })],
      },
    } as unknown as PeriodAnalysis;
    expect(criticalRows(tenHour, 'still')).toEqual([['B', 'B', '-2 d', '-5 d', '16.01.2026']]);
  });
});

describe('float erosion and critical activities by update (R17, R31 d)', () => {
  it('writes the float erosion rows, the change negative (R17)', () => {
    const eroded = {
      floatErosion: [
        {
          key: 'd',
          id: 'act:D',
          code: 'D',
          name: 'D',
          floatBefore: 960,
          floatNow: -480,
          change: -1440,
          criticalNow: true,
          hoursPerDay: 8,
        },
      ],
    } as unknown as PeriodAnalysis;
    expect(floatErosionRows(eroded)).toEqual([['D', 'D', '+2 d', '-1 d', '-3 d', 'Yes']]);
  });

  it('draws critical in later and near critical in plan, outlined (R17, R30, R31 d)', async () => {
    const data = await seedDashboardData();
    const spec = criticalByUpdateSpec(data.members);
    expect(spec.title).toBe('Critical activities by update');
    expect(spec.labels).toEqual(['BL-01', 'UP-01', 'UP-02']);
    expect(spec.series.map(({ label, color, outlined }) => ({ label, color, outlined }))).toEqual([
      { label: 'Critical', color: 'later', outlined: false },
      { label: 'Near critical', color: 'plan', outlined: true },
    ]);
  });

  it("counts each member's critical and near-critical activities that aren't completed (R17, R30)", () => {
    const activity = (status: string, isCritical: boolean, isNearCritical: boolean) => ({
      status,
      isCritical,
      isNearCritical,
    });
    const member = (code: string, statusDate: string, activities: unknown[]) =>
      ({
        schedule: { code, name: `Schedule ${code}` },
        digest: { statusDate, activities },
      }) as unknown as AnalysisMember;
    const members = [
      member('BL', '2026-09-26T08:00', [
        activity('not_started', true, false),
        activity('completed', true, false),
        activity('in_progress', false, true),
        activity('not_started', false, true),
        activity('completed', false, true),
        activity('not_started', false, false),
      ]),
      member('UP-01', '2026-10-26T08:00', [
        activity('in_progress', true, false),
        activity('not_started', true, false),
        activity('not_started', true, false),
      ]),
    ];
    expect(criticalByUpdateSpec(members).series.map((series) => series.values)).toEqual([
      [1, 3],
      [2, 0],
    ]);
    expect(criticalByUpdateTable(members)).toEqual({
      columns: ['Schedule', 'Status date', 'Critical', 'Near critical'],
      rows: [
        ['Schedule BL (BL)', '26.09.2026', '1', '2'],
        ['Schedule UP-01 (UP-01)', '26.10.2026', '3', '0'],
      ],
    });
  });
});
