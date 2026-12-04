import { useCallback, useState } from 'react';
import type { ID } from '@/data/types';
import type { GridViewId } from '@/features/schedule/grid-views';
import { readKey, writeKey } from '@/lib/storage';

function gridViewKey(scheduleId: ID): string {
  return `ui.gridView.${scheduleId}`;
}

// Planning is the default; only a stored 'progress' or 'baseline' switches it.
function storedGridView(scheduleId: ID): GridViewId {
  const raw = readKey(gridViewKey(scheduleId));
  if (raw === 'progress' || raw === 'baseline') return raw;
  return 'planning';
}

/**
 * The schedule grid's view, kept per user and per schedule in `ui.gridView.<scheduleId>` (Release 1
 * spec §4.8 R24). Unknown stored values read as `'planning'`.
 */
export function useGridView(scheduleId: ID): [GridViewId, (view: GridViewId) => void] {
  const [view, setViewState] = useState<GridViewId>(() => storedGridView(scheduleId));
  const setView = useCallback(
    (next: GridViewId) => {
      setViewState(next);
      writeKey(gridViewKey(scheduleId), next);
    },
    [scheduleId],
  );
  return [view, setView];
}
