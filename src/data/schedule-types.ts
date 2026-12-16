import type { ImportFormat, ISODate, ISODateTime } from '@/data/types';

/** Timezone-free civil wall-clock timestamp (`'YYYY-MM-DDTHH:mm'`), matching `src/import/model.ts`. */
export type WallClock = string;

export type ScheduleProfileId = 'p6' | 'msp' | 'default';
export type ProgressMode = 'retained_logic' | 'progress_override';
export type CalculationDisplayMode = 'as_imported' | 'calculated';
export type LagCalendarMode = 'predecessor' | 'successor' | 'elapsed_24h' | 'project_default';
export type CriticalDefinition = 'total_float' | 'longest_path';
/** A P6 scheduling option the engine can't calculate as the file asks, noted at import (P4 core D14). */
export type ScheduleSourceNote = 'p6_actual_dates' | 'p6_open_ends_critical';
export type ActivityType =
  'task' | 'start_milestone' | 'finish_milestone' | 'level_of_effort' | 'wbs_summary';
export type ActivityStatus = 'not_started' | 'in_progress' | 'completed';
export type ConstraintType =
  | 'start_on'
  | 'start_on_or_after'
  | 'start_on_or_before'
  | 'finish_on'
  | 'finish_on_or_after'
  | 'finish_on_or_before'
  | 'mandatory_start'
  | 'mandatory_finish'
  | 'as_late_as_possible';
export type RelationshipType = 'FS' | 'SS' | 'FF' | 'SF';

export interface ProfileRuleOverrides {
  statusDateFloorForUnstarted?: boolean;
  inProgressResumeMode?: 'p6_remaining_from_status' | 'msp_latest_of_status_logic_elapsed';
  completedLateDates?: 'keep_actuals' | 'recalculate';
  ssLagFromInProgress?: 'remaining_from_actual_start' | 'from_start';
  completedPredLag?: 'unelapsed_only' | 'full';
  totalFloatFormula?: 'finish_float' | 'min_start_finish' | 'start_float';
  freeFloatFloorZero?: boolean;
  finishMilestoneOnPredFinish?: boolean;
  alapBehavior?: 'within_free_float' | 'to_late_dates';
  progressOverrideLateSide?: 'ignore_link_to_started' | 'keep_late_logic';
}

export interface ScheduleSettings {
  profile: ScheduleProfileId;
  ruleOverrides: ProfileRuleOverrides;
  progressMode: ProgressMode;
  displayMode: CalculationDisplayMode;
  lagCalendar: LagCalendarMode;
  criticalDefinition: CriticalDefinition;
  criticalThresholdMinutes: number;
  nearCriticalThresholdMinutes: number;
  projectStart: WallClock | null;
  mustFinishBy: WallClock | null;
  statusDate: WallClock | null;
  defaultCalendarId: string;
  autoCalculate: boolean;
  /** Source options calculated differently from the file (D14); absent when there are none. */
  sourceNotes?: ScheduleSourceNote[];
}

export interface ScheduleCalendarPeriod {
  start: number;
  finish: number;
}

export interface ScheduleCalendar {
  id: string;
  name: string;
  kind: 'project' | 'global' | 'resource' | 'task';
  /** 7 entries, 0 = Sunday; minutes 0–1440. */
  week: ScheduleCalendarPeriod[][];
  exceptions: Array<{ date: ISODate; periods: ScheduleCalendarPeriod[] }>;
  hoursPerDay: number;
  hoursPerWeek: number | null;
  hoursPerMonth: number | null;
  hoursPerYear: number | null;
}

export interface ScheduleWbsNode {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  order: number;
}

export interface SourceDateRecord {
  planned: { start: WallClock | null; finish: WallClock | null };
  early: { start: WallClock | null; finish: WallClock | null };
  late: { start: WallClock | null; finish: WallClock | null };
  remaining: { start: WallClock | null; finish: WallClock | null };
  totalFloat: number | null;
  freeFloat: number | null;
}

