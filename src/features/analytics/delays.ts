// The Delays tab's figures (Release 2 spec §4.4 R11, R12; §4.5 R13; §4.10 R31 b–c; D19): the
// drivers table's rows, the change counts, the finish movement by update and the split's wording.
// Pure; no React.
import type {
  ChangeTag,
  PeriodActivity,
  PeriodAnalysis,
  PeriodCounts,
  PeriodSplit,
} from '@/data/schedule-types';
import type { SplitBarSpec, WaterfallSpec } from '@/features/analytics/charts/bar-chart';
import {
  CHANGE_TAG_LABELS,
  codeText,
  compareCodes,
  formatDays,
  wholeDays,
  withoutFinalStop,
  type AnalysisColumn,
} from '@/features/analytics/labels';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import type { AnalysisMember } from '@/hooks/analysis-members';

/** The most rows the drivers table shows (R12). */
export const MAX_DRIVER_ROWS = 500;

/** A split the engine could make (R13). */
export type ReadySplit = Extract<PeriodSplit, { ok: true }>;

/** Working minutes in one day of a calendar; like `formatWorkingDays`, no hours per day counts 8. */
function minutesPerDay(hoursPerDay: number): number {
  return (hoursPerDay > 0 ? hoursPerDay : 8) * 60;
}

/**
 * Whether an activity is a row: with no tags chosen, critical now, slipped (slip < 0) or added
 * (R12); with tags chosen, any chosen tag (R11, D19).
 */
function isDriver(activity: PeriodActivity, tags: ReadonlySet<ChangeTag>): boolean {
  if (tags.size > 0) return activity.tags.some((tag) => tags.has(tag));
  return (
    activity.criticalNow ||
    (activity.slip !== null && activity.slip < 0) ||
    activity.tags.includes('added')
  );
}

/** Critical first, then slip ascending (no slip last), then code (R12). */
function compareDrivers(a: PeriodActivity, b: PeriodActivity): number {
  if (a.criticalNow !== b.criticalNow) return a.criticalNow ? -1 : 1;
  if (a.slip !== b.slip) {
    if (a.slip === null) return 1;
    if (b.slip === null) return -1;
    return a.slip - b.slip;
  }
  return compareCodes(a.code, b.code);
}

/**
 * The drivers table's rows (R12, D19), sorted, at most 500; `total` counts them before the cap.
 * `criticalOnly` keeps the activities critical now.
 */
export function driverRows(
  analysis: PeriodAnalysis,
  filter: { criticalOnly: boolean; tags: ReadonlySet<ChangeTag> },
): { rows: PeriodActivity[]; total: number } {
  const matching = analysis.activities
    .filter((activity) => isDriver(activity, filter.tags))
    .filter((activity) => !filter.criticalOnly || activity.criticalNow)
    .sort(compareDrivers);
  return { rows: matching.slice(0, MAX_DRIVER_ROWS), total: matching.length };
}

/** The drivers table's columns (R12), on screen and in the analysis PDF. */
export const DRIVER_COLUMNS: readonly AnalysisColumn[] = [
  { label: 'Code', kind: 'code' },
  { label: 'Name', kind: 'name' },
  { label: 'Finish before', kind: 'figure' },
  { label: 'Finish now', kind: 'figure' },
  { label: 'Slip', kind: 'figure' },
  { label: 'Critical', kind: 'text' },
  { label: 'Changes', kind: 'text' },
];

/**
 * One row of the drivers table (R12), in its columns' order: the code and name, From's and To's
 * shown finish, the slip in signed days of the activity's calendar ("—" without one, as for an
 * added activity), "Yes" when critical in To, and the change tags.
 */
export function driverCells(activity: PeriodActivity): string[] {
  return [
    activity.code,
    activity.name,
    formatScheduleDate(activity.finishBefore),
    formatScheduleDate(activity.finishNow),
    formatDays(activity.slip, activity.hoursPerDay),
    activity.criticalNow ? 'Yes' : '',
    activity.tags.map((tag) => CHANGE_TAG_LABELS[tag]).join(', '),
  ];
}

/** The counts of R11, in order, with their singular and plural words. */
const COUNT_ITEMS: ReadonlyArray<{
  id: ChangeTag | 'removed';
  count: keyof PeriodCounts;
  one: string;
  many: string;
}> = [
  { id: 'added', count: 'added', one: 'added', many: 'added' },
  { id: 'removed', count: 'removed', one: 'removed', many: 'removed' },
  {
    id: 'duration_changed',
    count: 'durationChanged',
    one: 'duration change',
    many: 'duration changes',
  },
  { id: 'logic_changed', count: 'logicChanged', one: 'logic change', many: 'logic changes' },
  {
    id: 'constraint_changed',
    count: 'constraintChanged',
    one: 'constraint change',
    many: 'constraint changes',
  },
  {
    id: 'calendar_changed',
    count: 'calendarChanged',
    one: 'calendar change',
    many: 'calendar changes',
  },
  { id: 'started_late', count: 'startedLate', one: 'started late', many: 'started late' },
  { id: 'finished_late', count: 'finishedLate', one: 'finished late', many: 'finished late' },
];

