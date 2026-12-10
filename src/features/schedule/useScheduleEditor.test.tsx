import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataLayerProvider } from '@/data/DataLayerProvider';
import { RepositoryError } from '@/data/errors';
import type { SolveResult } from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import * as engineClient from '@/engine/client';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';
import { useScheduleEditor } from '@/features/schedule/useScheduleEditor';
import { LOCK_HEARTBEAT_MS } from '@/hooks/useScheduleLock';
import { createTestDataLayer, type TestDataLayer } from '@/test/fakes';

function makeWrapper(dataLayer: TestDataLayer) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <DataLayerProvider value={dataLayer}>{children}</DataLayerProvider>
      </QueryClientProvider>
    );
  };
}

async function upTwo(dataLayer: TestDataLayer) {
  const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
  return (await dataLayer.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
}

/** a1 → a2 (FS), 5 d each, from Monday 2026-01-05 08:00 on the 8 h Standard calendar. */
function chainDocument(autoCalculate: boolean) {
  return makeDocument({
    settings: { ...makeDocument().settings, autoCalculate },
    wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
    activities: [
      makeActivity({
        id: 'a1',
        code: 'A1010',
        wbsId: 'w1',
        originalDuration: 2400,
        remainingDuration: 2400,
      }),
      makeActivity({
        id: 'a2',
        code: 'A1020',
        wbsId: 'w1',
        originalDuration: 2400,
        remainingDuration: 2400,
      }),
    ],
    relationships: [
      makeRelationship({ id: 'r1', predecessorId: 'a1', successorId: 'a2', type: 'FS' }),
    ],
  });
}

/**
 * Stores `chainDocument` calculated, then with a1 lengthened to 15 d and saved without
 * calculating, so the stored summary carries the saved-before-calculating marker (R35).
 */
async function storeSavedStaleDocument(dataLayer: TestDataLayer, schedule: Schedule) {
  const { result, unmount } = renderHook(
    () =>
      useScheduleEditor({
        schedule,
        initialDocument: chainDocument(false),
        initialRevision: schedule.dataRevision,
      }),
    { wrapper: makeWrapper(dataLayer) },
  );
  await act(async () => {
    expect(await result.current.enterEdit()).toBe(true);
  });
  await act(async () => {
    expect((await result.current.calculate()).ok).toBe(true);
  });
  act(() => {
    result.current.dispatch({
      type: 'updateActivity',
      activityId: 'a1',
      changes: { originalDuration: 7200, remainingDuration: 7200 },
    });
  });
  await act(async () => {
    expect(await result.current.save()).toBe(true);
  });
  await act(async () => {
    await result.current.discard();
  });
  unmount();
  const stored = await dataLayer.repository.getScheduleDocument(schedule.id);
  expect(stored.document!.computed?.savedStale).toBe(true);
  return { document: stored.document!, dataRevision: stored.dataRevision };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useScheduleEditor', () => {
  it('handles dispatch, dirty/stale flags, undo/redo, and calculate without pushing undo', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = (await dataLayer.repository.listSchedules(harbor.id)).find(
      (s) => s.code === 'UP-02',
    )!;
    const initialDocument = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({
          id: 'a1',
          code: 'A1010',
          wbsId: 'w1',
          originalDuration: 2400,
          remainingDuration: 2400,
        }),
        makeActivity({
          id: 'a2',
          code: 'A1020',
          wbsId: 'w1',
          originalDuration: 2400,
          remainingDuration: 2400,
        }),
      ],
      relationships: [
        makeRelationship({ id: 'r1', predecessorId: 'a1', successorId: 'a2', type: 'FS' }),
      ],
    });

    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument,
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );

    await waitFor(() => expect(result.current.rollups.w1?.activityCount).toBe(2));
    expect(result.current.dirty).toBe(false);
    expect(result.current.stale).toBe(false);

    // Enter edit mode & dispatch a duration change
    await act(async () => {
      const ok = await result.current.enterEdit();
      expect(ok).toBe(true);
    });
    expect(result.current.mode).toBe('edit');

    act(() => {
      const res = result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
      expect(res.ok).toBe(true);
    });
    expect(result.current.dirty).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    // Calculate clears stale and switches displayMode without pushing undo entry
    await act(async () => {
      const res = await result.current.calculate();
      expect(res.ok).toBe(true);
    });
    expect(result.current.stale).toBe(false);
    expect(result.current.summary).not.toBeNull();
    expect(result.current.document.settings.displayMode).toBe('calculated');
    expect(result.current.lastAnnouncement).toMatch(/^Calculated in \d+ ms$/);

    // Undo reverts the single edit (calculate was not pushed onto undo stack)
    act(() => {
      result.current.undo();
    });
    expect(result.current.document.activities[0]?.originalDuration).toBe(2400);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);

    // Redo re-applies the edit
    act(() => {
      result.current.redo();
    });
    expect(result.current.document.activities[0]?.originalDuration).toBe(4800);
  });

  it('auto-calculates when settings.autoCalculate is true and preserves summary on cycle error', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = (await dataLayer.repository.listSchedules(harbor.id)).find(
      (s) => s.code === 'UP-02',
    )!;
    const initialDocument = makeDocument({
      settings: {
        ...makeDocument().settings,
        autoCalculate: true,
      },
      activities: [
        makeActivity({ id: 'a1', code: 'A1010' }),
        makeActivity({ id: 'a2', code: 'A1020' }),
      ],
      relationships: [
        makeRelationship({ id: 'r1', predecessorId: 'a1', successorId: 'a2', type: 'FS' }),
      ],
    });

    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument,
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );

    await act(async () => {
      await result.current.calculate();
    });
    const prevSummary = result.current.summary;
    expect(prevSummary).not.toBeNull();

    // Editing duration triggers auto-calculate
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
    });
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.summary).not.toBe(prevSummary);
    const updatedSummary = result.current.summary;

    // Closing a cycle sets cycleError without overwriting previous summary
    act(() => {
      result.current.dispatch({
        type: 'addRelationship',
        predecessorId: 'a2',
        successorId: 'a1',
        relType: 'FS',
        lagMinutes: 0,
        lagElapsed: false,
      });
    });
    await waitFor(() => expect(result.current.cycleError?.code).toBe('SCHEDULE_CYCLE'));
    expect(result.current.summary).toBe(updatedSummary);
  });

  it('keeps unsaved changes in memory when save fails with conflict', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = (await dataLayer.repository.listSchedules(harbor.id)).find(
      (s) => s.code === 'UP-02',
    )!;
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });

    vi.spyOn(dataLayer.repository, 'saveScheduleDocument').mockRejectedValueOnce(
      new RepositoryError('conflict', 'This schedule was changed elsewhere. Reload and try again.'),
    );

    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument,
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );

    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Edited offline' },
      });
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(false);
    expect(result.current.dirty).toBe(true);
    expect(result.current.document.activities[0]?.name).toBe('Edited offline');
  });

  it('drops a solve whose document changed while it ran, keeps stale, and drops it after Discard (PR5-7)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = chainDocument(false);
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });

    // F5, then a duration edit before the solve answers.
    let pending!: Promise<SolveResult>;
    act(() => {
      pending = result.current.calculate();
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
    });
    let landed!: SolveResult;
    await act(async () => {
      landed = await pending;
    });
    expect(landed.ok).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.summary).toBeNull();
    expect(result.current.document.computed).toBeNull();
    expect(result.current.document.activities[0]?.originalDuration).toBe(4800);
    expect(result.current.lastAnnouncement).toBe('Entered edit mode');

    // The next F5 solves the edited document.
    await act(async () => {
      await result.current.calculate();
    });
    expect(result.current.stale).toBe(false);
    expect(result.current.summary?.activities.a1?.earlyFinish).toBe('2026-01-16T17:00');
    expect(result.current.summary?.activities.a2?.earlyFinish).toBe('2026-01-23T17:00');

    // Discard while a solve runs: its result never reaches the restored document.
    await act(async () => {
      const solving = result.current.calculate();
      await result.current.discard();
      await solving;
    });
    expect(result.current.mode).toBe('view');
    expect(result.current.dirty).toBe(false);
    expect(result.current.stale).toBe(false);
    expect(result.current.summary).toBeNull();
    expect(result.current.document.activities[0]?.originalDuration).toBe(2400);
  });

  it('applies only the newest of overlapping Auto-calculate solves (PR5-7)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 7200, remainingDuration: 7200 },
      });
    });
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.summary?.activities.a1?.earlyFinish).toBe('2026-01-23T17:00');
    expect(result.current.summary?.activities.a2?.earlyFinish).toBe('2026-01-30T17:00');
    expect(result.current.document.computed).toBe(result.current.summary);
  });

  it('re-acquires its own expired lock and saves when Save meets the lock-expired conflict (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    const acquireSpy = vi.spyOn(dataLayer.repository, 'acquireScheduleLock');
    const saveSpy = vi.spyOn(dataLayer.repository, 'saveScheduleDocument');
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Edited after sleep' },
      });
    });
    // The tab slept past the 15-minute TTL: the lock is still ours, but expired.
    dataLayer.store.write((db) => {
      const row = db.schedules.find((s) => s.id === schedule.id)!;
      row.lock = { ...row.lock!, expiresAt: new Date(Date.now() - 60_000).toISOString() };
    });

    let saved = false;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(true);
    expect(acquireSpy).toHaveBeenCalledTimes(2); // Edit, then the re-acquire
    expect(saveSpy).toHaveBeenCalledTimes(2); // refused, then saved
    expect(result.current.dataRevision).toBe(2);
    expect(result.current.dirty).toBe(false);
    expect(result.current.lock.lost).toBe(false);
    const stored = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(2);
    expect(stored.document?.activities[0]?.name).toBe('Edited after sleep');
    const lock = dataLayer.store.read().schedules.find((s) => s.id === schedule.id)!.lock!;
    expect(lock.userId).toBe(dataLayer.store.read().currentUserId);
    expect(Date.parse(lock.expiresAt)).toBeGreaterThan(Date.now());
  });

  it('keeps the edits and reports the revision conflict when another editor saved while the lock was expired (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    const saveSpy = vi.spyOn(dataLayer.repository, 'saveScheduleDocument');
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Edited after sleep' },
      });
    });
    // The lock expired, another editor took it, saved revision 2 and released it.
    dataLayer.store.write((db) => {
      const row = db.schedules.find((s) => s.id === schedule.id)!;
      row.lock = { ...row.lock!, expiresAt: new Date(Date.now() - 60_000).toISOString() };
      row.dataRevision = 2;
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(false);
    expect(saveSpy).toHaveBeenCalledTimes(2); // lock refused, then the retry meets the new revision
    await expect(saveSpy.mock.results[1]!.value).rejects.toMatchObject({
      code: 'conflict',
      message: 'This schedule was changed elsewhere. Reload and try again.',
    });
    expect(result.current.dirty).toBe(true);
    expect(result.current.document.activities[0]?.name).toBe('Edited after sleep');
    const stored = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(2);
    expect(stored.document?.activities[0]?.name).not.toBe('Edited after sleep');
    // The re-taken lock goes back at once and the banner reads the conflict.
    expect(dataLayer.store.read().schedules.find((s) => s.id === schedule.id)!.lock).toBeNull();
    expect(result.current.revisionConflict).toBe(true);
    expect(result.current.lock.lost).toBe(false);
    expect(result.current.mode).toBe('edit');
  });

  it('gives the lock back and reports the revision conflict when the heartbeat re-takes it after another editor saved (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    // The list row shows this tab's lock, as after Edit.
    const lockedRow = {
      ...schedule,
      lock: await dataLayer.repository.acquireScheduleLock(schedule.id),
    };
    const acquireSpy = vi.spyOn(dataLayer.repository, 'acquireScheduleLock');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule: lockedRow,
          initialDocument,
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Edited before sleep' },
      });
    });
    // The tab slept: the lock expired, another editor took it, saved revision 2 and released it.
    dataLayer.store.write((db) => {
      const row = db.schedules.find((s) => s.id === schedule.id)!;
      row.lock = null;
      row.dataRevision = 2;
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(result.current.revisionConflict).toBe(true));
    expect(acquireSpy).toHaveBeenCalledTimes(2); // Edit, then the heartbeat re-take
    await waitFor(() =>
      expect(dataLayer.store.read().schedules.find((s) => s.id === schedule.id)!.lock).toBeNull(),
    );
    expect(result.current.mode).toBe('edit');
    expect(result.current.dirty).toBe(true);
    expect(result.current.document.activities[0]?.name).toBe('Edited before sleep');
    expect(result.current.dataRevision).toBe(1);
  });

  it('keeps edits dispatched during a save dirty and unsaved (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    const repository = dataLayer.repository;
    const realSave = repository.saveScheduleDocument.bind(repository);
    let openGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    vi.spyOn(repository, 'saveScheduleDocument').mockImplementationOnce(async (input) => {
      await gate;
      return realSave(input);
    });
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Sent name' },
      });
    });

    let saving!: Promise<boolean>;
    act(() => {
      saving = result.current.save();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Renamed while saving' },
      });
    });
    let saved = false;
    await act(async () => {
      openGate();
      saved = await saving;
    });

    expect(saved).toBe(true);
    expect(result.current.dataRevision).toBe(2);
    expect(result.current.dirty).toBe(true);
    expect(result.current.document.activities[0]?.name).toBe('Renamed while saving');
    const stored = await repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(2);
    expect(stored.document?.activities[0]?.name).toBe('Sent name');

    // Discard goes back to what was stored, not to what was shown when the save landed.
    await act(async () => {
      await result.current.discard();
    });
    expect(result.current.document.activities[0]?.name).toBe('Sent name');
  });

  it('shows the stored save and holds no lock when Discard lands while the save response is on its way (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    const repository = dataLayer.repository;
    const realSave = repository.saveScheduleDocument.bind(repository);
    let openGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    let markCommitted!: () => void;
    const committed = new Promise<void>((resolve) => {
      markCommitted = resolve;
    });
    // The server commits at once; only the answer waits.
    vi.spyOn(repository, 'saveScheduleDocument').mockImplementationOnce(async (input) => {
      const answer = await realSave(input);
      markCommitted();
      await gate;
      return answer;
    });
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Sent' },
      });
    });

    let saving!: Promise<boolean>;
    act(() => {
      saving = result.current.save();
    });
    await act(async () => {
      await committed;
    });
    await act(async () => {
      await result.current.discard();
    });
    let saved = false;
    await act(async () => {
      openGate();
      saved = await saving;
    });

    expect(saved).toBe(true);
    expect(result.current.mode).toBe('view');
    expect(result.current.dirty).toBe(false);
    expect(result.current.dataRevision).toBe(2);
    expect(result.current.document.activities[0]?.name).toBe('Sent');
    const stored = await repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(2);
    expect(stored.document?.activities[0]?.name).toBe('Sent');
    expect(dataLayer.store.read().schedules.find((s) => s.id === schedule.id)!.lock).toBeNull();
  });

  it('does not take the lock back or save when Discard released it before the save reached the server (PR3-9)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010', name: 'Initial' })],
    });
    const repository = dataLayer.repository;
    const realSave = repository.saveScheduleDocument.bind(repository);
    let openGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    // The upload runs first; the save call reaches the server after Discard's release.
    const saveSpy = vi
      .spyOn(repository, 'saveScheduleDocument')
      .mockImplementationOnce(async (input) => {
        markStarted();
        await gate;
        return realSave(input);
      });
    const acquireSpy = vi.spyOn(repository, 'acquireScheduleLock');
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Sent' },
      });
    });

    let saving!: Promise<boolean>;
    act(() => {
      saving = result.current.save();
    });
    await act(async () => {
      await started;
    });
    await act(async () => {
      await result.current.discard();
    });
    let saved = true;
    await act(async () => {
      openGate();
      saved = await saving;
    });

    expect(saved).toBe(false);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(acquireSpy).toHaveBeenCalledTimes(1); // Edit only
    expect(result.current.mode).toBe('view');
    expect(result.current.dirty).toBe(false);
    expect(result.current.revisionConflict).toBe(false);
    expect(result.current.dataRevision).toBe(1);
    expect(result.current.document.activities[0]?.name).toBe('Initial');
    const stored = await repository.getScheduleDocument(schedule.id);
    expect(stored.dataRevision).toBe(1);
    expect(dataLayer.store.read().schedules.find((s) => s.id === schedule.id)!.lock).toBeNull();
  });

  it('tells the page that Edit mode ended when it unmounts while editing', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const onEditingChange = vi.fn();
    const { result, unmount } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(false),
          initialRevision: schedule.dataRevision,
          onEditingChange,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      await result.current.enterEdit();
    });
    expect(onEditingChange).toHaveBeenLastCalledWith(true);

    unmount();
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
    expect(onEditingChange).toHaveBeenCalledTimes(2);
  });

  it('lets an Auto-calculate solve apply when a command that keeps the dates valid lands while it runs (PR5-7)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = chainDocument(true);
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a2',
        changes: { name: 'Renamed during the solve' },
      });
    });
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.summary?.activities.a1?.earlyFinish).toBe('2026-01-16T17:00');
    expect(result.current.summary?.activities.a2?.earlyFinish).toBe('2026-01-23T17:00');
    expect(result.current.document.computed).toBe(result.current.summary);
    expect(result.current.document.activities[1]?.name).toBe('Renamed during the solve');
  });

  it('drops the result of a solve that Undo overtook (PR5-7)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = chainDocument(false);
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
    });

    let pending!: Promise<SolveResult>;
    act(() => {
      pending = result.current.calculate();
      result.current.undo();
    });
    let landed!: SolveResult;
    await act(async () => {
      landed = await pending;
    });
    expect(landed.ok).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.summary).toBeNull();
    expect(result.current.document.computed).toBeNull();
    expect(result.current.document.activities[0]?.originalDuration).toBe(2400);
    expect(result.current.canRedo).toBe(true);
  });

  it('enterEdit leaves a pending date alone when asked, and skips one the document already holds', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const held = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: chainDocument(true).settings.statusDate,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await held.result.current.enterEdit()).toBe(true);
    });
    expect(held.result.current.dirty).toBe(false);
    expect(held.result.current.canUndo).toBe(false);
    await act(async () => {
      await held.result.current.discard();
    });
    held.unmount();

    const deferred = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: '2026-02-02T08:00',
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await deferred.result.current.enterEdit({ applyPendingStatusDate: false })).toBe(true);
    });
    expect(deferred.result.current.document.settings.statusDate).toBe(
      chainDocument(true).settings.statusDate,
    );
    expect(deferred.result.current.movedStatusDate).toBeNull();
    expect(deferred.result.current.dirty).toBe(false);
  });

  it('applies a moved status date as the first edit without calculating (R2, D14)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const engine = engineClient.createEngineClient({ createWorker: () => null });
    const solveSpy = vi.spyOn(engine, 'solve');
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(engine);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: '2026-02-02T08:00',
        }),
      { wrapper: makeWrapper(dataLayer) },
    );

    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    expect(result.current.document.settings.statusDate).toBe('2026-02-02T08:00');
    expect(result.current.dirty).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');
    expect(solveSpy).not.toHaveBeenCalled();

    act(() => {
      result.current.undo();
    });
    // Undo restores the stored status date, and the banner goes with it.
    expect(result.current.document.settings.statusDate).toBe('2026-01-05T08:00');
    expect(result.current.movedStatusDate).toBeNull();
    act(() => {
      result.current.redo();
    });
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');
  });

  it('applies a pending status date it was told to leave alone later, the R2 way, once (R22 fallback)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const engine = engineClient.createEngineClient({ createWorker: () => null });
    const solveSpy = vi.spyOn(engine, 'solve');
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(engine);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: '2026-02-02T08:00',
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    // Only Edit mode takes edits.
    act(() => {
      expect(result.current.applyPendingStatusDate()).toBe(false);
    });
    expect(result.current.dirty).toBe(false);

    await act(async () => {
      expect(await result.current.enterEdit({ applyPendingStatusDate: false })).toBe(true);
    });
    act(() => {
      expect(result.current.applyPendingStatusDate()).toBe(true);
    });
    expect(result.current.document.settings.statusDate).toBe('2026-02-02T08:00');
    expect(result.current.dirty).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');
    expect(solveSpy).not.toHaveBeenCalled();

    // The document holds the date now: nothing more to apply.
    act(() => {
      expect(result.current.applyPendingStatusDate()).toBe(false);
    });
    act(() => {
      result.current.undo();
    });
    expect(result.current.document.settings.statusDate).toBe('2026-01-05T08:00');
    expect(result.current.canUndo).toBe(false);
  });

  it('records no undo step for a progress command that changes nothing', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const initialDocument = chainDocument(false);
    const { result } = renderHook(
      () =>
        useScheduleEditor({ schedule, initialDocument, initialRevision: schedule.dataRevision }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });

    act(() => {
      const res = result.current.dispatch({
        type: 'setActualDate',
        activityId: 'a1',
        field: 'finish',
        date: null,
      });
      expect(res).toMatchObject({ ok: true, forward: [], stale: false });
    });
    expect(result.current.document).toBe(initialDocument);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.dirty).toBe(false);
    expect(result.current.stale).toBe(false);
  });

  it('clears the moved status date when progress is applied as one edit (R12)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(false),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: '2026-02-02T08:00',
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');

    const completed = {
      status: 'completed' as const,
      actualStart: '2026-01-05T08:00',
      actualFinish: '2026-01-09T17:00',
      remainingDuration: 0,
      percent: { duration: 100, physical: 100, type: 'duration' as const },
    };
    act(() => {
      const refused = result.current.dispatch({
        type: 'applyProgressUpdate',
        statusDate: '2026-02-02T08:00',
        changes: { x: completed },
      });
      expect(refused).toEqual({ ok: false, error: 'Activity not found.' });
    });
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');

    act(() => {
      const applied = result.current.dispatch({
        type: 'applyProgressUpdate',
        statusDate: '2026-02-02T08:00',
        changes: { a1: completed },
      });
      expect(applied.ok).toBe(true);
    });
    expect(result.current.document.settings.statusDate).toBe('2026-02-02T08:00');
    expect(result.current.document.activities[0]).toMatchObject(completed);
    expect(result.current.movedStatusDate).toBeNull();
  });

  it('auto-calculates after an Apply that leaves nothing to progress at the moved status date (R12)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const engine = engineClient.createEngineClient({ createWorker: () => null });
    const solveSpy = vi.spyOn(engine, 'solve');
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(engine);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(true),
          initialRevision: schedule.dataRevision,
          pendingStatusDate: '2026-02-02T08:00',
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    expect(result.current.movedStatusDate).toBe('2026-02-02T08:00');
    expect(solveSpy).not.toHaveBeenCalled();

    // The dialog's default is the current (moved) status date; with nothing to progress the
    // result has no changes, and Apply still is the edit that Auto-calculate follows.
    act(() => {
      const applied = result.current.dispatch({
        type: 'applyProgressUpdate',
        statusDate: '2026-02-02T08:00',
        changes: {},
      });
      expect(applied).toMatchObject({ ok: true, stale: true });
    });
    expect(result.current.movedStatusDate).toBeNull();
    expect(solveSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.summary?.statusDate).toBe('2026-02-02T08:00');
    expect(result.current.document.settings.statusDate).toBe('2026-02-02T08:00');

    // One undo step: Undo takes back the Apply and leaves the moved status date's edit.
    act(() => {
      result.current.undo();
    });
    expect(result.current.document.settings.statusDate).toBe('2026-02-02T08:00');
    expect(result.current.canUndo).toBe(true);
  });

  it('stores the saved-before-calculating marker and reopens as needing calculation (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const { result, unmount } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(false),
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    const lengthen = (minutes: number) =>
      act(() => {
        result.current.dispatch({
          type: 'updateActivity',
          activityId: 'a1',
          changes: { originalDuration: minutes, remainingDuration: minutes },
        });
      });

    // Calculated, then saved: no marker.
    lengthen(4800);
    await act(async () => {
      expect((await result.current.calculate()).ok).toBe(true);
    });
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    let stored = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(stored.document!.computed?.savedStale).toBeUndefined();

    // Edited and saved without calculating: the marker is stored, and the editor stays clean.
    lengthen(7200);
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(result.current.dirty).toBe(false);
    stored = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(stored.document!.computed?.savedStale).toBe(true);
    await act(async () => {
      await result.current.discard();
    });
    expect(result.current.stale).toBe(true);
    unmount();

    // Reopened: needs calculating, and nothing calculates on open, even with Auto-calculate on.
    const engine = engineClient.createEngineClient({ createWorker: () => null });
    const solveSpy = vi.spyOn(engine, 'solve');
    vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(engine);
    const reopenedDocument = {
      ...stored.document!,
      settings: { ...stored.document!.settings, autoCalculate: true },
    };
    const reopened = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: reopenedDocument,
          initialRevision: stored.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await waitFor(() => expect(reopened.result.current.rollups.w1?.activityCount).toBe(2));
    expect(reopened.result.current.stale).toBe(true);
    expect(solveSpy).not.toHaveBeenCalled();
  });

  it('stores no marker on a document that was never calculated (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(false),
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 4800, remainingDuration: 4800 },
      });
    });
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(result.current.dirty).toBe(false);
    const stored = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(stored.document!.computed).toBeNull();
    await act(async () => {
      await result.current.discard();
    });
    expect(result.current.document.computed).toBeNull();
  });

  it('keeps needing calculation when a reopened marked document takes an edit that keeps the dates (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const stored = await storeSavedStaleDocument(dataLayer, schedule);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: stored.document,
          initialRevision: stored.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Renamed' },
      });
    });
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(result.current.stale).toBe(true);
    expect(result.current.dirty).toBe(false);
    const again = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(again.document!.activities.find((a) => a.id === 'a1')!.name).toBe('Renamed');
    expect(again.document!.computed?.savedStale).toBe(true);
  });

  it('keeps needing calculation after Discard returns to a marked save (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const stored = await storeSavedStaleDocument(dataLayer, schedule);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: stored.document,
          initialRevision: stored.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    const rename = (name: string) =>
      act(() => {
        result.current.dispatch({ type: 'updateActivity', activityId: 'a1', changes: { name } });
      });
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    rename('Discarded');
    await act(async () => {
      await result.current.discard();
    });
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    // An edit that keeps the dates must not clear the restored "needs calculating" state.
    rename('Kept');
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    const again = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(again.document!.computed?.savedStale).toBe(true);
  });

  it('drops the marker when a reopened marked document is calculated (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const stored = await storeSavedStaleDocument(dataLayer, schedule);
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: stored.document,
          initialRevision: stored.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    expect(result.current.stale).toBe(true);
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    await act(async () => {
      expect((await result.current.calculate()).ok).toBe(true);
    });
    expect(result.current.stale).toBe(false);
    expect(result.current.summary?.savedStale).toBeUndefined();
    expect(result.current.document.computed?.savedStale).toBeUndefined();
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    const again = await dataLayer.repository.getScheduleDocument(schedule.id);
    expect(again.document!.computed).not.toBeNull();
    expect(again.document!.computed?.savedStale).toBeUndefined();
  });

  it('needs calculating and stays clean when Discard lands while a stale save is on its way (R35)', async () => {
    const dataLayer = createTestDataLayer();
    const schedule = await upTwo(dataLayer);
    const repository = dataLayer.repository;
    const realSave = repository.saveScheduleDocument.bind(repository);
    let openGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    let markCommitted!: () => void;
    const committed = new Promise<void>((resolve) => {
      markCommitted = resolve;
    });
    // The server commits at once; only the answer waits.
    vi.spyOn(repository, 'saveScheduleDocument').mockImplementationOnce(async (input) => {
      const answer = await realSave(input);
      markCommitted();
      await gate;
      return answer;
    });
    const { result } = renderHook(
      () =>
        useScheduleEditor({
          schedule,
          initialDocument: chainDocument(false),
          initialRevision: schedule.dataRevision,
        }),
      { wrapper: makeWrapper(dataLayer) },
    );
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    await act(async () => {
      expect((await result.current.calculate()).ok).toBe(true);
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: 7200, remainingDuration: 7200 },
      });
    });
    expect(result.current.stale).toBe(true);

    let saving!: Promise<boolean>;
    act(() => {
      saving = result.current.save();
    });
    await act(async () => {
      await committed;
    });
    await act(async () => {
      await result.current.discard();
    });
    let saved = false;
    await act(async () => {
      openGate();
      saved = await saving;
    });

    expect(saved).toBe(true);
    expect(result.current.mode).toBe('view');
    expect(result.current.document.activities.find((a) => a.id === 'a1')!.originalDuration).toBe(
      7200,
    );
    expect(result.current.document.computed?.savedStale).toBe(true);
    expect(result.current.stale).toBe(true);
    expect(result.current.dirty).toBe(false);
    const stored = await repository.getScheduleDocument(schedule.id);
    expect(stored.document!.computed?.savedStale).toBe(true);

    // The editor's own "needs calculating" state follows the shown document: an edit that keeps
    // the dates doesn't clear it.
    await act(async () => {
      expect(await result.current.enterEdit()).toBe(true);
    });
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { name: 'Renamed after the overtaken save' },
      });
    });
    expect(result.current.stale).toBe(true);
  });
});
