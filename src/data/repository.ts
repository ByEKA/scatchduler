import type { CalculationDisplayMode, ScheduleDocument } from './schedule-types';
import type {
  BaselineFlag,
  Folder,
  ID,
  ISODate,
  ImportMapping,
  ImportReport,
  InviteResult,
  LibraryData,
  Program,
  Project,
  ProjectAttributes,
  ProjectClient,
  ProjectLocation,
  ProjectSummary,
  Role,
  Schedule,
  ScheduleLock,
  SharedScheduleRow,
  Subscription,
  Task,
  User,
  Workspace,
  WorkspaceInvitation,
  WorkspaceMember,
  WorkspaceSummary,
} from './types';

export interface NewProjectInput {
  workspaceId: ID;
  programId?: ID | null;
  code: string;
  name: string;
  description: string | null;
  coverImage: File | null; // adapter stores it (mock: data URL, Supabase: Storage upload)
  statusDate: ISODate | null;
  attributes: ProjectAttributes;
  client: ProjectClient;
  location: ProjectLocation;
}

/** What `updateProject` does with the cover: keep it, remove it, or replace it with the file. */
export type CoverChange = 'keep' | 'remove' | File;

export interface UpdateProjectInput {
  projectId: ID;
  programId?: ID | null;
  code: string;
  name: string;
  description: string | null;
  cover: CoverChange;
  statusDate?: ISODate | null; // left out while the project has a current schedule (R6)
  attributes: ProjectAttributes;
  client: ProjectClient;
  location: ProjectLocation;
}

export interface NewScheduleInput {
  projectId: ID;
  folderId?: ID | null;
  name: string;
  code: string; // trimmed by the adapter; required and unique in the project, ignoring case (R8)
}

/** One import (spec §4.2, §5.8). */
export interface ImportScheduleInput {
  projectId: ID;
  folderId?: ID | null;
  name: string;
  code: string; // as NewScheduleInput's
  file: File; // the original, as the user chose it
  /** From the worker's `pack`: the file gzipped for xer, mspdi and csv; the file itself for xlsx. */
  stored: Blob;
  /** Gzipped initial `ScheduleDocument` snapshot built during the import commit step (P4 spec §4.2). */
  dataStored: Blob;
  calculationMode: CalculationDisplayMode;
  statusDate: ISODate | null; // null takes the project's (P2)
  activityCount: number; // the accepted activities
  sourceProjectCode: string | null;
  mapping: ImportMapping;
  /** The stored report (spec §5.10); its parserVersion, format and file.sha256 are stored too. */
  report: ImportReport;
}

export interface CopyScheduleInput {
  scheduleId: ID;
  name: string;
  code: string;
  folderId?: ID | null;
}

/** The next update of a schedule, started in one step (Release 1 R19–R21). */
export interface StartScheduleUpdateInput {
  scheduleId: ID;
  name: string;
  code: string;
  statusDate: ISODate;
  updateNumber: number;
  makeCurrent: boolean;
}

/** One save of the Schedule details dialog. */
export interface UpdateScheduleDetailsInput {
  scheduleId: ID;
  name: string;
  code: string;
  statusDate: ISODate | null;
  notes: string | null;
  baseline: BaselineFlag;
  updateNumber: number | null;
}

export interface NewTeamWorkspaceInput {
  name: string;
}

export interface MaterializeScheduleInput {
  scheduleId: ID;
  document: ScheduleDocument;
}

export interface SaveScheduleDocumentInput {
  scheduleId: ID;
  expectedRevision: number;
  document: ScheduleDocument;
}

export interface DataRepository {
  getCurrentUser(): Promise<User>;
  getSubscription(): Promise<Subscription>;

  /** Personal workspace first, then team workspaces by name (A→Z). */
  listWorkspaces(): Promise<WorkspaceSummary[]>;
  createTeamWorkspace(input: NewTeamWorkspaceInput): Promise<Workspace>;

  /** Workspace programs, sorted by name (Turkish alphabetical), then oldest first, then by id (R1). */
  listPrograms(workspaceId: ID): Promise<Program[]>;
  createProgram(input: { workspaceId: ID; name: string }): Promise<Program>;
  renameProgram(input: { programId: ID; name: string }): Promise<Program>;
  deleteProgram(programId: ID): Promise<void>;