/**
 * The change counts above the drivers table (R11), in its order: "{a} added", "{r} removed",
 * "{d} duration changes", … "{f} finished late", with the singular for 1 ("1 duration change").
 */
export function countItems(
  counts: PeriodCounts,
): Array<{ id: ChangeTag | 'removed'; text: string }> {
  return COUNT_ITEMS.map((item) => {
    const count = counts[item.count];
    return { id: item.id, text: `${count} ${count === 1 ? item.one : item.many}` };
  });
}

/** Each member's finish movement since the reference in days, and the format of a day count. */
function movementDays(
  members: readonly AnalysisMember[],
  movements: ReadonlyArray<number | null>,
  hoursPerDay: number,
): Pick<WaterfallSpec, 'cumulative' | 'format'> {
  const perDay = minutesPerDay(hoursPerDay);
  return {
    cumulative: members.map((_, index) => {
      const minutes = movements[index] ?? null;
      return minutes === null ? null : minutes / perDay;
    }),
    format: (days) => formatDays(days * perDay, hoursPerDay),
  };
}

/**
 * The "Finish movement by update" waterfall (R31 b): one category per member, labelled with its
 * code; `cumulative[i]` is member i's finish movement since the reference in days of the analysis
 * calendar. The chosen period's bars, from the member after From through To, are outlined (D27),
 * and each label is the step in signed days.
 */
export function waterfallSpec(
  members: readonly AnalysisMember[],
  movements: ReadonlyArray<number | null>,
  fromIndex: number,
  toIndex: number,
  hoursPerDay: number,
): WaterfallSpec {
  return {
    title: 'Finish movement by update',
    xTitle: 'Update',
    yTitle: 'Days since baseline',
    labels: members.map((member) => codeText(member.schedule.code)),
    ...movementDays(members, movements, hoursPerDay),
    highlight:
      fromIndex >= 0 && toIndex > fromIndex ? { first: fromIndex + 1, last: toIndex } : null,
  };
}

/**
 * The waterfall as a table (R30): one row per member with its status date, the finish movement of
 * the period that ends at it ("—" for the reference) and its movement since the reference.
 */
export function waterfallTable(
  members: readonly AnalysisMember[],
  movements: ReadonlyArray<number | null>,
  hoursPerDay: number,
): { columns: string[]; rows: string[][] } {
  const spec = movementDays(members, movements, hoursPerDay);
  const text = (days: number | null) => (days === null ? '—' : spec.format(days));
  return {
    columns: ['Schedule', 'Status date', 'Finish movement', 'Since baseline'],
    rows: members.map((member, index) => {
      const total = spec.cumulative[index] ?? null;
      const before = index === 0 ? null : (spec.cumulative[index - 1] ?? null);
      const step = total === null || before === null ? null : total - before;
      return [
        `${member.schedule.name} (${codeText(member.schedule.code)})`,
        formatScheduleDate(member.digest.statusDate),
        text(step),
        text(total),
      ];
    }),
  };
}

/** "Progress {p} · Plan changes {r}" in signed days of the analysis calendar (R13). */
export function splitText(split: ReadySplit, hoursPerDay: number): string {
  return `Progress ${formatDays(split.progress, hoursPerDay)} · Plan changes ${formatDays(split.planChanges, hoursPerDay)}`;
}

/**
 * The note of R13 when this app's finish of From differs from the finish From shows by more than
 * one day of the analysis calendar; a negative gap means this app's finish is later. `null` when
 * it doesn't.
 */
export function splitNote(split: ReadySplit, fromName: string, hoursPerDay: number): string | null {
  const gap = split.engineFinishGap;
  if (gap === null || Math.abs(gap) <= minutesPerDay(hoursPerDay)) return null;
  const days = wholeDays(gap, hoursPerDay);
  const count = days === 1 ? '1 day' : `${days} days`;
  return `This app calculates ${fromName}'s finish ${count} ${gap < 0 ? 'later' : 'earlier'} than the dates it shows, so the split is approximate.`;
}

/** "The split isn't available: {message}." (R13), never ending in "..". */
export function splitUnavailableText(message: string): string {
  return `The split isn't available: ${withoutFinalStop(message)}.`;
}

/**
 * The "Progress split" bar (R31 c): Progress in the actual colour, then Plan changes in the plan
 * colour, in days of the analysis calendar, each labelled with its signed days.
 */
export function splitBarSpec(split: ReadySplit, hoursPerDay: number): SplitBarSpec {
  const perDay = minutesPerDay(hoursPerDay);
  return {
    title: 'Progress split',
    parts: [
      {
        label: 'Progress',
        value: split.progress / perDay,
        color: 'actual',
        text: formatDays(split.progress, hoursPerDay),
      },
      {
        label: 'Plan changes',
        value: split.planChanges / perDay,
        color: 'plan',
        text: formatDays(split.planChanges, hoursPerDay),
      },
    ],
  };
}

/** The split bar as a table (R30): each part and its signed days. */
export function splitBarTable(
  split: ReadySplit,
  hoursPerDay: number,
): { columns: string[]; rows: string[][] } {
  return {
    columns: ['Part', 'Finish movement'],
    rows: splitBarSpec(split, hoursPerDay).parts.map((part) => [part.label, part.text]),
  };
}
