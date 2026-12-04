import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGridView } from '@/hooks/useGridView';
import { createMemoryStorage, type StorageLike } from '@/lib/storage';

describe('useGridView (R24)', () => {
  let storage: StorageLike;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads planning first, keeps the chosen view per schedule, and ignores unknown values', () => {
    const first = renderHook(() => useGridView('s1'));
    expect(first.result.current[0]).toBe('planning');

    act(() => {
      first.result.current[1]('progress');
    });
    expect(first.result.current[0]).toBe('progress');
    expect(storage.getItem('ui.gridView.s1')).toBe('progress');
    first.unmount();

    const second = renderHook(() => useGridView('s1'));
    expect(second.result.current[0]).toBe('progress');
    second.unmount();

    storage.setItem('ui.gridView.s1', 'bogus');
    const third = renderHook(() => useGridView('s1'));
    expect(third.result.current[0]).toBe('planning');
  });
});
