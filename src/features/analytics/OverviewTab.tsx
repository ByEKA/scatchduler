import { useCallback, useId, useMemo } from 'react';
import type { ReactElement } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ChartCanvas, type ChartCanvasProps } from '@/features/analytics/ChartCanvas';
import { drawLineChart } from '@/features/analytics/charts/line-chart';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { buildInsights } from '@/features/analytics/insights';
import { MilestonePicker } from '@/features/analytics/MilestonePicker';
import {
  finishTrendSpec,
  finishTrendTable,
  milestoneOptions,
  overviewTileInput,
  overviewTiles,
} from '@/features/analytics/overview';
import { useMilestoneChoice } from '@/hooks/useMilestoneChoice';

const CHART_HEIGHT = 280;

/** The tiles whose figures come from the period analysis, and those from the curves (R27). */
const PERIOD_TILES = new Set(['Period', 'Critical activities']);
const CURVE_TILES = new Set(['Progress', 'Schedule position', 'BEI']);

/** The six key figures (R27): a label, a value and a sub-line each; a loading figure pulses. */
function OverviewTiles({ data }: { data: DashboardData }): ReactElement {
  const tiles = overviewTiles(overviewTileInput(data));
  const loading = (label: string) =>
    (PERIOD_TILES.has(label) && data.period.status === 'loading') ||
    (CURVE_TILES.has(label) && data.curves.status === 'loading');
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="flex min-w-0 flex-col gap-1 rounded-lg bg-card px-4 py-3 ring-1 ring-edge"
        >
          <dt className="text-xs text-muted-foreground">{tile.label}</dt>
          {loading(tile.label) ? (
            <dd>
              <Skeleton data-testid="overview-tile-skeleton" className="h-6 w-20" />
            </dd>
          ) : (
            <>
              <dd className="text-lg font-semibold tabular-nums">{tile.value}</dd>
              {tile.sub !== '' && (
                <dd className="text-xs wrap-anywhere text-muted-foreground tabular-nums">
                  {tile.sub}
                </dd>
              )}
            </>
          )}
        </div>
      ))}
    </dl>
  );
}

/**
 * "What changed" (R29): the sentences in order. While an analysis they read is loading, the list
 * waits, so a sentence never appears between two others.
 */
function WhatChanged({ data, busy }: { data: DashboardData; busy: boolean }): ReactElement {
  const headingId = useId();
  const sentences = busy ? [] : buildInsights(overviewTileInput(data));
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={busy}
      className="flex flex-col gap-2 rounded-lg bg-card px-4 py-3 ring-1 ring-edge"
    >
      <h3 id={headingId} className="text-sm font-semibold">
        What changed
      </h3>
      {busy ? (
        <div data-testid="what-changed-skeleton" className="flex flex-col gap-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : (
        sentences.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {sentences.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}

/**
 * The "Finish date trend" (R9, R31 a) with the "Milestones ({n})" picker. The choice is kept per
 * user and per project (`useMilestoneChoice`).
 */
function FinishTrend({ data }: { data: DashboardData }): ReactElement {
  const latest = data.members.at(-1) ?? data.to;
  const options = useMemo(() => milestoneOptions(latest), [latest]);
  const { chosen, setChosen } = useMilestoneChoice(data.project.id, options);
  const spec = useMemo(() => finishTrendSpec(data.members, chosen), [data.members, chosen]);
  const table = useMemo(() => finishTrendTable(data.members, chosen), [data.members, chosen]);
  const render = useCallback<ChartCanvasProps['render']>(
    (draw, box, theme) => drawLineChart(draw, box, spec, theme),
    [spec],
  );
  return (
    <div className="rounded-lg bg-card p-4 ring-1 ring-edge">
      {/* The picker sits in the chart's control row, under its heading, opposite the Table toggle. */}
      <ChartCanvas
        title={spec.title}
        height={CHART_HEIGHT}
        render={render}
        table={table}
        controls={<MilestonePicker options={options} chosen={chosen} onChange={setChosen} />}
      />
    </div>
  );
}

/**
 * The Dashboard's "Overview" tab (Release 2 spec §4.8 R27): the six tiles, "What changed" (R29)
 * and the "Finish date trend" (R9). The section is busy while the period analysis, the split or the
 * curves load.
 */
export function OverviewTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const busy =
    data.period.status === 'loading' ||
    data.split.status === 'loading' ||
    data.curves.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Overview
      </h2>
      <OverviewTiles data={data} />
      <WhatChanged data={data} busy={busy} />
      <FinishTrend data={data} />
    </section>
  );
}
