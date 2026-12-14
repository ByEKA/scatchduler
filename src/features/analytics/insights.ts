// The Overview's plain-language sentences (Release 2 spec §4.9 R29): fixed templates filled with
// the computed figures, in a fixed order; a sentence shows only when its data exists (D13). Pure;
// no React.
import type { CurveDeviation, PeriodSplit, ProgressCurves, WallClock } from '@/data/schedule-types';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { codeText, formatPercentValue, wholeDays } from '@/features/analytics/labels';
import { formatScheduleDate } from '@/features/schedule/format-schedule';

/** What the sentences (R29) and the Overview's tiles (R27) read. Figures are working minutes. */
export interface InsightInput {
  fromCode: string;
  toCode: string;
  /** To's forecast finish (R5). */
  forecastFinish: WallClock | null;
  /** The reference's forecast finish (R9). */
  baselineFinish: WallClock | null;
  /** The period's finish movement on the analysis calendar, negative when later (R8). */
  movement: number | null;
  /** To's finish movement since the reference, negative when later (R8). */
  sinceBaseline: number | null;
  split: PeriodSplit | null;
  /** The activities that joined the critical path in the period (R15). */
  joined: ReadonlyArray<{ code: string; name: string; slip: number | null }>;
  deviation: CurveDeviation | null;
  bei: ProgressCurves['bei'];
  /** The analysis calendar's hours per day (R6). */
  hoursPerDay: number;
}

/** "1 day" or "{n} days". */
function dayCount(days: number): string {
  return days === 1 ? '1 day' : `${days} days`;
}

/** "{n} days later" (negative minutes) or "{n} days earlier" (R6: negative means later). */
function daysLaterOrEarlier(minutes: number, days: number): string {
  return `${dayCount(days)} ${minutes < 0 ? 'later' : 'earlier'}`;
}

