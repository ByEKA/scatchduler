import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { selectAnalysisSeries } from '@/data/analysis-series';
import { useRepository } from '@/data/DataLayerProvider';
import type { DataRepository } from '@/data/repository';
import type { ScheduleCalendar, VersionDigest } from '@/data/schedule-types';
import type { ID, Schedule } from '@/data/types';
import {
  assembleSeries,
  createLimiter,
  memberStamp,
  prepareAnalysisMember,
  type AnalysisMember,
  type AnalysisNotice,
  type LeftOutMember,
  type LeftOutReason,
  type PreparedMember,
} from '@/hooks/analysis-members';
import { retryOnNewEngineClient } from '@/hooks/engine-retry';
import { queryKeys } from '@/hooks/query-keys';
import { useProjectSchedules } from '@/hooks/useProjectSchedules';
import { loadScheduleDocument } from '@/hooks/useScheduleDocument';
import type { AnalysisEngine } from '@/hooks/useScheduleEngine';

/** The series as the Dashboard reads it (Release 2 spec §4.1, §5.3, R25). */
export interface AnalysisSeriesState {
  /** `'error'` only when the schedule list can't be read (R25). */
  status: 'loading' | 'ready' | 'error';
  /** How many schedules the series tries to load (R1, R3). */
  candidates: number;
  members: AnalysisMember[];
  leftOut: LeftOutMember[];
  /** The `capped` notice first (R3), then the members' notices in series order (R2, R4). */
  notices: AnalysisNotice[];
  /** Settled candidates out of all of them, for "Reading schedules {i} of {n}…" (R25). */
  progress: { done: number; total: number };
  /** The latest member's default calendar, resolved as the solve resolves it (R6). */
  analysisCalendar: ScheduleCalendar | null;
  /** Each member's finish movement since the reference, on the analysis calendar (R8). */
  movements: Array<number | null>;
  /** Reads the schedule list again. */
  retry(): void;
}

type MemberResult =
  | { ok: true; digest: VersionDigest; notices: AnalysisNotice[] }
  | { ok: false; reason: LeftOutReason };

const MEMBERS_AT_A_TIME = 2;
const NO_SCHEDULES: Schedule[] = [];
const NO_MEMBERS: AnalysisMember[] = [];
const NO_LEFT_OUT: LeftOutMember[] = [];
const NO_MOVEMENTS: Array<number | null> = [];

/**
 * Prepares one member as the analyses read it (R2, D15): loaded as a viewer would load it, never
 * stored, and calculated in memory when needed.
 *
 * `signal` is the calling query's. A query cancelled while its document loaded (the page closed)
 * calls no engine afterwards: the page's engine client is gone, and a call would start a new
 * worker that nothing disposes.
 */
export function prepareStoredMember(
  repository: DataRepository,
  engine: Pick<AnalysisEngine, 'solve'>,
  schedule: Schedule,
  signal: AbortSignal,
): Promise<PreparedMember> {
  return prepareAnalysisMember({
    schedule,
    load: async (candidate) => (await loadScheduleDocument(repository, candidate)).document,
    solve: (document) => {
      signal.throwIfAborted();
      return engine.solve(document);
    },
  });
}

/** One candidate's digest: the document is read, digested and dropped (§5.3). */
async function digestMember(
  repository: DataRepository,
  engine: AnalysisEngine,
  schedule: Schedule,
  signal: AbortSignal,
): Promise<MemberResult> {
  const prepared = await prepareStoredMember(repository, engine, schedule, signal);
  if (!prepared.ok) return prepared;
  // As in prepareStoredMember: a query cancelled while the member was prepared calls no engine.
  signal.throwIfAborted();
  const digest = await engine.versionDigest(prepared.document);
  return { ok: true, digest, notices: prepared.notices };
}

/**
 * Each candidate's result in series order; `null` until its query settles. A query that failed
 * failed in the engine (a failed load is a result), so the member couldn't be calculated (R2).
 */
