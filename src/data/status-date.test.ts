import { describe, expect, it } from 'vitest';
import { statusDateChange } from '@/data/status-date';
import { makeDocument } from '@/engine/testing';

describe('statusDateChange (R1)', () => {
  const doc = makeDocument({ settings: { statusDate: '2026-01-05T08:00' } as never });
  it('is null when the row and the document agree on the day', () => {
    expect(statusDateChange(doc, '2026-01-05')).toBeNull();
  });
  it('moves to the row date at the stored time of day', () => {
    expect(
      statusDateChange(
        { ...doc, settings: { ...doc.settings, statusDate: '2026-01-05T07:00' } },
        '2026-02-02',
      ),
    ).toEqual({ from: '2026-01-05T07:00', to: '2026-02-02T07:00' });
  });
  it('uses 08:00 when the document had no status date, and null when the row has none', () => {
    expect(
      statusDateChange({ ...doc, settings: { ...doc.settings, statusDate: null } }, '2026-02-02'),
    ).toEqual({ from: null, to: '2026-02-02T08:00' });
    expect(statusDateChange(doc, null)).toEqual({ from: '2026-01-05T08:00', to: null });
  });
});
