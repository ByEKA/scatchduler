import { useId } from 'react';
import type { ReactElement } from 'react';
import type { DashboardData } from '@/features/analytics/dashboard-data';

/**
 * The Dashboard's "Delays" tab (Release 2 spec §4.8 R23): a section labelled by its name, busy
 * while the period analysis and the split load. A later task fills it from `data`.
 */
export function DelaysTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const busy = data.period.status === 'loading' || data.split.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Delays
      </h2>
    </section>
  );
}
