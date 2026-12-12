import { describe, expect, it, vi } from 'vitest';
import type { ScheduleDocument, VersionDigest } from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import { solve as engineSolve } from '@/engine';
import { makeActivity, makeDocument } from '@/engine/testing';
import {
  assembleSeries,
  createLimiter,
  memberStamp,
  prepareAnalysisMember,
} from '@/hooks/analysis-members';
import { createTestDataLayer } from '@/test/fakes';

const harborSchedules = async (): Promise<Schedule[]> => {
  const dl = createTestDataLayer();
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  return dl.repository.listSchedules(harbor.id);
};
const solve = async (document: ScheduleDocument) =>
  engineSolve(document, { calculatedAt: '2026-01-01T00:00:00.000Z' });
const document = (overrides: Partial<ScheduleDocument> = {}) =>
  makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })], ...overrides });

describe('prepareAnalysisMember (R2, D15)', () => {
  it('calculates a never-calculated member in memory without a notice', async () => {
    const schedule = {
      ...(await harborSchedules())[0]!,
      name: 'Update 2',
      statusDate: '2026-01-05',
    };
    const spy = vi.fn(solve);
    const prepared = await prepareAnalysisMember({
      schedule,
      load: async () => document(),
      solve: spy,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(prepared).toMatchObject({ ok: true, notices: [] });
    expect(prepared.ok && prepared.document.computed).not.toBeNull();
  });

  it('never analyses dates calculated with another status date or saved before calculating', async () => {
    const schedule = {
      ...(await harborSchedules())[0]!,
      name: 'Update 2',
      statusDate: '2026-01-05',
    };
    const solved = await solve(document());
    if (!solved.ok) throw new Error(solved.error.message);
    for (const computed of [
      { ...solved.summary, statusDate: '2026-01-02T08:00' },
      { ...solved.summary, savedStale: true as const },
    ]) {
      const spy = vi.fn(solve);
      const prepared = await prepareAnalysisMember({
        schedule,
        load: async () => document({ computed }),
        solve: spy,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(prepared).toMatchObject({
        ok: true,
        notices: [{ kind: 'calculated_in_memory', name: 'Update 2' }],
      });
    }
  });

  it('reads a stored calculation made before summaries had a status date as stored (D15)', async () => {
    const schedule = { ...(await harborSchedules())[0]!, statusDate: '2026-01-05' };
    const solved = await solve(document());
    if (!solved.ok) throw new Error(solved.error.message);
    const computed = { ...solved.summary };
    delete computed.statusDate;
    const spy = vi.fn(solve);
    const prepared = await prepareAnalysisMember({
      schedule,
      load: async () =>
        document({
          computed,
          settings: { ...makeDocument().settings, statusDate: '2026-01-05T08:00' },
        }),
      solve: spy,
    });
    expect(spy).not.toHaveBeenCalled();
    expect(prepared.ok && prepared.notices.map((notice) => notice.kind)).not.toContain(
      'calculated_in_memory',
    );
  });

  it('reads a member shown as imported as stored', async () => {
    const schedule = { ...(await harborSchedules())[0]!, statusDate: '2026-01-05' };
    const spy = vi.fn(solve);
    const imported = document({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
    });
    await prepareAnalysisMember({ schedule, load: async () => imported, solve: spy });
    expect(spy).not.toHaveBeenCalled();
  });

  it('says why a member is left out', async () => {
    const schedule = (await harborSchedules())[0]!;
    await expect(
      prepareAnalysisMember({ schedule, load: () => Promise.reject(new Error('gone')), solve }),
    ).resolves.toEqual({ ok: false, reason: { kind: 'unreadable' } });
    await expect(
      prepareAnalysisMember({ schedule, load: async () => makeDocument(), solve }),
    ).resolves.toEqual({ ok: false, reason: { kind: 'no_activities' } });
    await expect(
      prepareAnalysisMember({
        schedule,
        load: async () => document(),
        solve: async () => ({
          ok: false,
          error: {
            code: 'SCHEDULE_CYCLE',
            cycleIds: [],
            cycleCodes: [],
            message: 'The schedule has a cycle.',
          },
        }),
      }),
    ).resolves.toEqual({
      ok: false,
      reason: { kind: 'not_calculated', message: 'The schedule has a cycle.' },
    });
  });

  it('notes a moved status date and a missing one', async () => {
    const schedule = {
      ...(await harborSchedules())[0]!,
      name: 'Update 2',
      statusDate: '2026-01-12',
    };
    const moved = await prepareAnalysisMember({ schedule, load: async () => document(), solve });
    expect(moved.ok && moved.notices).toEqual([
      {
        kind: 'status_date_moved',
        name: 'Update 2',
        from: '2026-01-05T08:00',
        to: '2026-01-12T08:00',
      },
    ]);
    const undated = await prepareAnalysisMember({
      schedule: { ...schedule, statusDate: null },
      load: async () => document({ settings: { ...makeDocument().settings, statusDate: null } }),
      solve,
    });
    expect(undated.ok && undated.notices).toEqual([{ kind: 'no_status_date', name: 'Update 2' }]);
  });

  it("notes a missing status date from the analysed document, not the row's", async () => {
    const schedule = {
      ...(await harborSchedules())[0]!,
      name: 'Update 2',
      statusDate: '2026-01-05',
    };
    const undatedDocument = await prepareAnalysisMember({
      schedule,
      load: async () => document({ settings: { ...makeDocument().settings, statusDate: null } }),
      solve,
    });
    expect(undatedDocument.ok && undatedDocument.notices).toEqual([
      { kind: 'status_date_moved', name: 'Update 2', from: null, to: '2026-01-05T08:00' },
      { kind: 'no_status_date', name: 'Update 2' },
    ]);
    const undatedRow = await prepareAnalysisMember({
      schedule: { ...schedule, statusDate: null },
      load: async () => document(),
      solve,
    });
    expect(undatedRow.ok && undatedRow.notices).toEqual([
      { kind: 'status_date_moved', name: 'Update 2', from: '2026-01-05T08:00', to: null },
    ]);
  });
});

describe('assembleSeries (R1–R4)', () => {
  it("uses the first usable member as the reference when the primary baseline can't be used", async () => {
    const schedules = await harborSchedules();
    const byCode = (code: string) => schedules.find((s) => s.code === code)!;
    const digest = (statusDate: string) => ({ statusDate }) as unknown as VersionDigest;
    const result = assembleSeries([
      { schedule: byCode('BL-01'), result: { ok: false, reason: { kind: 'unreadable' } } },
      {
        schedule: byCode('UP-01'),
        result: { ok: true, digest: digest('2026-02-02T08:00'), notices: [] },
      },
      {
        schedule: byCode('UP-02'),
        result: { ok: true, digest: digest('2026-01-26T08:00'), notices: [] },
      },
    ]);
    expect(result.members.map((m) => [m.schedule.code, m.isReference])).toEqual([
      ['UP-01', true],
      ['UP-02', false],
    ]);
    expect(result.leftOut.map((l) => l.schedule.code)).toEqual(['BL-01']);
    expect(result.notices).toEqual([
      { kind: 'out_of_order', name: 'Update 2', previousName: 'Update 1' },
    ]);
  });

  it("names a member's notices as its row is named now", async () => {
    const schedules = await harborSchedules();
    const renamed = { ...schedules.find((s) => s.code === 'UP-01')!, name: 'Update 1 rev' };
    // Prepared, and cached by its stamp, before the schedule was renamed.
    const result = assembleSeries([
      {
        schedule: renamed,
        result: {
          ok: true,
          digest: { statusDate: null } as unknown as VersionDigest,
          notices: [
            { kind: 'calculated_in_memory', name: 'Update 1' },
            { kind: 'status_date_moved', name: 'Update 1', from: null, to: '2026-01-12T08:00' },
            { kind: 'no_status_date', name: 'Update 1' },
          ],
        },
      },
    ]);
    expect(result.notices).toEqual([
      { kind: 'calculated_in_memory', name: 'Update 1 rev' },
      { kind: 'status_date_moved', name: 'Update 1 rev', from: null, to: '2026-01-12T08:00' },
      { kind: 'no_status_date', name: 'Update 1 rev' },
    ]);
  });
});

describe('memberStamp (R25)', () => {
  it("changes with the row's status date as well as the revision", async () => {
    const schedule = { ...(await harborSchedules())[0]!, dataRevision: 3 };
    expect(memberStamp({ ...schedule, statusDate: '2026-01-05' })).toBe(
      `${schedule.id}@3@2026-01-05`,
    );
    expect(memberStamp({ ...schedule, statusDate: null })).toBe(`${schedule.id}@3@`);
  });
});

describe('createLimiter', () => {
  it('runs at most two tasks at a time', async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const task = () =>
      limit(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
      });
    await Promise.all([task(), task(), task(), task(), task()]);
    expect(peak).toBe(2);
  });
});
