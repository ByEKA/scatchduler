import { describe, expect, it } from 'vitest';
import {
  EMPTY_SELECTION,
  pruneSelection,
  reduceSelection,
  selectedActivityIds,
} from '@/features/schedule/selection';

const order = ['wbs:w', 'act:a', 'act:b', 'act:c', 'act:d'];

describe('reduceSelection (R25)', () => {
  it('selects one row, toggles activities and ignores WBS in multi-select', () => {
    let s = reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:a' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:c' });
    expect(selectedActivityIds(s)).toEqual(['a', 'c']);
    s = reduceSelection(s, { type: 'toggle', key: 'wbs:w' });
    expect([...s.keys]).toEqual(['wbs:w']);
  });
  it('selects a range from the anchor, inclusive', () => {
    const s = reduceSelection(reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:b' }), {
      type: 'range',
      key: 'act:d',
      orderedKeys: order,
    });
    expect(selectedActivityIds(s)).toEqual(['b', 'c', 'd']);
    expect(s.anchor).toBe('act:b');
  });
  it('selects all visible activities and clears', () => {
    const all = reduceSelection(EMPTY_SELECTION, { type: 'all', orderedKeys: order });
    expect(selectedActivityIds(all)).toEqual(['a', 'b', 'c', 'd']);
    expect(reduceSelection(all, { type: 'clear' })).toEqual(EMPTY_SELECTION);
  });
  it('moves the anchor when the anchor is toggled off', () => {
    let s = reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:a' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:b' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:a' });
    expect(s.anchor).toBe('act:b');
  });
});

describe('pruneSelection', () => {
  it('drops keys of rows that no longer exist and moves a missing anchor', () => {
    const s = { anchor: 'act:x', keys: new Set(['act:a', 'act:x', 'act:b']) };
    const pruned = pruneSelection(s, (key) => key !== 'act:x');
    expect(selectedActivityIds(pruned)).toEqual(['a', 'b']);
    expect(pruned.anchor).toBe('act:b');
    expect(pruneSelection(s, () => true)).toBe(s);
  });
});
