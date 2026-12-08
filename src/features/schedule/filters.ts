import { activityDisplayDates } from '@/data/schedule-dates';
import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  ScheduleActivity,
  ScheduleComparison,
  ScheduleDocument,
} from '@/data/schedule-types';
import { activityFloat, buildVisibleRows, type VisibleRow } from '@/features/schedule/rows';
import { wallClockToCivilMinutes } from '@/lib/civil-date';

/** The Filter menu's checkboxes (Release 1 spec §4.7 R23). */
export type FilterId =
  | 'notStarted'
  | 'inProgress'
  | 'completed'
  | 'needsProgress'
  | 'critical'
  | 'nearCritical'
  | 'negativeFloat'
  | 'behindBaseline';

/** The menu's groups, in menu order: checked items combine with OR in a group, AND across groups. */
export const FILTER_GROUPS: ReadonlyArray<{ label: string; ids: readonly FilterId[] }> = [
  { label: 'Status', ids: ['notStarted', 'inProgress', 'completed'] },
  { label: 'Progress', ids: ['needsProgress'] },
  {
    label: 'Float and baseline',
    ids: ['critical', 'nearCritical', 'negativeFloat', 'behindBaseline'],
  },
];

export const FILTER_LABELS: Record<FilterId, string> = {
  notStarted: 'Not started',
  inProgress: 'In progress',
  completed: 'Completed',
  needsProgress: 'Needs progress',
  critical: 'Critical',
  nearCritical: 'Near critical',
  negativeFloat: 'Negative float',
  behindBaseline: 'Behind baseline',
};

/** Every filter id, in menu order. */
export const FILTER_IDS: readonly FilterId[] = FILTER_GROUPS.flatMap((group) => group.ids);

export function isFilterId(value: unknown): value is FilterId {
  return typeof value === 'string' && (FILTER_IDS as readonly string[]).includes(value);
}

type ActivityTest = (activity: ScheduleActivity) => boolean;

function filterTest(
  id: FilterId,
  document: ScheduleDocument,
  comparison: ScheduleComparison | null,
): ActivityTest {
  // The grid's rule (rows.ts): calculated results in Calculated mode, else imported floats.
  const results =
    document.settings.displayMode === 'calculated' ? document.computed?.activities : undefined;
  const float = (activity: ScheduleActivity) =>
    activityFloat(document, results?.[activity.id], activity);
  switch (id) {
    case 'notStarted':
      return (activity) => activity.status === 'not_started';
    case 'inProgress':
      return (activity) => activity.status === 'in_progress';
    case 'completed':
      return (activity) => activity.status === 'completed';
    case 'needsProgress': {
      // Not completed, with a shown start before the status date, compared by exact time (D16).
      const statusMinutes = wallClockToCivilMinutes(document.settings.statusDate);
      if (statusMinutes === null) return () => false;
      return (activity) => {
        if (activity.status === 'completed') return false;
        const startMinutes = wallClockToCivilMinutes(
          activityDisplayDates(document, activity).start,
        );
        return startMinutes !== null && startMinutes < statusMinutes;
      };
    }
    case 'critical':
      return (activity) => float(activity).isCritical;
    case 'nearCritical':
      return (activity) => float(activity).isNearCritical;
    case 'negativeFloat':
      return (activity) => {
        const { totalFloat } = float(activity);
        return totalFloat !== null && totalFloat < 0;
      };
    case 'behindBaseline':
      return (activity) => {
        const variance = comparison?.activities[activity.id]?.finishVariance ?? null;
        return variance !== null && variance < 0;
      };
  }
}

/**
 * The ids of the activities the checked filters keep (R23), in activity order, or `null` when no
 * filter is checked. Checked filters in the same group combine with OR and groups with AND.
 * Critical, near critical and negative float follow the grid's rule (`activityFloat`): calculated
 * results in Calculated mode, else the imported total float; behind baseline needs a finish variance below 0 in `comparison`; needs progress matches
 * nothing without a status date. The caller passes the document with the dates shown on screen.
 */
export function matchingActivityIds(
  document: ScheduleDocument,
  filters: ReadonlySet<FilterId>,
  comparison: ScheduleComparison | null,
): ReadonlySet<string> | null {
  if (filters.size === 0) return null;

  const groupTests: ActivityTest[][] = [];
  for (const group of FILTER_GROUPS) {
    const checked = group.ids.filter((id) => filters.has(id));
    if (checked.length > 0) {
      groupTests.push(checked.map((id) => filterTest(id, document, comparison)));
    }
  }

  const matching = new Set<string>();
  for (const activity of document.activities) {
    if (groupTests.every((tests) => tests.some((test) => test(activity)))) {
      matching.add(activity.id);
    }
  }
  return matching;
}

/**
 * The filters in force (controller decision for Task 13): Behind baseline is set aside while no
 * comparison is ready, so a stored choice never empties the grid; it applies again once one is.
 */
export function effectiveFilters(
  stored: ReadonlySet<FilterId>,
  hasComparison: boolean,
): ReadonlySet<FilterId> {
  if (hasComparison || !stored.has('behindBaseline')) return stored;
  const next = new Set(stored);
  next.delete('behindBaseline');
  return next;
}

/** The activities both sets keep; `null` stands for no filter. */
export function intersectActivityIds(
  a: ReadonlySet<string> | null,
  b: ReadonlySet<string> | null,
): ReadonlySet<string> | null {
  if (a === null) return b;
  if (b === null) return a;
  const both = new Set<string>();
  for (const id of a) if (b.has(id)) both.add(id);
  return both;
}

/**
 * The activities the grid shows (R23), or `null` when nothing filters: the Filter menu's stored
 * choice in force (`effectiveFilters`) over `datesDocument`'s shown dates and `comparison`, AND the
 * search's activities in filter mode (`searchIds`, `null` outside it).
 */
export function shownActivityIds(
  datesDocument: ScheduleDocument,
  storedFilters: ReadonlySet<FilterId>,
  searchIds: ReadonlySet<string> | null,
  comparison: ScheduleComparison | null,
): ReadonlySet<string> | null {
  const filters = effectiveFilters(storedFilters, comparison !== null);
  return intersectActivityIds(matchingActivityIds(datesDocument, filters, comparison), searchIds);
}

/**
 * The rows the grid shows for these dates (R23, R28 "Rows shown now"): `buildVisibleRows` with the
 * collapsed WBS and the activities of `shownActivityIds`, the filters matched on `summary`'s dates
 * and `comparison`. The PDF export builds its rows again with this after it calculates, so a
 * filter that depends on dates (critical, float, needs progress, behind baseline) lists what the
 * new dates match.
 */
export function shownScheduleRows(input: {
  document: ScheduleDocument;
  /** The solve the dates come from, as the grid takes it. */
  summary: ComputedScheduleSummary | null;
  rollups: Record<string, ComputedWbsRollup>;
  collapsedWbsIds: ReadonlySet<string>;
  storedFilters: ReadonlySet<FilterId>;
  searchIds: ReadonlySet<string> | null;
  comparison: ScheduleComparison | null;
}): VisibleRow[] {
  const { document, summary, comparison } = input;
  const datesDocument: ScheduleDocument =
    summary === document.computed ? document : { ...document, computed: summary };
  return buildVisibleRows(
    document,
    summary,
    input.rollups,
    input.collapsedWbsIds,
    shownActivityIds(datesDocument, input.storedFilters, input.searchIds, comparison),
    comparison,
  );
}
