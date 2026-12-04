// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScheduleActivity, ScheduleDocument } from '@/data/schedule-types';
import { solve } from '@/engine';
import { progressAsPlanned } from '@/engine/progress-update';
import {
  makeActivity,
  makeDocument,
  makeRelationship,
  makeStandardCalendar,
} from '@/engine/testing';
import { toMinutes } from '@/engine/time';

/** A→B→C, 5 working days each, calculated with status date 2026-01-05 08:00. */
function chain(): ScheduleDocument {
  const doc = makeDocument({
    activities: [
      makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
      makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
      makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
      makeActivity({ id: 'm', code: 'M', type: 'finish_milestone' }),
    ],
    relationships: [
      makeRelationship({ predecessorId: 'a', successorId: 'b' }),
      makeRelationship({ predecessorId: 'b', successorId: 'c' }),
      makeRelationship({ predecessorId: 'a', successorId: 'm' }),
    ],
  });
  const solved = solve(doc, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...doc, computed: solved.summary };
}

describe('progressAsPlanned (R11)', () => {
  it('completes what finished, starts what is under way, and leaves the rest', () => {
    const result = progressAsPlanned(chain(), 'all', '2026-01-14T08:00');
    expect(result.counts).toEqual({ completed: 2, inProgress: 1, unchanged: 1 });
    expect(result.changes.a).toEqual({
      status: 'completed',
      actualStart: '2026-01-05T08:00',
      actualFinish: '2026-01-09T17:00',
      remainingDuration: 0,
      percent: { duration: 100, physical: 100, type: 'duration' },
    });
    expect(result.changes.b).toEqual({
      status: 'in_progress',
      actualStart: '2026-01-12T08:00',
      actualFinish: null,
      remainingDuration: 1440,
      percent: { duration: 40, physical: 40, type: 'duration' },
    });
    expect(result.changes.c).toBeUndefined();
  });
  it('completes a milestone whose date is reached', () => {
    const doc = chain();
    const m = doc.computed!.activities.m!;
    expect(progressAsPlanned(doc, ['m'], '2026-01-14T08:00').changes.m).toMatchObject({
      status: 'completed',
      actualStart: m.earlyStart,
      actualFinish: m.earlyFinish,
    });
  });
  it('touches only the chosen activities and never completed ones', () => {
    const doc = chain();
    const done = {
      ...doc,
      activities: doc.activities.map((a) =>
        a.id === 'a'
          ? {
              ...a,
              status: 'completed' as const,
              actualStart: '2026-01-05T08:00',
              actualFinish: '2026-01-08T17:00',
              remainingDuration: 0,
            }
          : a,
      ),
    };
    const result = progressAsPlanned(done, ['a', 'c'], '2026-01-14T08:00');
    expect(result.changes).toEqual({});
    expect(result.counts).toEqual({ completed: 0, inProgress: 0, unchanged: 2 });
  });
  it('never sets an actual date after the new status date', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 40 }), (day) => {
        const status = `2026-01-${String(5 + (day % 25)).padStart(2, '0')}T08:00`;
        const result = progressAsPlanned(chain(), 'all', status);
        for (const change of Object.values(result.changes)) {
          for (const date of [change.actualStart, change.actualFinish]) {
            if (date !== null) expect(toMinutes(date)).toBeLessThanOrEqual(toMinutes(status));
          }
        }
      }),
    );
  });
});

describe('progressAsPlanned edge cases (controller decisions for Task 5)', () => {
  function withB(changes: Partial<ScheduleActivity>): ScheduleDocument {
    const doc = chain();
    return {
      ...doc,
      activities: doc.activities.map((a) => (a.id === 'b' ? { ...a, ...changes } : a)),
    };
  }

  it('leaves an activity alone whose actual start is after its shown finish', () => {
    const doc = withB({ status: 'in_progress', actualStart: '2026-01-26T08:00' });
    const result = progressAsPlanned(doc, ['b'], '2026-02-02T08:00');
    expect(result.changes.b).toBeUndefined();
    expect(result.counts).toEqual({ completed: 0, inProgress: 0, unchanged: 1 });
  });

  it('keeps an entered physical % when nothing has progressed', () => {
    const doc = withB({
      status: 'in_progress',
      actualStart: '2026-01-12T08:00',
      remainingDuration: 1440,
      percent: { duration: 40, physical: 10, type: 'physical' },
    });
    expect(progressAsPlanned(doc, ['b'], '2026-01-14T08:00').changes.b).toBeUndefined();
  });

  it('keeps an existing actual start while the remaining duration shrinks', () => {
    const doc = withB({ status: 'in_progress', actualStart: '2026-01-12T10:00' });
    expect(progressAsPlanned(doc, ['b'], '2026-01-14T08:00').changes.b).toMatchObject({
      actualStart: '2026-01-12T10:00',
      remainingDuration: 1440,
    });
  });

  it('measures the remaining duration on the activity’s own calendar', () => {
    const workday = [
      { start: 480, finish: 720 },
      { start: 780, finish: 1020 },
    ];
    const sevenDay = makeStandardCalendar('cal:7d', {
      name: 'Seven days',
      week: Array.from({ length: 7 }, () => workday.map((p) => ({ ...p }))),
    });
    const base = makeDocument({
      calendars: [makeStandardCalendar('cal:standard'), sevenDay],
      activities: [
        makeActivity({ id: 'x', code: 'X', calendarId: 'cal:7d', originalDuration: 4800 }),
      ],
    });
    const solved = solve(base, { calculatedAt: '2026-01-01T00:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    const doc = { ...base, computed: solved.summary };
    // Saturday 10 January: five working days left on the seven-day calendar, three on Standard.
    expect(progressAsPlanned(doc, ['x'], '2026-01-10T08:00').changes.x).toMatchObject({
      status: 'in_progress',
      remainingDuration: 2400,
    });
  });
});
