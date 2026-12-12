import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { useRepository } from '@/data/DataLayerProvider';
import type { DataRepository, SaveScheduleDocumentInput } from '@/data/repository';
import { normalizeScheduleDocument } from '@/data/schedule-dates';
import type { ScheduleDocument } from '@/data/schedule-types';
import { statusDateChange, type StatusDateChange } from '@/data/status-date';
import type { Role, Schedule } from '@/data/types';
import { createBlankScheduleDocument, materializeImportModel } from '@/engine/client';
import { queryKeys } from '@/hooks/query-keys';
import { createImportClient } from '@/import/client';

export type ScheduleDocumentState =
  | { status: 'loading' }
  | { status: 'materializing' }
  | {
      status: 'ready';
      document: ScheduleDocument;
      dataRevision: number;
      persisted: boolean;
      /** R1: the row's status date differs from the stored document's; `null` for prepared ones. */
      statusDateChanged: StatusDateChange | null;
    }
  | { status: 'needs_editor' }
  | { status: 'legacy_import' }
  | { status: 'error'; error: unknown };

async function parseAndMaterializeImport(
  repository: DataRepository,
  schedule: Schedule,
): Promise<ScheduleDocument> {
  const [sourceFile, mapping] = await Promise.all([
    repository.getScheduleSourceFile(schedule.id),
    repository.getImportMapping(schedule.id),
  ]);
  if (mapping === null) {
    throw new Error('Import mapping is unavailable for this schedule.');
  }
  const client = createImportClient();
  try {
    const inspected = await client.inspect(sourceFile);
    if (inspected.kind === 'refused') {
      throw new Error(inspected.message);
    }
    const analyzed = await client.analyze(mapping, { statusDate: schedule.statusDate });
    if (analyzed.kind === 'refused') {
      throw new Error(analyzed.message);
    }
    return await materializeImportModel(analyzed.model, {
      scheduleStatusDate: schedule.statusDate,
    });
  } finally {
    client.dispose();
  }
}

/**
 * Loads a schedule's document as a viewer would load it, and never writes (Release 2 R2, §5.3):
 * - stored data → the stored snapshot and its revision; throws when the snapshot is missing;
 * - a blank schedule without data → an in-memory blank document, revision 0;
 * - an import with a mapping but no data → parsed in memory and never stored, revision 0;
 * - an import without a mapping → throws.
 *
 * The document passes through `normalizeScheduleDocument` (Release 1 R4), as `useScheduleDocument`
 * gives it. The Dashboard loads its members with it, outside React.
 */
export async function loadScheduleDocument(
  repository: DataRepository,
  schedule: Schedule,
): Promise<{ document: ScheduleDocument; dataRevision: number }> {
  if (schedule.hasScheduleData) {
    const result = await repository.getScheduleDocument(schedule.id);
    if (result.document === null) {
      throw new Error('Schedule snapshot could not be loaded.');
    }
    return {
      document: normalizeScheduleDocument(result.document),
      dataRevision: result.dataRevision,
    };
  }
  if (schedule.source === 'blank') {
    const document = await createBlankScheduleDocument(schedule.statusDate);
    return { document: normalizeScheduleDocument(document), dataRevision: 0 };
  }
  if (!schedule.hasImportMapping) {
    throw new Error('Import mapping is unavailable for this schedule.');
  }
  const document = await parseAndMaterializeImport(repository, schedule);
  return { document: normalizeScheduleDocument(document), dataRevision: 0 };
}

/**
 * Loads or materializes a schedule's `ScheduleDocument` according to its state and caller role
 * (P4 spec §4.2, §7.2):
 * - Materialized schedule → fetches gzipped snapshot from `schedule-data`
 * - Unmaterialized blank schedule → builds in-memory blank document (rev 0)
 * - P2-era import without mapping → `'legacy_import'`
 * - P3-era import without snapshot: `'needs_editor'` for share recipients, in-memory parse for
 *   viewers (zero DB writes), auto-materialize, then open the stored snapshot, for editors/owners.
 *
 * Every `ready` document passes through `normalizeScheduleDocument` (Release 1 R4, D15): a missing
 * duration % is derived on load without making the schedule dirty, and stored with the next save.
 *
 * A stored document reports `statusDateChanged` when the schedule row's status date differs from
 * the document's (Release 1 R1, D6). The document itself is returned as stored; the editor applies
 * the change as its first edit (R2).
 *
 * `options.editing` is true while the editor is in Edit mode. A revision saved elsewhere (after
 * this tab lost its lock) is then not loaded: the open document stays until Edit mode ends, so the
 * page keeps the editor and its unsaved edits. That holds for a document this tab prepared too (a
 * blank schedule first saved in another tab).
 */
