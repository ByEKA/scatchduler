// Parts the Dashboard's tabs share (Release 2 spec §4.4 R12, §4.6 R16–R17, §4.8 R28): the card and
// section heading classes, the activity tables and the "Show in schedule" link.
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { FOCUS_OUTLINE_CLASSES } from '@/components/layout/top-bar-parts';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { scheduleLink } from '@/features/analytics/links';
import { cn } from '@/lib/utils';

/** A tab's card: a section or a chart on the card background. */
export const CARD_CLASSES = 'rounded-lg bg-card p-4 ring-1 ring-edge';
/** A card's heading. */
export const SECTION_HEADING_CLASSES = 'text-sm font-semibold';
/** Stands for a figure that doesn't exist, as when an analysis failed. */
export const MISSING = '—';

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