  /** All projects of a workspace, updatedAt descending. */
  listProjects(workspaceId: ID): Promise<ProjectSummary[]>;
  /** First `limit` items of listProjects(workspaceId). */
  listRecentProjects(workspaceId: ID, limit: number): Promise<ProjectSummary[]>;
  /** Case-insensitive, trimmed comparison against existing codes in the workspace. */
  isProjectCodeAvailable(workspaceId: ID, code: string): Promise<boolean>;
  /**
   * Rejects with RepositoryError('conflict') when the code is taken, and 'validation' when a
   * status, stage, type or sector is outside its list or the coordinates aren't a valid pair.
   */
  createProject(input: NewProjectInput): Promise<Project>;
  /** 'not_found' "Project not found" when unknown (or hidden by RLS, Supabase only; D34). */
  getProject(projectId: ID): Promise<ProjectSummary>;
  /**
   * Editors and owners; viewers 'forbidden', unknown (or hidden) projects 'not_found'. Checks the
   * values as `createProject` does; a code another project of the workspace has is 'conflict'
   * "This ID is already used in this workspace". Leaves the status date alone when the input has
   * none; while the project has a current schedule, a status date different from that schedule's
   * is 'validation' "The status date follows the current schedule." (R6). Sets `updatedAt` to now.
   */
  updateProject(input: UpdateProjectInput): Promise<Project>;
  /**
   * Owners only (R10, R12): everyone else, share recipients included, 'forbidden'; unknown (or
   * hidden) projects 'not_found' "Project not found". Deletes the project with its schedules and
   * their shares in one write, keeps its tasks without a project, and then removes its stored
   * originals and cover (best effort).
   */
  deleteProject(projectId: ID): Promise<void>;

  /** Project folders, sorted by name (Turkish alphabetical), then oldest first, then by id (R3). */
  listFolders(projectId: ID): Promise<Folder[]>;
  createFolder(input: { projectId: ID; parentId?: ID | null; name: string }): Promise<Folder>;
  renameFolder(input: { folderId: ID; name: string }): Promise<Folder>;
  /**
   * Editors and owners (R3). Always succeeds (D5): child folders and schedules move to the parent
   * (R4); a moved folder whose name clashes there, or with the deleted folder, becomes
   * "{name} (2)", "{name} (3)", … the lowest free number.
   */
  deleteFolder(folderId: ID): Promise<void>;
  moveSchedulesToFolder(input: { scheduleIds: ID[]; folderId: ID | null }): Promise<void>;

