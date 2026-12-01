import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRepository } from '@/data/DataLayerProvider';
import { RepositoryError } from '@/data/errors';
import type { ID, Schedule, ScheduleLock } from '@/data/types';
import { queryKeys } from '@/hooks/query-keys';
import { useCurrentUser } from '@/hooks/useCurrentUser';

export const LOCK_HEARTBEAT_MS = 120_000;

export const LOCK_EXPIRED_MESSAGE =
  'Your edit lock expired. Download your changes or reload the schedule.';

export const REVISION_CONFLICT_MESSAGE =
  'This schedule was changed elsewhere. Reload and try again.';

/** True for the R2/R5 lock conflict, as opposed to R5's revision conflict. */
export function isLockExpiredError(error: unknown): boolean {
  return (
    error instanceof RepositoryError &&
    error.code === 'conflict' &&
    error.message === LOCK_EXPIRED_MESSAGE
  );
}

/** True for R5's revision conflict: someone else saved since the document was loaded or saved. */
export function isRevisionConflictError(error: unknown): boolean {
  return (
    error instanceof RepositoryError &&
    error.code === 'conflict' &&
    error.message === REVISION_CONFLICT_MESSAGE
  );
}

export interface ScheduleLockOptions {
  /**
   * Called after the heartbeat takes this tab's expired or force-released lock back, with the
   * schedule's current data revision. Returning true gives the lock back at once: the schedule
   * was changed elsewhere while the lock was free.
   */
  onRetake?(dataRevision: number): boolean;
}

/**
 * Manages the active 15-minute edit lock for a schedule (R1–R4, V8, D16):
 * - Renews every 2 minutes while held by the current user; on a renew conflict takes the lock
 *   back if this hook took it and has not released it, else flags `lost`; flags `lost` too when
 *   taking it back fails
 * - Releases (also on unmount and, best effort, on `pagehide`) only a lock this hook took and still
 *   holds, never one that another tab of the same user holds; a lock that an acquire or re-take
 *   gets after a release or unmount goes straight back
 */
