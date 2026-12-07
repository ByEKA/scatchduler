// `DataRepository` on Supabase (P2 spec §8.2). Reads go through the security-invoker views and
// tables under RLS; member changes through the RPCs and the `invitations` Edge Function. Every
// error becomes a `RepositoryError` (P2 spec §8.4).
import { RepositoryError } from '@/data/errors';
import type {
  CopyScheduleInput,
  DataRepository,
  ImportScheduleInput,
  MaterializeScheduleInput,
  NewProjectInput,
  NewScheduleInput,
  NewTeamWorkspaceInput,
  SaveScheduleDocumentInput,
  StartScheduleUpdateInput,
  UpdateProjectInput,
  UpdateScheduleDetailsInput,
} from '@/data/repository';
import {
  countScheduleActivities,
  decodeScheduleDocument,
  encodeScheduleDocument,
  SCHEDULE_DATA_BUCKET,
  SCHEDULE_DATA_MIME,
  ScheduleCodecError,
  scheduleDataPath,
} from '@/data/schedule-codec';
import type { ScheduleDocument } from '@/data/schedule-types';
import { compareMembers, compareNamed, compareWorkspaces } from '@/data/sort';
import type { AppSupabaseClient } from '@/data/supabase/client';
import type { Json } from '@/data/supabase/database.types';
import { functionError, toRepositoryError } from '@/data/supabase/errors';
import {
  mapFolder,
  mapInvitation,
  mapMember,
  mapProgram,
  mapProject,
  mapProjectSummary,
  mapScheduleItem,
  mapScheduleLock,
  mapSharedRow,
  mapSubscription,
  mapTask,
  mapUser,
  mapWorkspaceSummary,
  toProjectInsert,
  toProjectUpdate,
} from '@/data/supabase/mappers';
import { createSignedUrlCache, type SignedUrlCache } from '@/data/supabase/signed-urls';
import type {
  Folder,
  ID,
  ImportFormat,
  ImportMapping,
  ImportReport,
  InviteResult,
  LibraryData,
  Program,
  Project,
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
} from '@/data/types';

const COVERS = 'project-covers';
const IMPORTS = 'schedule-imports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Stands in for an id that isn't a UUID: no row has it, so it behaves as any unknown id. */
const NO_ROW_ID = '00000000-0000-0000-0000-000000000000';

/** Postgres rejects a malformed UUID outright; an unknown id gets the unknown-id answer instead. */
const asUuid = (id: ID): ID => (UUID.test(id) ? id : NO_ROW_ID);

const SESSION_EXPIRED = 'Your session expired. Please sign in again.';
const NO_PERMISSION = "You don't have permission to do that.";
const PROJECT_NOT_FOUND = 'Project not found';
const SCHEDULE_NOT_FOUND = 'Schedule not found';
const NO_ORIGINAL_FILE = 'This schedule has no original file.';
const TASK_NOT_FOUND = 'Task not found';

/**
 * The stored original's suffix by format (spec §4.9, D17): XER, MSPDI and CSV are stored gzipped,
 * an xlsx as it is.
 */
const STORED_SUFFIX: Record<ImportFormat, string> = {
  xer: 'xer.gz',
  mspdi: 'xml.gz',
  csv: 'csv.gz',
  xlsx: 'xlsx',
};

/**
 * A stored report or mapping as the app's type. The columns hold what an import wrote (§5.8); a
 * JSON value goes into a `jsonb` column as it is.
 */
const fromJson = <T>(value: Json | null): T | null => value as unknown as T | null;
const toJson = (value: ImportReport | ImportMapping | undefined): Json | null =>
  (value ?? null) as unknown as Json | null;

/** `.png` for PNG covers, `.jpg` for everything else (the bucket takes JPEG and PNG only). */
const coverExtension = (file: File): string => (file.type === 'image/png' ? '.png' : '.jpg');

export class SupabaseRepository implements DataRepository {
  private readonly client: AppSupabaseClient;
  private readonly signedUrls: SignedUrlCache;

  constructor(client: AppSupabaseClient, options: { signedUrls?: SignedUrlCache } = {}) {
    this.client = client;
    this.signedUrls =
      options.signedUrls ??
      createSignedUrlCache(async (bucket, paths, expiresIn) => {
        const { data, error } = await client.storage
          .from(bucket)
          .createSignedUrls(paths, expiresIn);
        if (error) throw error;
        return data.flatMap((item) =>
          item.path && item.signedUrl ? [{ path: item.path, signedUrl: item.signedUrl }] : [],
        );
      });
  }

  async getCurrentUser(): Promise<User> {
    return this.run(async () => {
      const userId = await this.sessionUserId();
      const { data, error } = await this.client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (error) throw toRepositoryError(error, { notFound: 'User not found' });
      return mapUser(data);
    });
  }