function combineMembers(
  results: ReadonlyArray<UseQueryResult<MemberResult>>,
): Array<MemberResult | null> {
  return results.map((result): MemberResult | null => {
    if (result.data !== undefined) return result.data;
    if (result.isError) {
      const message = result.error instanceof Error ? result.error.message : String(result.error);
      return { ok: false, reason: { kind: 'not_calculated', message } };
    }
    return null;
  });
}

/**
 * The project's version series (Release 2 spec §4.1, §5.3, R25). It picks the candidates from the
 * project's schedules (R1, R3), and loads each read-only, at most 2 at a time per hook. Each
 * member's digest is cached by `memberStamp`, so switching tabs or periods never reloads it, and
 * the document read for it isn't kept. Once every candidate has settled, it asks the engine for
 * the finish movements (R8).
 *
 * Only the schedule list failing fails the series (R25); a list that fails to refresh keeps the
 * series it has. A member's own failure leaves it out with its reason (R2).
 */
export function useAnalysisSeries(
  projectId: ID | undefined,
  engine: AnalysisEngine,
): AnalysisSeriesState {
  const repository = useRepository();
  const schedulesQuery = useProjectSchedules(projectId);
  const [limit] = useState(() => createLimiter(MEMBERS_AT_A_TIME));

  const plan = useMemo(
    () => (schedulesQuery.data === undefined ? null : selectAnalysisSeries(schedulesQuery.data)),
    [schedulesQuery.data],
  );
  const candidates = plan?.candidates ?? NO_SCHEDULES;

  const results = useQueries({
    queries: candidates.map((schedule) => ({
      queryKey: queryKeys.analysisDigest(memberStamp(schedule)),
      // The stamp pins everything the digest depends on.
      staleTime: Infinity,
      retry: retryOnNewEngineClient,
      retryDelay: 0,
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<MemberResult> =>
        limit(() => {
          // A query cancelled while it waited for its turn (the page closed) doesn't start.
          signal.throwIfAborted();
          return digestMember(repository, engine, schedule, signal);
        }),
    })),
    combine: combineMembers,
  });
  const done = results.filter((result) => result !== null).length;
  const settled = plan !== null && done === candidates.length;

  const series = useMemo(
    () =>
      settled
        ? assembleSeries(
            candidates.map((schedule, index) => ({ schedule, result: results[index]! })),
          )
        : null,
    [settled, candidates, results],
  );
  const members = series?.members ?? NO_MEMBERS;
  const analysisCalendar = members.at(-1)?.digest.defaultCalendar ?? null;

  const movementsQuery = useQuery({
    queryKey: queryKeys.analysisMovements(members.map((member) => memberStamp(member.schedule))),
    enabled: members.length > 0,
    // The stamps pin the finishes and the analysis calendar (the latest member's).
    staleTime: Infinity,
    retry: retryOnNewEngineClient,
    retryDelay: 0,
    queryFn: () =>
      engine.finishMovements(
        members.map((member) => member.digest.forecastFinish),
        analysisCalendar!,
      ),
  });
  // Movements the engine couldn't compute read as missing, like a missing finish; the series stays.
  const movementsFailed = movementsQuery.isError && movementsQuery.data === undefined;
  const movements = useMemo(
    () => movementsQuery.data ?? (movementsFailed ? members.map(() => null) : NO_MOVEMENTS),
    [movementsQuery.data, movementsFailed, members],
  );

  const capped = plan?.capped === true;
  const notices = useMemo(
    (): AnalysisNotice[] => [
      ...(capped ? [{ kind: 'capped' } as const] : []),
      ...(series?.notices ?? []),
    ],
    [capped, series],
  );

  const { refetch } = schedulesQuery;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const listFailed = schedulesQuery.isError && schedulesQuery.data === undefined;
  const movementsPending =
    members.length > 0 && movementsQuery.data === undefined && !movementsFailed;
  const status: AnalysisSeriesState['status'] = listFailed
    ? 'error'
    : !settled || movementsPending
      ? 'loading'
      : 'ready';

  return {
    status,
    candidates: candidates.length,
    members,
    leftOut: series?.leftOut ?? NO_LEFT_OUT,
    notices,
    progress: { done, total: candidates.length },
    analysisCalendar,
    movements,
    retry,
  };
}