export function useScheduleLock(
  schedule: Schedule | undefined,
  options: ScheduleLockOptions = {},
): {
  lock: ScheduleLock | null;
  isMine: boolean;
  lost: boolean;
  acquire(): Promise<void>;
  /** Takes the lock again (R1). On failure sets `lost`, invalidates the list and rethrows the acquire error. */
  reacquire(): Promise<void>;
  release(): Promise<void>;
  forceRelease(): Promise<void>;
} {
  const repository = useRepository();
  const queryClient = useQueryClient();
  const { data: me } = useCurrentUser();
  const [lostForId, setLostForId] = useState<ID | null>(null);
  const { onRetake } = options;

  const scheduleId = schedule?.id;
  const projectId = schedule?.projectId;
  const lock = schedule?.lock ?? null;
  const lost = scheduleId !== undefined && lostForId === scheduleId;
  const isMine = lock !== null && me !== undefined && lock.userId === me.id && !lost;

  // The schedule whose lock this hook took (acquire or reacquire) and has not given back. Only
  // then does the heartbeat take an expired lock back, and only then do release, unmount and
  // pagehide release it: not after this tab's own release, and not in another tab of the same user
  // whose list row shows the lock as ours.
  const ownsLockRef = useRef<ID | null>(null);
  // Bumped by every release(), so a re-take that lands after it gives the lock straight back.
  const releaseSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const repositoryRef = useRef(repository);
  const onRetakeRef = useRef(onRetake);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    repositoryRef.current = repository;
  }, [repository]);

  useEffect(() => {
    onRetakeRef.current = onRetake;
  }, [onRetake]);

  const invalidate = useCallback(
    async (pid: ID) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.schedules(pid) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allProjects() }),
      ]);
    },
    [queryClient],
  );

  const markLost = useCallback(
    (sid: ID, pid: ID) => {
      ownsLockRef.current = null;
      setLostForId(sid);
      void invalidate(pid);
    },
    [invalidate],
  );

  const reacquire = useCallback(async () => {
    if (scheduleId === undefined || projectId === undefined) return;
    const releaseSeq = releaseSeqRef.current;
    // Released (Discard, Done editing) or unmounted while the acquire was on its way.
    const abandoned = () => !mountedRef.current || releaseSeqRef.current !== releaseSeq;
    try {
      await repository.acquireScheduleLock(scheduleId);
    } catch (error) {
      if (!abandoned()) markLost(scheduleId, projectId);
      throw error;
    }
    if (abandoned()) {
      // Give the late lock straight back, unless a new Edit took it for this hook meanwhile.
      if (!mountedRef.current || ownsLockRef.current !== scheduleId) {
        void repository.releaseScheduleLock(scheduleId).catch(() => undefined);
      }
      return;
    }
    ownsLockRef.current = scheduleId;
    setLostForId(null);
    void invalidate(projectId);
  }, [invalidate, markLost, projectId, repository, scheduleId]);

  const release = useCallback(async () => {
    if (scheduleId === undefined || projectId === undefined) return;
    releaseSeqRef.current += 1;
    const owned = ownsLockRef.current === scheduleId;
    ownsLockRef.current = null;
    // Only a lock this hook still holds: release_schedule_lock clears any lock of the same user,
    // so a second release would drop the lock another tab of that user took since.
    if (owned) await repository.releaseScheduleLock(scheduleId);
    setLostForId(null);
    await invalidate(projectId);
  }, [invalidate, projectId, repository, scheduleId]);

  // Renew lock every 2 minutes while held and release best-effort on pagehide.
  useEffect(() => {
    if (!isMine || scheduleId === undefined || projectId === undefined) return;

    // R2 refuses to renew an expired lock even for its holder; R1 lets the holder take it again.
    // If someone saved while the lock was free, the caller may give it straight back.
    const retake = async () => {
      await reacquire();
      if (ownsLockRef.current !== scheduleId) return; // released or unmounted meanwhile
      const check = onRetakeRef.current;
      if (check === undefined) return;
      const rows = await repository.listSchedules(projectId);
      const current = rows.find((s) => s.id === scheduleId);
      if (current !== undefined && check(current.dataRevision)) {
        await release();
      }
    };

    const timer = setInterval(() => {
      void repository.renewScheduleLock(scheduleId).catch((error: unknown) => {
        if (!(error instanceof RepositoryError && error.code === 'conflict')) return undefined;
        if (ownsLockRef.current !== scheduleId) {
          markLost(scheduleId, projectId);
          return undefined;
        }
        return retake().catch(() => undefined);
      });
    }, LOCK_HEARTBEAT_MS);

    const onPageHide = () => {
      const ownedId = ownsLockRef.current;
      if (ownedId !== null) {
        ownsLockRef.current = null;
        void repositoryRef.current.releaseScheduleLock(ownedId).catch(() => undefined);
      }
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [isMine, markLost, projectId, reacquire, release, repository, scheduleId]);

  // Release best-effort on unmount or schedule switch if this hook took the lock and still has it.
  useEffect(() => {
    return () => {
      const ownedId = ownsLockRef.current;
      if (ownedId !== null) {
        ownsLockRef.current = null;
        void repositoryRef.current.releaseScheduleLock(ownedId).catch(() => undefined);
      }
    };
  }, [scheduleId]);

  const acquire = useCallback(async () => {
    if (scheduleId === undefined || projectId === undefined) return;
    await repository.acquireScheduleLock(scheduleId);
    if (!mountedRef.current) {
      // The page went away while the lock was on its way: nobody would renew or release it.
      void repository.releaseScheduleLock(scheduleId).catch(() => undefined);
      return;
    }
    setLostForId(null);
    ownsLockRef.current = scheduleId;
    await invalidate(projectId);
  }, [invalidate, projectId, repository, scheduleId]);

  const forceRelease = useCallback(async () => {
    if (scheduleId === undefined || projectId === undefined) return;
    await repository.forceReleaseScheduleLock(scheduleId);
    await invalidate(projectId);
  }, [invalidate, projectId, repository, scheduleId]);

  return {
    lock,
    isMine,
    lost,
    acquire,
    reacquire,
    release,
    forceRelease,
  };
}