  /**
   * Both set the parent project's updatedAt to now. A blank or malformed code rejects
   * 'validation', a code the project already uses (ignoring case) 'conflict' (R8). The first
   * schedule of a project becomes its current one (R1).
   */
  createSchedule(input: NewScheduleInput): Promise<Schedule>;
  /**
   * Keeps the original file, and with a report its format, activity count, status date (`null`
   * takes the project's), source project code, mapping and report (spec §5.8).
   */
  importSchedule(input: ImportScheduleInput): Promise<Schedule>;
  /** Duplicates a schedule with its snapshot and import metadata into the same project (R6). */
  copySchedule(input: CopyScheduleInput): Promise<Schedule>;
  /**
   * Starts the next update of a schedule in one write (Release 1 R21, D13): copies it as
   * `copySchedule` does into the source's folder, without a baseline, then sets the status date
   * and the update number and, with `makeCurrent`, makes the copy current (the project's status
   * date follows it, R6). Checks, in this order: an unknown (or hidden) source 'not_found'
   * "Schedule not found"; viewers 'forbidden'; then 'validation' for an archived source "Restore
   * this schedule before starting an update.", a trimmed name over 80 characters "Use 80
   * characters or fewer.", no status date "Enter the status date.", a status date not after the
   * source's "Choose a status date after the one this update starts from." and an update number
   * outside 1–999 "Enter an update number from 1 to 999."; then `copySchedule`'s name and code
   * checks; a number another schedule of the project holds is 'conflict' "This update number is
   * already used in this project.". A failure leaves no copy.
   */
  startScheduleUpdate(input: StartScheduleUpdateInput): Promise<Schedule>;
  /**
   * The project's schedules, archived included: status date descending with undated ones last,
   * then newest created, then by id. An unknown (or hidden) project gives `[]`.
   */
  listSchedules(projectId: ID): Promise<Schedule[]>;
  /**
   * Editors and owners (viewers 'forbidden'); an unknown schedule is 'validation' "Some schedules
   * are no longer available. Refresh and try again.". Saves name, code (R8), status date, notes,
   * baseline (R5) and update number (R7) and sets `updatedAt` to now (R11); when the schedule is
   * current, the project's status date follows it (R6).
   */
  updateScheduleDetails(input: UpdateScheduleDetailsInput): Promise<Schedule>;
  /**
   * Editors and owners move the project's current flag to this schedule (R1); an archived one is
   * refused (R4), an unknown one as in `updateScheduleDetails`. `updatedAt` stays (R11); the
   * project takes the schedule's status date (R6).
   */
  setCurrentSchedule(scheduleId: ID): Promise<void>;
  /**
   * Editors and owners archive or restore 1–500 schedules of one project, all or nothing (R9):
   * more than 500 distinct ids are 'validation' "Select 500 schedules or fewer.", schedules of
   * more than one project "Select schedules from one project.", an id that names no schedule
   * "Some schedules are no longer available. Refresh and try again."; viewers 'forbidden'. The
   * current schedule is never archived (R2). An archived schedule keeps its first archive time,
   * a restored one gets `archivedAt: null`, and every named schedule gets `updatedAt` now (R11).
   * An empty list does nothing.
   */
  setSchedulesArchived(input: { scheduleIds: ID[]; archived: boolean }): Promise<void>;
  /**
   * Owners only (R10; editors and viewers 'forbidden') delete 1–500 schedules of one project with
   * their shares, all or nothing, with R9's checks and copy as in `setSchedulesArchived`. A delete
   * never leaves the project with schedules but no current one (R3, checked on the state after
   * the whole delete). The stored originals are removed afterwards (best effort). An empty list
   * does nothing.
   */
  deleteSchedules(scheduleIds: ID[]): Promise<void>;
  /**
   * The stored import report (spec §5.8, §5.10); `null` for blank schedules and imports without
   * one (P2-era). An unknown schedule (or one RLS hides, Supabase only; D34) is 'not_found'
   * "Schedule not found".
   */
  getImportReport(scheduleId: ID): Promise<ImportReport | null>;
  /** The stored mapping P4 reads the original with (P4 hand-over); the same nulls and errors. */
  getImportMapping(scheduleId: ID): Promise<ImportMapping | null>;
  /**
   * The original bytes under the original name (P4 hand-over). A schedule without a stored file
   * is 'validation' "This schedule has no original file."; an unknown one 'not_found'.
   */
  getScheduleSourceFile(scheduleId: ID): Promise<File>;
  /**
   * Downloads and decodes the schedule's gzipped `ScheduleDocument` snapshot; `{ document: null,
   * dataRevision: 0 }` when unmaterialized; `'not_found'` for unknown or hidden schedules.
   */
  getScheduleDocument(
    scheduleId: ID,
  ): Promise<{ document: ScheduleDocument | null; dataRevision: number }>;
  /**
   * Stores the initial snapshot for an unmaterialized schedule (R7: editors/owners only,
   * idempotent once materialized, leaves `updatedAt` unchanged).
   */
  materializeScheduleDocument(input: MaterializeScheduleInput): Promise<{ dataRevision: number }>;
  /**
   * Uploads a new snapshot and commits atomically (R5–R9): requires an active lock held by the
   * caller and `expectedRevision` matching `data_revision`; removes superseded snapshot best effort.
   */
  saveScheduleDocument(
    input: SaveScheduleDocumentInput,
  ): Promise<{ schedule: Schedule; dataRevision: number }>;
  /** Acquires or refreshes a 15-minute exclusive edit lock (R1, R2, R3, R4). */
  acquireScheduleLock(scheduleId: ID): Promise<ScheduleLock>;
  /** Extends the caller's active edit lock by 15 minutes (R2, R3). */
  renewScheduleLock(scheduleId: ID): Promise<ScheduleLock>;
  /** Releases the caller's own lock (R3). */
  releaseScheduleLock(scheduleId: ID): Promise<void>;
  /** Workspace owners only: forcibly clears another user's lock (R3). */
  forceReleaseScheduleLock(scheduleId: ID): Promise<void>;

  /** sharedAt descending. */
  listSharedWithMe(): Promise<SharedScheduleRow[]>;
  /** Cross-workspace schedule library data for all member workspaces and shared schedules (R7). */
  getLibraryData(): Promise<LibraryData>;

  /** Tasks with done === false: dueDate ascending (nulls last), then createdAt ascending. */
  listPendingTasks(): Promise<Task[]>;
  setTaskDone(taskId: ID, done: boolean): Promise<Task>;

  /** Owners first, then editors, then viewers; by name within a role (shared comparator). */
  listMembers(workspaceId: ID): Promise<WorkspaceMember[]>;
  /** Pending invitations, newest first; an empty list for non-owners. */
  listInvitations(workspaceId: ID): Promise<WorkspaceInvitation[]>;
  /** Rejects 'forbidden' (not an owner), 'validation' (personal workspace), 'conflict' (already a member). */
  inviteMember(input: { workspaceId: ID; email: string; role: Role }): Promise<InviteResult>;
  revokeInvitation(invitationId: ID): Promise<void>;
  /** Both reject 'validation' with "A workspace needs at least one owner." when no owner would remain. */
  updateMemberRole(input: { workspaceId: ID; userId: ID; role: Role }): Promise<void>;
  removeMember(input: { workspaceId: ID; userId: ID }): Promise<void>;
  updateProfile(input: { firstName: string; lastName: string }): Promise<User>;
}
