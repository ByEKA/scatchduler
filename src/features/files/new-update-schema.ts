// The New update dialog's defaults and checks (Release 1 R20), and the route state that asks the
// schedule editor to open the new update ready to progress (R22).
import { z } from 'zod';
import type { ISODate, Schedule } from '@/data/types';
import { isCodeTaken } from '@/features/files/codes';
import { isIsoDate, makeScheduleDetailsSchema } from '@/features/files/details-schema';
import { formatScheduleDate } from '@/features/schedule/format-schedule';

const WHOLE_NUMBER = /^\d+$/;

export interface NewUpdateValues {
  name: string;
  code: string;
  statusDate: string;
  updateNumber: string;
  makeCurrent: boolean;
  progressAsPlanned: boolean;
}

/**
 * The route state the New update dialog navigates with (R22): the schedule page opens the new
 * update in Edit mode once, progressing it as planned when asked.
 */
export interface StartUpdateState {
  startUpdate: { progressAsPlanned: boolean; updateNumber: number };
}

/** The `startUpdate` request in a route's state, or `null` when it holds none. */
export function readStartUpdate(state: unknown): StartUpdateState['startUpdate'] | null {
  if (typeof state !== 'object' || state === null || !('startUpdate' in state)) return null;
  const request: unknown = state.startUpdate;
  if (typeof request !== 'object' || request === null) return null;
  if (!('progressAsPlanned' in request) || !('updateNumber' in request)) return null;
  const { progressAsPlanned, updateNumber } = request;
  if (typeof progressAsPlanned !== 'boolean' || typeof updateNumber !== 'number') return null;
  return { progressAsPlanned, updateNumber };
}

/**
 * R20 defaults: the project's highest update number + 1 (or 1), named "Update {n}", with the code
 * `UP-{nn}` (n zero-padded to two digits), or the first free one counting up from n.
 */
export function suggestNewUpdate(
  schedules: readonly Schedule[],
  source: Schedule,
): { name: string; code: string; updateNumber: number } {
  const project = schedules.filter((schedule) => schedule.projectId === source.projectId);
  const updateNumber =
    project.reduce((highest, schedule) => Math.max(highest, schedule.updateNumber ?? 0), 0) + 1;
  const taken = project.flatMap((schedule) => (schedule.code === null ? [] : [schedule.code]));
  let n = updateNumber;
  while (isCodeTaken(taken, `UP-${String(n).padStart(2, '0')}`)) n += 1;
  return {
    name: `Update ${updateNumber}`,
    code: `UP-${String(n).padStart(2, '0')}`,
    updateNumber,
  };
}

/**
 * Validation for the New update dialog (R20). `taken` holds the codes of the project's schedules,
 * `sourceStatusDate` the status date of the schedule the update starts from. Name and code follow
 * Schedule details (P3 core R7, R8); the update number is required.
 */
export function makeNewUpdateSchema(taken: readonly string[], sourceStatusDate: ISODate | null) {
  const details = makeScheduleDetailsSchema(taken).shape;
  return z.object({
    name: details.name,
    code: details.code,
    statusDate: z.string().superRefine((value, ctx) => {
      if (value === '') {
        ctx.addIssue({ code: 'custom', message: 'Enter the status date.' });
      } else if (!isIsoDate(value)) {
        ctx.addIssue({ code: 'custom', message: 'Enter a valid date' });
      } else if (sourceStatusDate !== null && value <= sourceStatusDate) {
        // 'YYYY-MM-DD' strings sort in calendar order.
        ctx.addIssue({
          code: 'custom',
          message: `Choose a date after ${formatScheduleDate(sourceStatusDate)}.`,
        });
      }
    }),
    updateNumber: z.string().refine(
      (value) => {
        const trimmed = value.trim();
        if (!WHOLE_NUMBER.test(trimmed)) return false;
        const parsed = Number(trimmed);
        return parsed >= 1 && parsed <= 999;
      },
      { error: 'Enter a whole number from 1 to 999' },
    ),
    makeCurrent: z.boolean(),
    progressAsPlanned: z.boolean(),
  }) satisfies z.ZodType<NewUpdateValues, NewUpdateValues>;
}