export interface ScheduleActivity {
  id: string;
  code: string;
  name: string;
  wbsId: string | null;
  calendarId: string;
  type: ActivityType;
  order: number;
  originalDuration: number;
  remainingDuration: number;
  status: ActivityStatus;
  actualStart: WallClock | null;
  actualFinish: WallClock | null;
  percent: {
    duration: number | null;
    physical: number | null;
    type: 'duration' | 'physical' | 'units';
  };
  constraint: { type: ConstraintType; date: WallClock | null } | null;
  secondaryConstraint: { type: ConstraintType; date: WallClock | null } | null;
  notes: string | null;
  flags: { manual: boolean; elapsed: boolean; resourceDependent: boolean };
  keys: { taskId: string | null; uid: string | null; guid: string | null };
  /** Preserved verbatim from import for "As imported" display and oracle checks; null for user-created tasks. */
  sourceDates: SourceDateRecord | null;
}

/** The activity fields a progress edit changes (P4 core D13; R5–R11). */
export type ProgressChanges = Pick<
  ScheduleActivity,
  'status' | 'actualStart' | 'actualFinish' | 'remainingDuration' | 'percent'
>;

/**
 * The engine's "as planned" progress for a new status date (R11, spec §5.1): `changes` holds only
 * the activities that change. WBS summaries, level-of-effort activities, completed activities and
 * activities left as they are count as `unchanged`.
 */
export interface ProgressAsPlannedResult {
  changes: Record<string, ProgressChanges>;
  counts: { completed: number; inProgress: number; unchanged: number };
}

/**
 * One activity compared with its match in another schedule (R16, R17, spec §5.1). The baseline
 * dates are the other schedule's shown dates. Variances are working minutes on the current
 * activity's calendar, signed as in P6: working time from the current date to the baseline date,
 * so negative means later than the baseline. A variance is `null` when either date is missing.
 */
export interface ActivityComparison {
  baselineStart: WallClock | null;
  baselineFinish: WallClock | null;
  startVariance: number | null;
  finishVariance: number | null;
}

/**
 * A schedule compared with another by activity code (R15–R18, spec §5.1). `activities` is keyed by
 * the current activity id and lists matched activities only. `added` counts current activities
 * without a match, `removed` the other schedule's codes without a match, and `duplicateCodes` the
 * distinct codes that appear more than once on either side. `baselineFinish` and `forecastFinish`
 * are the latest shown finish of the other and the current schedule, WBS summaries left out
 * (Release 2 D25); `finishVariance` is measured
 * on the current schedule's default calendar, signed as the activity variances.
 */
export interface ScheduleComparison {
  activities: Record<string, ActivityComparison>;
  added: number;
  removed: number;
  duplicateCodes: number;
  baselineFinish: WallClock | null;
  forecastFinish: WallClock | null;
  finishVariance: number | null;
}

export interface ScheduleRelationship {
  id: string;
  predecessorId: string;
  successorId: string;
  type: RelationshipType;
  lagMinutes: number;
  lagElapsed: boolean;
}

export type DriverReason =
  | { kind: 'predecessor'; relationshipId: string; predecessorId: string }
  | { kind: 'constraint'; constraint: ConstraintType }
  | { kind: 'status_date' }
  | { kind: 'project_start' }
  | { kind: 'actual' };

export interface ComputedActivityResult {
  earlyStart: WallClock;
  earlyFinish: WallClock;
  lateStart: WallClock;
  lateFinish: WallClock;
  totalFloat: number;
  freeFloat: number;
  isCritical: boolean;
  isNearCritical: boolean;
  isLongestPath: boolean;
  driver: DriverReason;
}

export interface ComputedRelationshipResult {
  freeFloat: number;
  isDriving: boolean;
}

export interface ComputedWbsRollup {
  start: WallClock | null;
  finish: WallClock | null;
  durationMinutes: number;
  percentComplete: number | null;
  activityCount: number;
  hasCritical: boolean;
}

