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
import type { ISODate, ISODateTime } from '@/data/types';

export interface MaterializeOptions {
  scheduleStatusDate: ISODate | null;
}

export const NO_CALCULATED_SCHEDULE = 'No calculated schedule available.';

/**
 * Typed request/response protocol for `src/engine/worker.ts` (spec §5.6).
 */
export type EngineRequest =
  | { id: number; op: 'solve'; document: ScheduleDocument; calculatedAt: ISODateTime }
  | {
      id: number;
      op: 'rollup';
      document: ScheduleDocument;
      summary: ComputedScheduleSummary | null;
    }
  | { id: number; op: 'traceDrivingPath'; activityId: string }
  | {
      id: number;
      op: 'progressAsPlanned';
      document: ScheduleDocument;
      activityIds: readonly string[] | 'all';
      statusDate: WallClock;
    }
  | { id: number; op: 'compare'; current: ScheduleDocument; other: ScheduleDocument }
  | { id: number; op: 'versionDigest'; document: ScheduleDocument }
  | {
      id: number;
      op: 'analyzePeriod';
      from: VersionDigest;
      to: VersionDigest;
      analysisCalendar: ScheduleCalendar;
    }
  | {
      id: number;
      op: 'finishMovements';
      finishes: ReadonlyArray<WallClock | null>;
      analysisCalendar: ScheduleCalendar;
    }
  | {
      id: number;
      op: 'splitPeriod';
      from: ScheduleDocument;
      to: ScheduleDocument;
      analysisCalendar: ScheduleCalendar;
      calculatedAt: ISODateTime;
    }
  | { id: number; op: 'progressCurves'; input: ProgressCurvesInput };

export type EngineResponse =
  | { id: number; ok: true; op: 'solve'; result: SolveResult }
  | { id: number; ok: true; op: 'rollup'; rollups: Record<string, ComputedWbsRollup> }
  | { id: number; ok: true; op: 'traceDrivingPath'; path: DrivingPath }
  | { id: number; ok: true; op: 'progressAsPlanned'; result: ProgressAsPlannedResult }
  | { id: number; ok: true; op: 'compare'; result: ScheduleComparison }
  | { id: number; ok: true; op: 'versionDigest'; digest: VersionDigest }
  | { id: number; ok: true; op: 'analyzePeriod'; analysis: PeriodAnalysis }
  | { id: number; ok: true; op: 'finishMovements'; movements: Array<number | null> }
  | { id: number; ok: true; op: 'splitPeriod'; split: PeriodSplit }
  | { id: number; ok: true; op: 'progressCurves'; curves: ProgressCurves }
  | { id: number; ok: false; message: string };

export interface EngineSession {
  solve(document: ScheduleDocument, calculatedAt: ISODateTime): Promise<SolveResult>;
  rollup(
    document: ScheduleDocument,
    summary: ComputedScheduleSummary | null,
  ): Promise<Record<string, ComputedWbsRollup>>;
  traceDrivingPath(activityId: string): Promise<DrivingPath>;
  /** Stateless: progresses activities as planned up to a new status date (R11, R13). */
  progressAsPlanned(
    document: ScheduleDocument,
    activityIds: readonly string[] | 'all',
    statusDate: WallClock,
  ): Promise<ProgressAsPlannedResult>;
  /** Stateless: compares a schedule with another by activity code (R15–R18). */
  compare(current: ScheduleDocument, other: ScheduleDocument): Promise<ScheduleComparison>;
  /** Stateless: reduces a version to what the analyses need (Release 2 R5, §5.1). */
  versionDigest(document: ScheduleDocument): Promise<VersionDigest>;
  /** Stateless: what changed between two versions (Release 2 R8, R10–R12, R15, R17). */
  analyzePeriod(
    from: VersionDigest,
    to: VersionDigest,
    analysisCalendar: ScheduleCalendar,
  ): Promise<PeriodAnalysis>;
  /** Stateless: each finish measured against the first one (Release 2 R8, R31 b). */
  finishMovements(
    finishes: ReadonlyArray<WallClock | null>,
    analysisCalendar: ScheduleCalendar,
  ): Promise<Array<number | null>>;
  /** Stateless: a period's movement split into progress and plan changes (Release 2 R13). */
  splitPeriod(
    from: ScheduleDocument,
    to: ScheduleDocument,
    analysisCalendar: ScheduleCalendar,
    calculatedAt: ISODateTime,
  ): Promise<PeriodSplit>;
  /** Stateless: the progress curves, deviation and BEI of To against the reference (R18–R22). */
  progressCurves(input: ProgressCurvesInput): Promise<ProgressCurves>;
}
