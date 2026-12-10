import { describe, expect, it } from 'vitest';
import { outOfOrderMembers, selectAnalysisSeries } from '@/data/analysis-series';
import type { Schedule } from '@/data/types';

function row(code: string, overrides: Partial<Schedule> = {}): Schedule {
  return {
    id: code,
    projectId: 'p1',
    folderId: null,
    copiedFromId: null,
    name: code,
    code,
    notes: null,
    statusDate: null,
    source: 'blank',
    sourceFileName: null,
    sourceFormat: null,
    isCurrent: false,
    baseline: 'none',
    updateNumber: null,
    archivedAt: null,
    activityCount: 1,
    hasImportReport: false,
    hasImportMapping: false,
    lock: null,
    dataRevision: 1,
    hasScheduleData: true,
    calculationMode: 'calculated',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const ARCHIVED = '2026-02-01T00:00:00.000Z';

describe('selectAnalysisSeries (R1, R3)', () => {
  it('takes the primary baseline, then the numbered updates in update-number order', () => {
    const plan = selectAnalysisSeries([
      row('UP-02', { updateNumber: 2 }),
      row('BL-02', { baseline: 'baseline' }),
      row('BL-01', { baseline: 'primary' }),
      row('UP-01', { updateNumber: 1 }),
      row('WIP'),
      row('UP-00', { updateNumber: 0, archivedAt: ARCHIVED }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['BL-01', 'UP-01', 'UP-02']);
    expect(plan.capped).toBe(false);
  });

  it('lists a numbered primary baseline once, as the reference', () => {
    const plan = selectAnalysisSeries([
      row('UP-01', { updateNumber: 1 }),
      row('BL-01', { baseline: 'primary', updateNumber: 0 }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['BL-01', 'UP-01']);
  });

  it('takes the first numbered update as the reference without a usable primary baseline', () => {
    const plan = selectAnalysisSeries([
      row('BL-01', { baseline: 'primary', archivedAt: ARCHIVED }),
      row('UP-02', { updateNumber: 2 }),
      row('UP-01', { updateNumber: 1 }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['UP-01', 'UP-02']);
  });

  it('caps the series at the reference and the latest 59 updates', () => {
    const updates = Array.from({ length: 70 }, (_, i) =>
      row(`UP-${String(i + 1).padStart(2, '0')}`, { updateNumber: i + 1 }),
    );
    const plan = selectAnalysisSeries([row('BL-01', { baseline: 'primary' }), ...updates]);
    expect(plan.candidates).toHaveLength(60);
    expect(plan.candidates[0]!.code).toBe('BL-01');
    expect(plan.candidates[1]!.code).toBe('UP-12');
    expect(plan.candidates[59]!.code).toBe('UP-70');
    expect(plan.capped).toBe(true);
  });

  it('does not cap a series of exactly 60', () => {
    const updates = Array.from({ length: 59 }, (_, i) =>
      row(`UP-${String(i + 1).padStart(2, '0')}`, { updateNumber: i + 1 }),
    );
    const plan = selectAnalysisSeries([row('BL-01', { baseline: 'primary' }), ...updates]);
    expect(plan.candidates).toHaveLength(60);
    expect(plan.capped).toBe(false);
  });

  it('keeps a numbered schedule that is also a non-primary baseline, as an update (D20)', () => {
    const plan = selectAnalysisSeries([
      row('BL-01', { baseline: 'primary' }),
      row('UP-02', { updateNumber: 2 }),
      row('UP-01', { updateNumber: 1, baseline: 'baseline' }),
      row('BL-02', { baseline: 'baseline' }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['BL-01', 'UP-01', 'UP-02']);
  });
});

describe('outOfOrderMembers (R4)', () => {
  it('names members whose status date is earlier than the previous one', () => {
    expect(
      outOfOrderMembers([
        { name: 'Baseline', statusDate: '2026-01-05T08:00' },
        { name: 'Update 1', statusDate: '2026-02-02T08:00' },
        { name: 'Update 2', statusDate: null },
        { name: 'Update 3', statusDate: '2026-01-26T08:00' },
      ]),
    ).toEqual([{ name: 'Update 3', previousName: 'Update 1' }]);
  });

  it('compares each member with the nearest earlier one and ignores equal dates', () => {
    expect(
      outOfOrderMembers([
        { name: 'A', statusDate: '2026-01-05T08:00' },
        { name: 'B', statusDate: '2026-02-02T08:00' },
        { name: 'C', statusDate: '2026-01-20T08:00' },
        { name: 'D', statusDate: '2026-01-25T08:00' },
        { name: 'E', statusDate: '2026-01-25T08:00' },
      ]),
    ).toEqual([{ name: 'C', previousName: 'B' }]);
  });
});
