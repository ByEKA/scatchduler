import type { WallClock } from '@/data/schedule-types';
import type { ID, ISODate } from '@/data/types';

/** How many projects Home lists under Recent projects. */
export const RECENT_PROJECTS_LIMIT = 5;

// The only place query keys are built (spec §5.5). Every project key starts with
// ['projects', workspaceId], so invalidating that prefix refreshes both project lists and the
// Project ID checks of one workspace. A `workspaceId` of `undefined` only appears in the key of a
// query that is disabled until a workspace is known.
export const queryKeys = {
  /** Prefix of the auth queries; they survive a change of user (P2 spec §5.4). */
  auth: () => ['auth'] as const,
  /** The `/auth/callback` exchange for one callback URL (P2 spec §6.3). */
  authCallback: (href: string) => ['auth', 'callback', href] as const,
  me: () => ['me'] as const,
  subscription: () => ['subscription'] as const,
  workspaces: () => ['workspaces'] as const,
  /** Prefix of every project query in every workspace. */
  allProjects: () => ['projects'] as const,
  /** Prefix of every project query in one workspace. */
  projects: (workspaceId: ID) => ['projects', workspaceId] as const,
  recentProjects: (workspaceId: ID | undefined) => ['projects', workspaceId, 'recent'] as const,
  workspaceProjects: (workspaceId: ID | undefined) => ['projects', workspaceId, 'all'] as const,
  /** `code` is the trimmed, lower-cased Project ID, the form the repository compares. */
  projectCode: (workspaceId: ID | undefined, code: string) =>
    ['projects', workspaceId, 'code', code] as const,
  /** One project with its summary (P3 core spec §4.4). */
  project: (workspaceId: ID | undefined, projectId: ID | undefined) =>
    ['projects', workspaceId, 'detail', projectId] as const,
  /** Prefix of every schedule query in every project (P3 core spec §4.4). */
  allSchedules: () => ['schedules'] as const,
  /** Prefix of every schedule query of one project. */
  schedules: (projectId: ID) => ['schedules', projectId] as const,
  /** The schedules of one project, archived included. */
  projectSchedules: (projectId: ID | undefined) => ['schedules', projectId, 'list'] as const,
  /** One schedule's stored import report; it never changes in Phase 3 core (spec §4.4). */
  importReport: (scheduleId: ID | undefined) => ['import-report', scheduleId] as const,
  /** One schedule's materialized ScheduleDocument snapshot keyed by id and revision (P4 spec §4.2). */
  scheduleDocument: (scheduleId: ID | undefined, revision: number | undefined) =>
    ['schedule-document', scheduleId, revision] as const,
  /**
   * The Update progress dialog's preview of "as planned" progress (Release 1 R12).
   * `documentStamp` changes whenever the editor's document does, so a preview never outlives the
   * document it was computed from.
   */
  progressPreview: (
    scheduleId: ID,
    statusDate: WallClock,
    scope: 'selected' | 'all',
    documentStamp: number,
  ) => ['progress-preview', scheduleId, statusDate, scope, documentStamp] as const,
  /**
   * One schedule compared with another of its project (Release 1 R14–R18). The compared
   * schedule's revision and the open document's last calculation decide when it is computed again.
   */
  scheduleComparison: (
    scheduleId: ID,
    otherId: ID | null,
    otherRevision: number | undefined,
    calculatedAt: string | null,
  ) => ['schedule-comparison', scheduleId, otherId, otherRevision, calculatedAt] as const,
  /**
   * A compared schedule's never-calculated document, calculated in memory (Release 1 R16). It
   * depends only on the compared schedule, so every comparison with that revision reuses it. The
   * row's status date is in the key because an import that was never opened is parsed with it.
   */
  comparedScheduleSolve: (
    scheduleId: ID | null,
    revision: number | undefined,
    statusDate: ISODate | null,
  ) => ['compared-schedule-solve', scheduleId, revision, statusDate] as const,
  // The Dashboard's analyses (Release 2 spec §5.3, R25). A stamp is `memberStamp(schedule)`:
  // `${id}@${dataRevision}@${statusDate ?? ''}`, so a key changes whenever a member's stored
  // document or its row's status date does. `calendarStamp` is the latest member's stamp: the
  // analysis calendar is that member's default calendar (R6).
  /**
   * One member's version digest (§5.1), by its stamp. Switching tabs or periods never reloads it;
   * the document read for it isn't kept.
   */
  analysisDigest: (stamp: string) => ['analysis', 'digest', stamp] as const,
  /** One member's document as the analyses read it (R2, D15), for the split and the curves. */
  analysisDocument: (stamp: string) => ['analysis', 'document', stamp] as const,
  /** Every member's finish movement since the reference (R8), by the members' stamps in order. */
  analysisMovements: (stamps: readonly string[]) => ['analysis', 'movements', ...stamps] as const,
  /** The analysis of the period From → To (R8, R10–R12, R15, R17). */
  periodAnalysis: (fromStamp: string, toStamp: string, calendarStamp: string) =>
    ['analysis', 'period', fromStamp, toStamp, calendarStamp] as const,
  /** The progress and plan changes of the period From → To (R13). */
  periodSplit: (fromStamp: string, toStamp: string, calendarStamp: string) =>
    ['analysis', 'split', fromStamp, toStamp, calendarStamp] as const,
  /**
   * The progress curves of To against the reference (R18–R22). `pointsStamp` joins the stamps of
   * the members that give a point on the curve (R20).
   */
  progressCurves: (
    referenceStamp: string,
    toStamp: string,
    pointsStamp: string,
    calendarStamp: string,
  ) => ['analysis', 'curves', referenceStamp, toStamp, pointsStamp, calendarStamp] as const,
  /** Prefix of every program query. */
  allPrograms: () => ['programs'] as const,
  /** The programs of one workspace. */
  programs: (workspaceId: ID | undefined) => ['programs', workspaceId] as const,
  /** Prefix of every folder query. */
  allFolders: () => ['folders'] as const,
  /** The folders of one project. */
  folders: (projectId: ID | undefined) => ['folders', projectId] as const,
  /** Cross-workspace schedule library query. */
  library: () => ['library'] as const,
  /** The members of one workspace (P2 spec §6.3). */
  members: (workspaceId: ID) => ['members', workspaceId] as const,
  /** Prefix of every member query; a profile change refreshes them all. */
  membersAll: () => ['members'] as const,
  /** The pending invitations of one workspace. */
  invitations: (workspaceId: ID) => ['invitations', workspaceId] as const,
  sharedWithMe: () => ['shared-with-me'] as const,
  pendingTasks: () => ['tasks', 'pending'] as const,
};
