import type { ScheduleDocument, WallClock } from '@/data/schedule-types';
import type { ISODate } from '@/data/types';

/** A schedule row's status date that differs from the one its stored document holds (R1). */
export interface StatusDateChange {
  /** The stored document's status date. */
  from: WallClock | null;
  /** The row's date at the stored time of day (08:00 when none was stored); `null` when the row has none. */
  to: WallClock | null;
}

const DEFAULT_STATUS_TIME = '08:00';
const TIME_OF_DAY_RE = /T(\d{2}:\d{2})/;

/**
 * R1 (D6): the schedule row's status date wins over the stored document's. Returns `null` when the
 * row's date equals the date part of `document.settings.statusDate` (both `null` included), else
 * the change the editor applies as its first edit (R2).
 */
export function statusDateChange(
  document: ScheduleDocument,
  rowStatusDate: ISODate | null,
): StatusDateChange | null {
  const stored = document.settings.statusDate;
  const storedDay = stored === null ? null : stored.slice(0, 10);
  if (storedDay === rowStatusDate) return null;
  if (rowStatusDate === null) return { from: stored, to: null };
  const time =
    (stored === null ? undefined : TIME_OF_DAY_RE.exec(stored)?.[1]) ?? DEFAULT_STATUS_TIME;
  return { from: stored, to: `${rowStatusDate}T${time}` };
}