export interface SolverWarning {
  code:
    | 'OUT_OF_SEQUENCE'
    | 'NEGATIVE_FLOAT'
    | 'MISSED_MUST_FINISH_BY'
    | 'CONSTRAINT_VIOLATED'
    | 'TRUNCATED_LEAD'
    | 'LOE_UNBOUNDED'
    | 'MISSING_ACTUAL_DATE';
  activityId: string | null;
  relationshipId: string | null;
  message: string;
}

export interface ComputedScheduleSummary {
  calculatedAt: ISODateTime;
  durationMs: number;
  projectStart: WallClock | null;
  projectFinish: WallClock | null;
  activities: Record<string, ComputedActivityResult>;
  relationships: Record<string, ComputedRelationshipResult>;
  wbsRollups: Record<string, ComputedWbsRollup>;
  warnings: SolverWarning[];
  /**
   * The status date the solve used (spec §5.1). A stored summary from before this field existed
   * lacks it and counts as matching the current status date.
   */
  statusDate?: WallClock | null;
  /** Every activity except WBS summaries rolled up to the project (R30); `null` without activities. */
  projectRollup?: ComputedWbsRollup | null;
  /** Saved while the dates needed calculating (Release 2 R35); a solve never sets it. */
  savedStale?: true;
}

export interface ScheduleDocument {
  schemaVersion: 1;
  sourceFormat: ImportFormat | null;
  settings: ScheduleSettings;
  calendars: ScheduleCalendar[];
  wbs: ScheduleWbsNode[];
  activities: ScheduleActivity[];
  relationships: ScheduleRelationship[];
  /** Last successful engine solve cached in the snapshot so calculated schedules paint immediately on open. */
  computed: ComputedScheduleSummary | null;
}

export type SolverError =
  | { code: 'SCHEDULE_CYCLE'; cycleIds: string[]; cycleCodes: string[]; message: string }
  | { code: 'CALENDAR_NO_WORKING_TIME'; calendarId: string; message: string };

export type SolveResult =
  { ok: true; summary: ComputedScheduleSummary } | { ok: false; error: SolverError };

export interface DrivingPath {
  activityIds: string[];
  relationshipIds: string[];
  hops: number;
}

export const SCHEDULE_DOCUMENT_SCHEMA_VERSION = 1;
export const MAX_SCHEDULE_ACTIVITIES = 50_000;
export const MAX_SCHEDULE_RELATIONSHIPS = 150_000;

// --- Insight analytics (Release 2) -----------------------------------------------------------
// The types the Dashboard's analyses share (Release 2 spec §5.1).

/**
 * One activity of a version as the analyses read it (Release 2 R5, spec §5.1): the shown values,
 * so the dashboard agrees with the grid. `key` is the code trimmed and lower-cased (`codeKey`).
 */
export interface DigestActivity {
  /** The activity's id in this version (R28). */
  id: string;
  /** `codeKey(code)`: the code trimmed and lower-cased (R5). */
  key: string;
  code: string;
  name: string;
  type: ActivityType;
  status: ActivityStatus;
  /** The calendar resolved as the solve resolves it; `null` is the 24-hour calendar. */
  calendarId: string | null;
  calendarName: string | null;
  elapsed: boolean;
  /** The resolved calendar's hours per day; 24 when elapsed or without a calendar. */
  hoursPerDay: number;
  originalDuration: number;
  remainingDuration: number;
  /** 0–100, as the project rollup reads it (`activityRollupPercent`). */
  percent: number;
  actualStart: WallClock | null;
  actualFinish: WallClock | null;
  /** The shown dates (`activityDisplayDates`). */
  start: WallClock | null;
  finish: WallClock | null;
  /** The shown late dates (`activityLateDates`). */
  lateStart: WallClock | null;
  lateFinish: WallClock | null;
  /** The grid's float rule (`activityFloat`). */
  totalFloat: number | null;
  isCritical: boolean;
  isNearCritical: boolean;
  /**
   * `${type}@${date ?? ''}` of the primary constraint, `|`, then the same for the secondary one
   * (empty when absent); `null` when the activity has neither.
   */
  constraintKey: string | null;
  /** Sorted `${codeKey(predecessor code)}:${type}:${lagMinutes}` strings. */
  predecessorKeys: string[];
}

