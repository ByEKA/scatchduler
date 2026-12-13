import type { ReactElement } from 'react';
import { Progress } from '@/components/ui/progress';

/**
 * The series while its members load (Release 2 spec R25): "Reading schedules {i} of {n}…", where
 * i is the schedule being read (`min(done + 1, total)`), over a bar of the settled ones.
 */
export function SeriesLoading({ done, total }: { done: number; total: number }): ReactElement {
  const max = Math.max(total, 1);
  const reading = Math.min(done + 1, total);
  return (
    <div className="flex flex-col items-center gap-3 py-16">
      <p className="text-sm text-muted-foreground">{`Reading schedules ${reading} of ${total}…`}</p>
      <Progress
        aria-label="Reading schedules"
        value={Math.min(done, max)}
        max={max}
        className="w-64 max-w-full"
      />
    </div>
  );
}
