import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronRight, Diamond, Folder, FolderOpen, Repeat } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactElement, RefObject, UIEvent } from 'react';
import { toast } from 'sonner';
import type { ActivityStatus, ScheduleDocument, WallClock } from '@/data/schedule-types';
import type { CommandResult, ScheduleCommand } from '@/features/schedule/commands';
import {
  formatPercent,
  formatScheduleDate,
  formatWorkingDays,
} from '@/features/schedule/format-schedule';
import {
  ACTIVITY_STATUS_LABELS,
  GRID_COLUMN_HEADERS,
  GRID_VIEWS,
  NO_COMPARISON_HINT,
  type GridColumnId,
  type GridViewId,
} from '@/features/schedule/grid-views';
import { InlineCellEditor } from '@/features/schedule/InlineCellEditor';
import { parseDurationInput, parsePredecessorCell } from '@/features/schedule/predecessor-text';
import {
  SCHEDULE_HEADER_HEIGHT,
  SCHEDULE_ROW_HEIGHT,
  type VisibleRow,
} from '@/features/schedule/rows';
import { cn } from '@/lib/utils';

export type EditableGridColumn =
  | 'code'
  | 'name'
  | 'duration'
  | 'percent'
  | 'predecessors'
  | 'status'
  | 'actualStart'
  | 'actualFinish'
  | 'remaining';

export interface ScheduleGridProps {
  rows: readonly VisibleRow[];
  /** The selection's anchor: keyboard navigation moves from it. */
  selectedKey: string | null;
  /** Every selected row (R25); rows in it are marked selected, besides `selectedKey`. */
  selectedKeys?: ReadonlySet<string>;
  showCritical?: boolean;
  mode?: 'view' | 'edit';
  document?: ScheduleDocument;
  onDispatch?: (command: ScheduleCommand) => CommandResult;
  onSelectKey(key: string | null): void;
  /** Ctrl/Cmd+click toggles an activity, Shift+click selects a range from the anchor (R25). */
  onSelectRow?(key: string, mode: 'single' | 'toggle' | 'range'): void;
  /** Ctrl/Cmd+A while the grid has focus, with the visible rows' keys in order (R25). */
  onSelectAll?(orderedKeys: readonly string[]): void;
  /** Esc while the grid has focus (R25). */
  onClearSelection?(): void;
  onToggleWbs(wbsId: string): void;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onScroll?: (scrollTop: number) => void;
  /** The grid view (R24); Planning shows today's columns. */
  view?: GridViewId;
  /** Whether a schedule is chosen to compare with; without one the BL headers carry a hint (R24). */
  hasComparison?: boolean;
}

interface GridColumnMeta {
  className?: string;
  /** The column shows the compared schedule's dates (R24). */
  needsComparison?: boolean;
}

const COLUMN_WIDTHS: Record<GridColumnId, string> = {
  index: 'w-10 shrink-0 text-right',
  code: 'w-24 shrink-0',
  name: 'min-w-[200px] flex-1',
  duration: 'w-16 shrink-0 text-right',
  start: 'w-24 shrink-0',
  finish: 'w-24 shrink-0',
  totalFloat: 'w-20 shrink-0 text-right',
  percent: 'w-20 shrink-0 text-right',
  predecessors: 'w-32 shrink-0',
  status: 'w-24 shrink-0',
  actualStart: 'w-24 shrink-0',
  actualFinish: 'w-24 shrink-0',
  remaining: 'w-20 shrink-0 text-right',
  blStart: 'w-24 shrink-0',
  blFinish: 'w-24 shrink-0',
  startVariance: 'w-20 shrink-0 text-right',
  finishVariance: 'w-20 shrink-0 text-right',
};

const EDITABLE_BY_COLUMN: Partial<Record<string, EditableGridColumn>> = {
  code: 'code',
  name: 'name',
  duration: 'duration',
  percent: 'percent',
  predecessors: 'predecessors',
  status: 'status',
  actualStart: 'actualStart',
  actualFinish: 'actualFinish',
  remaining: 'remaining',
};

