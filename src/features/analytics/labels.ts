// The Dashboard's wording (Release 2 spec §4.1 R1–R4, §4.3 R7, §4.8 R24): the help text, the tag and
// reason labels, the notices, the series line, the member labels and the number formats every tab
// shares. Pure; no React.
import type {
  ChangeTag,
  CriticalReason,
  ProgressCurves,
  VersionDigest,
} from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import { formatScheduleDate, formatWorkingDays } from '@/features/schedule/format-schedule';
import type { AnalysisNotice, LeftOutReason } from '@/hooks/analysis-members';

/** What the series is made of (R1). */
export const HELP_TEXT =
  'Analyses use the primary baseline and every schedule with an update number.';

/** The drivers table's change tags (R10). */
export const CHANGE_TAG_LABELS: Record<ChangeTag, string> = {
  added: 'Added',
  started_late: 'Started late',
  finished_late: 'Finished late',
  duration_changed: 'Duration changed',
  logic_changed: 'Logic changed',
  constraint_changed: 'Constraint changed',
  calendar_changed: 'Calendar changed',
};

/** Why an activity joined or left the critical path (R15). */
export const CRITICAL_REASON_LABELS: Record<CriticalReason, string> = {
  added: 'Added',
  now_critical: 'Now critical',
  completed: 'Completed',
  removed: 'Removed',
  no_longer_critical: 'No longer critical',
};

/** Stands for a value that doesn't exist: a missing code, date or figure. */
export const MISSING = '—';

/**
 * How a table column is set, on screen (tab-parts.tsx) and in the analysis PDF: `code` in
 * monospace on one line, `name` wrapping (it takes the free width), `figure` (dates and days) on
 * one line with tabular figures, and `text` as it comes.
 */
export type AnalysisColumnKind = 'code' | 'name' | 'figure' | 'text';

/** A table column: its header and how its cells are set. */
export interface AnalysisColumn {
  label: string;
  kind: AnalysisColumnKind;
}

/** The schedule's code, trimmed, or "—" without one. */
export function codeText(code: string | null): string {
  const trimmed = code?.trim() ?? '';
  return trimmed === '' ? MISSING : trimmed;
}

/** The notices of R2–R4, worded as the spec words them (D26 for a side without a status date). */
export function noticeText(notice: AnalysisNotice): string {
  switch (notice.kind) {
    case 'calculated_in_memory':
      return `${notice.name} was saved before its dates were calculated. The analysis calculates them in memory; open it in Edit mode, calculate and save to keep them.`;
    case 'status_date_moved':
      // D26: a side without a status date has its own copy, never "the status date —".
      if (notice.from === null) {
        return `${notice.name}'s dates were calculated without a status date. Open it in Edit mode, calculate and save to analyse it at ${formatScheduleDate(notice.to)}.`;
      }
      if (notice.to === null) {
        return `${notice.name}'s dates were calculated with the status date ${formatScheduleDate(notice.from)}; its schedule details have no status date.`;
      }
      return `${notice.name}'s dates were calculated with the status date ${formatScheduleDate(notice.from)}. Open it in Edit mode, calculate and save to analyse it at ${formatScheduleDate(notice.to)}.`;
    case 'no_status_date':
      return `${notice.name} has no status date, so it has no point on the progress curve.`;
    case 'capped':
      return 'Only the reference and the latest 59 updates are analysed.';
    case 'out_of_order':
      return `Update numbers and status dates disagree: ${notice.name} has an earlier status date than ${notice.previousName}.`;
  }
}

/** Orders codes by their UTF-16 code units, as the analyses' lists do. */
export function compareCodes(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The engine's message without its own final full stop, so the sentence never ends in "..". */
export function withoutFinalStop(message: string): string {
  return message.trim().replace(/\.$/, '');
}

function reasonText(reason: LeftOutReason): string {
  switch (reason.kind) {
    case 'no_activities':
      return 'it has no activities';
    case 'unreadable':
      return "it couldn't be read";
    case 'not_calculated':
      return `it couldn't be calculated: ${withoutFinalStop(reason.message)}`;
  }
}

/** "{name} ({code}) is left out: {reason}." (R2). */
export function leftOutText(member: {
  schedule: Pick<Schedule, 'name' | 'code'>;
  reason: LeftOutReason;
}): string {
  const { schedule, reason } = member;
  return `${schedule.name} (${codeText(schedule.code)}) is left out: ${reasonText(reason)}.`;
}

/**
 * "{reference name} and {n} updates · latest {name}, status date {date}" (R24), with "1 update" for
 * one. The first member is the reference and the last the latest.
 */
export function seriesLine(
  members: ReadonlyArray<{
    schedule: Pick<Schedule, 'name'>;
    digest: Pick<VersionDigest, 'statusDate'>;
  }>,
): string {
  const reference = members[0];
  const latest = members.at(-1);
  if (reference === undefined || latest === undefined) return '';
  const updates = members.length - 1;
  const count = updates === 1 ? '1 update' : `${updates} updates`;
  return `${reference.schedule.name} and ${count} · latest ${latest.schedule.name}, status date ${formatScheduleDate(latest.digest.statusDate)}`;
}

/** "{name} ({code}) · {status date}" (R7), where "—" stands for a missing code or date. */
export function memberLabel(member: {
  schedule: Pick<Schedule, 'name' | 'code'>;
  digest: Pick<VersionDigest, 'statusDate'>;
}): string {
  const { schedule, digest } = member;
  return `${schedule.name} (${codeText(schedule.code)}) · ${formatScheduleDate(digest.statusDate)}`;
}

/** Working minutes as signed days on a calendar's hours per day: "-3 d", "+5 d", "0 d" or "—" (R6). */
export function formatDays(minutes: number | null, hoursPerDay: number): string {
  return formatWorkingDays(minutes, hoursPerDay, { signed: true });
}

/** Points to one decimal, signed: "-8.4 pts", "+2.0 pts", "0.0 pts", or "—" (R22). */
export function formatPoints(points: number | null): string {
  if (points === null || !Number.isFinite(points)) return MISSING;
  const rounded = Math.round(points * 10) / 10;
  if (rounded === 0) return '0.0 pts';
  const text = Math.abs(rounded).toFixed(1);
  return rounded < 0 ? `-${text} pts` : `+${text} pts`;
}

/** A percentage to at most one decimal: "15.5 %", "50 %", or "—" (R27). */
export function formatPercentValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return MISSING;
  const rounded = Math.round(value * 10) / 10;
  const normalized = rounded === 0 ? 0 : rounded;
  return `${Number.isInteger(normalized) ? String(normalized) : normalized.toFixed(1)} %`;
}

/**
 * Working minutes as a whole number of days, without a sign, for the sentences (R29):
 * `Math.round(|minutes| / (hoursPerDay × 60))`. Like `formatWorkingDays`, a calendar without hours
 * per day counts 8.
 */
export function wholeDays(minutes: number, hoursPerDay: number): number {
  const hours = hoursPerDay > 0 ? hoursPerDay : 8;
  return Math.round(Math.abs(minutes) / (hours * 60));
}

/**
 * BEI to two decimals, or "—" without it, and its sub-line "{finished} finished · {due} due", which
 * is empty when nothing was due (R22, R27).
 */
export function beiText(bei: ProgressCurves['bei']): { value: string; sub: string } {
  return {
    value: bei === null || bei.value === null ? MISSING : bei.value.toFixed(2),
    sub: bei !== null && bei.due > 0 ? `${bei.finished} finished · ${bei.due} due` : '',
  };
}
