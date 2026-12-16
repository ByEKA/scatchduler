import {
  AlertTriangle,
  CalendarClock,
  ChartGantt,
  Download,
  FileUp,
  Info,
  Plus,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PAGE_HEADING_CLASSES } from '@/components/common/PlaceholderPage';
import { SectionError } from '@/components/common/SectionError';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProgressChanges, ScheduleDocument, WallClock } from '@/data/schedule-types';
import type { StatusDateChange } from '@/data/status-date';
import type { Project, Schedule, WorkspaceSummary } from '@/data/types';
import { useDialogs } from '@/features/dialogs/DialogsProvider';
import { readStartUpdate, type StartUpdateState } from '@/features/files/new-update-schema';
import { ExportPdfDialog, type ReportDates } from '@/features/report/ExportPdfDialog';
import {
  useRegisterSchedulePalette,
  type SchedulePaletteCommandItem,
  type SchedulePaletteRegistration,
} from '@/features/schedule/command-palette-context';
import { CompareWithSelect } from '@/features/schedule/CompareWithSelect';
import { CycleErrorBanner } from '@/features/schedule/CycleErrorBanner';
import { DirtyLeaveDialog } from '@/features/schedule/DirtyLeaveDialog';
import { FilterMenu } from '@/features/schedule/FilterMenu';
import {
  effectiveFilters,
  shownActivityIds,
  shownScheduleRows,
  type FilterId,
} from '@/features/schedule/filters';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import type { GanttZoom } from '@/features/schedule/gantt/timescale';
import {
  GRID_VIEW_IDS,
  GRID_VIEWS,
  NO_COMPARISON_HINT,
  type GridViewId,
} from '@/features/schedule/grid-views';
import { buildVisibleRows, SCHEDULE_ROW_HEIGHT } from '@/features/schedule/rows';
import { ScheduleDetailsPanel, type DetailsTab } from '@/features/schedule/ScheduleDetailsPanel';
import { ScheduleGantt, type ScheduleGanttHandle } from '@/features/schedule/ScheduleGantt';
import { ScheduleGrid } from '@/features/schedule/ScheduleGrid';
import { ScheduleSearch } from '@/features/schedule/ScheduleSearch';
import { ScheduleStatusBar } from '@/features/schedule/ScheduleStatusBar';
import { ScheduleToolbar } from '@/features/schedule/ScheduleToolbar';
import { findMatchingActivityIds } from '@/features/schedule/search';
import { selectedActivityIds } from '@/features/schedule/selection';
import { SplitPane } from '@/features/schedule/SplitPane';
import { UpdateProgressDialog } from '@/features/schedule/UpdateProgressDialog';
import {
  useScheduleEditor,
  type ScheduleEditorController,
} from '@/features/schedule/useScheduleEditor';
import { canEdit } from '@/features/workspaces/roles';
import { useCompareChoice } from '@/hooks/useCompareChoice';
import { useGridView } from '@/hooks/useGridView';
import { useDownloadSourceFile } from '@/hooks/useImportReport';
import { useProject } from '@/hooks/useProjects';
import { useProjectSchedules } from '@/hooks/useProjectSchedules';
import { useScheduleComparison } from '@/hooks/useScheduleComparison';
import { comparisonFailedNotice } from '@/features/schedule/comparison-notices';
import { useScheduleDocument } from '@/hooks/useScheduleDocument';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';
import { useScheduleFilters } from '@/hooks/useScheduleFilters';
import { useWorkspaces } from '@/hooks/useWorkspaces';
import { errorMessage, isNotFoundError } from '@/lib/format';
import { readKey, UI_SCHEDULE_DETAILS_KEY, writeKey } from '@/lib/storage';
import { NotFoundPage } from '@/pages/NotFoundPage';

type StartUpdateRequest = StartUpdateState['startUpdate'];

/**
 * R22: opens an update the New update dialog just created in Edit mode. Unchecked, R2 applies the
 * new status date as the first edit, with nothing calculated. Checked, the activities are
 * progressed as planned from the stored dates, calculated with the source's status date, and the
 * new status date and the progress are one `applyProgressUpdate` edit (D14): no calculation runs
 * before it. If Edit mode can't start, nothing else runs. If the progress fails, R2 applies the new
 * status date after all, so a Save never writes the source's date back to the new row (R21).
 */
