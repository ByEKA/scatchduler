// Parts the Dashboard's tabs share (Release 2 spec §4.4 R12, §4.6 R16–R17, §4.7 R22, §4.8 R27–R28):
// the card and section heading classes, the key-figure tiles, the activity tables and the "Show in
// schedule" link.
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { FOCUS_OUTLINE_CLASSES } from '@/components/layout/top-bar-parts';
import { Skeleton } from '@/components/ui/skeleton';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { scheduleLink } from '@/features/analytics/links';
import { cn } from '@/lib/utils';

/** Stands for a figure that doesn't exist, as when an analysis failed. */
export { MISSING } from '@/features/analytics/labels';

/** A tab's card: a section or a chart on the card background. */
export const CARD_CLASSES = 'rounded-lg bg-card p-4 ring-1 ring-edge';
/** A card's heading. */
export const SECTION_HEADING_CLASSES = 'text-sm font-semibold';

/** A key figure: its label, its value and a sub-line, `''` for none. */
export interface FigureTile {
  label: string;
  value: string;
  sub: string;
}

/**
 * Key figures as tiles (R22, R27): a label and a value each, and the sub-line when it isn't empty.
 * A tile whose figure is loading shows a skeleton, with `skeletonTestId`, instead of its value.
 */
export function FigureTiles({
  tiles,
  loading,
  skeletonTestId,
}: {
  tiles: readonly FigureTile[];
  loading: (label: string) => boolean;
  skeletonTestId: string;
}): ReactElement {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="flex min-w-0 flex-col gap-1 rounded-lg bg-card px-4 py-3 ring-1 ring-edge"
        >
          <dt className="text-xs text-muted-foreground">{tile.label}</dt>
          {loading(tile.label) ? (
            <dd>
              <Skeleton data-testid={skeletonTestId} className="h-6 w-20" />
            </dd>
          ) : (
            <>
              <dd className="text-lg font-semibold tabular-nums">{tile.value}</dd>
              {tile.sub !== '' && (
                <dd className="text-xs wrap-anywhere text-muted-foreground tabular-nums">
                  {tile.sub}
                </dd>
              )}
            </>
          )}
        </div>
      ))}
    </dl>
  );
}

/**
 * How a column's cells are set: `code` in monospace on one line, `name` wrapping, `figure` (dates
 * and days) on one line with tabular figures, and `text` as it comes.
 */
export type AnalysisColumnKind = 'code' | 'name' | 'figure' | 'text';

export interface AnalysisColumn {
  label: string;
  kind: AnalysisColumnKind;
}

export interface AnalysisRow {
  key: string;
  /** One per column, in the columns' order. */
  cells: readonly string[];
  /** The row's action, in a last column without a visible header (such as "Show in schedule"). */
  action?: ReactNode;
}

const CELL_CLASSES = 'px-3 py-2 align-top text-foreground';
const KIND_CLASSES: Record<AnalysisColumnKind, string> = {
  code: 'font-mono whitespace-nowrap',
  name: 'min-w-48 wrap-anywhere',
  figure: 'whitespace-nowrap tabular-nums',
  text: '',
};

/**
 * An activity table: its caption names it for screen readers (the card's heading or a control
 * shows the title), and with `actions` a last column, headed "Actions" for screen readers only,
 * holds each row's action.
 */
export function AnalysisTable({
  caption,
  columns,
  rows,
  actions = false,
}: {
  caption: string;
  columns: readonly AnalysisColumn[];
  rows: readonly AnalysisRow[];
  actions?: boolean;
}): ReactElement {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full border-collapse text-left text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/50 text-muted-foreground">
            {columns.map((column) => (
              <th key={column.label} scope="col" className="px-3 py-2 font-medium">
                {column.label}
              </th>
            ))}
            {actions && (
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td
                  key={columns[index]?.label ?? index}
                  className={cn(CELL_CLASSES, KIND_CLASSES[columns[index]?.kind ?? 'text'])}
                >
                  {cell}
                </td>
              ))}
              {actions && <td className={CELL_CLASSES}>{row.action}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LINK_CLASSES = cn(
  'rounded-sm font-medium whitespace-nowrap text-link underline-offset-2 hover:underline',
  FOCUS_OUTLINE_CLASSES,
);

/**
 * "Show in schedule" (R28): opens `scheduleId` in the schedule editor with the activity selected,
 * named "Show {code} in schedule" for screen readers.
 */
export function ShowInScheduleLink({
  data,
  scheduleId,
  activityId,
  code,
}: {
  data: Pick<DashboardData, 'workspaceId' | 'project'>;
  scheduleId: string;
  activityId: string;
  code: string;
}): ReactElement {
  return (
    <Link
      to={scheduleLink(data.workspaceId, data.project.id, scheduleId, activityId)}
      aria-label={`Show ${code} in schedule`}
      className={LINK_CLASSES}
    >
      Show in schedule
    </Link>
  );
}
