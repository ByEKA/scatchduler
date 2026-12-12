import { describe, expect, it } from 'vitest';
import { categoryScale, linearScale, timeScale } from '@/features/analytics/charts/scale';
import { wallClockToCivilMinutes } from '@/lib/civil-date';

describe('chart scales', () => {
  it('picks nice linear ticks', () => {
    const scale = linearScale([0, 100], [200, 0], (v) => `${v} %`, 6);
    expect(scale.ticks.map((t) => t.label)).toEqual([
      '0 %',
      '20 %',
      '40 %',
      '60 %',
      '80 %',
      '100 %',
    ]);
    expect(scale.map(50)).toBe(100);
  });

  it('labels days, then months, as the span grows', () => {
    const day = (wc: string) => wallClockToCivilMinutes(wc)!;
    expect(
      timeScale([day('2026-01-05T00:00'), day('2026-01-09T00:00')], [0, 400]).ticks[0]!.label,
    ).toBe('05.01.2026');
    expect(
      timeScale([day('2026-01-01T00:00'), day('2026-12-31T00:00')], [0, 400]).ticks[0]!.label,
    ).toBe('01.2026');
  });

  it('keeps day ticks when the days fit the tick limit exactly', () => {
    const day = (wc: string) => wallClockToCivilMinutes(wc)!;
    const scale = timeScale([day('2026-01-05T00:00'), day('2026-01-09T00:00')], [0, 400], 5);
    expect(scale.ticks.map((t) => t.label)).toEqual([
      '05.01.2026',
      '06.01.2026',
      '07.01.2026',
      '08.01.2026',
      '09.01.2026',
    ]);
  });

  it('spaces categories evenly', () => {
    const scale = categoryScale(4, [0, 400]);
    expect(scale.band).toBe(100);
    expect(scale.map(0)).toBe(50);
  });
});
