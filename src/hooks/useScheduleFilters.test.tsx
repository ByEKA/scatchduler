import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useScheduleFilters } from '@/hooks/useScheduleFilters';
import { createMemoryStorage, type StorageLike } from '@/lib/storage';

describe('useScheduleFilters (R23)', () => {
  let storage: StorageLike;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the stored filters and drops unknown ids', () => {
    storage.setItem('ui.scheduleFilters.s1', JSON.stringify(['critical', 'bogus']));
    const { result } = renderHook(() => useScheduleFilters('s1'));
    expect(result.current[0]).toEqual(new Set(['critical']));
  });
});
