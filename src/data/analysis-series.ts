// The version series the Dashboard analyses (Release 2 spec §4.1). Pure: it picks the schedules
// from a project's list and checks the members' status dates; loading them is the hooks' work.
import type { WallClock } from '@/data/schedule-types';
import { compareIds } from '@/data/sort';
import type { Schedule } from '@/data/types';
import { wallClockToCivilMinutes } from '@/lib/civil-date';

/** The most members one analysis reads: the reference and the latest 59 updates (R3). */
export const MAX_ANALYSIS_MEMBERS = 60;

/** The schedules to load for the series (R1, R3): the reference first, then the updates in order. */
export interface AnalysisSeriesPlan {
  candidates: Schedule[];
  /** True when updates beyond the latest 59 were left out (R3). */
  capped: boolean;
}

/** Update-number order, then oldest first, then by id. */
function compareUpdates(a: Schedule, b: Schedule): number {
  return (
    (a.updateNumber ?? 0) - (b.updateNumber ?? 0) ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    compareIds(a.id, b.id)
  );
}

/**
 * The series of R1 among a project's schedules. The reference is the first schedule in list order
 * that isn't archived and is the primary baseline; it appears once even when it also has an update
 * number. The updates are the other schedules that aren't archived and have an update number, in
 * update-number order. Without a primary baseline, the first update is the reference. Archived
 * schedules and schedules without an update number are left out. The update number decides, so a
 * baseline other than the primary one is in the series only when it has one (D20). With more than
 * 60 candidates, the series keeps the reference and the latest 59 updates (R3).
 */
export function selectAnalysisSeries(schedules: readonly Schedule[]): AnalysisSeriesPlan {
  const live = schedules.filter((schedule) => schedule.archivedAt === null);
  const primary = live.find((schedule) => schedule.baseline === 'primary');
  const updates = live
    .filter((schedule) => schedule !== primary && schedule.updateNumber !== null)
    .sort(compareUpdates);
  const reference = primary ?? updates.shift();
  if (reference === undefined) return { candidates: [], capped: false };
  const capped = updates.length + 1 > MAX_ANALYSIS_MEMBERS;
  const kept = capped ? updates.slice(updates.length - (MAX_ANALYSIS_MEMBERS - 1)) : updates;
  return { candidates: [reference, ...kept], capped };
}

/**
 * The members whose status date is earlier than the previous member's (R4), in series order. Each
 * member is compared with the nearest earlier member that has a status date; members without one
 * are skipped.
 */
export function outOfOrderMembers(
  members: ReadonlyArray<{ name: string; statusDate: WallClock | null }>,
): Array<{ name: string; previousName: string }> {
  const found: Array<{ name: string; previousName: string }> = [];
  let previous: { name: string; minutes: number } | null = null;
  for (const member of members) {
    const minutes = wallClockToCivilMinutes(member.statusDate);
    if (minutes === null) continue;
    if (previous !== null && minutes < previous.minutes) {
      found.push({ name: member.name, previousName: previous.name });
    }
    previous = { name: member.name, minutes };
  }
  return found;
}