/** What each inline editor's label names: "Edit {noun} for {code}". */
const EDITOR_LABEL_NOUNS: Record<EditableGridColumn, string> = {
  code: 'code',
  name: 'name',
  duration: 'duration',
  percent: 'percent',
  predecessors: 'predecessors',
  status: 'status',
  actualStart: 'actual start',
  actualFinish: 'actual finish',
  remaining: 'remaining duration',
};

const ACTIVITY_STATUSES: readonly ActivityStatus[] = ['not_started', 'in_progress', 'completed'];

/** The Status cell's options, in the order R10 lists them. */
const STATUS_OPTIONS = ACTIVITY_STATUSES.map((value) => ({
  value,
  label: ACTIVITY_STATUS_LABELS[value],
}));

/** The `YYYY-MM-DD` day of a stored actual date, as a date input shows it, or `''`. */
function dateInputValue(wc: WallClock | null): string {
  return wc === null ? '' : wc.slice(0, 10);
}

function isFormField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
  );
}

function isMilestoneRow(row: VisibleRow): boolean {
  return row.activityType === 'start_milestone' || row.activityType === 'finish_milestone';
}

function canInlineEdit(row: VisibleRow, column: EditableGridColumn): boolean {
  if (row.kind === 'wbs') {
    return column === 'code' || column === 'name';
  }
  switch (column) {
    case 'duration':
      return !isMilestoneRow(row);
    // R24: progress columns follow R5–R10 on activity rows.
    case 'status':
      return true;
    case 'actualStart':
      return (
        row.activityType === 'task' ||
        row.activityType === 'level_of_effort' ||
        row.activityType === 'start_milestone'
      );
    case 'actualFinish':
      return (
        row.activityType === 'task' ||
        row.activityType === 'level_of_effort' ||
        row.activityType === 'finish_milestone'
      );
    case 'remaining':
      return row.status === 'in_progress' && !isMilestoneRow(row);
    default:
      return true;
  }
}

function initialEditorValue(row: VisibleRow, column: EditableGridColumn): string {
  switch (column) {
    case 'code':
      return row.code;
    case 'name':
      return row.name;
    case 'duration':
      return formatWorkingDays(row.durationMinutes, row.hoursPerDay);
    case 'percent':
      return row.percentComplete === null ? '0' : String(Math.round(row.percentComplete));
    case 'predecessors':
      return row.predecessorsLabel;
    case 'status':
      return row.status ?? 'not_started';
    case 'actualStart':
      return dateInputValue(row.actualStart);
    case 'actualFinish':
      return dateInputValue(row.actualFinish);
    case 'remaining':
      return formatWorkingDays(row.remainingMinutes, row.hoursPerDay);
  }
}

/** The editor each column opens: a select for Status, a date input for actual dates (R7, R10). */
function editorKind(column: EditableGridColumn): 'text' | 'date' | 'select' {
  if (column === 'status') return 'select';
  if (column === 'actualStart' || column === 'actualFinish') return 'date';
  return 'text';
}

function RowTypeIcon({ row }: { row: VisibleRow }): ReactElement | null {
  if (row.kind === 'wbs') {
    return row.isCollapsed ? (
      <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    ) : (
      <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    );
  }
  if (row.activityType === 'start_milestone' || row.activityType === 'finish_milestone') {
    return <Diamond className="size-3 shrink-0 text-gantt-milestone" aria-hidden="true" />;
  }
  if (row.activityType === 'level_of_effort') {
    return <Repeat className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />;
  }
  return null;
}

/**
 * Virtualized WBS + Activity treegrid built on `@tanstack/react-table` and `@tanstack/react-virtual`
 * (spec §7.2, S11). Maintains fixed 32 px row height for pixel-locked scroll sync with
 * `ScheduleGantt`, and supports inline cell editing in Edit mode.
 */
