import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMilestoneChoice } from '@/hooks/useMilestoneChoice';
import { createMemoryStorage, readKey } from '@/lib/storage';

describe('useMilestoneChoice (R9)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('chooses every milestone by default when there are six or fewer, and keeps the choice (R9)', () => {
    const few = [{ key: 'a1000' }, { key: 'a1050' }];
    const { result } = renderHook(() => useMilestoneChoice('p1', few));
    expect(result.current.chosen).toEqual(['a1000', 'a1050']);
    act(() => result.current.setChosen(['a1050', 'gone']));
    expect(readKey('ui.analysisMilestones.p1')).toBe('["a1050","gone"]');
    expect(result.current.chosen).toEqual(['a1050']);
  });

  it('chooses none by default over six, and at most eight', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ key: `m${i}` }));
    const { result } = renderHook(() => useMilestoneChoice('p2', many));
    expect(result.current.chosen).toEqual([]);
    act(() => result.current.setChosen(many.map((m) => m.key)));
    expect(result.current.chosen).toHaveLength(8);
  });

  it('chooses every milestone by default at six, and none at seven (R9)', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ key: `s${i}` }));
    expect(renderHook(() => useMilestoneChoice('p6', six)).result.current.chosen).toEqual(
      six.map((m) => m.key),
    );
    const seven = Array.from({ length: 7 }, (_, i) => ({ key: `s${i}` }));
    expect(renderHook(() => useMilestoneChoice('p7', seven)).result.current.chosen).toEqual([]);
  });

  it('keeps the first eight chosen milestones (R9)', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ key: `m${i}` }));
    const { result } = renderHook(() => useMilestoneChoice('p8', many));
    act(() => result.current.setChosen(many.map((m) => m.key)));
    expect(result.current.chosen).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
  });

  it('shares the choice between the users of one project', () => {
    const few = [{ key: 'a1000' }, { key: 'a1050' }];
    const { result } = renderHook(() => ({
      picker: useMilestoneChoice('p3', few),
      dialog: useMilestoneChoice('p3', few),
      other: useMilestoneChoice('p4', few),
    }));
    act(() => result.current.picker.setChosen(['a1000']));
    expect(result.current.dialog.chosen).toEqual(['a1000']);
    expect(result.current.other.chosen).toEqual(['a1000', 'a1050']);
  });

  it('keeps the choice for the page when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const few = [{ key: 'a1000' }, { key: 'a1050' }];
    const first = renderHook(() => useMilestoneChoice('p5', few));
    act(() => first.result.current.setChosen(['a1050']));
    expect(first.result.current.chosen).toEqual(['a1050']);
    expect(renderHook(() => useMilestoneChoice('p5', few)).result.current.chosen).toEqual([
      'a1050',
    ]);
  });
});
