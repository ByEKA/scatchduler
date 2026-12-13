import { useId } from 'react';
import type { ReactElement } from 'react';
import type { DashboardData } from '@/features/analytics/dashboard-data';

/**
 * The Dashboard's "Progress" tab (Release 2 spec §4.8 R23): a section labelled by its name, busy
 * while the curves load. A later task fills it from `data`.
 */
export function ProgressTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const busy = data.curves.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Progress
      </h2>
    </section>
  );
}
