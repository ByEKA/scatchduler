import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useRepository } from '@/data/DataLayerProvider';
import type {
  PeriodAnalysis,
  PeriodSplit,
  ProgressCurves,
  ProgressCurvesInput,
  ScheduleDocument,
} from '@/data/schedule-types';
import { memberStamp, type AnalysisMember } from '@/hooks/analysis-members';
import { retryOnNewEngineClient } from '@/hooks/engine-retry';
import { queryKeys } from '@/hooks/query-keys';
import { prepareStoredMember, type AnalysisSeriesState } from '@/hooks/useAnalysisSeries';
import type { AnalysisEngine } from '@/hooks/useScheduleEngine';

/** `'idle'` while the hook is off or has no period to analyse. */
export type AnalysisStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Every key pins what its result depends on, so a result is never computed twice. */
const ANALYSIS_QUERY = {
  staleTime: Infinity,
  retry: retryOnNewEngineClient,
  retryDelay: 0,
} as const;

function stampOf(member: AnalysisMember | null): string {
  return member === null ? '' : memberStamp(member.schedule);
}

/** The stamp of the analysis calendar: the latest member's (R6). */
function calendarStampOf(series: AnalysisSeriesState): string {
  return stampOf(series.members.at(-1) ?? null);
}

function statusOf(
  active: boolean,
  queries: ReadonlyArray<UseQueryResult<unknown, unknown>>,
  result: UseQueryResult<unknown, unknown>,
): AnalysisStatus {
  if (!active) return 'idle';
  if (result.data !== undefined) return 'ready';
  if (queries.some((query) => query.isError)) return 'error';
  return 'loading';
}

/**
 * One member's document as the analyses read it (R2, D15), for the split and the curves. It is
 * cached by the member's stamp, so the reference, From and To are each read once. The query reads
 * its `signal`, so closing the page cancels it, and a cancelled load calls no engine.
 */
function useAnalysisDocument(
  engine: AnalysisEngine,
  member: AnalysisMember | null,
  enabled: boolean,
): UseQueryResult<ScheduleDocument, unknown> {
  const repository = useRepository();
  return useQuery({
    ...ANALYSIS_QUERY,
    queryKey: queryKeys.analysisDocument(stampOf(member)),
    enabled: enabled && member !== null,
    queryFn: async ({ signal }): Promise<ScheduleDocument> => {
      const prepared = await prepareStoredMember(repository, engine, member!.schedule, signal);
      // The member was usable when its digest was made; a document that no longer is fails here.
      if (!prepared.ok) throw new Error(`${member!.schedule.name} can no longer be analysed.`);
      return prepared.document;
    },
  });
}

/**
 * The analysis of the period From → To (R8, R10–R12, R15, R17), from the members' digests on the
 * analysis calendar. Cached by the members' stamps and the calendar's.
 */
export function usePeriodAnalysis(
  engine: AnalysisEngine,
  series: AnalysisSeriesState,
  from: AnalysisMember | null,
  to: AnalysisMember | null,
): { status: AnalysisStatus; analysis: PeriodAnalysis | null } {
  const calendar = series.analysisCalendar;
  const active = from !== null && to !== null && calendar !== null;
  const query = useQuery({
    ...ANALYSIS_QUERY,
    queryKey: queryKeys.periodAnalysis(stampOf(from), stampOf(to), calendarStampOf(series)),
    enabled: active,
    queryFn: () => engine.analyzePeriod(from!.digest, to!.digest, calendar!),
  });
  return {
    status: statusOf(active, [query], query),
    analysis: active ? (query.data ?? null) : null,
  };
}

/**
 * The period's finish movement split into progress and plan changes (R13). It reads the full
 * documents of From and To; `enabled: false` (another tab) leaves it idle.
 */
export function usePeriodSplit(
  engine: AnalysisEngine,
  series: AnalysisSeriesState,
  from: AnalysisMember | null,
  to: AnalysisMember | null,
  enabled: boolean,
): { status: AnalysisStatus; split: PeriodSplit | null } {
  const calendar = series.analysisCalendar;
  const active = enabled && from !== null && to !== null && calendar !== null;
  const fromDocument = useAnalysisDocument(engine, from, active);
  const toDocument = useAnalysisDocument(engine, to, active);
  const query = useQuery({
    ...ANALYSIS_QUERY,
    queryKey: queryKeys.periodSplit(stampOf(from), stampOf(to), calendarStampOf(series)),
    enabled: active && fromDocument.data !== undefined && toDocument.data !== undefined,
    queryFn: () => engine.splitPeriod(fromDocument.data!, toDocument.data!, calendar!),
  });
  return {
    status: statusOf(active, [fromDocument, toDocument, query], query),
    split: active ? (query.data ?? null) : null,
  };
}

/**
 * The progress curves of To against the reference (R18–R22). The points are the members whose
 * digest has a status date and a % complete, in series order (R20). It reads the full documents of
 * the reference and To; `enabled: false` (another tab) leaves it idle.
 */
export function useProgressCurves(
  engine: AnalysisEngine,
  series: AnalysisSeriesState,
  to: AnalysisMember | null,
  enabled: boolean,
): { status: AnalysisStatus; curves: ProgressCurves | null } {
  const calendar = series.analysisCalendar;
  const reference = series.members.find((member) => member.isReference) ?? null;
  const pointMembers = useMemo(
    () =>
      series.members.filter(
        (member) => member.digest.statusDate !== null && member.digest.percentComplete !== null,
      ),
    [series.members],
  );
  const active = enabled && reference !== null && to !== null && calendar !== null;
  const referenceDocument = useAnalysisDocument(engine, reference, active);
  const toDocument = useAnalysisDocument(engine, to, active);
  const query = useQuery({
    ...ANALYSIS_QUERY,
    queryKey: queryKeys.progressCurves(
      stampOf(reference),
      stampOf(to),
      pointMembers.map((member) => stampOf(member)).join(','),
      calendarStampOf(series),
    ),
    enabled: active && referenceDocument.data !== undefined && toDocument.data !== undefined,
    queryFn: () => {
      const input: ProgressCurvesInput = {
        reference: referenceDocument.data!,
        to: toDocument.data!,
        points: pointMembers.map((member) => ({
          scheduleId: member.schedule.id,
          statusDate: member.digest.statusDate!,
          percentComplete: member.digest.percentComplete!,
        })),
        analysisCalendar: calendar!,
      };
      return engine.progressCurves(input);
    },
  });
  return {
    status: statusOf(active, [referenceDocument, toDocument, query], query),
    curves: active ? (query.data ?? null) : null,
  };
}
