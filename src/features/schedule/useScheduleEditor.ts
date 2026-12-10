import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  DrivingPath,
  ScheduleDocument,
  SolveResult,
  SolverError,
  WallClock,
} from '@/data/schedule-types';
import type { Schedule, ScheduleLock } from '@/data/types';
import {
  applyCommand,
  emptyHistory,
  record,
  redo as redoHistory,
  undo as undoHistory,
  type CommandResult,
  type EditHistory,
  type ScheduleCommand,
} from '@/features/schedule/commands';
import {
  EMPTY_SELECTION,
  reduceSelection,
  type RowSelection,
  type SelectionAction,
  pruneSelection,
} from '@/features/schedule/selection';
import { useSaveScheduleDocument } from '@/hooks/useScheduleDocument';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';
import {
  isLockExpiredError,
  isRevisionConflictError,
  useScheduleLock,
} from '@/hooks/useScheduleLock';
import { saveFile } from '@/lib/download';
import { errorMessage } from '@/lib/format';

export interface ScheduleEditorState {
  document: ScheduleDocument;
  summary: ComputedScheduleSummary | null;
  rollups: Record<string, ComputedWbsRollup>;
  mode: 'view' | 'edit';
  dirty: boolean;
  /** The dates need calculating: edited since the last calculation, or saved that way (R35). */
  stale: boolean;
  /** Someone else saved since this document was loaded or saved (R5); the lock was given back. */
  revisionConflict: boolean;
  isCalculating: boolean;
  isSaving: boolean;
  cycleError: SolverError | null;
  /** The selected rows (R25): one WBS row, or one or more activities. */
  selection: RowSelection;
  /** The selection's anchor, the row the Details panel, the Gantt and the toolbar act on. */
  selectedKey: string | null; // 'wbs:{id}' | 'act:{id}'
  selectedActivityId: string | null;
  collapsedWbsIds: ReadonlySet<string>;
  showCritical: boolean;
  showLinks: boolean;
  drivingPath: DrivingPath | null;
  canUndo: boolean;
  canRedo: boolean;
  lastAnnouncement: string; // fed to aria-live="polite"
  /**
   * The status date Edit mode took from the schedule row (Release 1 R2). `null` again once a
   * calculation succeeds, after an `applyProgressUpdate` edit, after Discard, and whenever the
   * document no longer holds that date (after Undo; Redo brings it back).
   */
  movedStatusDate: WallClock | null;
  /** `options.calculate: false` skips Auto-calculate for this edit. */
  dispatch(command: ScheduleCommand, options?: { calculate?: boolean }): CommandResult;
  undo(): void;
  redo(): void;
  calculate(): Promise<SolveResult>;
  /**
   * Takes the lock. Unless `options.applyPendingStatusDate` is `false`, it then applies
   * `pendingStatusDate` as the first edit, without calculating (R2, D14).
   */
  enterEdit(options?: { applyPendingStatusDate?: boolean }): Promise<boolean>;
  /**
   * Applies `pendingStatusDate` the R2 way: one undoable `updateScheduleSettings` edit that never
   * calculates, and the moved-date banner (`movedStatusDate`). Only in Edit mode, and only while the
   * document doesn't hold that date; `true` when it applied it. `enterEdit` uses it; the New update
   * flow (R22) calls it when progressing as planned fails, so a Save still keeps the row's date.
   */
  applyPendingStatusDate(): boolean;
  exitEdit(): Promise<void>; // only when clean
  save(): Promise<boolean>;
  discard(): Promise<void>;
  downloadChanges(): void; // saves the in-memory document as "{schedule name} - unsaved changes.json"
  /** Selects only `key`; `null` clears the selection. The same as `selectRow(key, 'single')`. */
  selectKey(key: string | null): void;
  /**
   * Selects a row (R25): `toggle` adds or removes an activity, `range` selects the activities
   * between the anchor and `key` in `orderedKeys` (the visible rows' keys, in order).
   */
  selectRow(
    key: string,
    mode: 'single' | 'toggle' | 'range',
    orderedKeys?: readonly string[],
  ): void;
  /** Selects every activity among `orderedKeys` (the visible rows' keys). */
  selectAll(orderedKeys: readonly string[]): void;
  clearSelection(): void;
  jumpToActivity(activityId: string): void;
  toggleWbs(wbsId: string): void;
  setShowCritical(value: boolean): void;
  setShowLinks(value: boolean): void;
  toggleDrivingPath(): Promise<void>;
}

