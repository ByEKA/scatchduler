// Links from the Dashboard into the schedule editor (Release 2 spec §4.8 R28). Pure; no React.
import type { ID } from '@/data/types';

/**
 * "Show in schedule" (R28): the schedule editor on `scheduleId`, which opens in View mode, with the
 * activity `activityId` selected and scrolled into view. The query values are URL-encoded.
 */
export function scheduleLink(
  workspaceId: ID,
  projectId: ID,
  scheduleId: ID,
  activityId: string,
): string {
  const search = new URLSearchParams({ scheduleId, activity: activityId });
  return `/w/${workspaceId}/p/${projectId}/schedule?${search.toString()}`;
}
