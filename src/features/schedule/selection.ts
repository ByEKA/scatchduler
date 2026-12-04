/**
 * Row selection in the schedule editor (Release 1 R25, spec §4.9), as a pure reducer.
 *
 * Keys are the grid's row keys, `'act:{id}'` or `'wbs:{id}'`. A WBS row is only ever selected on
 * its own; multi-select (`toggle`, `range`, `all`) holds activity keys only. `keys` keeps the order
 * in which rows were selected, and the anchor is the row the editor treats as the selected one.
 */
export interface RowSelection {
  anchor: string | null;
  keys: ReadonlySet<string>;
}

export const EMPTY_SELECTION: RowSelection = { anchor: null, keys: new Set<string>() };

export type SelectionAction =
  | { type: 'single'; key: string | null }
  | { type: 'toggle'; key: string }
  | { type: 'range'; key: string; orderedKeys: readonly string[] }
  | { type: 'all'; orderedKeys: readonly string[] }
  | { type: 'clear' };

const ACTIVITY_PREFIX = 'act:';

function isActivityKey(key: string): boolean {
  return key.startsWith(ACTIVITY_PREFIX);
}

function single(key: string | null): RowSelection {
  return key === null ? EMPTY_SELECTION : { anchor: key, keys: new Set([key]) };
}

export function reduceSelection(state: RowSelection, action: SelectionAction): RowSelection {
  switch (action.type) {
    case 'single':
      return single(action.key);

    case 'clear':
      return EMPTY_SELECTION;

    case 'toggle': {
      if (!isActivityKey(action.key)) return single(action.key);
      // A selected WBS row leaves the selection once activities are multi-selected.
      const keys = [...state.keys].filter(isActivityKey);
      if (keys.includes(action.key)) {
        const remaining = keys.filter((key) => key !== action.key);
        const anchor =
          state.anchor !== null && state.anchor !== action.key && remaining.includes(state.anchor)
            ? state.anchor
            : (remaining[remaining.length - 1] ?? null);
        return { anchor, keys: new Set(remaining) };
      }
      return { anchor: action.key, keys: new Set([...keys, action.key]) };
    }

    case 'range': {
      const { anchor } = state;
      if (!isActivityKey(action.key) || anchor === null || !isActivityKey(anchor)) {
        return single(action.key);
      }
      const from = action.orderedKeys.indexOf(anchor);
      const to = action.orderedKeys.indexOf(action.key);
      if (from < 0 || to < 0) return single(action.key);
      const [lo, hi] = from <= to ? [from, to] : [to, from];
      const keys = action.orderedKeys.slice(lo, hi + 1).filter(isActivityKey);
      return { anchor, keys: new Set(keys) };
    }

    case 'all': {
      const keys = action.orderedKeys.filter(isActivityKey);
      if (keys.length === 0) return state;
      const anchor = state.anchor !== null && keys.includes(state.anchor) ? state.anchor : keys[0]!;
      return { anchor, keys: new Set(keys) };
    }
  }
}

/** The selected activities' ids (the `act:` keys without the prefix), in selection order. */
export function selectedActivityIds(selection: RowSelection): string[] {
  const ids: string[] = [];
  for (const key of selection.keys) {
    if (isActivityKey(key)) ids.push(key.slice(ACTIVITY_PREFIX.length));
  }
  return ids;
}

/**
 * The selection without keys whose activity or WBS node no longer exists (after Undo or a delete),
 * so counts and Delete act only on rows that are there. The anchor moves to the last remaining key
 * when it is gone. Returns `selection` itself when nothing is gone.
 */
export function pruneSelection(
  selection: RowSelection,
  exists: (key: string) => boolean,
): RowSelection {
  let gone = false;
  const keys = new Set<string>();
  for (const key of selection.keys) {
    if (exists(key)) keys.add(key);
    else gone = true;
  }
  const anchorGone = selection.anchor !== null && !exists(selection.anchor);
  if (!gone && !anchorGone) return selection;
  const anchor = anchorGone ? ([...keys].at(-1) ?? null) : selection.anchor;
  return { anchor, keys };
}