async function openStartedUpdate({
  request,
  storedDocument,
  newStatusDate,
  enterEdit,
  applyPendingStatusDate,
  dispatch,
  progressAsPlanned,
  isMounted,
}: {
  request: StartUpdateRequest;
  /** The document as loaded, before any edit or calculation. */
  storedDocument: ScheduleDocument;
  /** The schedule row's status date (R1): the one the update starts with. */
  newStatusDate: WallClock | null;
  enterEdit: ScheduleEditorController['enterEdit'];
  applyPendingStatusDate: ScheduleEditorController['applyPendingStatusDate'];
  dispatch: ScheduleEditorController['dispatch'];
  progressAsPlanned: ReturnType<typeof useScheduleEngine>['progressAsPlanned'];
  isMounted(): boolean;
}): Promise<void> {
  if (!request.progressAsPlanned) {
    if (!(await enterEdit())) return;
  } else {
    if (!(await enterEdit({ applyPendingStatusDate: false }))) return;
    if (newStatusDate !== null) {
      try {
        const result = await progressAsPlanned(storedDocument, 'all', newStatusDate);
        if (!isMounted()) return;
        const applied = dispatch({
          type: 'applyProgressUpdate',
          statusDate: newStatusDate,
          changes: result.changes,
        });
        if (!applied.ok) {
          applyPendingStatusDate();
          toast.error(applied.error);
          return;
        }
      } catch (error) {
        if (isMounted()) {
          applyPendingStatusDate();
          toast.error(errorMessage(error));
        }
        return;
      }
    }
  }
  if (isMounted()) {
    toast.success(`Update ${request.updateNumber} created. Review the progress and save.`);
  }
}

/** R15: the status-bar notice for codes that appear more than once on either side. */
function duplicateCodesNotice(count: number): string {
  return count === 1
    ? '1 activity code appears more than once; the first of each is compared.'
    : `${count.toLocaleString('en-US')} activity codes appear more than once; the first of each is compared.`;
}

/** No filter checked: what the grid applies while D28 has the stored filters off. */
const NO_FILTERS: ReadonlySet<FilterId> = new Set();