export function useScheduleDocument(
  schedule: Schedule | undefined,
  role: Role | 'share',
  options: { editing?: boolean } = {},
): ScheduleDocumentState {
  const repository = useRepository();
  const queryClient = useQueryClient();
  const editing = options.editing === true;

  const isMaterialized = schedule?.hasScheduleData === true;
  const isUnmaterializedBlank =
    schedule !== undefined && !schedule.hasScheduleData && schedule.source === 'blank';
  const isLegacyImport =
    schedule !== undefined &&
    !schedule.hasScheduleData &&
    schedule.source === 'import' &&
    !schedule.hasImportMapping;
  const isP3Import =
    schedule !== undefined &&
    !schedule.hasScheduleData &&
    schedule.source === 'import' &&
    schedule.hasImportMapping;
  const shouldPersistImport = isP3Import && (role === 'editor' || role === 'owner');
  const shouldPrepare = isUnmaterializedBlank || (isP3Import && role !== 'share');

  const persistedQuery = useQuery({
    queryKey: queryKeys.scheduleDocument(schedule?.id, schedule?.dataRevision),
    // This tab's own saves cache their revision first, so only a revision saved elsewhere waits.
    enabled: isMaterialized && !editing,
    placeholderData: editing ? keepPreviousData : undefined,
    // The viewer path for a stored document (enabled only when the schedule has data).
    queryFn: () => loadScheduleDocument(repository, schedule!),
  });

  const prepareQuery = useQuery({
    queryKey: [
      'schedule-document-prepare',
      schedule?.id,
      role,
      schedule?.source,
      schedule?.statusDate,
    ] as const,
    enabled: shouldPrepare,
    // A save elsewhere can change the status date in the key; Edit mode keeps the open document.
    placeholderData: editing ? keepPreviousData : undefined,
    retry: false,
    staleTime: Infinity,
    queryFn: async (): Promise<{
      document: ScheduleDocument;
      dataRevision: number;
      persisted: boolean;
    }> => {
      const current = schedule!;
      if (current.source === 'blank') {
        const document = await createBlankScheduleDocument(current.statusDate);
        return { document, dataRevision: 0, persisted: false };
      }
      const document = await parseAndMaterializeImport(repository, current);
      if (role === 'editor' || role === 'owner') {
        await repository.materializeScheduleDocument({ scheduleId: current.id, document });
        // R7: if another editor materialized (and maybe saved) first, the call kept their snapshot and
        // answered its revision, so open the stored snapshot, never this tab's parse.
        const stored = await repository.getScheduleDocument(current.id);
        if (stored.document === null) {
          throw new Error('Schedule snapshot could not be loaded.');
        }
        const loaded = { document: stored.document, dataRevision: stored.dataRevision };
        queryClient.setQueryData(
          queryKeys.scheduleDocument(current.id, loaded.dataRevision),
          loaded,
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.schedules(current.projectId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.allProjects() });
        return { ...loaded, persisted: true };
      }
      return { document, dataRevision: 0, persisted: false };
    },
  });

  const selectState = (): ScheduleDocumentState => {
    if (schedule === undefined) return { status: 'loading' };
    if (isLegacyImport) return { status: 'legacy_import' };
    if (isP3Import && role === 'share') return { status: 'needs_editor' };

    if (isMaterialized) {
      if (persistedQuery.isPending) {
        // Edit mode on a document this tab prepared (blank, rev 0) that another tab saved first:
        // no stored revision is cached here, so keep the prepared one until Edit mode ends.
        if (editing && prepareQuery.data !== undefined) {
          return {
            status: 'ready',
            document: prepareQuery.data.document,
            dataRevision: prepareQuery.data.dataRevision,
            persisted: prepareQuery.data.persisted,
            statusDateChanged: null,
          };
        }
        return { status: 'loading' };
      }
      if (persistedQuery.isError) return { status: 'error', error: persistedQuery.error };
      return {
        status: 'ready',
        document: persistedQuery.data.document,
        dataRevision: persistedQuery.data.dataRevision,
        persisted: true,
        statusDateChanged: statusDateChange(persistedQuery.data.document, schedule.statusDate),
      };
    }

    if (prepareQuery.isPending) {
      return shouldPersistImport ? { status: 'materializing' } : { status: 'loading' };
    }
    if (prepareQuery.isError) {
      return { status: 'error', error: prepareQuery.error };
    }
    return {
      status: 'ready',
      document: prepareQuery.data.document,
      dataRevision: prepareQuery.data.dataRevision,
      persisted: prepareQuery.data.persisted,
      statusDateChanged: null,
    };
  };
  const state = selectState();
  // R4 (D15): a missing duration % is derived when a document loads. The memo keeps one normalized
  // document per loaded document, so the editor gets a stable reference.
  const loaded = state.status === 'ready' ? state.document : null;
  const normalized = useMemo(
    () => (loaded === null ? null : normalizeScheduleDocument(loaded)),
    [loaded],
  );
  if (state.status !== 'ready' || normalized === null) return state;
  return { ...state, document: normalized };
}

/** Saves an updated `ScheduleDocument` snapshot with lock and revision guards (R5–R9). */
export function useSaveScheduleDocument(): UseMutationResult<
  { schedule: Schedule; dataRevision: number },
  Error,
  SaveScheduleDocumentInput
> {
  const repository = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SaveScheduleDocumentInput) => repository.saveScheduleDocument(input),
    onSuccess: (result, input) => {
      queryClient.setQueryData(queryKeys.scheduleDocument(input.scheduleId, result.dataRevision), {
        document: input.document,
        dataRevision: result.dataRevision,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.schedules(result.schedule.projectId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allProjects() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sharedWithMe() });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.allSchedules() });
    },
  });
}
