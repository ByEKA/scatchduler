// The Critical path tab's figures (Release 2 spec §4.6 R15–R17; §4.10 R31 d): the critical-path
// change's summary and lists, the float erosion table and the critical activities by update. Pure;
// no React.
import type { PeriodAnalysis } from '@/data/schedule-types';
import type { StackedBarSpec } from '@/features/analytics/charts/bar-chart';
import {
  codeText,
  CRITICAL_REASON_LABELS,
  formatDays,
  type AnalysisColumn,
} from '@/features/analytics/labels';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import type { AnalysisMember } from '@/hooks/analysis-members';

/** The three lists of the critical-path change (R15, R16). */
export type CriticalSegment = 'joined' | 'left' | 'still';

/** Each list's name: its caption, and the segmented control's label before the count (R16). */
export const CRITICAL_SEGMENT_LABELS: Record<CriticalSegment, string> = {
  joined: 'Joined',
  left: 'Left',
  still: 'Still critical',
};

/** The lists' columns (R16), on screen and in the analysis PDF; "Still critical" has no Reason. */
export function criticalColumns(segment: CriticalSegment): AnalysisColumn[] {
  const columns: AnalysisColumn[] = [
    { label: 'Code', kind: 'code' },
    { label: 'Name', kind: 'name' },
    { label: 'Float before', kind: 'figure' },
    { label: 'Float now', kind: 'figure' },
    { label: 'Finish now', kind: 'figure' },
  ];
  return segment === 'still' ? columns : [...columns, { label: 'Reason', kind: 'text' }];
}

/** The float erosion table's columns (R17), on screen and in the analysis PDF. */
export const FLOAT_EROSION_COLUMNS: readonly AnalysisColumn[] = [
  { label: 'Code', kind: 'code' },
  { label: 'Name', kind: 'name' },
  { label: 'Float before', kind: 'figure' },
  { label: 'Float now', kind: 'figure' },
  { label: 'Change', kind: 'figure' },
  { label: 'Critical', kind: 'text' },
];

/** "Critical activities: {before} → {now} · {j} joined · {l} left" (R16). */
export function criticalSummary(analysis: PeriodAnalysis): string {
  const { before, now, joined, left } = analysis.critical;
  return `Critical activities: ${before} → ${now} · ${joined.length} joined · ${left.length} left`;
}

/**
 * One list's display cells (R16): code, name, float before and now in signed days of the
 * activity's calendar, To's finish and the reason; "Still critical" has no reason. "—" stands for
 * a value that doesn't exist (a float before for an added activity, anything now for a removed one).
 * The rows keep the engine's order: "Finish now" ascending, then code (plan call 9).
 */
export function criticalRows(analysis: PeriodAnalysis, segment: CriticalSegment): string[][] {
  return analysis.critical[segment].map((change) => {
    const cells = [
      change.code,
      change.name,
      formatDays(change.floatBefore, change.hoursPerDay),
      formatDays(change.floatNow, change.hoursPerDay),
      formatScheduleDate(change.finishNow),
    ];
    if (segment === 'still') return cells;
    return [...cells, change.reason === null ? '—' : CRITICAL_REASON_LABELS[change.reason]];
  });
}

/**
 * The float erosion table's cells (R17), most negative change first: code, name, float before and
 * now, the change in signed days of the activity's calendar, and "Yes" when critical in To.
 */
export function floatErosionRows(analysis: PeriodAnalysis): string[][] {
  return analysis.floatErosion.map((erosion) => [
    erosion.code,
    erosion.name,
    formatDays(erosion.floatBefore, erosion.hoursPerDay),
    formatDays(erosion.floatNow, erosion.hoursPerDay),
    formatDays(erosion.change, erosion.hoursPerDay),
    erosion.criticalNow ? 'Yes' : '',
  ]);
}

/** A member's activities that aren't completed, critical and near critical (R17). */
function criticalCounts(member: AnalysisMember): { critical: number; nearCritical: number } {
  let critical = 0;
  let nearCritical = 0;
  for (const activity of member.digest.activities) {
    if (activity.status === 'completed') continue;
    if (activity.isCritical) critical += 1;
    else if (activity.isNearCritical) nearCritical += 1;
  }
  return { critical, nearCritical };
}

/**
 * "Critical activities by update" (R17, R31 d): one stacked bar per member, labelled with its
 * code. "Critical" is drawn in `later`; "Near critical" in `plan`, outlined, so the two never
 * differ by colour alone (R30). Completed activities aren't counted.
 */
export function criticalByUpdateSpec(members: readonly AnalysisMember[]): StackedBarSpec {
  const counts = members.map(criticalCounts);
  return {
    title: 'Critical activities by update',
    xTitle: 'Update',
    yTitle: 'Activities',
    labels: members.map((member) => codeText(member.schedule.code)),
    series: [
      {
        label: 'Critical',
        color: 'later',
        outlined: false,
        values: counts.map((count) => count.critical),
      },
      {
        label: 'Near critical',
        color: 'plan',
        outlined: true,
        values: counts.map((count) => count.nearCritical),
      },
    ],
  };
}

/** The chart as a table (R30): each member with its status date and both counts. */
export function criticalByUpdateTable(members: readonly AnalysisMember[]): {
  columns: string[];
  rows: string[][];
} {
  return {
    columns: ['Schedule', 'Status date', 'Critical', 'Near critical'],
    rows: members.map((member) => {
      const { critical, nearCritical } = criticalCounts(member);
      return [
        `${member.schedule.name} (${codeText(member.schedule.code)})`,
        formatScheduleDate(member.digest.statusDate),
        String(critical),
        String(nearCritical),
      ];
    }),
  };
}