  async getSubscription(): Promise<Subscription> {
    return this.run(async () => {
      const { data, error } = await this.client.from('subscriptions').select('*').single();
      if (error) throw error;
      return mapSubscription(data);
    });
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    return this.run(async () => {
      const { data, error } = await this.client.from('workspace_summaries').select('*');
      if (error) throw error;
      return data.map(mapWorkspaceSummary).sort(compareWorkspaces);
    });
  }

  async createTeamWorkspace(input: NewTeamWorkspaceInput): Promise<Workspace> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('create_team_workspace', {
        p_name: input.name,
      });
      if (error) throw error;
      const summary = mapWorkspaceSummary(data);
      return {
        id: summary.id,
        name: summary.name,
        kind: summary.kind,
        createdAt: summary.createdAt,
      };
    });
  }

  async listPrograms(workspaceId: ID): Promise<Program[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('programs')
        .select('*')
        .eq('workspace_id', asUuid(workspaceId));
      if (error) throw error;
      return data.map(mapProgram).sort(compareNamed);
    });
  }

  async createProgram(input: { workspaceId: ID; name: string }): Promise<Program> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('create_program', {
        p_workspace_id: asUuid(input.workspaceId),
        p_name: input.name,
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapProgram(row);
    });
  }

  async renameProgram(input: { programId: ID; name: string }): Promise<Program> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('rename_program', {
        p_program_id: asUuid(input.programId),
        p_name: input.name,
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapProgram(row);
    });
  }

  async deleteProgram(programId: ID): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('delete_program', {
        p_program_id: asUuid(programId),
      });
      if (error) throw error;
    });
  }

  async listFolders(projectId: ID): Promise<Folder[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('folders')
        .select('*')
        .eq('project_id', asUuid(projectId));
      if (error) throw error;
      return data.map(mapFolder).sort(compareNamed);
    });
  }

  async createFolder(input: {
    projectId: ID;
    parentId?: ID | null;
    name: string;
  }): Promise<Folder> {
    return this.run(async () => {
      const parentId =
        input.parentId === undefined || input.parentId === null ? null : asUuid(input.parentId);
      const { data, error } = await this.client.rpc('create_folder', {
        p_project_id: asUuid(input.projectId),
        p_parent_id: parentId as string,
        p_name: input.name,
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapFolder(row);
    });
  }

  async renameFolder(input: { folderId: ID; name: string }): Promise<Folder> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('rename_folder', {
        p_folder_id: asUuid(input.folderId),
        p_name: input.name,
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapFolder(row);
    });
  }

  async deleteFolder(folderId: ID): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('delete_folder', {
        p_folder_id: asUuid(folderId),
      });
      if (error) throw error;
    });
  }

  async moveSchedulesToFolder(input: { scheduleIds: ID[]; folderId: ID | null }): Promise<void> {
    return this.run(async () => {
      const folderId = input.folderId === null ? null : asUuid(input.folderId);
      const { error } = await this.client.rpc('move_schedules_to_folder', {
        p_schedule_ids: input.scheduleIds.map(asUuid),
        p_folder_id: folderId as string,
      });
      if (error) throw error;
    });
  }

  async copySchedule(input: CopyScheduleInput): Promise<Schedule> {
    return this.run(async () => {
      const files = await this.copyScheduleFiles(input.scheduleId);
      const keepSourceFolder = input.folderId === undefined;
      const targetFolderId =
        input.folderId === undefined || input.folderId === null ? null : asUuid(input.folderId);
      const { data, error } = await this.client.rpc('copy_schedule', {
        p_schedule_id: files.sourceId,
        p_new_schedule_id: files.newScheduleId,
        p_name: input.name,
        p_code: input.code,
        p_folder_id: targetFolderId as string,
        p_keep_source_folder: keepSourceFolder,
        p_source_file_path: files.sourceFilePath as string,
        p_data_file_path: files.dataFilePath as string,
      });
      if (error) {
        await files.cleanup();
        throw error;
      }
      return this.scheduleItem(data);
    });
  }

  /**
   * `start_schedule_update` copies the schedule as `copy_schedule` does (the same storage-copy
   * protocol) and sets the status date, the update number and the current flag in one
   * transaction (R21, D13); when it refuses, the copied files are removed again.
   */
  async startScheduleUpdate(input: StartScheduleUpdateInput): Promise<Schedule> {
    return this.run(async () => {
      const files = await this.copyScheduleFiles(input.scheduleId);
      const { data, error } = await this.client.rpc('start_schedule_update', {
        p_schedule_id: files.sourceId,
        p_new_schedule_id: files.newScheduleId,
        p_name: input.name,
        p_code: input.code,
        p_status_date: input.statusDate,
        p_update_number: input.updateNumber,
        p_make_current: input.makeCurrent,
        // The generated types mark every argument as required text; a schedule without a stored
        // original or snapshot passes null.
        p_source_file_path: files.sourceFilePath as string,
        p_data_file_path: files.dataFilePath as string,
      });
      if (error) {
        await files.cleanup();
        throw error;
      }
      return this.scheduleItem(data);
    });
  }

  async getLibraryData(): Promise<LibraryData> {
    return this.run(async () => {
      const [wsRes, projRes, foldRes, schedRes, sharedWithMe] = await Promise.all([
        this.client.from('workspace_summaries').select('*'),
        this.client
          .from('project_summaries')
          .select('*')
          .order('updated_at', { ascending: false })
          .order('id', { ascending: true }),
        this.client.from('folders').select('*'),
        this.client
          .from('schedule_items')
          .select('*')
          .order('status_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true }),
        this.listSharedWithMe(),
      ]);
      if (wsRes.error) throw wsRes.error;
      if (projRes.error) throw projRes.error;
      if (foldRes.error) throw foldRes.error;
      if (schedRes.error) throw schedRes.error;

      const workspaces = wsRes.data.map(mapWorkspaceSummary).sort(compareWorkspaces);
      const workspaceIds = new Set(workspaces.map((w) => w.id));
      const memberProjectRows = projRes.data.filter(
        (row) => row.workspace_id !== null && workspaceIds.has(row.workspace_id),
      );
      const paths = memberProjectRows.flatMap((row) =>
        row.cover_image_path ? [row.cover_image_path] : [],
      );
      const urls = paths.length > 0 ? await this.signedUrls.urlsFor(COVERS, paths) : new Map();
      const projects = memberProjectRows.map((row) =>
        mapProjectSummary(
          row,
          row.cover_image_path ? (urls.get(row.cover_image_path) ?? null) : null,
        ),
      );
      const projectIds = new Set(projects.map((p) => p.id));
      const folders = foldRes.data
        .map(mapFolder)
        .filter((f) => projectIds.has(f.projectId))
        .sort(compareNamed);
      const schedules = schedRes.data
        .map(mapScheduleItem)
        .filter((s) => projectIds.has(s.projectId));

      return {
        workspaces,
        projects,
        folders,
        schedules,
        sharedWithMe,
      };
    });
  }

  listProjects(workspaceId: ID): Promise<ProjectSummary[]> {
    return this.projectSummaries(workspaceId, null);
  }

  listRecentProjects(workspaceId: ID, limit: number): Promise<ProjectSummary[]> {
    return this.projectSummaries(workspaceId, Math.max(0, limit));
  }

  async isProjectCodeAvailable(workspaceId: ID, code: string): Promise<boolean> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('is_project_code_available', {
        p_workspace_id: asUuid(workspaceId),
        p_code: code,
      });
      if (error) throw error;
      return data;
    });
  }

  async createProject(input: NewProjectInput): Promise<Project> {
    return this.run(async () => {
      if (!UUID.test(input.workspaceId)) {
        throw new RepositoryError('not_found', 'Workspace not found');
      }
      let coverPath: string | null = null;
      if (input.coverImage) {
        const file = input.coverImage;
        coverPath = `${input.workspaceId}/${crypto.randomUUID()}${coverExtension(file)}`;
        const { error } = await this.client.storage.from(COVERS).upload(coverPath, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: false,
        });
        if (error) throw error;
      }
      const { data, error } = await this.client
        .from('projects')
        .insert(toProjectInsert(input, coverPath))
        .select('*')
        .single();
      if (error) {
        if (coverPath) await this.removeQuietly(COVERS, coverPath);
        throw error;
      }
      return mapProject(data, await this.coverUrl(data.cover_image_path));
    });
  }

  async getProject(projectId: ID): Promise<ProjectSummary> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('project_summaries')
        .select('*')
        .eq('id', asUuid(projectId))
        .single();
      if (error) throw toRepositoryError(error, { notFound: PROJECT_NOT_FOUND });
      return mapProjectSummary(data, await this.coverUrl(data.cover_image_path));
    });
  }

  /**
   * A new cover is uploaded before the update and removed again when the update fails; after a
   * successful update the replaced or removed cover's object is deleted (best effort). RLS only
   * filters an update, so no row back from a project the read could see is `forbidden` (§4.10).
   */
  async updateProject(input: UpdateProjectInput): Promise<Project> {
    return this.run(async () => {
      const { data: current, error: readError } = await this.client
        .from('projects')
        .select('id, workspace_id, cover_image_path')
        .eq('id', asUuid(input.projectId))
        .maybeSingle();
      if (readError) throw toRepositoryError(readError, { notFound: PROJECT_NOT_FOUND });
      if (current === null) throw new RepositoryError('not_found', PROJECT_NOT_FOUND);

      // undefined keeps the cover, null removes it, a path replaces it.
      let coverPath: string | null | undefined;
      let uploaded: string | null = null;
      if (input.cover instanceof File) {
        const file = input.cover;
        uploaded = `${current.workspace_id}/${crypto.randomUUID()}${coverExtension(file)}`;
        const { error } = await this.client.storage.from(COVERS).upload(uploaded, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: false,
        });
        if (error) throw error;
        coverPath = uploaded;
      } else if (input.cover === 'remove') {
        coverPath = null;
      }

      const { data, error } = await this.client
        .from('projects')
        .update(toProjectUpdate(input, coverPath))
        .eq('id', current.id)
        .select('*')
        .maybeSingle();
      if (error || data === null) {
        if (uploaded) await this.removeQuietly(COVERS, uploaded);
        throw error ?? new RepositoryError('forbidden', NO_PERMISSION);
      }
      const previous = current.cover_image_path;
      if (coverPath !== undefined && previous !== null && previous !== coverPath) {
        await this.removeQuietly(COVERS, previous);
      }
      return mapProject(data, await this.coverUrl(data.cover_image_path));
    });
  }

  /**
   * `delete_project` checks visibility and the owner role, deletes the project (cascading to its
   * schedules and their shares) and returns the stored objects; they are removed afterwards, one
   * call per bucket, and a failed removal is ignored (R12; SQL can't delete storage objects, V7).
   */
  async deleteProject(projectId: ID): Promise<void> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('delete_project', {
        p_project_id: asUuid(projectId),
      });
      if (error) throw toRepositoryError(error, { notFound: PROJECT_NOT_FOUND });
      const byBucket = new Map<string, string[]>();
      for (const { bucket, path } of data) {
        byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), path]);
      }
      await Promise.all(
        [...byBucket].map(([bucket, paths]) => this.removeQuietly(bucket, ...paths)),
      );
    });
  }

  async createSchedule(input: NewScheduleInput): Promise<Schedule> {
    return this.run(async () => {
      const project = await this.projectRef(input.projectId);
      const { data, error } = await this.client
        .from('schedules')
        .insert({
          project_id: project.id,
          folder_id:
            input.folderId === undefined || input.folderId === null ? null : asUuid(input.folderId),
          name: input.name.trim(),
          code: input.code.trim(),
          source: 'blank',
        })
        .select('id')
        .single();
      if (error) throw error;
      return this.scheduleItem(data.id);
    });
  }

  /**
   * Uploads the worker's stored copy under `{workspace_id}/{project_id}/{uuid}.{suffix}` (§4.9)
   * and the initial gzipped `ScheduleDocument` under `schedule-data` (P4 §4.2, R8), then inserts
   * the schedule row. A failed upload or insert removes uploaded objects best effort.
   */
  async importSchedule(input: ImportScheduleInput): Promise<Schedule> {
    return this.run(async () => {
      const { file, stored, dataStored, calculationMode, report } = input;
      const project = await this.projectRef(input.projectId);
      const scheduleId = crypto.randomUUID();
      const path = `${project.workspace_id}/${project.id}/${crypto.randomUUID()}.${STORED_SUFFIX[report.format]}`;
      const dataPath = scheduleDataPath(project.workspace_id, project.id, scheduleId);
      const upload = await this.client.storage.from(IMPORTS).upload(path, stored, {
        contentType: stored.type || 'application/octet-stream',
        upsert: false,
      });
      if (upload.error) throw upload.error;
      const dataUpload = await this.client.storage
        .from(SCHEDULE_DATA_BUCKET)
        .upload(dataPath, dataStored, {
          contentType: SCHEDULE_DATA_MIME,
          upsert: false,
        });
      if (dataUpload.error) {
        await this.removeQuietly(IMPORTS, path);
        throw dataUpload.error;
      }
      const { data, error } = await this.client
        .from('schedules')
        .insert({
          id: scheduleId,
          project_id: project.id,
          folder_id:
            input.folderId === undefined || input.folderId === null ? null : asUuid(input.folderId),
          name: input.name.trim(),
          code: input.code.trim(),
          source: 'import',
          // null takes the project's status date (the insert trigger, P2).
          status_date: input.statusDate,
          activity_count: input.activityCount,
          source_format: report.format,
          source_file_name: file.name,
          source_file_path: path,
          source_file_size: file.size,
          source_file_sha256: report.file.sha256,
          source_project_code: input.sourceProjectCode,
          parser_version: report.parserVersion,
          import_mapping: toJson(input.mapping),
          import_report: toJson(report),
          data_file_path: dataPath,
          calculation_mode: calculationMode,
        })
        .select('id')
        .single();
      if (error) {
        await Promise.all([
          this.removeQuietly(IMPORTS, path),
          this.removeQuietly(SCHEDULE_DATA_BUCKET, dataPath),
        ]);
        throw error;
      }
      return this.scheduleItem(data.id);
    });
  }

  async listSchedules(projectId: ID): Promise<Schedule[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('schedule_items')
        .select('*')
        .eq('project_id', asUuid(projectId))
        .order('status_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .order('id');
      if (error) throw error;
      return data.map(mapScheduleItem);
    });
  }

  /**
   * `update_schedule_details` checks the schedule (R9's copy when it can't be read), the role and
   * the code, and saves in one update (R5 by trigger); the saved row is read back afterwards. Text
   * is trimmed here as the mock trims it (Postgres `trim` removes spaces only).
   */
  async updateScheduleDetails(input: UpdateScheduleDetailsInput): Promise<Schedule> {
    return this.run(async () => {
      const scheduleId = asUuid(input.scheduleId);
      const { error } = await this.client.rpc('update_schedule_details', {
        p_schedule_id: scheduleId,
        p_name: input.name.trim(),
        p_code: input.code.trim(),
        // The generated types mark every argument as required text or number; these three take
        // null, which clears the value.
        p_status_date: input.statusDate as string,
        p_notes: (input.notes?.trim() ?? null) as string,
        p_baseline: input.baseline,
        p_update_number: input.updateNumber as number,
      });
      if (error) throw error;
      return this.scheduleItem(scheduleId);
    });
  }

  async setCurrentSchedule(scheduleId: ID): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('set_current_schedule', {
        p_schedule_id: asUuid(scheduleId),
      });
      if (error) throw error;
    });
  }

  /** `set_schedules_archived` checks R9 and the editor role, then archives or restores (R2, R11). */
  async setSchedulesArchived(input: { scheduleIds: ID[]; archived: boolean }): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('set_schedules_archived', {
        p_schedule_ids: input.scheduleIds.map(asUuid),
        p_archived: input.archived,
      });
      if (error) throw error;
    });
  }

  /**
   * `delete_schedules` checks R9 and the owner role, deletes the schedules (their shares cascade;
   * R3 by the statement trigger) and returns their stored originals and snapshots, which are
   * removed afterwards per bucket; a failed removal is ignored (SQL can't delete storage objects, V7).
   */
  async deleteSchedules(scheduleIds: ID[]): Promise<void> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('delete_schedules', {
        p_schedule_ids: scheduleIds.map(asUuid),
      });
      if (error) throw error;
      const byBucket = new Map<string, string[]>();
      for (const { bucket, path } of data) {
        const list = byBucket.get(bucket) ?? [];
        list.push(path);
        byBucket.set(bucket, list);
      }
      for (const [bucket, paths] of byBucket) {
        await this.removeQuietly(bucket, ...paths);
      }
    });
  }

  async getImportReport(scheduleId: ID): Promise<ImportReport | null> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('schedules')
        .select('import_report')
        .eq('id', asUuid(scheduleId))
        .maybeSingle();
      if (error) throw error;
      if (data === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
      return fromJson<ImportReport>(data.import_report);
    });
  }

  async getImportMapping(scheduleId: ID): Promise<ImportMapping | null> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('schedules')
        .select('import_mapping')
        .eq('id', asUuid(scheduleId))
        .maybeSingle();
      if (error) throw error;
      if (data === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
      return fromJson<ImportMapping>(data.import_mapping);
    });
  }

  /**
   * Downloads the stored original (§4.10); a `.gz` object, which every import from the core on
   * and the interim path store for XER, MSPDI and CSV, is gunzipped with fflate loaded on demand.
   * A P2-era object without the suffix is the file as it was uploaded.
   */
  async getScheduleSourceFile(scheduleId: ID): Promise<File> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('schedules')
        .select('source_file_path, source_file_name')
        .eq('id', asUuid(scheduleId))
        .maybeSingle();
      if (error) throw error;
      if (data === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
      const path = data.source_file_path;
      if (path === null) throw new RepositoryError('validation', NO_ORIGINAL_FILE);
      const download = await this.client.storage.from(IMPORTS).download(path);
      if (download.error) throw download.error;
      let bytes = new Uint8Array(await download.data.arrayBuffer());
      if (path.endsWith('.gz')) {
        const { gunzipSync } = await import('fflate');
        bytes = gunzipSync(bytes);
      }
      const name = data.source_file_name ?? path.slice(path.lastIndexOf('/') + 1);
      return new File([bytes], name);
    });
  }

  /**
   * Downloads and decodes the current gzipped `ScheduleDocument` snapshot from `schedule-data`
   * (P4 core spec §4.2, §4.3 R12, V5). Returns `{ document: null, dataRevision: 0 }` when the
   * schedule has not been materialized yet.
   */
  async getScheduleDocument(
    scheduleId: ID,
  ): Promise<{ document: ScheduleDocument | null; dataRevision: number }> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('schedules')
        .select('data_file_path, data_revision')
        .eq('id', asUuid(scheduleId))
        .maybeSingle();
      if (error) throw error;
      if (data === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
      if (data.data_file_path === null) {
        return { document: null, dataRevision: 0 };
      }
      const download = await this.client.storage
        .from(SCHEDULE_DATA_BUCKET)
        .download(data.data_file_path);
      if (download.error) throw download.error;
      try {
        const document = await decodeScheduleDocument(download.data);
        return { document, dataRevision: data.data_revision };
      } catch (err) {
        if (err instanceof ScheduleCodecError) {
          throw new RepositoryError('validation', err.message);
        }
        throw err;
      }
    });
  }

  /**
   * Uploads an initial snapshot and records it via `materialize_schedule_data` (R7). If the RPC
   * fails or another editor materialized first, the redundant upload is removed best-effort.
   */
  async materializeScheduleDocument(
    input: MaterializeScheduleInput,
  ): Promise<{ dataRevision: number }> {
    return this.run(async () => {
      const ref = await this.scheduleStorageRef(input.scheduleId);
      const blob = await this.encodeSnapshot(input.document);
      const path = scheduleDataPath(ref.workspaceId, ref.projectId, ref.scheduleId);
      const upload = await this.client.storage.from(SCHEDULE_DATA_BUCKET).upload(path, blob, {
        contentType: SCHEDULE_DATA_MIME,
        upsert: false,
      });
      if (upload.error) throw upload.error;
      const { data, error } = await this.client.rpc('materialize_schedule_data', {
        p_schedule_id: ref.scheduleId,
        p_data_file_path: path,
        p_activity_count: countScheduleActivities(input.document),
        p_calculation_mode: input.document.settings.displayMode,
      });
      if (error) {
        await this.removeQuietly(SCHEDULE_DATA_BUCKET, path);
        throw error;
      }
      // If another editor already materialized this schedule, the RPC kept their path.
      const { data: current } = await this.client
        .from('schedules')
        .select('data_file_path')
        .eq('id', ref.scheduleId)
        .maybeSingle();
      if (current?.data_file_path && current.data_file_path !== path) {
        await this.removeQuietly(SCHEDULE_DATA_BUCKET, path);
      }
      return { dataRevision: data };
    });
  }

  /**
   * Uploads a new snapshot and commits it via `save_schedule_data` (R5, R6, R9). Cleans up the
   * new upload if the RPC rejects, or cleans up the replaced snapshot best-effort on success.
   */
  async saveScheduleDocument(
    input: SaveScheduleDocumentInput,
  ): Promise<{ schedule: Schedule; dataRevision: number }> {
    return this.run(async () => {
      const ref = await this.scheduleStorageRef(input.scheduleId);
      const blob = await this.encodeSnapshot(input.document);
      const path = scheduleDataPath(ref.workspaceId, ref.projectId, ref.scheduleId);
      const upload = await this.client.storage.from(SCHEDULE_DATA_BUCKET).upload(path, blob, {
        contentType: SCHEDULE_DATA_MIME,
        upsert: false,
      });
      if (upload.error) throw upload.error;
      const statusDate =
        input.document.settings.statusDate === null
          ? null
          : input.document.settings.statusDate.slice(0, 10);
      const { data, error } = await this.client.rpc('save_schedule_data', {
        p_schedule_id: ref.scheduleId,
        p_expected_revision: input.expectedRevision,
        p_data_file_path: path,
        p_activity_count: countScheduleActivities(input.document),
        p_calculation_mode: input.document.settings.displayMode,
        // Generated types mark nullable SQL arguments as required string; null clears status_date.
        p_status_date: statusDate as string,
      });
      if (error) {
        await this.removeQuietly(SCHEDULE_DATA_BUCKET, path);
        throw error;
      }
      const row = data[0];
      if (!row) {
        await this.removeQuietly(SCHEDULE_DATA_BUCKET, path);
        throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      }
      const previousPath: string | null = row.previous_data_file_path;
      if (previousPath && previousPath !== path) {
        await this.removeQuietly(SCHEDULE_DATA_BUCKET, previousPath);
      }
      const schedule = await this.scheduleItem(ref.scheduleId);
      return { schedule, dataRevision: row.data_revision };
    });
  }

  async acquireScheduleLock(scheduleId: ID): Promise<ScheduleLock> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('acquire_schedule_lock', {
        p_schedule_id: asUuid(scheduleId),
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapScheduleLock(row);
    });
  }

  async renewScheduleLock(scheduleId: ID): Promise<ScheduleLock> {
    return this.run(async () => {
      const { data, error } = await this.client.rpc('renew_schedule_lock', {
        p_schedule_id: asUuid(scheduleId),
      });
      if (error) throw error;
      const row = data[0];
      if (!row) throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
      return mapScheduleLock(row);
    });
  }

  async releaseScheduleLock(scheduleId: ID): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('release_schedule_lock', {
        p_schedule_id: asUuid(scheduleId),
      });
      if (error) throw error;
    });
  }

  async forceReleaseScheduleLock(scheduleId: ID): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('force_release_schedule_lock', {
        p_schedule_id: asUuid(scheduleId),
      });
      if (error) throw error;
    });
  }

  async listSharedWithMe(): Promise<SharedScheduleRow[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('shared_with_me')
        .select('*')
        .order('shared_at', { ascending: false })
        .order('share_id', { ascending: true });
      if (error) throw error;
      return data.map(mapSharedRow);
    });
  }

  async listPendingTasks(): Promise<Task[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('tasks')
        .select('*')
        .eq('done', false)
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });
      if (error) throw error;
      return data.map(mapTask);
    });
  }

  async setTaskDone(taskId: ID, done: boolean): Promise<Task> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('tasks')
        .update({ done })
        .eq('id', asUuid(taskId))
        .select('*')
        .maybeSingle();
      if (error) throw toRepositoryError(error, { notFound: TASK_NOT_FOUND });
      if (data === null) throw new RepositoryError('not_found', TASK_NOT_FOUND);
      return mapTask(data);
    });
  }

  async listMembers(workspaceId: ID): Promise<WorkspaceMember[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('workspace_members')
        .select('user_id, role, joined_at, profiles(first_name, last_name, email)')
        .eq('workspace_id', asUuid(workspaceId));
      if (error) throw error;
      return data
        .flatMap((row) => {
          const { profiles } = row;
          return profiles ? [mapMember({ ...row, profiles })] : [];
        })
        .sort(compareMembers);
    });
  }

  async listInvitations(workspaceId: ID): Promise<WorkspaceInvitation[]> {
    return this.run(async () => {
      const { data, error } = await this.client
        .from('workspace_invitations')
        .select('*')
        .eq('workspace_id', asUuid(workspaceId))
        .is('accepted_at', null)
        .is('revoked_at', null)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true });
      if (error) throw error;
      return data.map(mapInvitation);
    });
  }

  async inviteMember(input: { workspaceId: ID; email: string; role: Role }): Promise<InviteResult> {
    const data = await this.invoke({
      action: 'invite',
      workspaceId: asUuid(input.workspaceId),
      email: input.email,
      role: input.role,
    });
    const status = typeof data === 'object' && data !== null && 'status' in data && data.status;
    if (status !== 'added' && status !== 'invited') {
      throw new RepositoryError('unknown', 'Something went wrong. Please try again.');
    }
    return { status };
  }

  async revokeInvitation(invitationId: ID): Promise<void> {
    await this.invoke({ action: 'revoke', invitationId: asUuid(invitationId) });
  }

  async updateMemberRole(input: { workspaceId: ID; userId: ID; role: Role }): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('update_member_role', {
        p_workspace_id: asUuid(input.workspaceId),
        p_user_id: asUuid(input.userId),
        p_role: input.role,
      });
      if (error) throw error;
    });
  }

  async removeMember(input: { workspaceId: ID; userId: ID }): Promise<void> {
    return this.run(async () => {
      const { error } = await this.client.rpc('remove_member', {
        p_workspace_id: asUuid(input.workspaceId),
        p_user_id: asUuid(input.userId),
      });
      if (error) throw error;
    });
  }

  async updateProfile(input: { firstName: string; lastName: string }): Promise<User> {
    return this.run(async () => {
      const userId = await this.sessionUserId();
      const { data, error } = await this.client
        .from('profiles')
        .update({ first_name: input.firstName.trim(), last_name: input.lastName.trim() })
        .eq('id', userId)
        .select('*')
        .single();
      if (error) throw toRepositoryError(error, { notFound: 'User not found' });
      return mapUser(data);
    });
  }

  /** Runs `op` and turns anything it throws into a `RepositoryError`. */
  private async run<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  /** The signed-in user's id; without a session, `unauthorized`. */
  private async sessionUserId(): Promise<ID> {
    const { data, error } = await this.client.auth.getSession();
    if (error) throw error;
    const userId = data.session?.user.id;
    if (!userId) throw new RepositoryError('unauthorized', SESSION_EXPIRED);
    return userId;
  }

  /** The project's id and workspace, or `not_found` "Project not found". */
  private async projectRef(projectId: ID): Promise<{ id: ID; workspace_id: ID }> {
    const { data, error } = await this.client
      .from('projects')
      .select('id, workspace_id')
      .eq('id', asUuid(projectId))
      .maybeSingle();
    if (error) throw toRepositoryError(error, { notFound: PROJECT_NOT_FOUND });
    if (data === null) throw new RepositoryError('not_found', PROJECT_NOT_FOUND);
    return data;
  }

  /** One schedule as `schedule_items` shows it, read after a write. */
  private async scheduleItem(scheduleId: ID): Promise<Schedule> {
    const { data, error } = await this.client
      .from('schedule_items')
      .select('*')
      .eq('id', scheduleId)
      .single();
    if (error) throw error;
    return mapScheduleItem(data);
  }

  /**
   * The storage side of a schedule copy (P4 later R6), before the RPC that records it: reads the
   * source ('not_found' "Schedule not found" when it can't be seen), copies its stored original
   * and snapshot to new paths for a new schedule id, and returns those paths with a cleanup that
   * removes the copied files again (best effort) when the RPC refuses. A failed snapshot copy
   * removes the copied original before it throws.
   */
  private async copyScheduleFiles(scheduleId: ID): Promise<{
    sourceId: ID;
    newScheduleId: ID;
    sourceFilePath: string | null;
    dataFilePath: string | null;
    cleanup: () => Promise<void>;
  }> {
    const { data: source, error: sourceError } = await this.client
      .from('schedules')
      .select('id, project_id, source_file_path, source_format, data_file_path')
      .eq('id', asUuid(scheduleId))
      .maybeSingle();
    if (sourceError) throw sourceError;
    if (source === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
    const project = await this.projectRef(source.project_id);

    const newScheduleId = crypto.randomUUID();
    let newSourcePath: string | null = null;
    if (source.source_file_path !== null) {
      const format = (source.source_format ?? 'xer') as ImportFormat;
      newSourcePath = `${project.workspace_id}/${project.id}/${crypto.randomUUID()}.${STORED_SUFFIX[format]}`;
      const copyImport = await this.client.storage
        .from(IMPORTS)
        .copy(source.source_file_path, newSourcePath);
      if (copyImport.error) throw copyImport.error;
    }

    let newDataPath: string | null = null;
    if (source.data_file_path !== null) {
      newDataPath = scheduleDataPath(project.workspace_id, project.id, newScheduleId);
      const copyData = await this.client.storage
        .from(SCHEDULE_DATA_BUCKET)
        .copy(source.data_file_path, newDataPath);
      if (copyData.error) {
        if (newSourcePath) await this.removeQuietly(IMPORTS, newSourcePath);
        throw copyData.error;
      }
    }

    const cleanup = async (): Promise<void> => {
      await Promise.all([
        ...(newSourcePath ? [this.removeQuietly(IMPORTS, newSourcePath)] : []),
        ...(newDataPath ? [this.removeQuietly(SCHEDULE_DATA_BUCKET, newDataPath)] : []),
      ]);
    };
    return {
      sourceId: source.id,
      newScheduleId,
      sourceFilePath: newSourcePath,
      dataFilePath: newDataPath,
      cleanup,
    };
  }

  /** The schedule, project and workspace ids for an R8 snapshot upload path. */
  private async scheduleStorageRef(
    scheduleId: ID,
  ): Promise<{ scheduleId: ID; projectId: ID; workspaceId: ID }> {
    const { data, error } = await this.client
      .from('schedules')
      .select('id, project_id')
      .eq('id', asUuid(scheduleId))
      .maybeSingle();
    if (error) throw error;
    if (data === null) throw new RepositoryError('not_found', SCHEDULE_NOT_FOUND);
    const project = await this.projectRef(data.project_id);
    return { scheduleId: data.id, projectId: project.id, workspaceId: project.workspace_id };
  }

  /** Encodes a `ScheduleDocument` snapshot, converting codec errors to `validation`. */
  private async encodeSnapshot(document: ScheduleDocument): Promise<Blob> {
    try {
      return await encodeScheduleDocument(document);
    } catch (err) {
      if (err instanceof ScheduleCodecError) {
        throw new RepositoryError('validation', err.message);
      }
      throw err;
    }
  }

  /** A signed URL for the cover at `path`, or `null` without a cover. */
  private async coverUrl(path: string | null): Promise<string | null> {
    if (path === null) return null;
    return (await this.signedUrls.urlsFor(COVERS, [path])).get(path) ?? null;
  }

  /** The workspace's project summaries, latest update first (ties by id), with signed covers. */
  private async projectSummaries(workspaceId: ID, limit: number | null): Promise<ProjectSummary[]> {
    return this.run(async () => {
      let query = this.client
        .from('project_summaries')
        .select('*')
        .eq('workspace_id', asUuid(workspaceId))
        .order('updated_at', { ascending: false })
        .order('id', { ascending: true });
      if (limit !== null) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw error;
      const paths = data.flatMap((row) => (row.cover_image_path ? [row.cover_image_path] : []));
      const urls = paths.length > 0 ? await this.signedUrls.urlsFor(COVERS, paths) : new Map();
      return data.map((row) =>
        mapProjectSummary(
          row,
          row.cover_image_path ? (urls.get(row.cover_image_path) ?? null) : null,
        ),
      );
    });
  }

  /** Calls the `invitations` Edge Function; its errors go through `functionError`. */
  private async invoke(body: Record<string, unknown>): Promise<unknown> {
    let result: Awaited<ReturnType<AppSupabaseClient['functions']['invoke']>>;
    try {
      result = await this.client.functions.invoke('invitations', { body });
    } catch (error) {
      throw await functionError(error);
    }
    if (result.error) throw await functionError(result.error);
    return result.data;
  }

  /**
   * Best-effort removal, in one call, of objects nothing points at any more; its own errors are
   * ignored.
   */
  private async removeQuietly(bucket: string, ...paths: string[]): Promise<void> {
    try {
      await this.client.storage.from(bucket).remove(paths);
    } catch {
      // The objects stay; nothing points at them.
    }
  }
}
