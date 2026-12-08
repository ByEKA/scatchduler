import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { ScheduleComparison, ScheduleDocument } from '@/data/schedule-types';
import type { ID, Role, Schedule } from '@/data/types';
import { retryOnNewEngineClient } from '@/hooks/engine-retry';
import { queryKeys } from '@/hooks/query-keys';
import { useScheduleDocument } from '@/hooks/useScheduleDocument';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';

export interface ScheduleComparisonState {
  status: 'off' | 'loading' | 'ready' | 'error';
  comparison: ScheduleComparison | null;
  /**
   * Once the compared schedule is loaded (while its comparison runs, and when ready): compares
   * another version of the open document, such as one just calculated, with the same compared
   * schedule, outside the cache. The PDF export compares what it prints with it, so a report never
   * pairs its dates with variances from before a calculation, or from a comparison still on screen
   * while a newer one runs (R27).
   */
  compareDocument?: (document: ScheduleDocument) => Promise<ScheduleComparison>;
}

const OFF: ScheduleComparisonState = { status: 'off', comparison: null };
const LOADING: ScheduleComparisonState = { status: 'loading', comparison: null };
const ERROR: ScheduleComparisonState = { status: 'error', comparison: null };

/**
 * Compares the open schedule with another schedule of its project (Release 1 spec §4.5 R14–R18).
 *
 * - `other` is loaded read-only through the same loader as the open schedule (R1 and R4 included).
 *   It is always loaded as a viewer would load it, whatever `role` is, so comparing never writes:
 *   an import that was never opened is parsed in memory and not stored.
 * - A compared document that was never calculated (`computed` is `null` in Calculated mode) is
 *   calculated in memory first (R16). Nothing is stored. That calculation is cached by the compared
 *   schedule alone, so a new calculation of the open schedule doesn't repeat it.
 * - The comparison runs in the engine and is cached by the compared schedule's revision and the
 *   open document's last calculation. While a newer one is computed against the same schedule, the
 *   previous one stays shown.
 *
 * `role` is the user's workspace role; every role can compare (R14).
 */
export function useScheduleComparison(input: {
  schedule: Schedule;
  document: ScheduleDocument;
  other: Schedule | undefined;
  role: Role;
}): ScheduleComparisonState {
  const { schedule, document, other } = input;
  const { solve, compare } = useScheduleEngine();
  const otherState = useScheduleDocument(other, 'viewer');
  const otherDocument = otherState.status === 'ready' ? otherState.document : null;
  const otherId: ID | null = other?.id ?? null;
  const needsSolve =
    otherDocument !== null &&
    otherDocument.computed === null &&
    otherDocument.settings.displayMode === 'calculated';

  const solveQuery = useQuery({
    queryKey: queryKeys.comparedScheduleSolve(
      otherId,
      other?.dataRevision,
      other?.statusDate ?? null,
    ),
    enabled: needsSolve,
    // The key pins everything the result depends on.
    staleTime: Infinity,
    retry: retryOnNewEngineClient,
    retryDelay: 0,
    queryFn: async (): Promise<ScheduleDocument> => {
      const uncalculated = otherDocument!;
      const solved = await solve(uncalculated);
      if (!solved.ok) throw new Error(solved.error.message);
      return { ...uncalculated, computed: solved.summary };
    },
  });
  const comparedDocument = needsSolve ? (solveQuery.data ?? null) : otherDocument;

  const query = useQuery({
    queryKey: queryKeys.scheduleComparison(
      schedule.id,
      otherId,
      other?.dataRevision,
      document.computed?.calculatedAt ?? null,
    ),
    enabled: comparedDocument !== null,
    // The key pins everything the result depends on.
    staleTime: Infinity,
    retry: retryOnNewEngineClient,
    retryDelay: 0,
    // A recalculation keeps the previous comparison with the same schedule on screen meanwhile.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === otherId ? previous : undefined,
    queryFn: (): Promise<ScheduleComparison> => compare(document, comparedDocument!),
  });

  const compareDocument = useCallback(
    (current: ScheduleDocument): Promise<ScheduleComparison> => {
      if (comparedDocument === null) {
        return Promise.reject(new Error('The compared schedule is not loaded.'));
      }
      return compare(current, comparedDocument);
    },
    [compare, comparedDocument],
  );

  if (other === undefined) return OFF;
  if (otherState.status === 'loading' || otherState.status === 'materializing') return LOADING;
  if (otherState.status !== 'ready') return ERROR;
  if (needsSolve && solveQuery.isError) return ERROR;
  if (query.data !== undefined) {
    return { status: 'ready', comparison: query.data, compareDocument };
  }
  if (query.isError) return ERROR;
  return comparedDocument === null
    ? LOADING
    : { status: 'loading', comparison: null, compareDocument };
}
