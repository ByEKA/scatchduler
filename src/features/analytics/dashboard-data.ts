import type {
  PeriodAnalysis,
  PeriodSplit,
  ProgressCurves,
  ScheduleCalendar,
} from '@/data/schedule-types';
import type { ID } from '@/data/types';
import type { AnalysisMember } from '@/hooks/analysis-members';
import type { AnalysisStatus } from '@/hooks/usePeriodAnalyses';

/**
 * What the Dashboard passes to the current tab (Release 2 spec §4.8): the series with at least two
 * usable members, the chosen period, and the analyses of that period. A tab whose analysis the page
 * doesn't run reads it as `'idle'` (the split on Critical path and Progress, the curves on Delays
 * and Critical path).
 */
export interface DashboardData {
  workspaceId: ID;
  project: { id: ID; code: string; name: string };
  /** The series in order; `[0]` is the reference (R1). */
  members: readonly AnalysisMember[];
  /** Each member's finish movement since the reference, on the analysis calendar (R8). */
  movements: ReadonlyArray<number | null>;
  /** The latest member's default calendar (R6). */
  analysisCalendar: ScheduleCalendar;
  from: AnalysisMember;
  to: AnalysisMember;
  period: { status: AnalysisStatus; analysis: PeriodAnalysis | null };
  split: { status: AnalysisStatus; split: PeriodSplit | null };
  curves: { status: AnalysisStatus; curves: ProgressCurves | null };
}
