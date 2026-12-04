import { GitCompareArrows } from 'lucide-react';
import type { ReactElement } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ID, Schedule } from '@/data/types';

export interface CompareWithSelectProps {
  schedules: readonly Schedule[];
  currentId: ID;
  value: ID | null;
  onChange(id: ID | null): void;
}

/** The select value of the "None" option; schedule ids are never this. */
const NONE_VALUE = 'none';

const BASELINE_TAGS = { baseline: 'Baseline', primary: 'Primary baseline' } as const;

/**
 * "{name} ({code})" with the schedule's tags, each after " · ": "Primary baseline" or "Baseline",
 * "Current", "Update {n}" (R14).
 */
function compareOptionLabel(schedule: Schedule): string {
  const code = schedule.code?.trim() ?? '';
  const parts = [code === '' ? schedule.name : `${schedule.name} (${code})`];
  if (schedule.baseline !== 'none') parts.push(BASELINE_TAGS[schedule.baseline]);
  if (schedule.isCurrent) parts.push('Current');
  if (schedule.updateNumber !== null) parts.push(`Update ${schedule.updateNumber}`);
  return parts.join(' · ');
}

/** The primary baseline is listed first, then the other baselines, then the rest. */
const LIST_RANK = { primary: 0, baseline: 1, none: 2 } as const;

/**
 * The toolbar's "Compare with" select (Release 1 spec §4.5 R14): "None", then every other schedule
 * of the project that isn't archived. The primary baseline comes first and the other baselines next;
 * the rest keep the order given (the project's list: status date, newest first).
 */
export function CompareWithSelect({
  schedules,
  currentId,
  value,
  onChange,
}: CompareWithSelectProps): ReactElement {
  const options = schedules
    .filter((s) => s.id !== currentId && s.archivedAt === null)
    .sort((a, b) => LIST_RANK[a.baseline] - LIST_RANK[b.baseline]);
  const chosen = value === null ? undefined : options.find((s) => s.id === value);
  const selected = chosen === undefined ? NONE_VALUE : chosen.id;

  return (
    <Select value={selected} onValueChange={(next) => onChange(next === NONE_VALUE ? null : next)}>
      <SelectTrigger aria-label="Compare with" title="Compare with" className="h-7 w-44 text-xs">
        <SelectValue>
          <GitCompareArrows className="size-3.5" aria-hidden="true" />
          <span className="truncate">
            {chosen === undefined ? 'None' : compareOptionLabel(chosen)}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE_VALUE}>None</SelectItem>
        {options.map((schedule) => (
          <SelectItem key={schedule.id} value={schedule.id}>
            {compareOptionLabel(schedule)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
