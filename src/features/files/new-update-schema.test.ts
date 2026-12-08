import { describe, expect, it } from 'vitest';
import type { Schedule } from '@/data/types';
import { makeNewUpdateSchema, suggestNewUpdate } from '@/features/files/new-update-schema';

/** A `Schedule` of project `p1` with defaults; `overrides` replace any field. */
function sched(overrides: Partial<Schedule> & { id: string }): Schedule {
  return {
    projectId: 'p1',
    folderId: null,
    copiedFromId: null,
    name: 'Schedule',
    code: null,
    notes: null,
    statusDate: null,
    source: 'blank',
    sourceFileName: null,
    sourceFormat: null,
    isCurrent: false,
    baseline: 'none',
    updateNumber: null,
    archivedAt: null,
    activityCount: 0,
    hasImportReport: false,
    hasImportMapping: false,
    lock: null,
    dataRevision: 1,
    hasScheduleData: true,
    calculationMode: 'calculated',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

describe('new update defaults and checks (R20)', () => {
  it('suggests the next number, name and a free code', () => {
    const schedules = [
      sched({ id: 's1', code: 'UP-01', updateNumber: 1 }),
      sched({ id: 's2', code: 'UP-02', updateNumber: 2 }),
      sched({ id: 's3', code: 'UP-03', updateNumber: null }),
    ];
    expect(suggestNewUpdate(schedules, schedules[1]!)).toEqual({
      name: 'Update 3',
      code: 'UP-04',
      updateNumber: 3,
    });
    expect(
      suggestNewUpdate(
        [sched({ id: 'b', code: 'BL-01', updateNumber: null })],
        sched({ id: 'b', code: 'BL-01', updateNumber: null }),
      ),
    ).toEqual({ name: 'Update 1', code: 'UP-01', updateNumber: 1 });
  });
  it('needs a status date after the source’s', () => {
    const schema = makeNewUpdateSchema([], '2026-01-05');
    const values = {
      name: 'Update 1',
      code: 'UP-01',
      statusDate: '2026-01-05',
      updateNumber: '1',
      makeCurrent: true,
      progressAsPlanned: false,
    };
    expect(schema.safeParse(values).error?.issues[0]?.message).toBe(
      'Choose a date after 05.01.2026.',
    );
    expect(schema.safeParse({ ...values, statusDate: '' }).error?.issues[0]?.message).toBe(
      'Enter the status date.',
    );
    expect(schema.safeParse({ ...values, statusDate: '2026-01-06' }).success).toBe(true);
  });
});
