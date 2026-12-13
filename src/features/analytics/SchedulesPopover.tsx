import { Layers } from 'lucide-react';
import type { ReactElement } from 'react';
import { POPOVER_SHELL_CLASSES } from '@/components/common/popover-classes';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Schedule } from '@/data/types';
import { HELP_TEXT, leftOutText, memberLabel } from '@/features/analytics/labels';
import type { AnalysisMember, LeftOutMember } from '@/hooks/analysis-members';
import { cn } from '@/lib/utils';

// A read-only chip on the muted fill, as the schedule tags read elsewhere (TagBadges).
const TAG_CLASSES =
  'inline-flex h-5 items-center rounded-sm bg-muted px-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground';

/** A member's tags: "Primary baseline", "Update {n}", "Current" (R24). */
function memberTags(schedule: Schedule): string[] {
  const tags: string[] = [];
  if (schedule.baseline === 'primary') tags.push('Primary baseline');
  if (schedule.updateNumber !== null) tags.push(`Update ${schedule.updateNumber}`);
  if (schedule.isCurrent) tags.push('Current');
  return tags;
}

/**
 * The header's "Schedules" button (Release 2 spec §4.8 R24). Its popover lists every member of the
 * series with its tags, then every schedule left out with its reason (R2), then the help text (R1).
 */
export function SchedulesPopover({
  members,
  leftOut,
}: {
  members: readonly AnalysisMember[];
  leftOut: readonly LeftOutMember[];
}): ReactElement {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-input bg-card dark:bg-card"
        >
          <Layers aria-hidden="true" />
          Schedules
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-label="Schedules"
        // The popover itself scrolls: Radix focuses it on open (nothing inside is focusable), so the
        // arrow keys and Page Down reach every member and the left-out lines.
        className={cn(
          POPOVER_SHELL_CLASSES,
          'flex max-h-[min(30rem,var(--radix-popover-content-available-height))] w-96 flex-col gap-3 overflow-y-auto p-3 text-xs',
        )}
      >
        <ul className="flex flex-col gap-1.5">
          {members.map((member) => (
            <li
              key={member.schedule.id}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
            >
              <span className="min-w-0 font-medium wrap-anywhere">{memberLabel(member)}</span>
              {memberTags(member.schedule).map((tag) => (
                <span key={tag} className={TAG_CLASSES}>
                  {tag}
                </span>
              ))}
            </li>
          ))}
        </ul>
        {leftOut.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {leftOut.map((member) => (
              <li key={member.schedule.id} className="wrap-anywhere">
                {leftOutText(member)}
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground">{HELP_TEXT}</p>
      </PopoverContent>
    </Popover>
  );
}
