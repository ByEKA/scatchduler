import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleLock } from '@/data/types';
import { LOCK_HEARTBEAT_MS, useScheduleLock } from '@/hooks/useScheduleLock';
import { createTestDataLayer } from '@/test/fakes';
import { createQueryWrapper } from '@/test/render';

afterEach(() => {
  vi.useRealTimers();
});

describe('useScheduleLock', () => {
  it('renews every 120 s, re-takes its own expired lock, flags lost when another user holds it, and does not release then (R1, R2)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };
    const setLock = (next: ScheduleLock) =>
      dl.store.write((db) => {
        db.schedules.find((s) => s.id === up02.id)!.lock = next;
      });

    const renewSpy = vi.spyOn(dl.repository, 'renewScheduleLock');
    const acquireSpy = vi.spyOn(dl.repository, 'acquireScheduleLock');
    const releaseSpy = vi.spyOn(dl.repository, 'releaseScheduleLock');

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wrapper = createQueryWrapper(dl);
    const { result, unmount } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));
    // Only the tab that took the lock takes it back, so this one takes it (Edit).
    await act(async () => {
      await result.current.acquire();
    });
    acquireSpy.mockClear();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    expect(renewSpy).toHaveBeenCalledTimes(1);
    expect(acquireSpy).not.toHaveBeenCalled();
    expect(result.current.lost).toBe(false);

    // The tab slept past the TTL: renew refuses the expired lock (R2) and the hook takes it back (R1).
    setLock({ ...lock, expiresAt: new Date(Date.now() - 1_000).toISOString() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(acquireSpy).toHaveBeenCalledTimes(1));
    expect(renewSpy).toHaveBeenCalledTimes(2);
    expect(result.current.lost).toBe(false);
    expect(result.current.isMine).toBe(true);
    const retaken = dl.store.read().schedules.find((s) => s.id === up02.id)!.lock!;
    expect(retaken.userId).toBe(lock.userId);
    expect(Date.parse(retaken.expiresAt)).toBeGreaterThan(Date.now());

    // Another user took the lock after it expired: renew and re-acquire both fail, so it is lost.
    const mert = dl.store.read().users.find((u) => u.email === 'mert.demir@example.com')!;
    setLock({
      userId: mert.id,
      userName: 'Mert Demir',
      lockedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(result.current.lost).toBe(true));
    expect(acquireSpy).toHaveBeenCalledTimes(2);
    expect(result.current.isMine).toBe(false);

    unmount();
    expect(releaseSpy).not.toHaveBeenCalled();
  });

  it('does not take the lock back after its own release when the next renew is refused (R1)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    // The list row still shows the lock: its refetch after the release has not landed yet.
    const lockedSchedule = { ...up02, lock };
    const acquireSpy = vi.spyOn(dl.repository, 'acquireScheduleLock');

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wrapper = createQueryWrapper(dl);
    const { result } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));
    await act(async () => {
      await result.current.acquire();
    });
    await act(async () => {
      await result.current.release();
    });
    acquireSpy.mockClear();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(result.current.lost).toBe(true));
    expect(acquireSpy).not.toHaveBeenCalled();
    expect(dl.store.read().schedules.find((s) => s.id === up02.id)!.lock).toBeNull();
  });

  it('flags lost and does not take the lock when this hook never took it (another tab of the same user) (R1)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    // The other tab took the lock; this View-mode tab only sees it as ours in the list row.
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };
    const acquireSpy = vi.spyOn(dl.repository, 'acquireScheduleLock');

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wrapper = createQueryWrapper(dl);
    const { result } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));

    // The other tab saved and released the lock.
    await dl.repository.releaseScheduleLock(up02.id);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(result.current.lost).toBe(true));
    expect(acquireSpy).not.toHaveBeenCalled();
    expect(result.current.isMine).toBe(false);
    expect(dl.store.read().schedules.find((s) => s.id === up02.id)!.lock).toBeNull();
  });

  it('does not release again after its own release, so another tab of the same user keeps the lock it took (R3)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };
    const releaseSpy = vi.spyOn(dl.repository, 'releaseScheduleLock');

    const wrapper = createQueryWrapper(dl);
    const { result, unmount } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));
    await act(async () => {
      await result.current.acquire();
    });
    // A revision-conflict Save gives the lock back.
    await act(async () => {
      await result.current.release();
    });
    expect(releaseSpy).toHaveBeenCalledTimes(1);

    // Another tab of the same user clicks Edit; then this tab's Discard releases again.
    const theirs = await dl.repository.acquireScheduleLock(up02.id);
    await act(async () => {
      await result.current.release();
    });
    unmount();
    expect(releaseSpy).toHaveBeenCalledTimes(1);
    expect(dl.store.read().schedules.find((s) => s.id === up02.id)!.lock).toEqual(theirs);
  });

  it('gives back a lock that a re-take got after the hook released it or unmounted (R1)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };
    const lockRow = () => dl.store.read().schedules.find((s) => s.id === up02.id)!.lock;
    const repository = dl.repository;
    const realAcquire = repository.acquireScheduleLock.bind(repository);
    const acquireSpy = vi.spyOn(repository, 'acquireScheduleLock');
    // The next acquire waits until the returned function is called.
    const gateNextAcquire = () => {
      let open!: () => void;
      const gate = new Promise<void>((resolve) => {
        open = resolve;
      });
      acquireSpy.mockImplementationOnce(async (id) => {
        await gate;
        return realAcquire(id);
      });
      return open;
    };
    const expireLock = () =>
      dl.store.write((db) => {
        db.schedules.find((s) => s.id === up02.id)!.lock = null;
      });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wrapper = createQueryWrapper(dl);
    const { result, unmount } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));
    await act(async () => {
      await result.current.acquire();
    });
    expect(acquireSpy).toHaveBeenCalledTimes(1);

    // Discard releases while the heartbeat's re-take waits for the server: the late lock goes back.
    expireLock();
    let openAcquire = gateNextAcquire();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(acquireSpy).toHaveBeenCalledTimes(2));
    await act(async () => {
      await result.current.release();
    });
    await act(async () => {
      openAcquire();
      await acquireSpy.mock.results[1]!.value;
    });
    await waitFor(() => expect(lockRow()).toBeNull());
    expect(result.current.lost).toBe(false);

    // The page unmounts while a re-take waits: the late lock goes back too.
    await act(async () => {
      await result.current.acquire();
    });
    expect(acquireSpy).toHaveBeenCalledTimes(3);
    expireLock();
    openAcquire = gateNextAcquire();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCK_HEARTBEAT_MS);
    });
    await waitFor(() => expect(acquireSpy).toHaveBeenCalledTimes(4));
    unmount();
    openAcquire();
    await acquireSpy.mock.results[3]!.value;
    await waitFor(() => expect(lockRow()).toBeNull());
  });

  it('releases best-effort on unmount while still mine and supports owner forceRelease', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };

    const releaseSpy = vi.spyOn(dl.repository, 'releaseScheduleLock');
    const forceSpy = vi.spyOn(dl.repository, 'forceReleaseScheduleLock');
    const wrapper = createQueryWrapper(dl);

    const { result, unmount } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));
    // Only the tab that took the lock releases it on unmount, so this one takes it (Edit).
    await act(async () => {
      await result.current.acquire();
    });

    await act(async () => {
      await result.current.forceRelease();
    });
    expect(forceSpy).toHaveBeenCalledWith(up02.id);

    unmount();
    expect(releaseSpy).toHaveBeenCalledWith(up02.id);
  });

  it('does not release on pagehide or unmount when this hook never took the lock (another tab of the same user)', async () => {
    const dl = createTestDataLayer();
    const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
    const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
    // The other tab took the lock; this View-mode tab only sees it as ours in the list row.
    const lock = await dl.repository.acquireScheduleLock(up02.id);
    const lockedSchedule = { ...up02, lock };
    const releaseSpy = vi.spyOn(dl.repository, 'releaseScheduleLock');

    const wrapper = createQueryWrapper(dl);
    const { result, unmount } = renderHook(() => useScheduleLock(lockedSchedule), { wrapper });
    await waitFor(() => expect(result.current.isMine).toBe(true));

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    unmount();
    expect(releaseSpy).not.toHaveBeenCalled();
    expect(dl.store.read().schedules.find((s) => s.id === up02.id)!.lock).toEqual(lock);
  });
});
