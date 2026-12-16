import { describe, expect, it } from 'vitest';
import {
  formatDays,
  formatPercentValue,
  formatPoints,
  leftOutText,
  memberLabel,
  noticeText,
  seriesLine,
  wholeDays,
} from '@/features/analytics/labels';

const member = (name: string, code: string | null, statusDate: string | null) => ({
  schedule: { name, code },
  digest: { statusDate },
});

describe('analysis labels (R2–R4, R24)', () => {
  it('words the notices', () => {
    expect(noticeText({ kind: 'calculated_in_memory', name: 'Update 2' })).toBe(
      'Update 2 was saved before its dates were calculated. The analysis calculates them in memory; open it in Edit mode, calculate and save to keep them.',
    );
    expect(
      noticeText({
        kind: 'status_date_moved',
        name: 'Update 2',
        from: '2026-01-05T08:00',
        to: '2026-01-12T08:00',
      }),
    ).toBe(
      "Update 2's dates were calculated with the status date 05.01.2026. Open it in Edit mode, calculate and save to analyse it at 12.01.2026.",
    );
    expect(noticeText({ kind: 'no_status_date', name: 'Update 2' })).toBe(
      'Update 2 has no status date, so it has no point on the progress curve.',
    );
    expect(noticeText({ kind: 'capped' })).toBe(
      'Only the reference and the latest 59 updates are analysed.',
    );
    expect(noticeText({ kind: 'out_of_order', name: 'Update 3', previousName: 'Update 2' })).toBe(
      'Update numbers and status dates disagree: Update 3 has an earlier status date than Update 2.',
    );
  });

  it('words the status-date notice when one side has no status date (D26)', () => {
    expect(
      noticeText({
        kind: 'status_date_moved',
        name: 'Update 2',
        from: null,
        to: '2026-01-12T08:00',
      }),
    ).toBe(
      "Update 2's dates were calculated without a status date. Open it in Edit mode, calculate and save to analyse it at 12.01.2026.",
    );
    expect(
      noticeText({
        kind: 'status_date_moved',
        name: 'Update 2',
        from: '2026-01-05T08:00',
        to: null,
      }),
    ).toBe(
      "Update 2's dates were calculated with the status date 05.01.2026; its schedule details have no status date.",
    );
  });

  it('says why a schedule is left out', () => {
    const schedule = { name: 'Update 4', code: 'UP-04' };
    expect(leftOutText({ schedule, reason: { kind: 'no_activities' } })).toBe(
      'Update 4 (UP-04) is left out: it has no activities.',
    );
    expect(leftOutText({ schedule, reason: { kind: 'unreadable' } })).toBe(
      "Update 4 (UP-04) is left out: it couldn't be read.",
    );
    expect(
      leftOutText({
        schedule,
        reason: { kind: 'not_calculated', message: 'The schedule has a cycle.' },
      }),
    ).toBe("Update 4 (UP-04) is left out: it couldn't be calculated: The schedule has a cycle.");
  });

  it('describes the series and its members', () => {
    expect(
      seriesLine([
        member('Baseline', 'BL-01', '2026-09-26T08:00'),
        member('Update 1', 'UP-01', '2026-10-26T08:00'),
        member('Update 2', 'UP-02', '2026-11-18T08:00'),
      ]),
    ).toBe('Baseline and 2 updates · latest Update 2, status date 18.11.2026');
    expect(seriesLine([member('Baseline', 'BL-01', null), member('Update 1', 'UP-01', null)])).toBe(
      'Baseline and 1 update · latest Update 1, status date —',
    );
    expect(memberLabel(member('Update 1', null, '2026-10-26T08:00'))).toBe(
      'Update 1 (—) · 26.10.2026',
    );
  });

  it('formats days, points and percentages', () => {
    expect(formatDays(-1440, 8)).toBe('-3 d');
    expect(formatDays(2400, 8)).toBe('+5 d');
    expect(formatDays(null, 8)).toBe('—');
    expect(formatPoints(-25)).toBe('-25.0 pts');
    expect(formatPoints(2)).toBe('+2.0 pts');
    expect(formatPoints(0.04)).toBe('0.0 pts');
    expect(formatPercentValue(15.5)).toBe('15.5 %');
    expect(formatPercentValue(50)).toBe('50 %');
    expect(formatPercentValue(null)).toBe('—');
  });

  it('counts whole days without a sign (R29)', () => {
    expect(wholeDays(-1440, 8)).toBe(3);
    expect(wholeDays(1440, 8)).toBe(3);
    expect(wholeDays(-1200, 8)).toBe(3);
  });
});
