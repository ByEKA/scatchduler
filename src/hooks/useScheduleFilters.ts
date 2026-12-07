import { useCallback, useMemo, useState } from 'react';
import type { ID } from '@/data/types';
import { FILTER_IDS, isFilterId, type FilterId } from '@/features/schedule/filters';
import { readKey, writeKey } from '@/lib/storage';

function scheduleFiltersKey(scheduleId: ID): string {
  return `ui.scheduleFilters.${scheduleId}`;
}

// A JSON array of filter ids; anything else reads as no filters, and unknown ids are dropped.
function storedFilters(scheduleId: ID): ReadonlySet<FilterId> {
  const raw = readKey(scheduleFiltersKey(scheduleId));
  if (raw === null) return new Set();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Set();
  }
  if (!Array.isArray(parsed)) return new Set();
  return new Set(parsed.filter(isFilterId));
}

/**
 * The schedule's checked filters (Release 1 spec §4.7 R23), kept per user and per schedule in
 * `ui.scheduleFilters.<scheduleId>` as a JSON array of filter ids. Unknown ids are dropped.
 */
export function useScheduleFilters(
  scheduleId: ID,
): [ReadonlySet<FilterId>, (next: ReadonlySet<FilterId>) => void] {
  const [state, setState] = useState(() => ({ scheduleId, filters: storedFilters(scheduleId) }));
  // Another schedule reads its own stored filters; nothing is copied from the previous one.
  const filters = useMemo(
    () => (state.scheduleId === scheduleId ? state.filters : storedFilters(scheduleId)),
    [scheduleId, state],
  );

  const setFilters = useCallback(
    (next: ReadonlySet<FilterId>) => {
      setState({ scheduleId, filters: next });
      writeKey(
        scheduleFiltersKey(scheduleId),
        JSON.stringify(FILTER_IDS.filter((id) => next.has(id))),
      );
    },
    [scheduleId],
  );

  return [filters, setFilters];
}