/**
 * Everything the period and trend figures need from one version (Release 2 spec §5.1), so the full
 * document can be dropped once the digest exists.
 */
export interface VersionDigest {
  /** The document's `settings.statusDate` (R2). */
  statusDate: WallClock | null;
  /** The latest shown finish, WBS summaries left out (Release 1 R18, Release 2 D25). */
  forecastFinish: WallClock | null;
  /** The project rollup's % complete. */
  percentComplete: number | null;
  calendars: ScheduleCalendar[];
  /** The default calendar resolved as the solve resolves it (R6). */
  defaultCalendar: ScheduleCalendar;
  /** The first occurrence of each code key, WBS summaries left out, in document order. */
  activities: DigestActivity[];
  /** The code keys that appear more than once among the activities the digest covers. */
  duplicateCodes: number;
}

/** A change between a period's From and To that the drivers table tags an activity with (R10). */
export type ChangeTag =
  | 'added'
  | 'started_late'
  | 'finished_late'
  | 'duration_changed'
  | 'logic_changed'
  | 'constraint_changed'
  | 'calendar_changed';

/** One of To's activities in a period (R10, R12), WBS summaries left out. */
export interface PeriodActivity {
  key: string;
  id: string;
  code: string;
  name: string;
  /** To's type. */
  type: ActivityType;
  /** To's status. */
  status: ActivityStatus;
  /** From's shown finish; `null` for an added activity. */
  finishBefore: WallClock | null;
  /** To's shown finish. */
  finishNow: WallClock | null;
  /**
   * Working minutes from `finishNow` to `finishBefore` on To's activity calendar, negative when
   * later; `null` when added, when a finish is missing or when the calendar has no working time.
   */
  slip: number | null;
  floatBefore: number | null;
  floatNow: number | null;
  criticalBefore: boolean;
  criticalNow: boolean;
  nearCriticalNow: boolean;
  /** Hours per day of To's activity calendar. */
  hoursPerDay: number;
  /** The tags that apply, in `ChangeTag`'s order. */
  tags: ChangeTag[];
}

/** One of From's activities without a match in To (R10). */
export interface RemovedActivity {
  key: string;
  id: string;
  code: string;
  name: string;
  finishBefore: WallClock | null;
  floatBefore: number | null;
  criticalBefore: boolean;
  /** Hours per day of From's activity calendar. */
  hoursPerDay: number;
}

/** Why an activity joined or left the critical path (R15). */
export type CriticalReason =
  'added' | 'now_critical' | 'completed' | 'removed' | 'no_longer_critical';

/**
 * One row of the critical-path change (R15, R16). `side` says whose activity it is: `'from'` only
 * for a removed activity, whose values come from From.
 */
export interface CriticalChange {
  key: string;
  side: 'from' | 'to';
  id: string;
  code: string;
  name: string;
  floatBefore: number | null;
  floatNow: number | null;
  finishNow: WallClock | null;
  /** `null` for "Still critical". */
  reason: CriticalReason | null;
  hoursPerDay: number;
}

/** An activity whose total float fell during the period (R17). */
export interface FloatErosion {
  key: string;
  id: string;
  code: string;
  name: string;
  floatBefore: number;
  floatNow: number;
  /** `floatNow − floatBefore`, always negative. */
  change: number;
  criticalNow: boolean;
  hoursPerDay: number;
}

/** The change counts above the drivers table (R11). */
export interface PeriodCounts {
  added: number;
  removed: number;
  durationChanged: number;
  logicChanged: number;
  constraintChanged: number;
  calendarChanged: number;
  startedLate: number;
  finishedLate: number;
}

/** What changed between a period's From and To (R8, R10–R12, R15, R17). */
export interface PeriodAnalysis {
  /**
   * Working minutes from To's forecast finish to From's on the analysis calendar, negative when
   * later (R8); `null` when a finish is missing or the calendar has no working time.
   */
  movement: number | null;
  /** One per To activity, in To's order. */
  activities: PeriodActivity[];
  removed: RemovedActivity[];
  counts: PeriodCounts;
  critical: {
    before: number;
    now: number;
    joined: CriticalChange[];
    left: CriticalChange[];
    still: CriticalChange[];
  };
  /** At most 20, most negative change first. */
  floatErosion: FloatErosion[];
}

