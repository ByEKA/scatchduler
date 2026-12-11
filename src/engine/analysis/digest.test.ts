import { describe, expect, it } from 'vitest';
import { activityDisplayDates } from '@/data/schedule-dates';
import { versionDigest } from '@/engine/analysis/digest';
import {
  calculatedDocument,
  importedActivity,
  importedDocument,
  sourceDates,
} from '@/engine/analysis/testing';
import {
  makeActivity,
  makeDocument,
  makeRelationship,
  makeStandardCalendar,
} from '@/engine/testing';

describe('versionDigest (R5, §5.1)', () => {
  it('keys activities by trimmed lower-cased code, first occurrence', () => {
    const document = importedDocument(
      '2026-01-13T08:00',
      [
        importedActivity(' A1 ', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
          originalDuration: 2400,
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          remainingDuration: 1200,
          percent: { duration: 50, physical: null, type: 'duration' },
        }),
        importedActivity('a1', '2026-01-12T08:00', '2026-01-12T17:00', 0),
        importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 4800, {
          sourceDates: sourceDates('2026-01-12T08:00', '2026-01-16T17:00', 4800, {
            start: '2026-01-19T08:00',
            finish: '2026-01-23T17:00',
          }),
          constraint: { type: 'finish_on_or_before', date: '2026-01-16T17:00' },
        }),
      ],
      {
        relationships: [
          makeRelationship({
            predecessorId: 'act: A1 ',
            successorId: 'act:B',
            type: 'SS',
            lagMinutes: 480,
          }),
        ],
      },
    );
    const digest = versionDigest(document);
    expect(digest.statusDate).toBe('2026-01-13T08:00');
    expect(digest.forecastFinish).toBe('2026-01-16T17:00');
    expect(digest.duplicateCodes).toBe(1);
    expect(digest.activities.map((a) => a.key)).toEqual(['a1', 'b']);
    expect(digest.activities[0]).toMatchObject({
      id: 'act: A1 ',
      code: ' A1 ',
      start: '2026-01-05T08:00',
      finish: '2026-01-09T17:00',
      totalFloat: 0,
      isCritical: true,
      percent: 50,
      status: 'in_progress',
      hoursPerDay: 8,
    });
    expect(digest.activities[1]).toMatchObject({
      lateStart: '2026-01-19T08:00',
      lateFinish: '2026-01-23T17:00',
      isCritical: false,
      isNearCritical: true,
      predecessorKeys: ['a1:SS:480'],
      constraintKey: 'finish_on_or_before@2026-01-16T17:00|',
    });
  });

  it('leaves WBS summaries out but takes the forecast finish over every activity', () => {
    const document = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0),
      importedActivity('S', '2026-01-05T08:00', '2026-01-30T17:00', 0, { type: 'wbs_summary' }),
    ]);
    const digest = versionDigest(document);
    expect(digest.activities.map((a) => a.code)).toEqual(['A']);
    expect(digest.forecastFinish).toBe('2026-01-30T17:00');
  });

  it('resolves calendars as the solve does', () => {
    const document = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { calendarId: 'missing' }),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
        flags: { manual: false, elapsed: true, resourceDependent: false },
      }),
    ]);
    const [a, b] = versionDigest(document).activities;
    expect(a).toMatchObject({
      calendarId: 'cal:standard',
      calendarName: 'Standard',
      hoursPerDay: 8,
    });
    expect(b).toMatchObject({ elapsed: true, hoursPerDay: 24 });
    const bare = versionDigest(makeDocument({ calendars: [] }));
    expect(bare.defaultCalendar).toMatchObject({ id: 'analysis:24h', hoursPerDay: 24 });
  });

  it('reads the calculated values in Calculated mode', () => {
    const document = calculatedDocument(
      makeDocument({
        activities: [
          makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
          makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
        ],
        relationships: [makeRelationship({ predecessorId: 'a', successorId: 'b' })],
      }),
    );
    const digest = versionDigest(document);
    const b = document.activities[1]!;
    expect(digest.activities[1]!.finish).toBe(activityDisplayDates(document, b).finish);
    expect(digest.activities[1]!.isCritical).toBe(document.computed!.activities.b!.isCritical);
    expect(digest.forecastFinish).toBe(activityDisplayDates(document, b).finish);
  });
});

