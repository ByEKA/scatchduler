// The Overview's figures (Release 2 spec §4.8 R27, §4.3 R9, §4.10 R31 a): the six tiles, the
// milestones the finish trend can draw, and the "Finish date trend" chart with its table. Pure; no
// React.
import type { DigestActivity, WallClock } from '@/data/schedule-types';
import type { LineChartSpec, LineSeries } from '@/features/analytics/charts/line-chart';
import type { MarkerShape } from '@/features/analytics/charts/axes';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { insightInput, type InsightInput } from '@/features/analytics/insights';
import { codeText, formatDays, formatPercentValue, memberLabel } from '@/features/analytics/labels';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { MINUTES_PER_DAY, wallClockToCivilMinutes } from '@/lib/civil-date';

/** What the tiles read (R27): the sentences' figures and the critical-path counts. */
export interface OverviewTileInput extends InsightInput {
  /** To's critical activities; `null` while the period analysis doesn't exist. */
  criticalNow: number | null;
  joinedCount: number;
  leftCount: number;
}

const MISSING = '—';

/**
 * The six tiles of R27, in order, each a label, a value and a sub-line. A missing value is "—".
 * BEI's sub-line shows only when activities were due (R22); the critical activities' only with
 * their count.
 */
export function overviewTiles(
  input: OverviewTileInput,
): Array<{ label: string; value: string; sub: string }> {
  const { hoursPerDay, deviation, bei, criticalNow } = input;
  return [
    {
      label: 'Forecast finish',
      value: formatScheduleDate(input.forecastFinish),
      sub: `${formatDays(input.sinceBaseline, hoursPerDay)} vs baseline`,
    },
    {
      label: 'Period',
      value: formatDays(input.movement, hoursPerDay),
      sub: `${input.fromCode} → ${input.toCode}`,
    },
    {
      label: 'Progress',
      value: formatPercentValue(deviation?.actual ?? null),
      sub: `Plan ${formatPercentValue(deviation?.plannedEarly ?? null)}`,
    },
    {
      label: 'Schedule position',
      value: formatDays(deviation?.positionMinutes ?? null, hoursPerDay),
      sub: 'vs baseline plan',
    },
    {
      label: 'BEI',
      value: bei === null || bei.value === null ? MISSING : bei.value.toFixed(2),
      sub: bei !== null && bei.due > 0 ? `${bei.finished} finished · ${bei.due} due` : '',
    },
    {
      label: 'Critical activities',
      value: criticalNow === null ? MISSING : String(criticalNow),
      sub: criticalNow === null ? '' : `${input.joinedCount} joined · ${input.leftCount} left`,
    },
  ];
}

/** The tiles' figures for the Dashboard's period (R27). */
export function overviewTileInput(data: DashboardData): OverviewTileInput {
  const critical = data.period.analysis?.critical ?? null;
  return {
    ...insightInput(data),
    criticalNow: critical?.now ?? null,
    joinedCount: critical?.joined.length ?? 0,
    leftCount: critical?.left.length ?? 0,
  };
}

function isMilestone(activity: DigestActivity): boolean {
  return activity.type === 'start_milestone' || activity.type === 'finish_milestone';
}

/** The latest member's milestones (R9), keyed by code key and labelled "{code} {name}". */
export function milestoneOptions(latest: AnalysisMember): Array<{ key: string; label: string }> {
  return latest.digest.activities
    .filter(isMilestone)
    .map((activity) => ({ key: activity.key, label: `${activity.code} ${activity.name}` }));
}

/** The most milestones the trend draws (R9). */
const MAX_MILESTONES = 8;
const MILESTONE_MARKERS: readonly MarkerShape[] = ['square', 'diamond', 'triangle'];
const MILESTONE_DASHES: ReadonlyArray<number[] | null> = [null, [4, 3], [1, 3]];
const BASELINE_DASH = [6, 4];

/** The chosen milestones, in the latest member's order, at most 8. */
function chosenMilestones(
  members: readonly AnalysisMember[],
  chosen: readonly string[],
): Array<{ key: string; label: string }> {
  const latest = members.at(-1);
  if (latest === undefined) return [];
  const keys = new Set(chosen);
  return milestoneOptions(latest)
    .filter((option) => keys.has(option.key))
    .slice(0, MAX_MILESTONES);
}