function ScheduleEditorWorkspace({
  schedule,
  project,
  projectSchedules,
  workspace,
  initialDocument,
  initialRevision,
  statusDateChanged,
  onEditingChange,
  startUpdate,
  onStartUpdateHandled,
}: {
  schedule: Schedule;
  /** The project the PDF report is headed with (R29). */
  project: Pick<Project, 'code' | 'name'>;
  /** The project's schedules, archived included, for Compare with (R14). */
  projectSchedules: readonly Schedule[];
  workspace: WorkspaceSummary;
  initialDocument: ScheduleDocument;
  initialRevision: number;
  /** R1: the schedule row's status date differs from the stored document's. */
  statusDateChanged: StatusDateChange | null;
  onEditingChange(editing: boolean): void;
  /** R22: the New update dialog asks to open this new update ready to progress. */
  startUpdate: StartUpdateRequest | null;
  /** Called once the R22 flow has started, so the route state is cleared. */
  onStartUpdateHandled(): void;
}): ReactElement {
  const { openDialog } = useDialogs();
  const editor = useScheduleEditor({
    schedule,
    initialDocument,
    initialRevision,
    onEditingChange,
    // R2: Edit mode applies the row's status date as its first edit.
    pendingStatusDate: statusDateChanged !== null ? statusDateChanged.to : undefined,
  });
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const ganttRef = useRef<ScheduleGanttHandle>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [zoom, setZoom] = useState<GanttZoom>('week');
  const [gridView, setGridView] = useGridView(schedule.id);
  const [compareWithId, setCompareWithId] = useCompareChoice(schedule, projectSchedules);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [filterActive, setFilterActive] = useState(false);
  const [storedFilters, setFilters] = useScheduleFilters(schedule.id);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(
    () => readKey(UI_SCHEDULE_DETAILS_KEY) === '1',
  );
  const [detailsTab, setDetailsTab] = useState<DetailsTab>('details');
  const [updateProgressOpen, setUpdateProgressOpen] = useState(false);
  const [exportPdfOpen, setExportPdfOpen] = useState(false);
  const { progressAsPlanned } = useScheduleEngine();
  const mountedRef = useRef(true);
  // The schedule whose R22 flow has started. StrictMode runs effects twice in development; the
  // flow must still run once per navigation.
  const startedUpdateRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // R22: start the flow, then clear the route state while the editor is still clean, so the
  // dirty-leave guard never sees that navigation.
  const { enterEdit, applyPendingStatusDate, dispatch } = editor;
  useEffect(() => {
    if (startUpdate === null || startedUpdateRef.current === schedule.id) return;
    startedUpdateRef.current = schedule.id;
    void openStartedUpdate({
      request: startUpdate,
      storedDocument: initialDocument,
      newStatusDate:
        statusDateChanged !== null ? statusDateChanged.to : initialDocument.settings.statusDate,
      enterEdit,
      applyPendingStatusDate,
      dispatch,
      progressAsPlanned,
      isMounted: () => mountedRef.current,
    });
    onStartUpdateHandled();
  }, [
    applyPendingStatusDate,
    dispatch,
    enterEdit,
    initialDocument,
    onStartUpdateHandled,
    progressAsPlanned,
    schedule.id,
    startUpdate,
    statusDateChanged,
  ]);

  const toggleDetails = useCallback(() => {
    setDetailsOpen((prev) => {
      const next = !prev;
      writeKey(UI_SCHEDULE_DETAILS_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  const matches = useMemo(
    () => findMatchingActivityIds(editor.document.activities, searchQuery),
    [editor.document.activities, searchQuery],
  );

  const searchFilterIds = useMemo<ReadonlySet<string> | null>(() => {
    if (!filterActive || searchQuery.trim() === '') return null;
    return new Set(matches);
  }, [filterActive, matches, searchQuery]);

  // R16, R17: the comparison reads the dates shown on screen, as the rows do.
  const shownDocument = useMemo<ScheduleDocument>(
    () =>
      editor.summary === editor.document.computed
        ? editor.document
        : { ...editor.document, computed: editor.summary },
    [editor.document, editor.summary],
  );
  const compareWith =
    compareWithId === null ? undefined : projectSchedules.find((s) => s.id === compareWithId);
  const {
    comparison,
    status: comparisonStatus,
    compareDocument,
  } = useScheduleComparison({
    schedule,
    document: shownDocument,
    other: compareWith,
    role: workspace.myRole,
  });

  // Behind baseline needs a comparison; without one it is set aside, not an empty grid (controller
  // decision for Task 13). It comes back when a comparison is ready.
  const filters = useMemo(
    () => effectiveFilters(storedFilters, comparison !== null),
    [comparison, storedFilters],
  );

  // Release 2 R28: a Dashboard link names an activity (`?activity={id}`). The editor mounts once
  // the document is ready; the activity is then selected, once per schedule and activity, while
  // rendering (the editor's selection is this component's state), and an id the document doesn't
  // have is ignored. An effect further down scrolls the row into view.
  const [searchParams] = useSearchParams();
  const linkedActivityId = searchParams.get('activity');
  const [linkedActivity, setLinkedActivity] = useState<{
    scheduleId: string;
    activityId: string;
  } | null>(null);
  if (
    linkedActivityId !== null &&
    (linkedActivity?.scheduleId !== schedule.id || linkedActivity.activityId !== linkedActivityId)
  ) {
    setLinkedActivity({ scheduleId: schedule.id, activityId: linkedActivityId });
    if (editor.document.activities.some((activity) => activity.id === linkedActivityId)) {
      editor.jumpToActivity(linkedActivityId);
    }
  }

  // Release 2 D28: while the link is open, stored filters that would hide the linked activity are
  // off, and a notice says so. Whether they are off is judged once per link, while rendering, as
  // soon as the filters can be judged: Behind baseline needs the comparison, so with it stored the
  // judgement waits until the comparison has stopped loading. The stored choice is kept; turning
  // the filters back on, or changing them, settles them as on for this link.
  const [linkFilters, setLinkFilters] = useState<{ link: object; off: boolean } | null>(null);
  const openLink =
    linkedActivity !== null &&
    linkedActivity.scheduleId === schedule.id &&
    linkedActivity.activityId === linkedActivityId
      ? linkedActivity
      : null;
  const linkedCode =
    openLink === null
      ? undefined
      : editor.document.activities.find((activity) => activity.id === openLink.activityId)?.code;
  if (
    openLink !== null &&
    linkedCode !== undefined &&
    linkFilters?.link !== openLink &&
    (comparisonStatus !== 'loading' || !storedFilters.has('behindBaseline'))
  ) {
    const kept = shownActivityIds(shownDocument, storedFilters, null, comparison);
    setLinkFilters({ link: openLink, off: kept !== null && !kept.has(openLink.activityId) });
  }
  const filtersOff = openLink !== null && linkFilters?.link === openLink && linkFilters.off;
  const appliedFilters = filtersOff ? NO_FILTERS : storedFilters;
  const filtersNoticeId = useId();
  const turnFiltersBackOn = useCallback(() => {
    if (openLink !== null) setLinkFilters({ link: openLink, off: false });
  }, [openLink]);

  // R23: the Filter menu's activities (over the dates shown on screen) AND the search in filter
  // mode; buildVisibleRows keeps the WBS ancestors of what is left.
  const filterActivityIds = useMemo(
    () => shownActivityIds(shownDocument, appliedFilters, searchFilterIds, comparison),
    [appliedFilters, comparison, searchFilterIds, shownDocument],
  );

  const visibleRows = useMemo(
    () =>
      buildVisibleRows(
        editor.document,
        editor.summary,
        editor.rollups,
        editor.collapsedWbsIds,
        filterActivityIds,
        comparison,
      ),
    [
      comparison,
      editor.collapsedWbsIds,
      editor.document,
      editor.rollups,
      editor.summary,
      filterActivityIds,
    ],
  );

  // R28 "Rows shown now": the same filters, search and collapsed WBS over the dates and comparison
  // the PDF prints, which Export PDF may have just calculated and compared again (R27, D18).
  const { collapsedWbsIds } = editor;
  const buildShownRows = useCallback(
    (dates: ReportDates) =>
      shownScheduleRows({
        ...dates,
        collapsedWbsIds,
        storedFilters: appliedFilters,
        searchIds: searchFilterIds,
      }),
    [appliedFilters, collapsedWbsIds, searchFilterIds],
  );

  // R25: a Shift+click range runs over the rows shown now, in their order.
  const orderedKeys = useMemo(() => visibleRows.map((r) => r.key), [visibleRows]);
  const { selectRow } = editor;
  const handleSelectRow = useCallback(
    (key: string, mode: 'single' | 'toggle' | 'range') => selectRow(key, mode, orderedKeys),
    [orderedKeys, selectRow],
  );

  const selectedIds = useMemo(() => selectedActivityIds(editor.selection), [editor.selection]);
  const selectedActivityCount = selectedIds.length;

  const openUpdateProgress = useCallback(() => setUpdateProgressOpen(true), []);
  const openExportPdf = useCallback(() => setExportPdfOpen(true), []);

  // R12: Apply sets the new status date and the progress as one undoable edit; Auto-calculate
  // follows as for any edit.
  const applyProgressUpdate = useCallback(
    (statusDate: WallClock, changes: Record<string, ProgressChanges>) => {
      const res = dispatch({ type: 'applyProgressUpdate', statusDate, changes });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setUpdateProgressOpen(false);
    },
    [dispatch],
  );

  const handleGanttScrollTop = useCallback((nextTop: number) => {
    setScrollTop(nextTop);
    if (gridScrollRef.current && gridScrollRef.current.scrollTop !== nextTop) {
      gridScrollRef.current.scrollTop = nextTop;
    }
  }, []);

  const jumpAndScrollToActivity = useCallback(
    (activityId: string) => {
      editor.jumpToActivity(activityId);
      const targetIdx = visibleRows.findIndex((r) => r.key === `act:${activityId}`);
      if (targetIdx >= 0) {
        const nextTop = Math.max(0, (targetIdx - 2) * SCHEDULE_ROW_HEIGHT);
        handleGanttScrollTop(nextTop);
      }
    },
    [editor, handleGanttScrollTop, visibleRows],
  );

  // Scrolls the grid to the linked row once per link, and once more if D28 then turns the filters
  // off (the rows above it change); the grid's scroll event moves the Gantt.
  const scrolledLinkRef = useRef<{ link: object; filtersOff: boolean } | null>(null);
  useEffect(() => {
    if (linkedActivity === null) return;
    const done = scrolledLinkRef.current;
    if (done !== null && done.link === linkedActivity && (done.filtersOff || !filtersOff)) return;
    const grid = gridScrollRef.current;
    if (grid === null) return;
    scrolledLinkRef.current = { link: linkedActivity, filtersOff };
    const index = visibleRows.findIndex((row) => row.key === `act:${linkedActivity.activityId}`);
    if (index >= 0) grid.scrollTop = Math.max(0, (index - 2) * SCHEDULE_ROW_HEIGHT);
  }, [filtersOff, linkedActivity, visibleRows]);

  const selectAndScrollToWbs = useCallback(
    (wbsId: string) => {
      editor.selectKey(`wbs:${wbsId}`);
      const targetIdx = visibleRows.findIndex((r) => r.key === `wbs:${wbsId}`);
      if (targetIdx >= 0) {
        const nextTop = Math.max(0, (targetIdx - 2) * SCHEDULE_ROW_HEIGHT);
        handleGanttScrollTop(nextTop);
      }
    },
    [editor, handleGanttScrollTop, visibleRows],
  );

  const handleZoomToFit = useCallback(() => {
    ganttRef.current?.zoomToFit();
  }, []);

  const paletteRegistration = useMemo<SchedulePaletteRegistration>(() => {
    const editable = canEdit(workspace) && schedule.archivedAt === null;
    const baseCommands: SchedulePaletteCommandItem[] = [
      {
        id: 'calculate',
        label: 'Calculate schedule',
        shortcut: 'F5',
        onSelect: () => {
          void editor.calculate();
        },
      },
      {
        id: 'toggle-critical',
        label: editor.showCritical ? 'Hide critical path' : 'Show critical path',
        onSelect: () => {
          editor.setShowCritical(!editor.showCritical);
        },
      },
      {
        id: 'toggle-links',
        label: editor.showLinks ? 'Hide relationship lines' : 'Show relationship lines',
        onSelect: () => {
          editor.setShowLinks(!editor.showLinks);
        },
      },
      {
        id: 'toggle-driving',
        label: editor.drivingPath ? 'Clear driving path' : 'Show driving path',
        disabled: editor.selectedActivityId === null,
        onSelect: () => {
          void editor.toggleDrivingPath();
        },
      },
      {
        id: 'zoom-to-fit',
        label: 'Zoom to fit',
        onSelect: handleZoomToFit,
      },
      {
        id: 'toggle-details',
        label: detailsOpen ? 'Hide details panel' : 'Show details panel',
        onSelect: toggleDetails,
      },
    ];

    const commands: SchedulePaletteCommandItem[] = !editable
      ? baseCommands
      : editor.mode === 'view'
        ? [
            {
              id: 'enter-edit',
              label: 'Enter edit mode',
              onSelect: () => {
                void editor.enterEdit();
              },
            },
            ...baseCommands,
          ]
        : [
            {
              id: 'save-schedule',
              label: 'Save schedule',
              shortcut: 'Ctrl+S',
              disabled: !editor.dirty,
              onSelect: () => {
                void editor.save();
              },
            },
            ...baseCommands,
            {
              id: 'add-activity',
              label: 'Add activity',
              onSelect: () => {
                const selectedAct = editor.document.activities.find(
                  (a) => a.id === editor.selectedActivityId,
                );
                const wbsId =
                  selectedAct?.wbsId ??
                  (editor.selectedKey?.startsWith('wbs:')
                    ? editor.selectedKey.slice(4)
                    : (editor.document.wbs[0]?.id ?? null));
                editor.dispatch({
                  type: 'addActivity',
                  wbsId,
                  afterActivityId: editor.selectedActivityId,
                });
              },
            },
            {
              id: 'add-wbs',
              label: 'Add WBS node',
              onSelect: () => {
                const parentId = editor.selectedKey?.startsWith('wbs:')
                  ? editor.selectedKey.slice(4)
                  : null;
                editor.dispatch({
                  type: 'addWbsNode',
                  parentId,
                  afterWbsId: null,
                });
              },
            },
          ];

    return {
      activities: editor.document.activities.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
      })),
      wbs: editor.document.wbs.map((w) => ({
        id: w.id,
        code: w.code,
        name: w.name,
      })),
      commands,
      onJumpToActivity: jumpAndScrollToActivity,
      onSelectWbs: selectAndScrollToWbs,
    };
  }, [
    detailsOpen,
    editor,
    handleZoomToFit,
    jumpAndScrollToActivity,
    schedule.archivedAt,
    selectAndScrollToWbs,
    toggleDetails,
    workspace,
  ]);

  useRegisterSchedulePalette(paletteRegistration);

  const handleSearchQueryChange = useCallback(
    (nextQuery: string) => {
      setSearchQuery(nextQuery);
      setMatchIndex(0);
      const nextMatches = findMatchingActivityIds(editor.document.activities, nextQuery);
      if (nextMatches.length > 0) {
        jumpAndScrollToActivity(nextMatches[0]!);
      }
    },
    [editor.document.activities, jumpAndScrollToActivity],
  );

  const handleSearchStep = useCallback(
    (delta: 1 | -1) => {
      if (matches.length === 0) return;
      const nextIdx = (matchIndex + delta + matches.length) % matches.length;
      setMatchIndex(nextIdx);
      jumpAndScrollToActivity(matches[nextIdx]!);
    },
    [jumpAndScrollToActivity, matchIndex, matches],
  );

  const statusNotices: string[] = [];
  // R2: View mode shows the stored dates and says which status date they were calculated with.
  if (
    editor.mode === 'view' &&
    statusDateChanged !== null &&
    editor.document.settings.statusDate !== statusDateChanged.to
  ) {
    statusNotices.push(
      `Dates were calculated with the status date ${formatScheduleDate(statusDateChanged.from)}. Edit and calculate to use ${formatScheduleDate(statusDateChanged.to)}.`,
    );
  }
  // R15: duplicated codes are compared by their first occurrence.
  if (comparison !== null && comparison.duplicateCodes > 0) {
    statusNotices.push(duplicateCodesNotice(comparison.duplicateCodes));
  }
  // A chosen schedule that can't be compared would otherwise look like one with no matches.
  if (compareWith !== undefined && comparisonStatus === 'error') {
    statusNotices.push(comparisonFailedNotice(compareWith));
  }
  // R24: the BL headers' hint, also shown here for keyboard and touch users.
  if (gridView === 'baseline' && compareWithId === null) {
    statusNotices.push(NO_COMPARISON_HINT);
  }

  // Dirty-leave guards: React Router navigation blocker + browser beforeunload (spec §7.2, D7, V8).
  const blocker = useBlocker(editor.dirty);

  useEffect(() => {
    if (!editor.dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editor.dirty]);

  // Global keyboard shortcuts: Ctrl+F, F5, Ctrl+S, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y (spec §7.2, S11).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'f') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (event.key === 'F5') {
        event.preventDefault();
        void editor.calculate();
        return;
      }

      if (mod && key === 's') {
        event.preventDefault();
        if (editor.mode === 'edit' && editor.dirty) {
          void editor.save();
        }
        return;
      }

      const target = event.target as HTMLElement | null;
      const inInput =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (!inInput && editor.mode === 'edit' && mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) editor.redo();
        else editor.undo();
        return;
      }

      if (!inInput && editor.mode === 'edit' && mod && key === 'y') {
        event.preventDefault();
        editor.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  return (
    <div className="flex h-[calc(100dvh-48px-36px)] min-h-[480px] flex-col gap-2">
      <div className="flex items-center gap-2">
        <h1 className={PAGE_HEADING_CLASSES}>{schedule.name}</h1>
        {schedule.code !== null && schedule.code.trim() !== '' && (
          <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px font-mono text-2xs font-medium text-muted-foreground">
            {schedule.code}
          </span>
        )}
      </div>

      <ScheduleToolbar
        schedule={schedule}
        workspace={workspace}
        editor={editor}
        zoom={zoom}
        onZoomChange={setZoom}
        onZoomToFit={() => ganttRef.current?.zoomToFit()}
        detailsOpen={detailsOpen}
        onToggleDetails={toggleDetails}
        onJumpToActivity={jumpAndScrollToActivity}
        onUpdateProgress={openUpdateProgress}
        onExportPdf={openExportPdf}
        onNewUpdate={() =>
          openDialog('newUpdate', { projectId: schedule.projectId, scheduleId: schedule.id })
        }
        viewSlot={
          <>
            <Select value={gridView} onValueChange={(v) => setGridView(v as GridViewId)}>
              <SelectTrigger aria-label="Grid view" className="h-7 w-28 text-xs">
                <SelectValue>{GRID_VIEWS[gridView].label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {GRID_VIEW_IDS.map((id) => (
                  <SelectItem key={id} value={id}>
                    {GRID_VIEWS[id].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <CompareWithSelect
              schedules={projectSchedules}
              currentId={schedule.id}
              value={compareWithId}
              onChange={setCompareWithId}
            />
          </>
        }
        filterSlot={
          <FilterMenu
            value={filters}
            onChange={(next) => {
              turnFiltersBackOn();
              setFilters(
                comparison === null && storedFilters.has('behindBaseline')
                  ? new Set([...next, 'behindBaseline'])
                  : next,
              );
            }}
            hasComparison={comparison !== null}
          />
        }
        searchSlot={
          <ScheduleSearch
            inputRef={searchInputRef}
            query={searchQuery}
            onQueryChange={handleSearchQueryChange}
            matches={matches}
            activeIndex={matchIndex}
            onStep={handleSearchStep}
            filterActive={filterActive}
            onToggleFilter={() => setFilterActive((prev) => !prev)}
          />
        }
      />

      {/* D28: the live region stays in place, so the notice is announced when it appears; empty,
          it takes back the gap the column puts after it. */}
      <div
        role="status"
        aria-labelledby={filtersOff ? filtersNoticeId : undefined}
        className="empty:-mb-2"
      >
        {filtersOff && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-foreground">
            <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span id={filtersNoticeId}>
              {`Filters are off to show ${linkedCode?.trim() || 'the linked activity'}.`}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                turnFiltersBackOn();
                // The button goes with the notice; focus moves to the grid it changed.
                gridScrollRef.current?.focus();
              }}
            >
              Turn filters back on
            </Button>
          </div>
        )}
      </div>

      {editor.cycleError !== null && (
        <CycleErrorBanner
          error={editor.cycleError}
          onJumpToCycleActivity={(activityId) => {
            jumpAndScrollToActivity(activityId);
            setDetailsTab('relationships');
            setDetailsOpen(true);
            writeKey(UI_SCHEDULE_DETAILS_KEY, '1');
          }}
        />
      )}

      {editor.mode === 'edit' && (editor.revisionConflict || editor.lock.lost) && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-warning-border bg-warning-bg px-3 py-2 text-xs font-medium text-warning-foreground"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {editor.revisionConflict
              ? 'This schedule was changed elsewhere. Download your changes or reload the schedule.'
              : 'Your edit lock expired. Download your changes or reload the schedule.'}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={editor.downloadChanges}
          >
            <Download aria-hidden="true" />
            Download your changes
          </Button>
        </div>
      )}

      {editor.mode === 'edit' && editor.movedStatusDate !== null && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-warning-border bg-warning-bg px-3 py-2 text-xs font-medium text-warning-foreground"
        >
          <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {`The status date moved to ${formatScheduleDate(editor.movedStatusDate)}. Update progress, or calculate.`}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={openUpdateProgress}
          >
            Update progress…
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={editor.isCalculating}
            onClick={() => {
              void editor.calculate();
            }}
          >
            Calculate
          </Button>
        </div>
      )}

      <SplitPane
        left={
          <ScheduleGrid
            rows={visibleRows}
            selectedKey={editor.selectedKey}
            selectedKeys={editor.selection.keys}
            showCritical={editor.showCritical}
            mode={editor.mode}
            document={editor.document}
            onDispatch={editor.dispatch}
            onSelectKey={editor.selectKey}
            onSelectRow={handleSelectRow}
            onSelectAll={editor.selectAll}
            onClearSelection={editor.clearSelection}
            onToggleWbs={editor.toggleWbs}
            scrollContainerRef={gridScrollRef}
            onScroll={setScrollTop}
            view={gridView}
            hasComparison={compareWithId !== null}
          />
        }
        right={
          <ScheduleGantt
            ref={ganttRef}
            rows={visibleRows}
            document={editor.document}
            summary={editor.summary}
            selectedKey={editor.selectedKey}
            showCritical={editor.showCritical}
            showLinks={editor.showLinks}
            drivingPath={editor.drivingPath}
            comparison={comparison}
            zoom={zoom}
            mode={editor.mode}
            onDispatch={editor.dispatch}
            onZoomChange={setZoom}
            onSelectKey={editor.selectKey}
            onSelectRow={handleSelectRow}
            scrollTop={scrollTop}
            onScrollTopChange={handleGanttScrollTop}
          />
        }
      />

      {detailsOpen && (
        <ScheduleDetailsPanel
          document={editor.document}
          summary={editor.summary}
          rollups={editor.rollups}
          selectedKey={editor.selectedKey}
          selectedActivityCount={selectedActivityCount}
          mode={editor.mode}
          activeTab={detailsTab}
          onTabChange={setDetailsTab}
          onClose={() => {
            setDetailsOpen(false);
            writeKey(UI_SCHEDULE_DETAILS_KEY, '0');
          }}
          onJumpToActivity={jumpAndScrollToActivity}
          onDispatch={editor.dispatch}
          onUpdateProgress={openUpdateProgress}
        />
      )}

      <ScheduleStatusBar
        code={schedule.code ?? schedule.name}
        statusDate={editor.document.settings.statusDate}
        displayMode={editor.document.settings.displayMode}
        profile={editor.document.settings.profile}
        stale={editor.stale}
        totalActivities={editor.document.activities.length}
        shownActivities={
          filterActivityIds !== null ? filterActivityIds.size : editor.document.activities.length
        }
        isFiltered={filterActivityIds !== null}
        zoom={zoom}
        durationMs={editor.summary?.durationMs ?? null}
        notices={statusNotices}
      />

      <UpdateProgressDialog
        open={updateProgressOpen && editor.mode === 'edit'}
        onOpenChange={setUpdateProgressOpen}
        scheduleId={schedule.id}
        document={editor.document}
        selectedActivityIds={selectedIds}
        onApply={applyProgressUpdate}
      />

      {/* R27–R29: the progress report of what's on screen, unsaved edits included. */}
      <ExportPdfDialog
        open={exportPdfOpen}
        onOpenChange={setExportPdfOpen}
        editor={editor}
        schedule={schedule}
        project={project}
        comparison={comparison}
        comparedWith={
          comparisonStatus === 'loading' || comparisonStatus === 'ready'
            ? (compareWith ?? null)
            : null
        }
        shownRows={visibleRows}
        buildShownRows={buildShownRows}
        view={gridView}
        compareDocument={compareDocument}
      />

      <DirtyLeaveDialog
        open={blocker.state === 'blocked'}
        onKeep={() => {
          if (blocker.state === 'blocked') blocker.reset();
        }}
        onDiscard={() => {
          void editor.lock.release().catch(() => undefined);
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      />

      <div role="status" aria-live="polite" className="sr-only">
        {editor.lastAnnouncement}
      </div>
    </div>
  );
}

function ScheduleDocumentHost({
  schedule,
  project,
  projectSchedules,
  workspace,
  startUpdate,
  onStartUpdateHandled,
}: {
  schedule: Schedule;
  project: Pick<Project, 'code' | 'name'>;
  projectSchedules: readonly Schedule[];
  workspace: WorkspaceSummary;
  startUpdate: StartUpdateRequest | null;
  onStartUpdateHandled(): void;
}): ReactElement {
  // While the editor is in Edit mode a revision saved elsewhere does not replace it, so its unsaved
  // edits stay in memory (P4 core plan Review Focus 1).
  const [editing, setEditing] = useState(false);
  const docState = useScheduleDocument(schedule, workspace.myRole, { editing });
  const downloadSource = useDownloadSourceFile();

  if (docState.status === 'loading') {
    return (
      <div className="flex flex-col gap-3">
        <h1 className={PAGE_HEADING_CLASSES}>{schedule.name}</h1>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-[460px] w-full" />
      </div>
    );
  }

  if (docState.status === 'materializing') {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h1 className={PAGE_HEADING_CLASSES}>{schedule.name}</h1>
          <span className="text-sm text-muted-foreground">Preparing schedule…</span>
        </div>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-[460px] w-full" />
      </div>
    );
  }

  if (docState.status === 'needs_editor') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className={PAGE_HEADING_CLASSES}>{schedule.name}</h1>
        <EmptyState
          icon={Info}
          title="Not ready yet"
          description="This schedule hasn't been opened by an editor yet."
        />
      </div>
    );
  }

  if (docState.status === 'legacy_import') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className={PAGE_HEADING_CLASSES}>{schedule.name}</h1>
        <EmptyState
          icon={Download}
          title="Re-import needed"
          description="This schedule was imported before the schedule editor was added. Download the original file and import it again to open it."
          action={
            <Button
              type="button"
              size="sm"
              disabled={downloadSource.isPending}
              onClick={() => {
                void downloadSource
                  .mutateAsync(schedule.id)
                  .catch((err) => toast.error(errorMessage(err)));
              }}
            >
              <Download aria-hidden="true" />
              Download original file
            </Button>
          }
        />
      </div>
    );
  }

  if (docState.status === 'error') {
    return (
      <SectionError
        error={docState.error}
        onRetry={() => window.location.reload()}
        className="py-16"
      />
    );
  }

  return (
    <ScheduleEditorWorkspace
      key={schedule.id}
      schedule={schedule}
      project={project}
      projectSchedules={projectSchedules}
      workspace={workspace}
      initialDocument={docState.document}
      initialRevision={docState.dataRevision}
      statusDateChanged={docState.statusDateChanged}
      onEditingChange={setEditing}
      startUpdate={startUpdate}
      onStartUpdateHandled={onStartUpdateHandled}
    />
  );
}

