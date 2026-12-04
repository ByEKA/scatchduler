import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Schedule } from '@/data/types';
import { useCompareChoice } from '@/hooks/useCompareChoice';
import { createTestDataLayer, type TestDataLayer } from '@/test/fakes';

async function harborSchedules(dl: TestDataLayer = createTestDataLayer()): Promise<{
  schedules: Schedule[];
  byCode(code: string): Schedule;
}> {
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  const schedules = await dl.repository.listSchedules(harbor.id);
  return { schedules, byCode: (code) => schedules.find((s) => s.code === code)! };
}

describe('useCompareChoice (R14)', () => {
  it('defaults to the primary baseline for UP-02', async () => {
    const { schedules, byCode } = await harborSchedules();
    const { result } = renderHook(() => useCompareChoice(byCode('UP-02'), schedules));
    expect(result.current[0]).toBe(byCode('BL-01').id);
  });

  it('stores None as "none", and a fresh hook reads null', async () => {
    const { schedules, byCode } = await harborSchedules();
    const up02 = byCode('UP-02');
    const first = renderHook(() => useCompareChoice(up02, schedules));
    act(() => {
      first.result.current[1](null);
    });
    expect(first.result.current[0]).toBeNull();
    expect(localStorage.getItem(`ui.compareWith.${up02.id}`)).toBe('none');
    first.unmount();

    const fresh = renderHook(() => useCompareChoice(up02, schedules));
    expect(fresh.result.current[0]).toBeNull();
  });

  it('defaults to null for the primary baseline itself', async () => {
    const { schedules, byCode } = await harborSchedules();
    const { result } = renderHook(() => useCompareChoice(byCode('BL-01'), schedules));
    expect(result.current[0]).toBeNull();
  });

  it('falls back to the default when the stored schedule is archived', async () => {
    const dl = createTestDataLayer();
    const before = await harborSchedules(dl);
    const up01Id = before.byCode('UP-01').id;
    dl.store.write((db) => {
      db.schedules.find((s) => s.id === up01Id)!.archivedAt = new Date().toISOString();
    });
    const { schedules, byCode } = await harborSchedules(dl);
    const up02 = byCode('UP-02');
    localStorage.setItem(`ui.compareWith.${up02.id}`, up01Id);

    const { result } = renderHook(() => useCompareChoice(up02, schedules));
    expect(result.current[0]).toBe(byCode('BL-01').id);
  });
});
