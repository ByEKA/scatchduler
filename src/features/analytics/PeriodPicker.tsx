import { Select as SelectPrimitive } from 'radix-ui';
import { useId } from 'react';
import type { ReactElement } from 'react';
import {
  POPOVER_SHELL_CLASSES,
  SELECT_ITEM_HIGHLIGHT_CLASSES,
} from '@/components/common/popover-classes';
import { Label } from '@/components/ui/label';
import { Select, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ID } from '@/data/types';
import { memberLabel } from '@/features/analytics/labels';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { cn } from '@/lib/utils';

function MemberSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: AnalysisMember;
  options: readonly AnalysisMember[];
  onChange(scheduleId: ID): void;
}): ReactElement {
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Label htmlFor={id} className="shrink-0 text-xs font-semibold">
        {label}
      </Label>
      <Select value={value.schedule.id} onValueChange={onChange}>
        <SelectTrigger id={id} size="sm" className="max-w-72 min-w-0 bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            side="bottom"
            align="start"
            sideOffset={6}
            className={cn(
              POPOVER_SHELL_CLASSES,
              'max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin) overflow-y-auto',
            )}
          >
            <SelectPrimitive.Viewport>
              {options.map((member) => (
                <SelectItem
                  key={member.schedule.id}
                  value={member.schedule.id}
                  className={cn('h-8 py-0', SELECT_ITEM_HIGHLIGHT_CLASSES)}
                >
                  {memberLabel(member)}
                </SelectItem>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </Select>
    </div>
  );
}

/**
 * The period picker of the Dashboard's header (Release 2 spec §4.3 R7): "From" lists every member
 * but the last, "To" the members after From, each as "{name} ({code}) · {status date}".
 */
export function PeriodPicker({
  members,
  from,
  to,
  onFromChange,
  onToChange,
}: {
  members: readonly AnalysisMember[];
  from: AnalysisMember;
  to: AnalysisMember;
  onFromChange(scheduleId: ID): void;
  onToChange(scheduleId: ID): void;
}): ReactElement {
  const fromIndex = members.indexOf(from);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <MemberSelect
        label="From"
        value={from}
        options={members.slice(0, -1)}
        onChange={onFromChange}
      />
      <MemberSelect
        label="To"
        value={to}
        options={members.slice(fromIndex + 1)}
        onChange={onToChange}
      />
    </div>
  );
}