export interface ScheduleEditorController extends ScheduleEditorState {
  dataRevision: number;
  lock: {
    lock: ScheduleLock | null;
    isMine: boolean;
    lost: boolean;
    acquire(): Promise<void>;
    release(): Promise<void>;
    forceRelease(): Promise<void>;
  };
}

export interface UseScheduleEditorParams {
  schedule: Schedule;
  initialDocument: ScheduleDocument;
  initialRevision: number;
  /** Told when Edit mode starts and ends, so the page keeps this editor while it edits. */
  onEditingChange?(editing: boolean): void;
  /**
   * The schedule row's status date when it differs from the document's (`statusDateChanged.to`,
   * Release 1 R1); `undefined` when there is none to apply.
   */
  pendingStatusDate?: WallClock | null;
}

const EMPTY_ROLLUPS: Record<string, ComputedWbsRollup> = {};

function selectedActivityFromKey(key: string | null): string | null {
  if (key === null || !key.startsWith('act:')) return null;
  return key.slice(4);
}

/**
 * Coordinates the interactive schedule document, 100-step Undo/Redo history, Web Worker CPM
 * calculation, WBS rollups, edit lock lifecycle and explicit Save/Discard (spec §6, §7.2).
 */
export function useScheduleEditor({
  schedule,
  initialDocument,
  initialRevision,
  onEditingChange,
  pendingStatusDate,
}: UseScheduleEditorParams): ScheduleEditorController {
  const {
    solve: engineSolve,
    rollup: engineRollup,
    traceDrivingPath: engineTraceDrivingPath,
    isCalculating,
  } = useScheduleEngine();
  const { mutateAsync: saveScheduleAsync } = useSaveScheduleDocument();

  // The page may pass a newer document later (after a save); the editor keeps its own copy.
  const [openedDocument] = useState<ScheduleDocument>(initialDocument);
  const [document, setDocument] = useState<ScheduleDocument>(initialDocument);
  const [summary, setSummary] = useState<ComputedScheduleSummary | null>(initialDocument.computed);
  const [rollups, setRollups] = useState<Record<string, ComputedWbsRollup>>(
    initialDocument.computed?.wbsRollups ?? EMPTY_ROLLUPS,
  );
  const [dataRevision, setDataRevision] = useState<number>(initialRevision);
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [dirty, setDirty] = useState(false);
  // R35: a document saved while its dates needed calculating opens needing calculation. Opening
  // never calculates, even with Auto-calculate on.
  const [stale, setStale] = useState(initialDocument.computed?.savedStale === true);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [cycleError, setCycleError] = useState<SolverError | null>(null);
  const [selection, setSelection] = useState<RowSelection>(EMPTY_SELECTION);
  const [collapsedWbsIds, setCollapsedWbsIds] = useState<ReadonlySet<string>>(() => new Set());
  const [showCritical, setShowCritical] = useState(true);
  const [showLinks, setShowLinks] = useState(true);
  const [drivingPath, setDrivingPath] = useState<DrivingPath | null>(null);
  const [history, setHistory] = useState<EditHistory>(emptyHistory);
  const [lastAnnouncement, setLastAnnouncement] = useState('');
  const [movedStatusDate, setMovedStatusDate] = useState<WallClock | null>(null);

  // Refs keep synchronous snapshots accessible across async handlers and rapid command batches.
  const docRef = useRef<ScheduleDocument>(initialDocument);
  const savedDocRef = useRef<ScheduleDocument>(initialDocument);
  const summaryRef = useRef<ComputedScheduleSummary | null>(initialDocument.computed);
  const revisionRef = useRef<number>(initialRevision);
  const historyRef = useRef<EditHistory>(history);
  const modeRef = useRef<'view' | 'edit'>('view');
  const dirtyRef = useRef(false);
  const staleRef = useRef(initialDocument.computed?.savedStale === true);
  const enteringRef = useRef(false);
  const savingRef = useRef(false);
  const rollupSeqRef = useRef(0);
  // Bumped by every change that makes calculated dates outdated: a dispatch whose command is
  // stale, Undo, Redo and Discard (never Calculate). A solve started before a bump is dropped.
  const editSeqRef = useRef(0);
  // Bumped by Discard. A save that a Discard overtook neither re-takes the lock nor reports.
  const discardSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const onEditingChangeRef = useRef(onEditingChange);
  const pendingStatusDateRef = useRef(pendingStatusDate);

  // After the heartbeat takes an expired lock back: if someone saved while it was free, give it
  // back and show the revision conflict, as a Save would (R5). A save in flight checks the
  // revision itself and moves revisionRef when it lands.
  const handleRetake = useCallback((currentRevision: number): boolean => {
    if (modeRef.current !== 'edit' || savingRef.current) return false;
    if (currentRevision <= revisionRef.current) return false;
    setRevisionConflict(true);
    return true;
  }, []);
  const lock = useScheduleLock(schedule, { onRetake: handleRetake });
  const { acquire: lockAcquire, reacquire: lockReacquire, release: lockRelease } = lock;

  useEffect(() => {
    onEditingChangeRef.current = onEditingChange;
  }, [onEditingChange]);

  useEffect(() => {
    pendingStatusDateRef.current = pendingStatusDate;
  }, [pendingStatusDate]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // The page holds its document while this editor edits; if the editor goes away in Edit
      // mode, the page must load the current revision again.
      if (modeRef.current === 'edit') onEditingChangeRef.current?.(false);
    };
  }, []);

  const refreshRollups = useCallback(
    async (targetDoc: ScheduleDocument, targetSummary: ComputedScheduleSummary | null) => {
      const seq = ++rollupSeqRef.current;
      try {
        const next = await engineRollup(targetDoc, targetSummary);
        if (mountedRef.current && seq === rollupSeqRef.current) {
          setRollups(next);
        }
      } catch {
        // Ignore superseded/canceled rollup requests.
      }
    },
    [engineRollup],
  );

  // Compute initial rollups immediately so "As imported" schedules show WBS summary dates on open.
  useEffect(() => {
    let cancelled = false;
    const seq = ++rollupSeqRef.current;
    void engineRollup(openedDocument, openedDocument.computed)
      .then((next) => {
        if (!cancelled && mountedRef.current && seq === rollupSeqRef.current) {
          setRollups(next);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [engineRollup, openedDocument]);

  const runCalculate = useCallback(
    async (targetDoc: ScheduleDocument): Promise<SolveResult> => {
      const editSeq = editSeqRef.current;
      const result = await engineSolve(targetDoc);
      if (!mountedRef.current) return result;
      // The document changed while solving: keep stale and the shown dates; a newer solve or F5 applies.
      if (editSeq !== editSeqRef.current) return result;
      if (result.ok) {
        const nextSummary = result.summary;
        const nextDoc: ScheduleDocument = {
          ...docRef.current,
          computed: nextSummary,
          settings: {
            ...docRef.current.settings,
            displayMode: 'calculated',
          },
        };
        docRef.current = nextDoc;
        summaryRef.current = nextSummary;
        staleRef.current = false;
        setDocument(nextDoc);
        setSummary(nextSummary);
        setRollups(nextSummary.wbsRollups);
        setStale(false);
        setCycleError(null);
        setDrivingPath(null);
        setMovedStatusDate(null);
        if (modeRef.current === 'edit') {
          dirtyRef.current = true;
          setDirty(true);
        }
        setLastAnnouncement(`Calculated in ${Math.round(nextSummary.durationMs)} ms`);
      } else {
        setCycleError(result.error);
        setLastAnnouncement(result.error.message);
      }
      return result;
    },
    [engineSolve],
  );

  const calculate = useCallback(() => runCalculate(docRef.current), [runCalculate]);

  const dispatch = useCallback(
    (command: ScheduleCommand, options?: { calculate?: boolean }): CommandResult => {
      const result = applyCommand(docRef.current, command);
      if (!result.ok) return result;
      // Update progress answers the moved status date (R2, R12): the banner goes, even when
      // nothing was left to progress. The document keeps that date, so the state is cleared here.
      // The command is always one stale edit, so Auto-calculate follows below when it is on.
      if (command.type === 'applyProgressUpdate') setMovedStatusDate(null);
      // A command that changes nothing (clearing an actual finish that isn't there) is no edit:
      // no undo step, and the dirty and stale flags stay as they are.
      if (result.forward.length === 0) return result;
      if (result.stale) editSeqRef.current += 1;

      const nextHistory = record(historyRef.current, {
        command,
        forward: result.forward,
        inverse: result.inverse,
      });
      const nextStale = staleRef.current || result.stale;

      docRef.current = result.document;
      historyRef.current = nextHistory;
      dirtyRef.current = true;
      staleRef.current = nextStale;

      setDocument(result.document);
      setHistory(nextHistory);
      setDirty(true);
      setStale(nextStale);

      if (result.stale) {
        setDrivingPath(null);
      }

      if (result.selectId !== null) {
        const key =
          command.type === 'addWbsNode' || command.type === 'updateWbsNode'
            ? `wbs:${result.selectId}`
            : `act:${result.selectId}`;
        setSelection(reduceSelection(EMPTY_SELECTION, { type: 'single', key }));
      } else if (command.type === 'deleteActivities' || command.type === 'deleteWbsNode') {
        setSelection(EMPTY_SELECTION);
        setDrivingPath(null);
      }

      void refreshRollups(result.document, summaryRef.current);

      if (options?.calculate !== false && result.document.settings.autoCalculate && result.stale) {
        void runCalculate(result.document);
      }

      return result;
    },
    [refreshRollups, runCalculate],
  );

  const undo = useCallback(() => {
    const step = undoHistory(docRef.current, historyRef.current);
    if (step === null) return;
    editSeqRef.current += 1;
    docRef.current = step.document;
    historyRef.current = step.history;
    dirtyRef.current = true;
    staleRef.current = true;
    setDocument(step.document);
    setHistory(step.history);
    setDirty(true);
    setStale(true);
    setDrivingPath(null);
    void refreshRollups(step.document, summaryRef.current);
  }, [refreshRollups]);

  const redo = useCallback(() => {
    const step = redoHistory(docRef.current, historyRef.current);
    if (step === null) return;
    editSeqRef.current += 1;
    docRef.current = step.document;
    historyRef.current = step.history;
    dirtyRef.current = true;
    staleRef.current = true;
    setDocument(step.document);
    setHistory(step.history);
    setDirty(true);
    setStale(true);
    setDrivingPath(null);
    void refreshRollups(step.document, summaryRef.current);
  }, [refreshRollups]);

  // R2 (D14): the row's status date is an edit of its own, one undo step that leaves the dates as
  // last calculated, so "as planned" progress still works from them.
  const applyPendingStatusDate = useCallback((): boolean => {
    const pending = pendingStatusDateRef.current;
    if (
      modeRef.current !== 'edit' ||
      pending === undefined ||
      pending === docRef.current.settings.statusDate
    ) {
      return false;
    }
    const applied = dispatch(
      { type: 'updateScheduleSettings', changes: { statusDate: pending } },
      { calculate: false },
    );
    if (!applied.ok) return false;
    setMovedStatusDate(pending);
    return true;
  }, [dispatch]);

  const enterEdit = useCallback(
    async (options?: { applyPendingStatusDate?: boolean }): Promise<boolean> => {
      if (modeRef.current === 'edit') return true;
      if (enteringRef.current) return false;
      enteringRef.current = true;
      try {
        await lockAcquire();
        if (!mountedRef.current) return false;
        modeRef.current = 'edit';
        setMode('edit');
        setLastAnnouncement('Entered edit mode');
        onEditingChange?.(true);
        // The row's status date is the first edit (R2).
        if (options?.applyPendingStatusDate !== false) applyPendingStatusDate();
        return true;
      } catch (error) {
        toast.error(errorMessage(error));
        return false;
      } finally {
        enteringRef.current = false;
      }
    },
    [applyPendingStatusDate, lockAcquire, onEditingChange],
  );

  const exitEdit = useCallback(async (): Promise<void> => {
    if (dirtyRef.current) return;
    try {
      await lockRelease();
    } catch {
      // Best-effort release when exiting clean edit mode.
    }
    if (!mountedRef.current) return;
    modeRef.current = 'view';
    setMode('view');
    setRevisionConflict(false);
    setLastAnnouncement('Exited edit mode');
    onEditingChange?.(false);
  }, [lockRelease, onEditingChange]);

  const save = useCallback(async (): Promise<boolean> => {
    if (savingRef.current || !dirtyRef.current) return false;
    savingRef.current = true;
    setIsSaving(true);
    const discardSeq = discardSeqRef.current;
    // Discarded, or the page left, while this save ran: the user dropped these edits.
    const abandoned = () => !mountedRef.current || discardSeqRef.current !== discardSeq;
    // The document each attempt starts from: edits or a calculation that land while it runs stay
    // unsaved. While the dates need calculating, it sends a copy whose summary carries the marker
    // (R35); a document never calculated has no summary to mark.
    let base = docRef.current;
    let sent = base;
    const attempt = () => {
      base = docRef.current;
      sent =
        staleRef.current && base.computed !== null
          ? { ...base, computed: { ...base.computed, savedStale: true } }
          : base;
      return saveScheduleAsync({
        scheduleId: schedule.id,
        expectedRevision: revisionRef.current,
        document: sent,
      });
    };
    try {
      let saved: { schedule: Schedule; dataRevision: number };
      try {
        saved = await attempt();
      } catch (error) {
        // After a Discard the lock was given back on purpose: never take it again.
        if (!isLockExpiredError(error) || abandoned()) throw error;
        // R1/R2: take back our own expired lock (throws and flags lost if another user holds it);
        // R5's revision check still refuses the retry if anyone saved in between.
        await lockReacquire();
        if (abandoned()) return false; // the lock hook gave a lock taken after Discard back
        saved = await attempt();
      }
      if (!mountedRef.current) return true;
      revisionRef.current = saved.dataRevision;
      savedDocRef.current = sent;
      // Clean while the editor holds the document this attempt started from: the marked copy is
      // only what was stored (R35).
      let clean = base;
      if (discardSeqRef.current !== discardSeq && !dirtyRef.current) {
        // The server stored `sent` before the Discard reached it: show what is stored, not the
        // older baseline, so View mode is clean and a later Save starts from this revision. As
        // after a Discard, it needs calculating when it was saved that way (R35).
        const sentStale = sent.computed?.savedStale === true;
        docRef.current = sent;
        summaryRef.current = sent.computed;
        staleRef.current = sentStale;
        setDocument(sent);
        setSummary(sent.computed);
        setStale(sentStale);
        void refreshRollups(sent, sent.computed);
        clean = sent;
      }
      const stillDirty = docRef.current !== clean;
      historyRef.current = emptyHistory();
      dirtyRef.current = stillDirty;
      setDataRevision(saved.dataRevision);
      setHistory(historyRef.current);
      setDirty(stillDirty);
      setRevisionConflict(false);
      toast.success('Schedule saved');
      setLastAnnouncement('Schedule saved');
      return true;
    } catch (error) {
      if (abandoned()) return false;
      const changedElsewhere = isRevisionConflictError(error);
      if (changedElsewhere) setRevisionConflict(true);
      toast.error(errorMessage(error));
      if (changedElsewhere) {
        // R5: someone saved since this document was loaded. Give the lock back (quietly); the edits
        // stay in memory and the banner offers them as a download.
        try {
          await lockRelease();
        } catch {
          // Best-effort release.
        }
      }
      return false;
    } finally {
      savingRef.current = false;
      if (mountedRef.current) {
        setIsSaving(false);
      }
    }
  }, [lockReacquire, lockRelease, refreshRollups, saveScheduleAsync, schedule.id]);

  const discard = useCallback(async (): Promise<void> => {
    editSeqRef.current += 1;
    discardSeqRef.current += 1;
    const baseline = savedDocRef.current;
    // The saved document needs calculating when it was saved that way (R35).
    const baselineStale = baseline.computed?.savedStale === true;
    docRef.current = baseline;
    summaryRef.current = baseline.computed;
    historyRef.current = emptyHistory();
    dirtyRef.current = false;
    staleRef.current = baselineStale;
    setDocument(baseline);
    setSummary(baseline.computed);
    setHistory(historyRef.current);
    setDirty(false);
    setStale(baselineStale);
    setCycleError(null);
    setDrivingPath(null);
    setMovedStatusDate(null);
    void refreshRollups(baseline, baseline.computed);
    try {
      await lockRelease();
    } catch {
      // Best-effort release on discard.
    }
    if (!mountedRef.current) return;
    modeRef.current = 'view';
    setMode('view');
    setRevisionConflict(false);
    setLastAnnouncement('Discarded unsaved changes');
    onEditingChange?.(false);
  }, [lockRelease, onEditingChange, refreshRollups]);

  const downloadChanges = useCallback(() => {
    const blob = new Blob([JSON.stringify(docRef.current)], { type: 'application/json' });
    saveFile(blob, `${schedule.name} - unsaved changes.json`);
  }, [schedule.name]);

  // Every selection change clears the driving path, which belongs to the selected activity.
  const applySelection = useCallback((action: SelectionAction) => {
    setSelection((prev) => reduceSelection(prev, action));
    setDrivingPath(null);
  }, []);

  const selectRow = useCallback(
    (key: string, mode: 'single' | 'toggle' | 'range', orderedKeys: readonly string[] = []) => {
      if (mode === 'range') applySelection({ type: 'range', key, orderedKeys });
      else if (mode === 'toggle') applySelection({ type: 'toggle', key });
      else applySelection({ type: 'single', key });
    },
    [applySelection],
  );

  const selectAll = useCallback(
    (orderedKeys: readonly string[]) => applySelection({ type: 'all', orderedKeys }),
    [applySelection],
  );

  const clearSelection = useCallback(() => applySelection({ type: 'clear' }), [applySelection]);

  const selectKey = useCallback(
    (key: string | null) => {
      if (key === null) clearSelection();
      else selectRow(key, 'single');
    },
    [clearSelection, selectRow],
  );

  const jumpToActivity = useCallback((activityId: string) => {
    const currentDoc = docRef.current;
    const act = currentDoc.activities.find((a) => a.id === activityId);
    if (!act) return;

    if (act.wbsId !== null) {
      const wbsById = new Map(currentDoc.wbs.map((w) => [w.id, w]));
      const ancestors: string[] = [];
      let cursor: string | null = act.wbsId;
      while (cursor !== null) {
        ancestors.push(cursor);
        cursor = wbsById.get(cursor)?.parentId ?? null;
      }
      setCollapsedWbsIds((prev) => {
        if (!ancestors.some((id) => prev.has(id))) return prev;
        const next = new Set(prev);
        for (const id of ancestors) next.delete(id);
        return next;
      });
    }

    setSelection(reduceSelection(EMPTY_SELECTION, { type: 'single', key: `act:${activityId}` }));
  }, []);

  const toggleWbs = useCallback((wbsId: string) => {
    setCollapsedWbsIds((prev) => {
      const next = new Set(prev);
      if (next.has(wbsId)) next.delete(wbsId);
      else next.add(wbsId);
      return next;
    });
  }, []);

  // Keys of rows Undo or a delete removed drop out, so counts and Delete see only real rows.
  const liveSelection = useMemo(() => {
    const activityIds = new Set(document.activities.map((a) => a.id));
    const wbsIds = new Set(document.wbs.map((w) => w.id));
    return pruneSelection(selection, (key) =>
      key.startsWith('act:') ? activityIds.has(key.slice(4)) : wbsIds.has(key.slice(4)),
    );
  }, [selection, document.activities, document.wbs]);
  const selectedKey = liveSelection.anchor;
  const selectedActivityId = selectedActivityFromKey(selectedKey);

  const toggleDrivingPath = useCallback(async (): Promise<void> => {
    if (drivingPath !== null) {
      setDrivingPath(null);
      return;
    }
    if (selectedActivityId === null || summaryRef.current === null) return;
    try {
      const path = await engineTraceDrivingPath(selectedActivityId);
      if (mountedRef.current) setDrivingPath(path);
    } catch {
      // If loaded from a cached snapshot before any solve in this session, prime the worker cache.
      const solved = await engineSolve(docRef.current);
      if (!mountedRef.current || !solved.ok) return;
      try {
        const path = await engineTraceDrivingPath(selectedActivityId);
        if (mountedRef.current) setDrivingPath(path);
      } catch {
        // Ignore if activity cannot be traced.
      }
    }
  }, [drivingPath, engineSolve, engineTraceDrivingPath, selectedActivityId]);

  return {
    document,
    summary,
    rollups,
    mode,
    dirty,
    stale,
    revisionConflict,
    isCalculating,
    isSaving,
    cycleError,
    selection: liveSelection,
    selectedKey,
    selectedActivityId,
    collapsedWbsIds,
    showCritical,
    showLinks,
    drivingPath,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    lastAnnouncement,
    // Shown only while the document still holds the moved date, so Undo hides the banner and Redo
    // brings it back.
    movedStatusDate:
      movedStatusDate !== null && document.settings.statusDate === movedStatusDate
        ? movedStatusDate
        : null,
    dataRevision,
    lock,
    dispatch,
    undo,
    redo,
    calculate,
    enterEdit,
    applyPendingStatusDate,
    exitEdit,
    save,
    discard,
    downloadChanges,
    selectKey,
    selectRow,
    selectAll,
    clearSelection,
    jumpToActivity,
    toggleWbs,
    setShowCritical,
    setShowLinks,
    toggleDrivingPath,
  };
}
