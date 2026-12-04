import { describe, expect, it } from 'vitest';
import { comparisonFailedNotice } from '@/features/schedule/comparison-notices';

describe('comparisonFailedNotice', () => {
  it('names the schedule that couldn’t be compared', () => {
    expect(comparisonFailedNotice({ name: 'Baseline', code: 'BL-01' })).toBe(
      "Couldn't compare with Baseline (BL-01).",
    );
    expect(comparisonFailedNotice({ name: 'Old plan', code: null })).toBe(
      "Couldn't compare with Old plan.",
    );
  });
});
