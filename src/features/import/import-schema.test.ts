import { describe, expect, it } from 'vitest';
import { statusDateFieldForReport, statusDateForChecks } from '@/features/import/import-schema';

describe('statusDateForChecks', () => {
  it('uses the edited field, or the project date when the edited field is empty', () => {
    const edited = {
      edited: true,
      initialStatusSource: 'file',
      projectStatusDate: '2026-10-15',
    } as const;
    expect(statusDateForChecks({ ...edited, fieldValue: '2026-09-01' })).toBe('2026-09-01');
    expect(statusDateForChecks({ ...edited, fieldValue: '' })).toBe('2026-10-15');
    expect(statusDateForChecks({ ...edited, fieldValue: '', projectStatusDate: null })).toBeNull();
    expect(statusDateForChecks({ ...edited, fieldValue: '2026-02-30' })).toBeNull();
  });

  it('uses the project date for an unedited field only when the file has no status date', () => {
    const unedited = { edited: false, projectStatusDate: '2026-10-15' } as const;
    expect(statusDateForChecks({ ...unedited, fieldValue: '', initialStatusSource: 'none' })).toBe(
      '2026-10-15',
    );
    expect(
      statusDateForChecks({
        ...unedited,
        fieldValue: '',
        initialStatusSource: 'none',
        projectStatusDate: null,
      }),
    ).toBeNull();
    expect(
      statusDateForChecks({ ...unedited, fieldValue: '2026-10-15', initialStatusSource: 'file' }),
    ).toBeNull();
    expect(
      statusDateForChecks({
        ...unedited,
        fieldValue: '2026-03-02',
        initialStatusSource: 'earliest-start',
      }),
    ).toBeNull();
  });
});

describe('statusDateFieldForReport', () => {
  const project = '2026-10-15';

  it('shows a file date or earliest start as the unedited default', () => {
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: '2026-10-15', time: '08:00', source: 'file' },
        initialStatusSource: 'file',
        projectStatusDate: project,
      }),
    ).toEqual({ value: '2026-10-15', edited: false });
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: '2026-03-02', time: null, source: 'earliest-start' },
        initialStatusSource: 'earliest-start',
        projectStatusDate: project,
      }),
    ).toEqual({ value: '2026-03-02', edited: false });
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: null, time: null, source: 'none' },
        initialStatusSource: 'none',
        projectStatusDate: null,
      }),
    ).toEqual({ value: '', edited: false });
  });

  it('shows a user date as edited, except the project date of a file without one', () => {
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: '2026-09-01', time: null, source: 'user' },
        initialStatusSource: 'file',
        projectStatusDate: project,
      }),
    ).toEqual({ value: '2026-09-01', edited: true });
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: '2026-10-15', time: null, source: 'user' },
        initialStatusSource: 'none',
        projectStatusDate: project,
      }),
    ).toEqual({ value: '', edited: false });
    expect(
      statusDateFieldForReport({
        reportStatusDate: { date: '2026-09-01', time: null, source: 'user' },
        initialStatusSource: 'none',
        projectStatusDate: project,
      }),
    ).toEqual({ value: '2026-09-01', edited: true });
  });

  it('gives back the date the report was checked with', () => {
    const cases = [
      { date: '2026-10-15', source: 'file', initial: 'file', checked: null },
      { date: '2026-09-01', source: 'user', initial: 'file', checked: '2026-09-01' },
      { date: '2026-10-15', source: 'user', initial: 'none', checked: '2026-10-15' },
      { date: '2026-09-01', source: 'user', initial: 'none', checked: '2026-09-01' },
      { date: '2026-03-02', source: 'earliest-start', initial: 'earliest-start', checked: null },
    ] as const;
    for (const item of cases) {
      const field = statusDateFieldForReport({
        reportStatusDate: { date: item.date, time: null, source: item.source },
        initialStatusSource: item.initial,
        projectStatusDate: project,
      });
      expect(
        statusDateForChecks({
          edited: field.edited,
          fieldValue: field.value,
          initialStatusSource: item.initial,
          projectStatusDate: project,
        }),
      ).toBe(item.checked);
    }
  });
});