/**
 * Schedule editor route (`/w/:workspaceId/p/:projectId/schedule`, spec §7.2). Resolves
 * `?scheduleId=` or the project's current schedule, handles unmaterialized/legacy/empty states,
 * and mounts the interactive schedule editor workspace.
 */
export function SchedulePage(): ReactElement {
  const { workspaceId, projectId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { openDialog } = useDialogs();
  // R22: the New update dialog's request, which the editor runs once; then the state is cleared.
  const startUpdate = readStartUpdate(location.state);
  const { pathname, search } = location;
  const clearStartUpdate = useCallback(() => {
    void navigate(pathname + search, { replace: true, state: null });
  }, [navigate, pathname, search]);
  const workspaces = useWorkspaces();
  const projectQuery = useProject(workspaceId, projectId);
  const project = projectQuery.data;
  const schedulesQuery = useProjectSchedules(project?.id);

  if (workspaceId === undefined || projectId === undefined) return <NotFoundPage />;

  const workspace = workspaces.data?.find((item) => item.id === workspaceId);
  if (isNotFoundError(projectQuery.error)) return <NotFoundPage />;
  if (project !== undefined && project.workspaceId !== workspaceId) return <NotFoundPage />;
  if (workspaces.data !== undefined && workspace === undefined) return <NotFoundPage />;

  if (project === undefined && projectQuery.isError) {
    return (
      <SectionError
        error={projectQuery.error}
        onRetry={() => void projectQuery.refetch()}
        className="py-16"
      />
    );
  }
  if (workspaces.data === undefined && workspaces.isError) {
    return (
      <SectionError
        error={workspaces.error}
        onRetry={() => void workspaces.refetch()}
        className="py-16"
      />
    );
  }
  if (schedulesQuery.data === undefined && schedulesQuery.isError) {
    return (
      <SectionError
        error={schedulesQuery.error}
        onRetry={() => void schedulesQuery.refetch()}
        className="py-16"
      />
    );
  }
  if (project === undefined || workspace === undefined || schedulesQuery.data === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-[460px] w-full" />
      </div>
    );
  }

  const allSchedules = schedulesQuery.data;
  const nonArchived = allSchedules.filter((s) => s.archivedAt === null);
  const requestedId = searchParams.get('scheduleId');
  const schedule = requestedId
    ? allSchedules.find((s) => s.id === requestedId)
    : (nonArchived.find((s) => s.isCurrent) ?? nonArchived[0]);

  if (requestedId !== null && schedule === undefined) {
    return <NotFoundPage />;
  }

  if (schedule === undefined) {
    const editable = canEdit(workspace);
    return (
      <EmptyState
        icon={ChartGantt}
        title="No schedules yet"
        description={
          editable
            ? 'Create a blank schedule or import one from your planning tool.'
            : 'Schedules in this project will appear here.'
        }
        action={
          editable ? (
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => openDialog('newSchedule', { projectId: project.id })}
              >
                <Plus aria-hidden="true" />
                New schedule
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openDialog('importSchedule', { projectId: project.id })}
                className="border-input bg-card dark:bg-card"
              >
                <FileUp aria-hidden="true" />
                Import schedule
              </Button>
            </div>
          ) : undefined
        }
      />
    );
  }

  return (
    <ScheduleDocumentHost
      key={schedule.id}
      schedule={schedule}
      project={project}
      projectSchedules={allSchedules}
      workspace={workspace}
      startUpdate={startUpdate}
      onStartUpdateHandled={clearStartUpdate}
    />
  );
}
