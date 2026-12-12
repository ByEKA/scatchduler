import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  DrivingPath,
  PeriodAnalysis,
  PeriodSplit,
  ProgressAsPlannedResult,
  ProgressCurves,
  ProgressCurvesInput,
  ScheduleCalendar,
  ScheduleComparison,
  ScheduleDocument,
  SolveResult,
  VersionDigest,
  WallClock,
} from '@/data/schedule-types';
import { createEngineClient, type EngineClient } from '@/engine/client';

/** The engine requests the Dashboard's analyses use (Release 2 spec §5.3). */
export type AnalysisEngine = Pick<
  ReturnType<typeof useScheduleEngine>,
  'solve' | 'versionDigest' | 'analyzePeriod' | 'finishMovements' | 'splitPeriod' | 'progressCurves'
>;

/**
 * Owns a single lazily created CPM `EngineClient` (Web Worker or jsdom in-thread fallback),
 * supplies `calculatedAt` timestamps from the hook layer, tracks `isCalculating`, and disposes
 * the worker on unmount (spec §5.6).
 */
export function useScheduleEngine(): {
  solve(document: ScheduleDocument): Promise<SolveResult>;
  rollup(
    document: ScheduleDocument,
    summary: ComputedScheduleSummary | null,
  ): Promise<Record<string, ComputedWbsRollup>>;
  traceDrivingPath(activityId: string): Promise<DrivingPath>;
  progressAsPlanned(
    document: ScheduleDocument,
    activityIds: readonly string[] | 'all',
    statusDate: WallClock,
  ): Promise<ProgressAsPlannedResult>;
  compare(current: ScheduleDocument, other: ScheduleDocument): Promise<ScheduleComparison>;
  versionDigest(document: ScheduleDocument): Promise<VersionDigest>;
  analyzePeriod(
    from: VersionDigest,
    to: VersionDigest,
    calendar: ScheduleCalendar,
  ): Promise<PeriodAnalysis>;
  finishMovements(
    finishes: ReadonlyArray<WallClock | null>,
    calendar: ScheduleCalendar,
  ): Promise<Array<number | null>>;
  splitPeriod(
    from: ScheduleDocument,
    to: ScheduleDocument,
    calendar: ScheduleCalendar,
  ): Promise<PeriodSplit>;
  progressCurves(input: ProgressCurvesInput): Promise<ProgressCurves>;
  isCalculating: boolean;
} {
  const clientRef = useRef<EngineClient | null>(null);
  const inFlightRef = useRef(0);
  const [isCalculating, setIsCalculating] = useState(false);

  const getClient = useCallback((): EngineClient => {
    if (clientRef.current === null) {
      clientRef.current = createEngineClient();
    }
    return clientRef.current;
  }, []);

  useEffect(() => {
    return () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  const solve = useCallback(
    async (document: ScheduleDocument): Promise<SolveResult> => {
      inFlightRef.current += 1;
      setIsCalculating(true);
      try {
        return await getClient().solve(document, { calculatedAt: new Date().toISOString() });
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (inFlightRef.current === 0) {
          setIsCalculating(false);
        }
      }
    },
    [getClient],
  );

  const rollup = useCallback(
    async (
      document: ScheduleDocument,
      summary: ComputedScheduleSummary | null,
    ): Promise<Record<string, ComputedWbsRollup>> => {
      return getClient().rollup(document, summary);
    },
    [getClient],
  );

  const traceDrivingPath = useCallback(
    async (activityId: string): Promise<DrivingPath> => {
      return getClient().traceDrivingPath(activityId);
    },
    [getClient],
  );

  const progressAsPlanned = useCallback(
    async (
      document: ScheduleDocument,
      activityIds: readonly string[] | 'all',
      statusDate: WallClock,
    ): Promise<ProgressAsPlannedResult> => {
      return getClient().progressAsPlanned(document, activityIds, statusDate);
    },
    [getClient],
  );

  const compare = useCallback(
    async (current: ScheduleDocument, other: ScheduleDocument): Promise<ScheduleComparison> => {
      return getClient().compare(current, other);
    },
    [getClient],
  );

  const versionDigest = useCallback(
    async (document: ScheduleDocument): Promise<VersionDigest> => {
      return getClient().versionDigest(document);
    },
    [getClient],
  );

  const analyzePeriod = useCallback(
    async (
      from: VersionDigest,
      to: VersionDigest,
      calendar: ScheduleCalendar,
    ): Promise<PeriodAnalysis> => {
      return getClient().analyzePeriod(from, to, calendar);
    },
    [getClient],
  );

  const finishMovements = useCallback(
    async (
      finishes: ReadonlyArray<WallClock | null>,
      calendar: ScheduleCalendar,
    ): Promise<Array<number | null>> => {
      return getClient().finishMovements(finishes, calendar);
    },
    [getClient],
  );

  const splitPeriod = useCallback(
    async (
      from: ScheduleDocument,
      to: ScheduleDocument,
      calendar: ScheduleCalendar,
    ): Promise<PeriodSplit> => {
      return getClient().splitPeriod(from, to, calendar, new Date().toISOString());
    },
    [getClient],
  );

  const progressCurves = useCallback(
    async (input: ProgressCurvesInput): Promise<ProgressCurves> => {
      return getClient().progressCurves(input);
    },
    [getClient],
  );

  return {
    solve,
    rollup,
    traceDrivingPath,
    progressAsPlanned,
    compare,
    versionDigest,
    analyzePeriod,
    finishMovements,
    splitPeriod,
    progressCurves,
    isCalculating,
  };
}
