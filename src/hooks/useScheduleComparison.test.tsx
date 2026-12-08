import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ScheduleDocument } from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import { solve } from '@/engine';
import * as engineClient from '@/engine/client';
import { useScheduleComparison } from '@/hooks/useScheduleComparison';
import { useScheduleDocument } from '@/hooks/useScheduleDocument';
import { createTestDataLayer } from '@/test/fakes';
import { createQueryWrapper } from '@/test/render';

/** Seed 003's UP-02 and BL-01 rows, and UP-02's document calculated with its status date. */
async function loadUpdate2(dl: ReturnType<typeof createTestDataLayer>): Promise<{
  up02: Schedule;
  bl01: Schedule;
  document: ScheduleDocument;
}> {
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  const schedules = await dl.repository.listSchedules(harbor.id);
  const up02 = schedules.find((s) => s.code === 'UP-02')!;
  const bl01 = schedules.find((s) => s.code === 'BL-01')!;
  const stored = (await dl.repository.getScheduleDocument(up02.id)).document!;
  const uncalculated: ScheduleDocument = {
    ...stored,
    settings: { ...stored.settings, statusDate: `${up02.statusDate}T08:00` },
  };
  const solved = solve(uncalculated, { calculatedAt: '2026-12-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { up02, bl01, document: { ...uncalculated, computed: solved.summary } };
}

describe('useScheduleComparison (R14–R18)', () => {
  it('compares UP-02 with the seeded baseline, calculating the baseline in memory', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const schedules = await dl.repository.listSchedules(harbor.id);
    const up02 = schedules.find((s) => s.code === 'UP-02')!;
    const bl01 = schedules.find((s) => s.code === 'BL-01')!;

    const stored = (await dl.repository.getScheduleDocument(up02.id)).document!;
    const uncalculated: ScheduleDocument = {
      ...stored,
      settings: { ...stored.settings, statusDate: `${up02.statusDate}T08:00` },
    };
    const solved = solve(uncalculated, { calculatedAt: '2026-12-01T00:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    const document: ScheduleDocument = { ...uncalculated, computed: solved.summary };

    const { result } = renderHook(
      () => useScheduleComparison({ schedule: up02, document, other: bl01, role: 'owner' }),
      { wrapper: createQueryWrapper(dl) },
    );

    await waitFor(() => expect(result.current.status).toBe('ready'));
    const comparison = result.current.comparison!;
    expect(Object.keys(comparison.activities)).toHaveLength(6);
    expect(comparison.added).toBe(0);
    const a1050 = document.activities.find((a) => a.code === 'A1050')!;
    expect(comparison.activities[a1050.id]!.finishVariance).toBeLessThan(0);
  });

  it('compares under StrictMode when the compared document is already loaded', async () => {
    const dl = createTestDataLayer();
    const { up02, bl01, document } = await loadUpdate2(dl);
    const wrapper = createQueryWrapper(dl);
    // The editor opened the baseline earlier, so its document is in the cache on the first render.
    const loaded = renderHook(() => useScheduleDocument(bl01, 'viewer'), { wrapper });
    await waitFor(() => expect(loaded.result.current.status).toBe('ready'));

    // StrictMode's simulated unmount disposes the hook's engine client while the first fetch runs.
    const { result } = renderHook(
      () => useScheduleComparison({ schedule: up02, document, other: bl01, role: 'owner' }),
      { wrapper, reactStrictMode: true },
    );

    await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 5000 });
    expect(Object.keys(result.current.comparison!.activities)).toHaveLength(6);
  });

  it('calculates a never-calculated compared schedule once per revision', async () => {
    const client = engineClient.createEngineClient({ createWorker: () => null });
    const solveSpy = vi.spyOn(client, 'solve');
    const compareSpy = vi.spyOn(client, 'compare');
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(client);
    const dl = createTestDataLayer();
    const { up02, bl01, document } = await loadUpdate2(dl);
    const recalculated: ScheduleDocument = {
      ...document,
      computed: { ...document.computed!, calculatedAt: '2026-12-02T00:00:00.000Z' },
    };

    const { result, rerender } = renderHook(
      ({ doc }) =>
        useScheduleComparison({ schedule: up02, document: doc, other: bl01, role: 'owner' }),
      { wrapper: createQueryWrapper(dl), initialProps: { doc: document } },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 5000 });
    expect(compareSpy).toHaveBeenCalledTimes(1);

    // A new calculation of the open schedule compares again with the baseline solved before.
    rerender({ doc: recalculated });
    await waitFor(() => expect(compareSpy).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(solveSpy).toHaveBeenCalledTimes(1);
  });

  it('compares another version of the open document with the same compared schedule (R27)', async () => {
    const dl = createTestDataLayer();
    const { up02, bl01, document } = await loadUpdate2(dl);
    const { result } = renderHook(
      () => useScheduleComparison({ schedule: up02, document, other: bl01, role: 'owner' }),
      { wrapper: createQueryWrapper(dl) },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 5000 });
    const shown = result.current.comparison!;

    await expect(result.current.compareDocument!(document)).resolves.toEqual(shown);
    // A later status date pushes the remaining work out, so the project slips further.
    const moved = { ...document.settings, statusDate: '2027-03-01T08:00' };
    const solved = solve(
      { ...document, settings: moved },
      { calculatedAt: '2026-12-02T00:00:00Z' },
    );
    if (!solved.ok) throw new Error(solved.error.message);
    const later = await result.current.compareDocument!({
      ...document,
      settings: moved,
      computed: solved.summary,
    });
    expect(later.finishVariance!).toBeLessThan(shown.finishVariance!);
  });

  it('offers compareDocument while the comparison on screen is still computing', async () => {
    const client = engineClient.createEngineClient({ createWorker: () => null });
    // The comparison for the screen never settles in this test.
    vi.spyOn(client, 'compare').mockImplementationOnce(() => new Promise(() => undefined));
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(client);
    const dl = createTestDataLayer();
    const { up02, bl01, document } = await loadUpdate2(dl);
    const { result } = renderHook(
      () => useScheduleComparison({ schedule: up02, document, other: bl01, role: 'owner' }),
      { wrapper: createQueryWrapper(dl) },
    );

    await waitFor(() => expect(result.current.compareDocument).toBeDefined(), { timeout: 5000 });
    expect(result.current.status).toBe('loading');
    expect(result.current.comparison).toBeNull();
    const comparison = await result.current.compareDocument!(document);
    expect(Object.keys(comparison.activities)).toHaveLength(6);
    expect(client.compare).toHaveBeenCalledTimes(2);
  });

  it('is off without another schedule', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const document = (await dl.repository.getScheduleDocument(up02.id)).document!;

    const { result } = renderHook(
      () => useScheduleComparison({ schedule: up02, document, other: undefined, role: 'owner' }),
      { wrapper: createQueryWrapper(dl) },
    );

    expect(result.current).toEqual({ status: 'off', comparison: null });
  });
});