describe('versionDigest details (Task 3 review)', () => {
  it('reads the imported float when a calculated document is shown as imported', () => {
    const calculated = calculatedDocument(
      makeDocument({
        activities: [
          makeActivity({
            id: 'a',
            code: 'A',
            originalDuration: 2400,
            sourceDates: sourceDates('2026-02-02T08:00', '2026-02-06T17:00', 4800),
          }),
        ],
      }),
    );
    const shownAsImported = {
      ...calculated,
      settings: { ...calculated.settings, displayMode: 'as_imported' as const },
    };
    expect(versionDigest(shownAsImported).activities[0]).toMatchObject({
      start: '2026-02-02T08:00',
      finish: '2026-02-06T17:00',
      totalFloat: 4800,
      isCritical: false,
    });
  });

  it('gives no constraint key without constraints and sorts the predecessor keys', () => {
    const document = importedDocument(
      '2026-01-05T08:00',
      [
        importedActivity('Z', '2026-01-05T08:00', '2026-01-06T17:00', 0),
        importedActivity('A', '2026-01-05T08:00', '2026-01-06T17:00', 0),
        importedActivity('B', '2026-01-07T08:00', '2026-01-08T17:00', 0),
      ],
      {
        relationships: [
          makeRelationship({ predecessorId: 'act:Z', successorId: 'act:B', type: 'FS' }),
          makeRelationship({
            predecessorId: 'act:A',
            successorId: 'act:B',
            type: 'SS',
            lagMinutes: 480,
          }),
        ],
      },
    );
    const b = versionDigest(document).activities[2]!;
    expect(b.constraintKey).toBeNull();
    expect(b.predecessorKeys).toEqual(['a:SS:480', 'z:FS:0']);
  });

  it('resolves the default calendar by its id, and the 24-hour calendar without any', () => {
    const withDefault = importedDocument(
      '2026-01-05T08:00',
      [
        importedActivity('A', '2026-01-05T08:00', '2026-01-06T17:00', 0, {
          calendarId: 'missing',
        }),
      ],
      {
        calendars: [
          makeStandardCalendar('cal:first', { name: 'First', hoursPerDay: 10 }),
          makeStandardCalendar('cal:default', { name: 'Default' }),
        ],
        settings: { ...makeDocument().settings, defaultCalendarId: 'cal:default' },
      },
    );
    const digest = versionDigest(withDefault);
    expect(digest.defaultCalendar.id).toBe('cal:default');
    expect(digest.activities[0]).toMatchObject({
      calendarId: 'cal:default',
      calendarName: 'Default',
      hoursPerDay: 8,
    });

    const bare = versionDigest(
      makeDocument({
        calendars: [],
        activities: [
          makeActivity({ id: 'a', code: 'A' }),
          makeActivity({
            id: 'b',
            code: 'B',
            flags: { manual: false, elapsed: true, resourceDependent: false },
          }),
        ],
      }),
    );
    for (const activity of bare.activities) {
      expect(activity).toMatchObject({ calendarId: null, calendarName: null, hoursPerDay: 24 });
    }
  });

  it('reads % complete as the project rollup does', () => {
    const document = importedDocument('2026-01-12T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', null, {
        originalDuration: 2400,
        remainingDuration: 0,
        status: 'completed',
        percent: { duration: 40, physical: null, type: 'duration' },
      }),
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, {
        originalDuration: 2400,
        percent: { duration: 30, physical: null, type: 'duration' },
      }),
      importedActivity('C', '2026-01-12T08:00', '2026-01-16T17:00', 0, {
        originalDuration: 2400,
        status: 'in_progress',
        actualStart: '2026-01-12T08:00',
        percent: { duration: null, physical: 25, type: 'physical' },
      }),
    ]);
    const digest = versionDigest(document);
    expect(digest.activities.map((a) => a.percent)).toEqual([100, 0, 25]);
    expect(digest.percentComplete).toBe(41.7);
  });
});
