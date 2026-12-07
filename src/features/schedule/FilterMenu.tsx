import { ListFilter, X } from 'lucide-react';
import { Fragment, useId } from 'react';
import type { ReactElement } from 'react';
import { POPOVER_SHELL_CLASSES } from '@/components/common/popover-classes';
import { MENU_ITEM_FOCUS_CLASSES } from '@/components/layout/top-bar-parts';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FILTER_GROUPS, FILTER_LABELS, type FilterId } from '@/features/schedule/filters';
import { NO_COMPARISON_HINT } from '@/features/schedule/grid-views';
import { cn } from '@/lib/utils';

export interface FilterMenuProps {
  value: ReadonlySet<FilterId>;
  onChange(next: ReadonlySet<FilterId>): void;
  /** Behind baseline needs a comparison; without one it is disabled with a hint (R23). */
  hasComparison: boolean;
}

const OUTLINE_CLASSES = 'border-input bg-card dark:bg-card';
const ITEM_CLASSES = cn('h-8 py-0', MENU_ITEM_FOCUS_CLASSES);
const GROUP_LABEL_CLASSES = 'px-2 pt-1.5 pb-1 text-2xs font-medium text-muted-foreground';

function triggerLabel(count: number): string {
  if (count === 0) return 'Filter';
  return count === 1 ? '1 filter' : `${count} filters`;
}

/**
 * The toolbar's Filter menu (Release 1 spec §4.7 R23): checkboxes in three groups. The button
 * reads "Filter" with nothing checked, else "{n} filters", followed by "Clear". The menu stays open
 * while items are checked, so several can be picked in a row.
 */
export function FilterMenu({ value, onChange, hasComparison }: FilterMenuProps): ReactElement {
  const baseId = useId();
  const hintId = `${baseId}-hint`;
  const count = value.size;

  const toggle = (id: FilterId, checked: boolean) => {
    const next = new Set(value);
    if (checked) next.add(id);
    else next.delete(id);
    onChange(next);
  };

  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant={count > 0 ? 'secondary' : 'outline'}
            size="xs"
            className={cn(
              'gap-1',
              count === 0 && OUTLINE_CLASSES,
              count > 0 && 'border border-ring/50 text-foreground',
            )}
          >
            <ListFilter className="size-3.5" aria-hidden="true" />
            {triggerLabel(count)}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className={cn(
            POPOVER_SHELL_CLASSES,
            'max-h-(--radix-dropdown-menu-content-available-height) w-56 origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto',
          )}
        >
          {FILTER_GROUPS.map((group, index) => (
            <Fragment key={group.label}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup aria-labelledby={`${baseId}-group-${index}`}>
                <DropdownMenuLabel id={`${baseId}-group-${index}`} className={GROUP_LABEL_CLASSES}>
                  {group.label}
                </DropdownMenuLabel>
                {group.ids.map((id) => {
                  const disabled = id === 'behindBaseline' && !hasComparison;
                  return (
                    <Fragment key={id}>
                      <DropdownMenuCheckboxItem
                        className={ITEM_CLASSES}
                        checked={value.has(id)}
                        disabled={disabled}
                        aria-describedby={disabled ? hintId : undefined}
                        onCheckedChange={(checked) => toggle(id, checked === true)}
                        // Keep the menu open so several filters can be checked in a row.
                        onSelect={(event) => event.preventDefault()}
                      >
                        {FILTER_LABELS[id]}
                      </DropdownMenuCheckboxItem>
                      {disabled && (
                        <p id={hintId} className="pr-2 pb-1.5 pl-8 text-2xs text-muted-foreground">
                          {NO_COMPARISON_HINT}
                        </p>
                      )}
                    </Fragment>
                  );
                })}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {count > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="gap-1"
          onClick={() => onChange(new Set())}
        >
          <X className="size-3" aria-hidden="true" />
          Clear
        </Button>
      )}
    </div>
  );
}
