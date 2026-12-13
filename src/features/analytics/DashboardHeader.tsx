import type { ReactElement } from 'react';
import type { ID } from '@/data/types';
import { HELP_TEXT, seriesLine } from '@/features/analytics/labels';
import { PeriodPicker } from '@/features/analytics/PeriodPicker';
import { SchedulesPopover } from '@/features/analytics/SchedulesPopover';
import type { AnalysisMember, LeftOutMember } from '@/hooks/analysis-members';

/**
 * The Dashboard's header (Release 2 spec §4.8 R24): the series line with the help text under it,
 * the "Schedules" popover and the period picker (R7).
 */
export function DashboardHeader({
  members,
  leftOut,
  from,
  to,
  onFromChange,
  onToChange,
}: {
  members: readonly AnalysisMember[];
  leftOut: readonly LeftOutMember[];
  from: AnalysisMember;
  to: AnalysisMember;
  onFromChange(scheduleId: ID): void;
  onToChange(scheduleId: ID): void;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm font-medium wrap-anywhere">{seriesLine(members)}</p>
        <p className="text-xs text-muted-foreground">{HELP_TEXT}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SchedulesPopover members={members} leftOut={leftOut} />
        <PeriodPicker
          members={members}
          from={from}
          to={to}
          onFromChange={onFromChange}
          onToChange={onToChange}
        />
      </div>
    </div>
  );
}