export function ScheduleGrid({
  rows,
  selectedKey,
  selectedKeys,
  showCritical = true,
  mode = 'view',
  document,
  onDispatch,
  onSelectKey,
  onSelectRow,
  onSelectAll,
  onClearSelection,
  onToggleWbs,
  scrollContainerRef,
  onScroll,
  view = 'planning',
  hasComparison = false,
}: ScheduleGridProps): ReactElement {
  const internalScrollRef = useRef<HTMLDivElement>(null);
  const scrollRef = scrollContainerRef ?? internalScrollRef;
  const [editing, setEditing] = useState<{ rowKey: string; column: EditableGridColumn } | null>(
    null,
  );

  // Derived so exiting edit mode closes any open editor without calling setState in an effect.
  const activeEdit = mode === 'edit' && document && onDispatch ? editing : null;

  const startEdit = useCallback(
    (row: VisibleRow, column: EditableGridColumn) => {
      if (mode !== 'edit' || !document || !onDispatch) return;
      if (!canInlineEdit(row, column)) return;
      onSelectKey(row.key);
      setEditing({ rowKey: row.key, column });
    },
    [document, mode, onDispatch, onSelectKey],
  );

  const commitEdit = useCallback(
    (row: VisibleRow, column: EditableGridColumn, rawValue: string) => {
      setEditing(null);
      if (!document || !onDispatch) return;

      if (row.kind === 'wbs') {
        if (column !== 'code' && column !== 'name') return;
        const result = onDispatch({
          type: 'updateWbsNode',
          wbsId: row.id,
          changes: { [column]: rawValue },
        });
        if (!result.ok) toast.error(result.error);
        return;
      }

      const activity = document.activities.find((a) => a.id === row.id);
      if (!activity) return;

      if (column === 'code' || column === 'name') {
        const result = onDispatch({
          type: 'updateActivity',
          activityId: row.id,
          changes: { [column]: rawValue },
        });
        if (!result.ok) toast.error(result.error);
        return;
      }

      if (column === 'duration') {
        const parsed = parseDurationInput(rawValue, row.hoursPerDay);
        if (!parsed.ok) {
          toast.error(parsed.error);
          return;
        }
        const changes =
          activity.status === 'not_started'
            ? { originalDuration: parsed.minutes, remainingDuration: parsed.minutes }
            : { originalDuration: parsed.minutes };
        const result = onDispatch({ type: 'updateActivity', activityId: row.id, changes });
        if (!result.ok) toast.error(result.error);
        return;
      }

      // R10: the Status select; an unchanged status dispatches nothing.
      if (column === 'status') {
        const status = ACTIVITY_STATUSES.find((s) => s === rawValue);
        if (status === undefined || status === activity.status) return;
        const result = onDispatch({ type: 'setActivityStatus', activityId: row.id, status });
        if (!result.ok) toast.error(result.error);
        return;
      }

      // R7–R9: the picked day gets its time of day in the command; an empty value clears. The same
      // day dispatches nothing, so an imported time of day is kept.
      if (column === 'actualStart' || column === 'actualFinish') {
        const field = column === 'actualStart' ? 'start' : 'finish';
        const stored = field === 'start' ? activity.actualStart : activity.actualFinish;
        const date = rawValue.trim();
        if (date === dateInputValue(stored)) return;
        const result = onDispatch({
          type: 'setActualDate',
          activityId: row.id,
          field,
          date: date === '' ? null : date,
        });
        if (!result.ok) toast.error(result.error);
        return;
      }

      // R6: the remaining duration, parsed as the Duration cell is; the same minutes dispatch nothing.
      if (column === 'remaining') {
        if (rawValue.trim() === formatWorkingDays(activity.remainingDuration, row.hoursPerDay)) {
          return;
        }
        const parsed = parseDurationInput(rawValue, row.hoursPerDay);
        if (!parsed.ok) {
          toast.error(parsed.error);
          return;
        }
        if (parsed.minutes === activity.remainingDuration) return;
        const result = onDispatch({
          type: 'setRemainingDuration',
          activityId: row.id,
          minutes: parsed.minutes,
        });
        if (!result.ok) toast.error(result.error);
        return;
      }

      if (column === 'percent') {
        const cleaned = rawValue.trim().replace(/%$/, '').trim();
        const num = Number.parseFloat(cleaned);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          toast.error('Percent complete must be between 0 and 100.');
          return;
        }
        const result = onDispatch({
          type: 'setPercentComplete',
          activityId: row.id,
          percentComplete: num,
        });
        if (!result.ok) toast.error(result.error);
        return;
      }

      if (column === 'predecessors') {
        const parsed = parsePredecessorCell(rawValue, { hoursPerDay: row.hoursPerDay });
        if (!parsed.ok) {
          toast.error(parsed.error);
          return;
        }
        const byLowerCode = new Map(
          document.activities.map((a) => [a.code.trim().toLowerCase(), a]),
        );
        const desired = new Map<
          string,
          {
            predecessorId: string;
            type: 'FS' | 'SS' | 'FF' | 'SF';
            lagMinutes: number;
            lagElapsed: boolean;
          }
        >();
        for (const item of parsed.items) {
          const pred = byLowerCode.get(item.code.trim().toLowerCase());
          if (!pred) {
            toast.error(`Activity ${item.code} not found.`);
            return;
          }
          if (pred.id === row.id) {
            toast.error("An activity can't link to itself.");
            return;
          }
          const key = `${pred.id}:${item.type}`;
          if (desired.has(key)) {
            toast.error('This relationship already exists.');
            return;
          }
          desired.set(key, {
            predecessorId: pred.id,
            type: item.type,
            lagMinutes: item.lagMinutes,
            lagElapsed: item.lagElapsed,
          });
        }

        const existingIncoming = document.relationships.filter((r) => r.successorId === row.id);
        const existingByKey = new Map(
          existingIncoming.map((r) => [`${r.predecessorId}:${r.type}`, r]),
        );

        for (const [key, rel] of existingByKey) {
          if (!desired.has(key)) {
            const res = onDispatch({ type: 'deleteRelationship', relationshipId: rel.id });
            if (!res.ok) toast.error(res.error);
          }
        }
        for (const [key, spec] of desired) {
          const prev = existingByKey.get(key);
          if (prev) {
            if (prev.lagMinutes !== spec.lagMinutes || prev.lagElapsed !== spec.lagElapsed) {
              const res = onDispatch({
                type: 'updateRelationship',
                relationshipId: prev.id,
                changes: { lagMinutes: spec.lagMinutes, lagElapsed: spec.lagElapsed },
              });
              if (!res.ok) toast.error(res.error);
            }
          } else {
            const res = onDispatch({
              type: 'addRelationship',
              predecessorId: spec.predecessorId,
              successorId: row.id,
              relType: spec.type,
              lagMinutes: spec.lagMinutes,
              lagElapsed: spec.lagElapsed,
            });
            if (!res.ok) toast.error(res.error);
          }
        }
      }
    },
    [document, onDispatch],
  );

  const renderInlineEditor = useCallback(
    (
      row: VisibleRow,
      column: EditableGridColumn,
      options?: { align?: 'left' | 'right'; mono?: boolean },
    ) => {
      if (activeEdit?.rowKey !== row.key || activeEdit.column !== column) return undefined;
      return (
        <InlineCellEditor
          initialValue={initialEditorValue(row, column)}
          ariaLabel={`Edit ${EDITOR_LABEL_NOUNS[column]} for ${row.code}`}
          kind={editorKind(column)}
          options={column === 'status' ? STATUS_OPTIONS : undefined}
          align={options?.align}
          mono={options?.mono}
          onCommit={(val) => commitEdit(row, column, val)}
          onCancel={() => setEditing(null)}
        />
      );
    },
    [activeEdit, commitEdit],
  );

  const columnDefs = useMemo<Record<GridColumnId, ColumnDef<VisibleRow>>>(
    () => ({
      index: {
        id: 'index',
        header: GRID_COLUMN_HEADERS.index,
        meta: { className: COLUMN_WIDTHS.index },
        cell: ({ row }) => (
          <span className="text-muted-foreground tabular-nums">{row.original.rowIndex}</span>
        ),
      },
      code: {
        id: 'code',
        header: GRID_COLUMN_HEADERS.code,
        meta: { className: COLUMN_WIDTHS.code },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'code', { mono: true });
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="truncate font-mono text-xs" title={row.original.code}>
              {row.original.code}
            </span>
          );
        },
      },
      name: {
        id: 'name',
        header: GRID_COLUMN_HEADERS.name,
        meta: { className: COLUMN_WIDTHS.name },
        cell: ({ row }) => {
          const item = row.original;
          const editorEl = renderInlineEditor(item, 'name');
          return (
            <div
              className="flex min-w-0 flex-1 items-center gap-1"
              style={{ paddingLeft: `${item.depth * 16}px` }}
            >
              {item.kind === 'wbs' ? (
                <button
                  type="button"
                  aria-label={`${item.isCollapsed ? 'Expand' : 'Collapse'} ${item.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleWbs(item.id);
                  }}
                  className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {item.isCollapsed ? (
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span className="w-5 shrink-0" aria-hidden="true" />
              )}
              <RowTypeIcon row={item} />
              {editorEl !== undefined ? (
                editorEl
              ) : (
                <span
                  title={item.name}
                  className={cn('min-w-0 flex-1 truncate', item.kind === 'wbs' && 'font-semibold')}
                >
                  {item.name}
                </span>
              )}
            </div>
          );
        },
      },
      duration: {
        id: 'duration',
        header: GRID_COLUMN_HEADERS.duration,
        meta: { className: COLUMN_WIDTHS.duration },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'duration', { align: 'right' });
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="tabular-nums">
              {formatWorkingDays(row.original.durationMinutes, row.original.hoursPerDay)}
            </span>
          );
        },
      },
      start: {
        id: 'start',
        header: GRID_COLUMN_HEADERS.start,
        meta: { className: COLUMN_WIDTHS.start },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatScheduleDate(row.original.start)}</span>
        ),
      },
      finish: {
        id: 'finish',
        header: GRID_COLUMN_HEADERS.finish,
        meta: { className: COLUMN_WIDTHS.finish },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatScheduleDate(row.original.finish)}</span>
        ),
      },
      totalFloat: {
        id: 'totalFloat',
        header: GRID_COLUMN_HEADERS.totalFloat,
        meta: { className: COLUMN_WIDTHS.totalFloat },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <span
              className={cn(
                'tabular-nums',
                showCritical &&
                  item.kind === 'activity' &&
                  item.isCritical &&
                  'font-medium text-gantt-critical',
              )}
            >
              {formatWorkingDays(item.totalFloat, item.hoursPerDay, { signed: true })}
            </span>
          );
        },
      },
      percent: {
        id: 'percent',
        header: GRID_COLUMN_HEADERS.percent,
        meta: { className: COLUMN_WIDTHS.percent },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'percent', { align: 'right' });
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="tabular-nums">{formatPercent(row.original.percentComplete)}</span>
          );
        },
      },
      predecessors: {
        id: 'predecessors',
        header: GRID_COLUMN_HEADERS.predecessors,
        meta: { className: COLUMN_WIDTHS.predecessors },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'predecessors', { mono: true });
          if (editorEl !== undefined) return editorEl;
          return (
            <span
              className="truncate font-mono text-xs text-muted-foreground"
              title={row.original.predecessorsLabel || undefined}
            >
              {row.original.predecessorsLabel || '—'}
            </span>
          );
        },
      },
      status: {
        id: 'status',
        header: GRID_COLUMN_HEADERS.status,
        meta: { className: COLUMN_WIDTHS.status },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'status');
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="truncate">
              {row.original.status === null ? '—' : ACTIVITY_STATUS_LABELS[row.original.status]}
            </span>
          );
        },
      },
      actualStart: {
        id: 'actualStart',
        header: GRID_COLUMN_HEADERS.actualStart,
        meta: { className: COLUMN_WIDTHS.actualStart },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'actualStart');
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="tabular-nums">{formatScheduleDate(row.original.actualStart)}</span>
          );
        },
      },
      actualFinish: {
        id: 'actualFinish',
        header: GRID_COLUMN_HEADERS.actualFinish,
        meta: { className: COLUMN_WIDTHS.actualFinish },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'actualFinish');
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="tabular-nums">{formatScheduleDate(row.original.actualFinish)}</span>
          );
        },
      },
      remaining: {
        id: 'remaining',
        header: GRID_COLUMN_HEADERS.remaining,
        meta: { className: COLUMN_WIDTHS.remaining },
        cell: ({ row }) => {
          const editorEl = renderInlineEditor(row.original, 'remaining', { align: 'right' });
          if (editorEl !== undefined) return editorEl;
          return (
            <span className="tabular-nums">
              {formatWorkingDays(row.original.remainingMinutes, row.original.hoursPerDay)}
            </span>
          );
        },
      },
      blStart: {
        id: 'blStart',
        header: GRID_COLUMN_HEADERS.blStart,
        meta: { className: COLUMN_WIDTHS.blStart, needsComparison: true },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatScheduleDate(row.original.baselineStart)}</span>
        ),
      },
      blFinish: {
        id: 'blFinish',
        header: GRID_COLUMN_HEADERS.blFinish,
        meta: { className: COLUMN_WIDTHS.blFinish, needsComparison: true },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatScheduleDate(row.original.baselineFinish)}</span>
        ),
      },
      startVariance: {
        id: 'startVariance',
        header: GRID_COLUMN_HEADERS.startVariance,
        meta: { className: COLUMN_WIDTHS.startVariance },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatWorkingDays(row.original.startVariance, row.original.hoursPerDay, {
              signed: true,
            })}
          </span>
        ),
      },
      finishVariance: {
        id: 'finishVariance',
        header: GRID_COLUMN_HEADERS.finishVariance,
        meta: { className: COLUMN_WIDTHS.finishVariance },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatWorkingDays(row.original.finishVariance, row.original.hoursPerDay, {
              signed: true,
            })}
          </span>
        ),
      },
    }),
    [onToggleWbs, renderInlineEditor, showCritical],
  );

  // The view picks and orders the columns; row and header heights stay fixed (R24).
  const columns = useMemo(
    () => GRID_VIEWS[view].columns.map((id) => columnDefs[id]),
    [columnDefs, view],
  );

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table manages its own memoized model.
  const table = useReactTable({
    data: rows as VisibleRow[],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.key,
  });

  const tableRows = table.getRowModel().rows;

  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => SCHEDULE_ROW_HEIGHT,
    overscan: 10,
    initialRect: { width: 560, height: 480 },
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const measure = () => {
        const rect = el.getBoundingClientRect();
        const width = el.offsetWidth || rect.width || 560;
        const height = el.offsetHeight || rect.height || 480;
        cb({ width, height });
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => measure());
      observer.observe(el);
      return () => observer.disconnect();
    },
  });

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    onScroll?.(event.currentTarget.scrollTop);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isFormField(event.target)) return;

    // R25: Ctrl/Cmd+A selects every visible activity, Esc clears the selection.
    if (onSelectAll && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      onSelectAll(rows.map((r) => r.key));
      return;
    }

    if (onClearSelection && event.key === 'Escape') {
      onClearSelection();
      return;
    }

    if (rows.length === 0) return;

    const currentIndex = selectedKey ? rows.findIndex((r) => r.key === selectedKey) : -1;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : Math.min(rows.length - 1, currentIndex + 1);
      onSelectKey(rows[nextIndex]!.key);
      virtualizer.scrollToIndex(nextIndex);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex = currentIndex < 0 ? 0 : Math.max(0, currentIndex - 1);
      onSelectKey(rows[prevIndex]!.key);
      virtualizer.scrollToIndex(prevIndex);
      return;
    }

    if (currentIndex < 0) return;
    const currentRow = rows[currentIndex]!;

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (currentRow.kind === 'wbs' && !currentRow.isCollapsed) {
        onToggleWbs(currentRow.id);
      } else if (currentRow.parentWbsId !== null) {
        onSelectKey(`wbs:${currentRow.parentWbsId}`);
      }
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (currentRow.kind === 'wbs' && currentRow.isCollapsed) {
        onToggleWbs(currentRow.id);
      }
      return;
    }

    if (event.key === 'Enter' && mode === 'edit') {
      event.preventDefault();
      startEdit(currentRow, 'name');
    }
  };

  // R25: a plain click selects only that row; Ctrl/Cmd and Shift clicks multi-select activities.
  const handleRowClick = (event: MouseEvent<HTMLDivElement>, key: string) => {
    if (onSelectRow && (event.ctrlKey || event.metaKey)) onSelectRow(key, 'toggle');
    else if (onSelectRow && event.shiftKey) {
      // Shift+click selects rows, not the text between two clicks.
      window.getSelection()?.removeAllRanges();
      onSelectRow(key, 'range');
    } else onSelectKey(key);
  };

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div
      ref={scrollRef}
      role="treegrid"
      aria-label="Schedule activities"
      aria-rowcount={rows.length + 1}
      aria-multiselectable={onSelectRow ? true : undefined}
      tabIndex={0}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
      className="relative flex-1 overflow-auto text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {/* At least the pane, and as wide as the view's columns so rows span them all. */}
      <div className="w-max min-w-full">
        <div
          role="row"
          aria-rowindex={1}
          style={{ height: `${SCHEDULE_HEADER_HEIGHT}px` }}
          className="sticky top-0 z-10 flex items-center border-b border-gantt-grid-line bg-muted/60 text-2xs font-medium tracking-[0.02em] text-muted-foreground backdrop-blur-xs"
        >
          {table.getHeaderGroups().map((group) =>
            group.headers.map((header) => {
              const meta = header.column.columnDef.meta as GridColumnMeta | undefined;
              return (
                <div
                  key={header.id}
                  role="columnheader"
                  title={meta?.needsComparison && !hasComparison ? NO_COMPARISON_HINT : undefined}
                  className={cn(
                    'flex h-full items-center px-2 select-none',
                    meta?.className,
                    meta?.className?.includes('text-right') && 'justify-end',
                  )}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </div>
              );
            }),
          )}
        </div>

        {tableRows.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
            No activities to display.
          </div>
        ) : (
          <div
            role="rowgroup"
            style={{ height: `${virtualizer.getTotalSize()}px` }}
            className="relative w-full"
          >
            {virtualItems.map((virtualRow) => {
              const row = tableRows[virtualRow.index]!;
              const item = row.original;
              const isSelected = item.key === selectedKey || (selectedKeys?.has(item.key) ?? false);
              return (
                <div
                  key={row.id}
                  role="row"
                  tabIndex={-1}
                  aria-rowindex={item.rowIndex + 1}
                  aria-level={item.depth + 1}
                  aria-expanded={item.kind === 'wbs' ? !item.isCollapsed : undefined}
                  aria-selected={isSelected}
                  onClick={(event) => handleRowClick(event, item.key)}
                  onKeyDown={(event) => {
                    if (event.key === ' ') {
                      event.preventDefault();
                      onSelectKey(item.key);
                    }
                  }}
                  style={{
                    height: `${SCHEDULE_ROW_HEIGHT}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(
                    'absolute top-0 left-0 flex w-full cursor-pointer items-center border-b border-gantt-grid-line/70 transition-colors',
                    item.kind === 'wbs' && 'bg-muted/30',
                    isSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
                  )}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as GridColumnMeta | undefined;
                    const editableCol = EDITABLE_BY_COLUMN[cell.column.id];
                    // A date or status editor may be wider than its column; it overlays the next one.
                    const isEditingCell =
                      editableCol !== undefined &&
                      activeEdit?.rowKey === item.key &&
                      activeEdit.column === editableCol;
                    return (
                      <div
                        key={cell.id}
                        role="gridcell"
                        tabIndex={-1}
                        onDoubleClick={
                          editableCol
                            ? (event) => {
                                event.stopPropagation();
                                startEdit(item, editableCol);
                              }
                            : undefined
                        }
                        className={cn(
                          'flex h-full min-w-0 items-center px-2',
                          isEditingCell ? 'relative z-10 overflow-visible' : 'overflow-hidden',
                          meta?.className,
                          meta?.className?.includes('text-right') && 'justify-end',
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
