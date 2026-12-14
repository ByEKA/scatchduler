import { Diamond } from 'lucide-react';
import { useId } from 'react';
import type { ReactElement } from 'react';
import { POPOVER_SHELL_CLASSES } from '@/components/common/popover-classes';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** The most milestones the finish trend draws (R9). */
const MAX_CHOSEN = 8;

/**
 * The finish trend's "Milestones ({n})" picker (Release 2 spec §4.3 R9): a popover of checkboxes,
 * one per milestone of the latest member. Once 8 are chosen, the unchecked boxes are disabled. The
 * choice it reports keeps the options' order.
 */
export function MilestonePicker({
  options,
  chosen,
  onChange,
}: {
  options: ReadonlyArray<{ key: string; label: string }>;
  chosen: readonly string[];
  onChange(keys: string[]): void;
}): ReactElement {
  const baseId = useId();
  const chosenKeys = new Set(chosen);
  const full = chosen.length >= MAX_CHOSEN;

  const toggle = (key: string, checked: boolean) => {
    const next = new Set(chosenKeys);
    if (checked) next.add(key);
    else next.delete(key);
    onChange(options.filter((option) => next.has(option.key)).map((option) => option.key));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={options.length === 0}
          className="border-input bg-card dark:bg-card"
        >
          <Diamond className="size-3.5" aria-hidden="true" />
          {`Milestones (${chosen.length})`}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        aria-label="Milestones"
        // The list scrolls inside the popover; each checkbox is focusable, so the keyboard reaches
        // every milestone.
        className={cn(
          POPOVER_SHELL_CLASSES,
          'max-h-[min(24rem,var(--radix-popover-content-available-height))] w-80 overflow-y-auto p-3 text-xs',
        )}
      >
        <ul className="flex flex-col gap-2">
          {options.map((option, index) => {
            const id = `${baseId}-${index}`;
            const checked = chosenKeys.has(option.key);
            return (
              <li key={option.key} className="flex min-w-0 items-center gap-2">
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={!checked && full}
                  onCheckedChange={(value) => toggle(option.key, value === true)}
                />
                <Label
                  htmlFor={id}
                  className="min-w-0 text-xs leading-snug font-normal wrap-anywhere"
                >
                  {option.label}
                </Label>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