/**
 * A period's finish movement split into progress and plan changes (R13), in working minutes on the
 * analysis calendar, signed as the movement: negative means later. `progress + planChanges` equals
 * the movement. `engineFinishGap` is the working time from this app's calculated finish of From to
 * the finish From shows (negative when the app's finish is later); `null` when either is missing,
 * which `splitPeriod` reports as `ok: false` instead. `ok: false` carries why the split isn't
 * available: the solver's message, or one of the split's own.
 */
export type PeriodSplit =
  | { ok: true; progress: number; planChanges: number; engineFinishGap: number | null }
  | { ok: false; message: string };

/**
 * What the progress curves are drawn from (R18–R22): the reference (planned curves), To (forecast,
 * deviation and BEI), each member's actual point (R20) and the analysis calendar (R6).
 */
export interface ProgressCurvesInput {
  reference: ScheduleDocument;
  to: ScheduleDocument;
  /** One per member with a status date and a % complete, in series order (R20). */
  points: ReadonlyArray<{ scheduleId: string; statusDate: WallClock; percentComplete: number }>;
  analysisCalendar: ScheduleCalendar;
}

/**
 * The curves at one sample time (R19, R21), in duration-weighted % complete (0–100). `late` is
 * `null` when the reference has no late dates; `forecast` is `null` before To's status date, or
 * when To has no status date or no weight.
 */
export interface CurveSample {
  t: WallClock;
  early: number;
  late: number | null;
  forecast: number | null;
}

/**
 * The deviation at one status date (R22), computed exactly. Planned values, `difference` and the
 * position are `null` when the reference has no weight; `plannedLate` also when it has no late
 * dates. `positionMinutes` is the working time from the status date to `positionDate` (T) on the
 * analysis calendar, negative when behind; `null` when T doesn't exist or the analysis calendar
 * has no working time.
 */
export interface CurveDeviation {
  statusDate: WallClock;
  plannedEarly: number | null;
  plannedLate: number | null;
  actual: number;
  /** `actual − plannedEarly`, unrounded. */
  difference: number | null;
  positionMinutes: number | null;
  positionDate: WallClock | null;
}

/** The deviation at one member's status date, with that member's actual point (R22). */
export interface MemberDeviation extends CurveDeviation {
  scheduleId: string;
}

/** A task or milestone due by To's status date in the reference and not completed in To (R22). */
export interface DueNotFinished {
  /** `codeKey(code)`. */
  key: string;
  /** To's activity. */
  id: string;
  code: string;
  name: string;
  /** The reference's shown finish. */
  baselineFinish: WallClock | null;
  /** To's shown finish. */
  finishNow: WallClock | null;
  /** To's status. */
  status: ActivityStatus;
}

/** The progress curves, the deviation and BEI of a period's To against the reference (R18–R22). */
export interface ProgressCurves {
  /** At 00:00 of each day of the range (weekly beyond 4,000 days); `[]` when totalWeight is 0. */
  samples: CurveSample[];
  /** False when no reference activity has late dates; `late` is then `null` everywhere. */
  hasLateDates: boolean;
  /** Σ original durations of the reference (R18), WBS summaries left out. */
  totalWeight: number;
  /** F at To's status date; `null` without To's status date or without weight in To. */
  forecastStart: { t: WallClock; value: number } | null;
  /** At To's status date, with To's rollup %; `null` without either. */
  deviation: CurveDeviation | null;
  /** One per point, in points order. */
  members: MemberDeviation[];
  /** `value` is finished / due, `null` when due is 0; `null` without To's status date (D18). */
  bei: { due: number; finished: number; value: number | null } | null;
  /** At most 200, by baseline finish, then code. */
  dueNotFinished: DueNotFinished[];
  dueNotFinishedTotal: number;
}
