import type { WallClock } from '@/data/schedule-types';
import type { ID } from '@/data/types';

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
