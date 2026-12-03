import { describe, expect, it } from 'vitest';
import { deriveDurationPercent, normalizeScheduleDocument } from '@/data/schedule-dates';
import { makeActivity, makeDocument } from '@/engine/testing';

describe('deriveDurationPercent (R4)', () => {
  it('is 0 before the start and 100 once completed', () => {
    expect(
      deriveDurationPercent({
        status: 'not_started',
        originalDuration: 2400,
        remainingDuration: 2400,
      }),
    ).toBe(0);
    expect(
      deriveDurationPercent({
        status: 'completed',
        originalDuration: 2400,
        remainingDuration: 600,
      }),
    ).toBe(100);
  });
  it('is (OD − RD) / OD for an activity in progress, rounded to one decimal', () => {
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 4800,
        remainingDuration: 2400,
      }),
    ).toBe(50);
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 7200,
        remainingDuration: 4800,
      }),
    ).toBe(33.3);
  });
  it('clamps a remaining duration above the original to 0', () => {
    expect(
      deriveDurationPercent({
        status: 'in_progress',
        originalDuration: 480,
        remainingDuration: 960,
      }),
    ).toBe(0);
  });
  it('derives 0 for a zero original duration', () => {
    expect(
      deriveDurationPercent({ status: 'in_progress', originalDuration: 0, remainingDuration: 0 }),
    ).toBe(0);
  });
});

describe('normalizeScheduleDocument (R4, D15)', () => {
  it('fills only a missing duration % and keeps the document when nothing is missing', () => {
    const done = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          percent: { duration: 20, physical: null, type: 'duration' },
        }),
      ],
    });
    expect(normalizeScheduleDocument(done)).toBe(done);
    const old = makeDocument({
      activities: [
        makeActivity({
          id: 'b',
          code: 'B',
          status: 'in_progress',
          originalDuration: 4800,
          remainingDuration: 1200,
        }),
      ],
    });
    expect(normalizeScheduleDocument(old).activities[0]!.percent).toEqual({
      duration: 75,
      physical: null,
      type: 'duration',
    });
    expect(old.activities[0]!.percent.duration).toBeNull();
  });
});
