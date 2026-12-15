import { Info } from 'lucide-react';
import { useCallback, useId, useMemo } from 'react';
import type { ReactElement } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProgressCurves } from '@/data/schedule-types';
import { ChartCanvas, type ChartCanvasProps } from '@/features/analytics/ChartCanvas';
import { drawLineChart } from '@/features/analytics/charts/line-chart';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import {
  deviationTiles,
  DUE_COLUMNS,
  DUE_TITLE,
  dueRows,
  memberRows,
  NO_LATE_DATES_NOTE,
  NO_WEIGHT_NOTE,
  noStatusDateNote,
  PROGRESS_BY_UPDATE_CAPTION,
  PROGRESS_BY_UPDATE_COLUMNS,
  progressCurveSpec,
  WEIGHT_NOTE,
} from '@/features/analytics/progress';
import {
  AnalysisTable,
  CARD_CLASSES,
  FigureTiles,
  MISSING,
  SECTION_HEADING_CLASSES,
  ShowInScheduleLink,
  type AnalysisColumn,
  type AnalysisColumnKind,
} from '@/features/analytics/tab-parts';
import { cn } from '@/lib/utils';

const CHART_HEIGHT = 320;

/** How the "Due but not finished" columns are set. */
const DUE_KINDS: Record<(typeof DUE_COLUMNS)[number], AnalysisColumnKind> = {
  Code: 'code',
  Name: 'name',
  'Baseline finish': 'figure',
  'Finish now': 'figure',
  Status: 'text',
};
const DUE_TABLE_COLUMNS: readonly AnalysisColumn[] = DUE_COLUMNS.map((label) => ({
  label,
  kind: DUE_KINDS[label],
}));

/** A note under the chart or the figures, with an icon so it reads as one. */
function Note({ text }: { text: string }): ReactElement {
  return (
    <p className="flex items-start gap-2 text-xs">
      <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{text}</span>
    </p>
  );
}

/**
 * The deviation at To's status date (R22), as tiles: a label and a value each, and BEI's
 * "{finished} finished · {due} due" when something was due. While the curves load, the values
 * pulse; when they failed, every value is "—".
 */
function DeviationFigures({
  curves,
  loading,
  hoursPerDay,
}: {
  curves: ProgressCurves | null;
  loading: boolean;
  hoursPerDay: number;
}): ReactElement {
  return (
    <FigureTiles
      tiles={deviationTiles(curves, hoursPerDay)}
      loading={() => loading}
      skeletonTestId="progress-figure-skeleton"
    />
  );
}

/** The chart once the curves exist; its Table view is "Progress by update" (R22, R30). */
function CurveChart({
  data,
  curves,
}: {
  data: DashboardData;
  curves: ProgressCurves;
}): ReactElement {
  const { members, to } = data;
  const hoursPerDay = data.analysisCalendar.hoursPerDay;
  const spec = useMemo(() => progressCurveSpec(curves, members, to), [curves, members, to]);
  const table = useMemo(
    () => ({
      caption: PROGRESS_BY_UPDATE_CAPTION,
      columns: [...PROGRESS_BY_UPDATE_COLUMNS],
      rows: memberRows(curves, members, hoursPerDay),
    }),
    [curves, members, hoursPerDay],
  );
  const render = useCallback<ChartCanvasProps['render']>(
    (draw, box, theme) => drawLineChart(draw, box, spec, theme),
    [spec],
  );
  return <ChartCanvas title={spec.title} height={CHART_HEIGHT} render={render} table={table} />;
}

/**
 * "Progress curve" (R18–R21, R31 e) with its notes: the weighting always; no weight in the
 * baseline; no late dates in the baseline (R19), with or without weight. While the curves load, a
 * skeleton stands in; when they failed, "—".
 */
function ProgressCurve({ data }: { data: DashboardData }): ReactElement {
  const { status, curves } = data.curves;
  let chart: ReactElement;
  if (status === 'loading') {
    chart = <Skeleton data-testid="progress-curve-skeleton" className="h-80 w-full" />;
  } else if (curves === null) {
    chart = <p className="text-sm text-muted-foreground">{MISSING}</p>;
  } else {
    chart = <CurveChart data={data} curves={curves} />;
  }
  const weightless = curves !== null && curves.totalWeight === 0;
  return (
    <div className={cn(CARD_CLASSES, 'flex flex-col gap-2')}>
      {chart}
      <p className="text-xs text-muted-foreground">{WEIGHT_NOTE}</p>
      {weightless && <Note text={NO_WEIGHT_NOTE} />}
      {curves !== null && !curves.hasLateDates && <Note text={NO_LATE_DATES_NOTE} />}
    </div>
  );
}

/**
 * "Due but not finished" (R22): the activities due by To's status date in the baseline and not
 * completed in To, at most 200, each with "Show in schedule" on To (R28). Without BEI (To has no
 * status date) nothing can be due, so the section reads "—" rather than "No activities match.".
 */
function DueButNotFinished({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const { status, curves } = data.curves;
  const loading = status === 'loading';
  let body: ReactElement;
  if (loading) {
    body = <Skeleton data-testid="due-skeleton" className="h-32 w-full" />;
  } else if (curves === null || curves.bei === null) {
    body = <p className="text-sm text-muted-foreground">{MISSING}</p>;
  } else if (curves.dueNotFinished.length === 0) {
    body = <p className="text-sm text-muted-foreground">No activities match.</p>;
  } else {
    const cells = dueRows(curves);
    body = (
      <>
        {/* The section's heading shows the title; the caption names the table. */}
        <AnalysisTable
          caption={DUE_TITLE}
          columns={DUE_TABLE_COLUMNS}
          actions
          rows={curves.dueNotFinished.map((activity, index) => ({
            key: activity.key,
            cells: cells[index] ?? [],
            action: (
              <ShowInScheduleLink
                data={data}
                scheduleId={data.to.schedule.id}
                activityId={activity.id}
                code={activity.code}
              />
            ),
          }))}
        />
        {curves.dueNotFinishedTotal > curves.dueNotFinished.length && (
          <p className="text-xs text-muted-foreground">
            {`Showing ${curves.dueNotFinished.length} of ${curves.dueNotFinishedTotal}.`}
          </p>
        )}
      </>
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className={cn(CARD_CLASSES, 'flex flex-col gap-3')}
    >
      <h3 id={headingId} className={SECTION_HEADING_CLASSES}>
        {DUE_TITLE}
      </h3>
      {body}
    </section>
  );
}

/**
 * The Dashboard's "Progress" tab (Release 2 spec §4.7 R18–R22; §4.8 R28; §4.10 R31 e): the
 * deviation at To's status date, the progress curve and what is due but not finished. The section
 * is busy while the curves load.
 */
export function ProgressTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const loading = data.curves.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={loading} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Progress
      </h2>
      <DeviationFigures
        curves={data.curves.curves}
        loading={loading}
        hoursPerDay={data.analysisCalendar.hoursPerDay}
      />
      {data.to.digest.statusDate === null && (
        <Note text={noStatusDateNote(data.to.schedule.name)} />
      )}
      <ProgressCurve data={data} />
      <DueButNotFinished data={data} />
    </section>
  );
}
