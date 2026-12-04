import type { Schedule } from '@/data/types';

/** R14 (controller decision for Task 11): the status-bar notice when a comparison can't be made. */
export function comparisonFailedNotice(schedule: Pick<Schedule, 'name' | 'code'>): string {
  return schedule.code === null
    ? `Couldn't compare with ${schedule.name}.`
    : `Couldn't compare with ${schedule.name} (${schedule.code}).`;
}
