import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigationType, type Location } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { VersionDigest } from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { useAnalysisPeriod } from '@/hooks/useAnalysisPeriod';

/** Three members whose schedule ids equal their codes, with minimal digests. */
const members: AnalysisMember[] = [
  ['BL-01', 'Baseline', '2026-10-05T08:00'],
  ['UP-01', 'Update 1', '2026-10-19T08:00'],
  ['UP-02', 'Update 2', '2026-11-02T08:00'],
].map(([code, name, statusDate], index) => ({
  schedule: { id: code, code, name } as Schedule,
  digest: { statusDate } as unknown as VersionDigest,
  isReference: index === 0,
}));

let current: Location | null = null;
let navigation: ReturnType<typeof useNavigationType> | null = null;

/** The router's current location, as the hook under test last rendered it. */
const location = (): Location => current!;
/** How the router reached its current location: `'PUSH'`, `'REPLACE'` or `'POP'`. */
const navigationType = (): string => navigation!;

function renderPeriod(path: string) {
  return renderHook(
    () => {
      current = useLocation();
      navigation = useNavigationType();
      return useAnalysisPeriod(members);
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={[path]} useTransitions={false}>
          {children}
        </MemoryRouter>
      ),
    },
  );
}

describe('useAnalysisPeriod (R7)', () => {
  it('defaults to the last two members and keeps the period in the URL (R7)', () => {
    const { result } = renderPeriod('/');
    expect([result.current.from?.schedule.code, result.current.to?.schedule.code]).toEqual([
      'UP-01',
      'UP-02',
    ]);
    act(() => result.current.setFrom('BL-01'));
    expect(result.current.from?.schedule.code).toBe('BL-01');
    expect(result.current.to?.schedule.code).toBe('UP-02');
    expect(location().search).toBe('?from=BL-01&to=UP-02');
  });

  it('falls back to the default for unknown ids and moves To after From', () => {
    expect(renderPeriod('/?from=nope&to=UP-02').result.current.from?.schedule.code).toBe('UP-01');
    const { result } = renderPeriod('/?from=BL-01&to=UP-01');
    act(() => result.current.setFrom('UP-01'));
    expect(result.current.to?.schedule.code).toBe('UP-02');
  });

  it('falls back to the default for a From with no member after it (R7)', () => {
    const { result } = renderPeriod('/?from=UP-02&to=UP-02');
    expect([result.current.from?.schedule.code, result.current.to?.schedule.code]).toEqual([
      'UP-01',
      'UP-02',
    ]);
  });

  it('chooses To and keeps it after From', () => {
    const { result } = renderPeriod('/?from=BL-01&to=UP-02');
    act(() => result.current.setTo('UP-01'));
    expect([result.current.from?.schedule.code, result.current.to?.schedule.code]).toEqual([
      'BL-01',
      'UP-01',
    ]);
    expect(location().search).toBe('?from=BL-01&to=UP-01');
    act(() => result.current.setTo('BL-01'));
    expect(result.current.to?.schedule.code).toBe('UP-01');
  });

  it('replaces the history entry when the period changes (R7)', () => {
    const { result } = renderPeriod('/');
    act(() => result.current.setFrom('BL-01'));
    expect(navigationType()).toBe('REPLACE');
    act(() => result.current.setTo('UP-01'));
    expect(navigationType()).toBe('REPLACE');
    expect(location().search).toBe('?from=BL-01&to=UP-01');
  });
});
