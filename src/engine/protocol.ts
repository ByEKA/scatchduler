import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  DrivingPath,
  ProgressAsPlannedResult,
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
  | { id: number; op: 'versionDigest'; document: ScheduleDocument };

export type EngineResponse =
  | { id: number; ok: true; op: 'solve'; result: SolveResult }
  | { id: number; ok: true; op: 'rollup'; rollups: Record<string, ComputedWbsRollup> }
  | { id: number; ok: true; op: 'traceDrivingPath'; path: DrivingPath }
  | { id: number; ok: true; op: 'progressAsPlanned'; result: ProgressAsPlannedResult }
  | { id: number; ok: true; op: 'compare'; result: ScheduleComparison }
  | { id: number; ok: true; op: 'versionDigest'; digest: VersionDigest }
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
}
