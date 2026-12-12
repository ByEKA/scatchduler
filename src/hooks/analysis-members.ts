// The members of the Dashboard's version series (Release 2 spec §4.1, §5.3): how one schedule is
// prepared for the analyses, and how the prepared schedules make the series. No React here; the
// hooks call these functions inside their queries.
import { outOfOrderMembers } from '@/data/analysis-series';
import type {
  ScheduleDocument,
  SolveResult,
  VersionDigest,
  WallClock,
} from '@/data/schedule-types';
import { statusDateChange } from '@/data/status-date';
import type { Schedule } from '@/data/types';

/**
 * What the page notes about the series (R2–R4):
 * - `calculated_in_memory`: the stored dates were out of date (calculated with another status
 *   date, or saved before calculating), so they were calculated in memory (R2, D15);
 * - `status_date_moved`: the row's status date differs from the document's, which is analysed (R2);
 * - `no_status_date`: no status date, so no point on the progress curve (R2);
 * - `capped`: only the reference and the latest 59 updates are analysed (R3);
 * - `out_of_order`: the member's status date is earlier than the previous member's (R4).
 */
export type AnalysisNotice =
  | { kind: 'calculated_in_memory'; name: string }
  | { kind: 'status_date_moved'; name: string; from: WallClock | null; to: WallClock | null }
  | { kind: 'no_status_date'; name: string }
  | { kind: 'capped' }
  | { kind: 'out_of_order'; name: string; previousName: string };

/** Why a schedule is left out of the series (R2). */
export type LeftOutReason =
  { kind: 'no_activities' } | { kind: 'unreadable' } | { kind: 'not_calculated'; message: string };

/** A usable member of the series: its schedule row and its digest (§5.1). */
export interface AnalysisMember {
  schedule: Schedule;
  digest: VersionDigest;
  /** True for the first usable member: the primary baseline, or the member that stands in (R1). */
  isReference: boolean;
}

/** A candidate the series leaves out, with the reason the page gives (R2). */
export interface LeftOutMember {
  schedule: Schedule;
  reason: LeftOutReason;
}

/** One candidate prepared for the analyses: the document they read, or why it can't be used. */
export type PreparedMember =
  | { ok: true; document: ScheduleDocument; notices: AnalysisNotice[] }
  | { ok: false; reason: LeftOutReason };

/**
 * True when a stored calculation can't be analysed (D15): it was made with another status date than
 * the document's, or the schedule was saved while its dates needed calculating (R35). A summary
 * without `statusDate` predates the field and counts as matching.
 */
function isOutOfDate(document: ScheduleDocument): boolean {
  const computed = document.computed;
  if (computed === null) return false;
  return (
    (computed.statusDate !== undefined && computed.statusDate !== document.settings.statusDate) ||
    computed.savedStale === true
  );
}

/**
 * Prepares one candidate for the analyses (R2, D15). `load` reads its document as a viewer would;
 * nothing is stored.
 * - A load that throws leaves the member out as unreadable; a document without activities as empty.
 * - In Calculated mode, a document never calculated, or whose stored dates are out of date
 *   (`isOutOfDate`), is calculated in memory. Only the out-of-date case is noted. A failed solve
 *   leaves the member out with the solver's message. A document shown as imported is read as stored.
 * - A row status date other than the document's is noted; the document's is analysed. A document
 *   without a status date is noted too.
 *
 * Errors thrown by `solve` itself (an engine client that went away) are not caught, so the calling
 * query can retry with a new client.
 */
export async function prepareAnalysisMember(input: {
  schedule: Schedule;
  load: (schedule: Schedule) => Promise<ScheduleDocument>;
  solve: (document: ScheduleDocument) => Promise<SolveResult>;
}): Promise<PreparedMember> {
  const { schedule, load, solve } = input;
  let loaded: ScheduleDocument;
  try {
    loaded = await load(schedule);
  } catch {
    return { ok: false, reason: { kind: 'unreadable' } };
  }
  if (loaded.activities.length === 0) return { ok: false, reason: { kind: 'no_activities' } };

  const notices: AnalysisNotice[] = [];
  let document = loaded;
  if (loaded.settings.displayMode === 'calculated') {
    const outOfDate = isOutOfDate(loaded);
    if (loaded.computed === null || outOfDate) {
      const solved = await solve(loaded);
      if (!solved.ok) {
        return { ok: false, reason: { kind: 'not_calculated', message: solved.error.message } };
      }
      document = { ...loaded, computed: solved.summary };
      if (outOfDate) notices.push({ kind: 'calculated_in_memory', name: schedule.name });
    }
  }
  const moved = statusDateChange(loaded, schedule.statusDate);
  if (moved !== null) {
    notices.push({
      kind: 'status_date_moved',
      name: schedule.name,
      from: moved.from,
      to: moved.to,
    });
  }
  if (loaded.settings.statusDate === null) {
    notices.push({ kind: 'no_status_date', name: schedule.name });
  }
  return { ok: true, document, notices };
}

/**
 * A member's notice, named as its schedule row is named now. A prepared member is cached by its
 * stamp, which a rename doesn't change, so its notices may carry the name it had then.
 */
function namedNow(notice: AnalysisNotice, name: string): AnalysisNotice {
  switch (notice.kind) {
    case 'calculated_in_memory':
    case 'status_date_moved':
    case 'no_status_date':
      return notice.name === name ? notice : { ...notice, name };
    default:
      return notice;
  }
}

/**
 * Builds the series from its prepared candidates, in series order (R1–R4). Usable candidates
 * become members, and the first of them is the reference; the others are left out with their
 * reason. The notices follow the series order, each naming its member as the row is named now,
 * then come the R4 notices on the members' status dates.
 */
export function assembleSeries(
  entries: ReadonlyArray<{
    schedule: Schedule;
    result:
      | { ok: true; digest: VersionDigest; notices: AnalysisNotice[] }
      | { ok: false; reason: LeftOutReason };
  }>,
): { members: AnalysisMember[]; leftOut: LeftOutMember[]; notices: AnalysisNotice[] } {
  const members: AnalysisMember[] = [];
  const leftOut: LeftOutMember[] = [];
  const notices: AnalysisNotice[] = [];
  for (const { schedule, result } of entries) {
    if (!result.ok) {
      leftOut.push({ schedule, reason: result.reason });
      continue;
    }
    members.push({ schedule, digest: result.digest, isReference: members.length === 0 });
    notices.push(...result.notices.map((notice) => namedNow(notice, schedule.name)));
  }
  for (const { name, previousName } of outOfOrderMembers(
    members.map((member) => ({ name: member.schedule.name, statusDate: member.digest.statusDate })),
  )) {
    notices.push({ kind: 'out_of_order', name, previousName });
  }
  return { members, leftOut, notices };
}

/**
 * Runs at most `concurrency` tasks at a time; the others wait in the order they came (R25: members
 * load at most 2 at a time).
 */
export function createLimiter(concurrency: number): <T>(task: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: Array<() => void> = [];
  const startNext = (): void => {
    if (running >= concurrency) return;
    const start = waiting.shift();
    if (start === undefined) return;
    running += 1;
    start();
  };
  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            running -= 1;
            startNext();
          });
      });
      startNext();
    });
}

/** A member's cache stamp: its id, its stored revision and its row's status date (R25). */
export function memberStamp(schedule: Schedule): string {
  return `${schedule.id}@${schedule.dataRevision}@${schedule.statusDate ?? ''}`;
}
