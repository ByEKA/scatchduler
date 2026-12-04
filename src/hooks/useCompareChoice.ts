import { useCallback, useState } from 'react';
import type { ID, Schedule } from '@/data/types';
import { readKey, writeKey } from '@/lib/storage';

/** The stored value of the "None" choice. */
const NONE = 'none';

function compareWithKey(scheduleId: ID): string {
  return `ui.compareWith.${scheduleId}`;
}

/**
 * The project's primary baseline, or `null` when there is none, it is archived, or it is the
 * schedule itself (R14).
 */
function defaultChoice(schedule: Schedule, projectSchedules: readonly Schedule[]): ID | null {
  const primary = projectSchedules.find((s) => s.baseline === 'primary' && s.archivedAt === null);
  return primary === undefined || primary.id === schedule.id ? null : primary.id;
}

function resolveChoice(
  stored: string | null,
  schedule: Schedule,
  projectSchedules: readonly Schedule[],
): ID | null {
  if (stored === NONE) return null;
  if (stored !== null && stored !== schedule.id) {
    const chosen = projectSchedules.find((s) => s.id === stored);
    if (chosen !== undefined && chosen.archivedAt === null) return chosen.id;
  }
  return defaultChoice(schedule, projectSchedules);
}

/**
 * The schedule this one is compared with (Release 1 spec §4.5 R14), kept per user and per schedule
 * in `ui.compareWith.<scheduleId>`; `'none'` stores the "None" choice. With no stored value, or a
 * stored schedule that is no longer a non-archived schedule of the project, it gives the project's
 * primary baseline: `null` when there is none or this schedule is the primary baseline.
 */
export function useCompareChoice(
  schedule: Schedule,
  projectSchedules: readonly Schedule[],
): [ID | null, (id: ID | null) => void] {
  const scheduleId = schedule.id;
  const [state, setState] = useState(() => ({
    scheduleId,
    stored: readKey(compareWithKey(scheduleId)),
  }));
  // Another schedule reads its own stored choice; nothing is copied from the previous one.
  const stored =
    state.scheduleId === scheduleId ? state.stored : readKey(compareWithKey(scheduleId));

  const setChoice = useCallback(
    (id: ID | null) => {
      const next = id ?? NONE;
      setState({ scheduleId, stored: next });
      writeKey(compareWithKey(scheduleId), next);
    },
    [scheduleId],
  );

  return [resolveChoice(stored, schedule, projectSchedules), setChoice];
}
