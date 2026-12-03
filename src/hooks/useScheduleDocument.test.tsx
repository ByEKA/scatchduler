import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Schedule } from '@/data/types';
import { useSaveScheduleDocument, useScheduleDocument } from '@/hooks/useScheduleDocument';
import {
  createTestDataLayer,
  makeImportScheduleInput,
  makeSampleScheduleDocument,
} from '@/test/fakes';
import { createQueryWrapper } from '@/test/render';

async function makeUnmaterializedImport(options: { withMapping: boolean }) {
  const dl = createTestDataLayer();
  const metro = dl.store.read().projects.find((p) => p.code === '002')!;
  const imported = await dl.repository.importSchedule(await makeImportScheduleInput(metro.id));
  dl.store.write((db) => {
    const row = db.schedules.find((s) => s.id === imported.id)!;
    row.dataFilePath = null;
    row.dataRevision = 0;
    if (!options.withMapping) {
      row.importMapping = null;
    }
  });
  const [schedule] = await dl.repository.listSchedules(metro.id);
  return { dl, schedule: schedule! };
}

describe('useScheduleDocument', () => {
  it('returns loading when schedule is undefined and loads materialized seeded snapshots', async () => {
    const dl = createTestDataLayer();
    const wrapper = createQueryWrapper(dl);
    const loading = renderHook(() => useScheduleDocument(undefined, 'owner'), { wrapper });
    expect(loading.result.current).toEqual({ status: 'loading' });

    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const { result } = renderHook(() => useScheduleDocument(up02, 'owner'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(result.current.persisted).toBe(true);
    expect(result.current.dataRevision).toBe(1);
    expect(result.current.document.activities).toHaveLength(6);
  });

  it('creates an in-memory blank document for an unmaterialized blank schedule', async () => {
    const dl = createTestDataLayer();
    const wrapper = createQueryWrapper(dl);
    const tower = dl.store.read().projects.find((p) => p.code === '001')!;
    const [main] = await dl.repository.listSchedules(tower.id);
    expect(main!.hasScheduleData).toBe(false);

    const { result } = renderHook(() => useScheduleDocument(main, 'owner'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(result.current.persisted).toBe(false);
    expect(result.current.dataRevision).toBe(0);
    expect(result.current.document.activities).toEqual([]);
    expect(result.current.document.settings.displayMode).toBe('calculated');
  });

  it('returns legacy_import for P2-era imports without a mapping', async () => {
    const { dl, schedule } = await makeUnmaterializedImport({ withMapping: false });
    const { result } = renderHook(() => useScheduleDocument(schedule, 'owner'), {
      wrapper: createQueryWrapper(dl),
    });
    expect(result.current).toEqual({ status: 'legacy_import' });
  });

  it('returns needs_editor for share recipients on unmaterialized P3-era imports', async () => {
    const { dl, schedule } = await makeUnmaterializedImport({ withMapping: true });
    const { result } = renderHook(() => useScheduleDocument(schedule, 'share'), {
      wrapper: createQueryWrapper(dl),
    });
    expect(result.current).toEqual({ status: 'needs_editor' });
  });

  it('materializes P3-era imports in memory for viewers with zero database writes', async () => {
    const { dl, schedule } = await makeUnmaterializedImport({ withMapping: true });
    const materializeSpy = vi.spyOn(dl.repository, 'materializeScheduleDocument');
    const { result } = renderHook(() => useScheduleDocument(schedule, 'viewer'), {
      wrapper: createQueryWrapper(dl),
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(result.current.persisted).toBe(false);
    expect(result.current.dataRevision).toBe(0);
    expect(result.current.document.activities).toHaveLength(6);
    expect(materializeSpy).not.toHaveBeenCalled();
  });

  it('auto-materializes and persists P3-era imports for editors/owners', async () => {
    const { dl, schedule } = await makeUnmaterializedImport({ withMapping: true });
    const materializeSpy = vi.spyOn(dl.repository, 'materializeScheduleDocument');
    const { result } = renderHook(() => useScheduleDocument(schedule, 'editor'), {
      wrapper: createQueryWrapper(dl),
    });
    expect(result.current.status).toBe('materializing');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(result.current.persisted).toBe(true);
    expect(result.current.dataRevision).toBe(1);
    expect(result.current.document.activities).toHaveLength(6);
    expect(materializeSpy).toHaveBeenCalledOnce();
    const stored = await dl.repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(1);
    expect(stored.document?.activities).toHaveLength(6);
  });

  it('opens the stored snapshot and revision when another editor materialized and saved first (PR4-1)', async () => {
    const { dl, schedule } = await makeUnmaterializedImport({ withMapping: true });
    // Another editor materializes and saves while this tab still holds the old list row.
    const theirs = makeSampleScheduleDocument({
      settings: { ...makeSampleScheduleDocument().settings, statusDate: '2026-10-20T08:00' },
    });
    await dl.repository.materializeScheduleDocument({
      scheduleId: schedule.id,
      document: makeSampleScheduleDocument(),
    });
    await dl.repository.acquireScheduleLock(schedule.id);
    await dl.repository.saveScheduleDocument({
      scheduleId: schedule.id,
      expectedRevision: 1,
      document: theirs,
    });
    await dl.repository.releaseScheduleLock(schedule.id);
    expect(schedule.hasScheduleData).toBe(false);

    const materializeSpy = vi.spyOn(dl.repository, 'materializeScheduleDocument');
    const wrapper = createQueryWrapper(dl);
    const { result } = renderHook(() => useScheduleDocument(schedule, 'editor'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(result.current.document.activities).toHaveLength(2);
    expect(result.current.document).toEqual(theirs);
    expect(result.current.dataRevision).toBe(2);
    expect(result.current.persisted).toBe(true);
    await expect(materializeSpy.mock.results[0]!.value).resolves.toEqual({ dataRevision: 2 });

    // The (id, 2) cache entry holds the stored snapshot, so the refreshed row opens it too.
    const [fresh] = await dl.repository.listSchedules(schedule.projectId);
    expect(fresh).toMatchObject({ hasScheduleData: true, dataRevision: 2 });
    const reopened = renderHook(() => useScheduleDocument(fresh, 'editor'), { wrapper });
    expect(reopened.result.current).toEqual({
      status: 'ready',
      document: theirs,
      dataRevision: 2,
      persisted: true,
      statusDateChanged: null,
    });
  });

  it('keeps the open document in Edit mode when the list shows a newer revision, and loads it after (PR3-9)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const getSpy = vi.spyOn(dl.repository, 'getScheduleDocument');
    const wrapper = createQueryWrapper(dl);
    const { result, rerender } = renderHook(
      ({ row, editing }: { row: Schedule; editing: boolean }) =>
        useScheduleDocument(row, 'owner', { editing }),
      { wrapper, initialProps: { row: up02, editing: false } },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const opened = result.current;
    rerender({ row: up02, editing: true });

    // Another editor saved revision 2 after this tab's lock expired.
    dl.store.write((db) => {
      db.schedules.find((s) => s.id === up02.id)!.dataRevision = 2;
    });
    const newer = { ...up02, dataRevision: 2 };
    rerender({ row: newer, editing: true });
    expect(result.current).toEqual(opened);
    expect(getSpy).toHaveBeenCalledTimes(1);

    // Leaving Edit mode loads the newer revision, as in View mode.
    rerender({ row: newer, editing: false });
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', dataRevision: 2 }));
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the blank document it opened in Edit mode when the schedule is first saved elsewhere, and loads that save after (PR3-9)', async () => {
    const dl = createTestDataLayer();
    const tower = dl.store.read().projects.find((p) => p.code === '001')!;
    const [main] = await dl.repository.listSchedules(tower.id);
    expect(main).toMatchObject({ source: 'blank', hasScheduleData: false, dataRevision: 0 });
    const wrapper = createQueryWrapper(dl);
    const { result, rerender } = renderHook(
      ({ row, editing }: { row: Schedule; editing: boolean }) =>
        useScheduleDocument(row, 'owner', { editing }),
      { wrapper, initialProps: { row: main!, editing: false } },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const opened = result.current;
    rerender({ row: main!, editing: true });

    // Another tab saves the first revision, with a new status date, while this tab edits.
    const theirs = makeSampleScheduleDocument({
      settings: { ...makeSampleScheduleDocument().settings, statusDate: '2026-10-20T08:00' },
    });
    await dl.repository.acquireScheduleLock(main!.id);
    await dl.repository.saveScheduleDocument({
      scheduleId: main!.id,
      expectedRevision: 0,
      document: theirs,
    });
    await dl.repository.releaseScheduleLock(main!.id);
    const [saved] = await dl.repository.listSchedules(tower.id);
    expect(saved).toMatchObject({ hasScheduleData: true, dataRevision: 1 });
    expect(saved!.statusDate).not.toBe(main!.statusDate);

    rerender({ row: saved!, editing: true });
    expect(result.current).toEqual(opened);

    // Leaving Edit mode loads the saved revision.
    rerender({ row: saved!, editing: false });
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', dataRevision: 1 }));
    if (result.current.status !== 'ready') return;
    expect(result.current.document).toEqual(theirs);
  });

  it('saves schedule documents through useSaveScheduleDocument and updates revision', async () => {
    const dl = createTestDataLayer();
    const wrapper = createQueryWrapper(dl);
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const loaded = await dl.repository.getScheduleDocument(up02.id);
    await dl.repository.acquireScheduleLock(up02.id);

    const { result } = renderHook(() => useSaveScheduleDocument(), { wrapper });
    const saved = await result.current.mutateAsync({
      scheduleId: up02.id,
      expectedRevision: loaded.dataRevision,
      document: loaded.document!,
    });
    expect(saved.dataRevision).toBe(2);
  });

  it('derives a missing duration % when a stored document loads, without changing the store (R4)', async () => {
    const dl = createTestDataLayer();
    const wrapper = createQueryWrapper(dl);
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const stored = (await dl.repository.getScheduleDocument(up02.id)).document!;
    const inProgress = stored.activities.find((a) => a.status === 'in_progress')!;
    await dl.repository.acquireScheduleLock(up02.id);
    await dl.repository.saveScheduleDocument({
      scheduleId: up02.id,
      expectedRevision: 1,
      document: {
        ...stored,
        activities: stored.activities.map((a) =>
          a.id === inProgress.id ? { ...a, percent: { ...a.percent, duration: null } } : a,
        ),
      },
    });
    await dl.repository.releaseScheduleLock(up02.id);
    const schedule = (await dl.repository.listSchedules(harbor.id)).find(
      (s) => s.code === 'UP-02',
    )!;
    const { result } = renderHook(() => useScheduleDocument(schedule, 'owner'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    expect(
      result.current.document.activities.find((a) => a.id === inProgress.id)!.percent.duration,
    ).toBe(66.7);
    // A load-time normalization only: the store keeps the null duration % and its revision.
    const after = await dl.repository.getScheduleDocument(up02.id);
    expect(after.dataRevision).toBe(2);
    expect(result.current.dataRevision).toBe(2);
    expect(
      after.document!.activities.find((a) => a.id === inProgress.id)!.percent.duration,
    ).toBeNull();
  });

  it('keeps the normalized document across renders, so the editor gets a stable reference (R4)', async () => {
    const dl = createTestDataLayer();
    const wrapper = createQueryWrapper(dl);
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const stored = (await dl.repository.getScheduleDocument(up02.id)).document!;
    await dl.repository.acquireScheduleLock(up02.id);
    await dl.repository.saveScheduleDocument({
      scheduleId: up02.id,
      expectedRevision: 1,
      document: {
        ...stored,
        activities: stored.activities.map((a) => ({
          ...a,
          percent: { ...a.percent, duration: null },
        })),
      },
    });
    await dl.repository.releaseScheduleLock(up02.id);
    const schedule = (await dl.repository.listSchedules(harbor.id)).find(
      (s) => s.code === 'UP-02',
    )!;
    const { result, rerender } = renderHook(() => useScheduleDocument(schedule, 'owner'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') return;
    const first = result.current.document;
    expect(first.activities.every((a) => a.percent.duration !== null)).toBe(true);
    rerender();
    expect(result.current.status === 'ready' && result.current.document).toBe(first);
  });
});