/** Orders codes by their UTF-16 code units, as the analyses' lists do. */
function compareCodes(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Sentence 1: the period's finish movement; `moved` is false when it rounds to 0 days. */
function movementSentence(input: InsightInput): { text: string; moved: boolean } | null {
  const { movement, forecastFinish, fromCode, toCode, hoursPerDay } = input;
  if (movement === null || forecastFinish === null) return null;
  const date = formatScheduleDate(forecastFinish);
  const days = wholeDays(movement, hoursPerDay);
  if (days === 0) {
    return {
      text: `The forecast finish didn't move from ${fromCode} to ${toCode} (${date}).`,
      moved: false,
    };
  }
  return {
    text: `The forecast finish moved ${daysLaterOrEarlier(movement, days)} from ${fromCode} to ${toCode}, to ${date}.`,
    moved: true,
  };
}

/**
 * Sentence 2: the split into progress and plan changes, when it is available and sentence 1 moved.
 * When both parts round to 0 days, there is nothing to say and the sentence is left out.
 */
function splitSentence(split: PeriodSplit | null, hoursPerDay: number): string | null {
  if (split === null || !split.ok) return null;
  const progressDays = wholeDays(split.progress, hoursPerDay);
  const planDays = wholeDays(split.planChanges, hoursPerDay);
  if (progressDays === 0 && planDays === 0) return null;
  if (progressDays === 0) {
    return `Progress didn't move it and plan changes moved it ${daysLaterOrEarlier(split.planChanges, planDays)}.`;
  }
  if (planDays === 0) {
    return `Progress moved it ${daysLaterOrEarlier(split.progress, progressDays)} and plan changes didn't move it.`;
  }
  return `Progress moved it ${daysLaterOrEarlier(split.progress, progressDays)} and plan changes ${daysLaterOrEarlier(split.planChanges, planDays)}.`;
}

/** Sentence 3: To's finish against the baseline finish. */
function baselineSentence(input: InsightInput): string | null {
  const { sinceBaseline, baselineFinish, hoursPerDay } = input;
  if (sinceBaseline === null || baselineFinish === null) return null;
  const date = formatScheduleDate(baselineFinish);
  const days = wholeDays(sinceBaseline, hoursPerDay);
  if (days === 0) return `It matches the baseline finish (${date}).`;
  return `It is ${daysLaterOrEarlier(sinceBaseline, days)} than the baseline finish (${date}).`;
}

/**
 * Sentence 4: the activities that joined the critical path, naming the one with the most negative
 * slip (no slip last), then the lowest code.
 */
function joinedSentence(joined: InsightInput['joined']): string | null {
  if (joined.length === 0) return null;
  const named = [...joined].sort((a, b) => {
    if (a.slip !== b.slip) {
      if (a.slip === null) return 1;
      if (b.slip === null) return -1;
      return a.slip - b.slip;
    }
    return compareCodes(a.code, b.code);
  })[0]!;
  const activity = `${named.code} ${named.name}`;
  if (joined.length === 1) return `1 activity joined the critical path: ${activity}.`;
  return `${joined.length} activities joined the critical path, among them ${activity}.`;
}

/** Points below this are on plan (R29). */
const ON_PLAN_POINTS = 0.05;

/** Sentence 5: actual progress against the baseline plan at To's status date (R22). */
function deviationSentence(deviation: CurveDeviation | null): string | null {
  if (deviation === null || deviation.difference === null) return null;
  const { difference, positionDate } = deviation;
  const actual = formatPercentValue(deviation.actual);
  if (Math.abs(difference) < ON_PLAN_POINTS) return `Progress (${actual}) is on the baseline plan.`;
  const side = difference < 0 ? 'behind' : 'ahead of';
  const where =
    positionDate === null ? '' : `, where the plan was on ${formatScheduleDate(positionDate)}`;
  return `Progress (${actual}) is ${Math.abs(difference).toFixed(1)} points ${side} the baseline plan${where}.`;
}

/** Sentence 6: what was due by the status date and what is finished (BEI, R22). */
function beiSentence(bei: InsightInput['bei']): string | null {
  if (bei === null || bei.due < 1) return null;
  const { due, finished } = bei;
  const value = bei.value ?? finished / due;
  const dueText = due === 1 ? '1 activity was due' : `${due} activities were due`;
  const finishedText = finished === 1 ? '1 is finished' : `${finished} are finished`;
  return `By the status date ${dueText} and ${finishedText} (BEI ${value.toFixed(2)}).`;
}

/**
 * The "What changed" sentences (R29), in order. Days are whole working days on the analysis
 * calendar (`wholeDays`); a figure that rounds to 0 takes the "didn't move" or "matches" form.
 */
export function buildInsights(input: InsightInput): string[] {
  const movement = movementSentence(input);
  const lines: Array<string | null> = [
    movement?.text ?? null,
    movement?.moved === true ? splitSentence(input.split, input.hoursPerDay) : null,
    baselineSentence(input),
    joinedSentence(input.joined),
    deviationSentence(input.deviation),
    beiSentence(input.bei),
  ];
  return lines.filter((line): line is string => line !== null);
}

/**
 * The sentences' figures for the Dashboard's period: To against From and the reference, the split,
 * the activities that joined the critical path with their slips, and the deviation and BEI at To's
 * status date. An analysis that isn't ready reads as missing.
 */
export function insightInput(data: DashboardData): InsightInput {
  const { members, from, to } = data;
  const analysis = data.period.analysis;
  const curves = data.curves.curves;
  const toIndex = members.findIndex((member) => member.schedule.id === to.schedule.id);
  const slips = new Map(analysis?.activities.map((activity) => [activity.key, activity.slip]));
  return {
    fromCode: codeText(from.schedule.code),
    toCode: codeText(to.schedule.code),
    forecastFinish: to.digest.forecastFinish,
    baselineFinish: members[0]?.digest.forecastFinish ?? null,
    movement: analysis?.movement ?? null,
    sinceBaseline: toIndex < 0 ? null : (data.movements[toIndex] ?? null),
    split: data.split.split,
    joined: (analysis?.critical.joined ?? []).map((change) => ({
      code: change.code,
      name: change.name,
      slip: slips.get(change.key) ?? null,
    })),
    deviation: curves?.deviation ?? null,
    bei: curves?.bei ?? null,
    hoursPerDay: data.analysisCalendar.hoursPerDay,
  };
}