/**
 * A milestone's shown date in one member: the start of a start milestone, otherwise the finish;
 * `null` when the member doesn't have it.
 */
function milestoneDate(member: AnalysisMember, key: string): WallClock | null {
  const activity = member.digest.activities.find((candidate) => candidate.key === key);
  if (activity === undefined) return null;
  return activity.type === 'start_milestone' ? activity.start : activity.finish;
}

/** "{code} · {DD.MM.YYYY}": a member's category on the x axis (R9). */
function categoryLabel(member: AnalysisMember): string {
  return `${codeText(member.schedule.code)} · ${formatScheduleDate(member.digest.statusDate)}`;
}

/** A member's value on a trend line, `y: null` without a date; the tooltip names the member. */
function point(
  member: AnalysisMember,
  index: number,
  date: WallClock | null,
): LineSeries['points'][number] {
  const y = wallClockToCivilMinutes(date);
  return {
    x: index,
    y,
    tooltip: y === null ? [] : [memberLabel(member), formatScheduleDate(date)],
  };
}

/**
 * The "Finish date trend" (R9, R31 a): one category per member, labelled "{code} · {status date}",
 * on a date axis padded by one day. "Forecast finish" is a solid line with circle markers in the
 * plan colour; "Baseline finish" is the reference's forecast finish as a dashed rule. Each chosen
 * milestone is a line in the late-plan colour with its own marker and dash, broken where a member
 * doesn't have it.
 */
export function finishTrendSpec(
  members: readonly AnalysisMember[],
  chosen: readonly string[],
): LineChartSpec {
  const forecast: LineSeries = {
    label: 'Forecast finish',
    color: 'plan',
    dash: null,
    marker: 'circle',
    points: members.map((member, index) => point(member, index, member.digest.forecastFinish)),
  };
  const milestones = chosenMilestones(members, chosen).map((milestone, i): LineSeries => ({
    label: milestone.label,
    color: 'planLate',
    dash: MILESTONE_DASHES[Math.floor(i / 3)] ?? null,
    marker: MILESTONE_MARKERS[i % 3]!,
    points: members.map((member, index) =>
      point(member, index, milestoneDate(member, milestone.key)),
    ),
  }));
  const series = [forecast, ...milestones];

  const baseline = wallClockToCivilMinutes(members[0]?.digest.forecastFinish ?? null);
  const rules: NonNullable<LineChartSpec['rules']> =
    baseline === null
      ? []
      : [
          {
            axis: 'y',
            at: baseline,
            color: 'reference',
            dash: BASELINE_DASH,
            label: 'Baseline finish',
          },
        ];

  const values = [
    ...series.flatMap((line) => line.points.map((p) => p.y)),
    ...rules.map((rule) => rule.at),
  ].filter((value): value is number => value !== null);
  // Without any date to draw, the axis spans the members' status dates, else a day of its own.
  const fallback = members
    .map((member) => wallClockToCivilMinutes(member.digest.statusDate))
    .filter((value): value is number => value !== null);
  const extent = values.length > 0 ? values : fallback.length > 0 ? fallback : [0];
  const domain: [number, number] = [
    Math.min(...extent) - MINUTES_PER_DAY,
    Math.max(...extent) + MINUTES_PER_DAY,
  ];

  return {
    title: 'Finish date trend',
    xTitle: 'Update',
    yTitle: 'Finish date',
    x: { kind: 'category', labels: members.map(categoryLabel) },
    y: { kind: 'time', domain },
    series,
    rules,
  };
}

/**
 * The finish trend as a table (R30): one row per member with its status date, forecast finish and
 * the chosen milestones' dates, "—" where a member doesn't have one.
 */
export function finishTrendTable(
  members: readonly AnalysisMember[],
  chosen: readonly string[],
): { columns: string[]; rows: string[][] } {
  const milestones = chosenMilestones(members, chosen);
  return {
    columns: [
      'Schedule',
      'Status date',
      'Forecast finish',
      ...milestones.map((milestone) => milestone.label),
    ],
    rows: members.map((member) => [
      `${member.schedule.name} (${codeText(member.schedule.code)})`,
      formatScheduleDate(member.digest.statusDate),
      formatScheduleDate(member.digest.forecastFinish),
      ...milestones.map((milestone) => formatScheduleDate(milestoneDate(member, milestone.key))),
    ]),
  };
}
