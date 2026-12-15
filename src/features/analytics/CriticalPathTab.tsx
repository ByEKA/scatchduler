import { useCallback, useId, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { PeriodAnalysis } from '@/data/schedule-types';
import { ChartCanvas, type ChartCanvasProps } from '@/features/analytics/ChartCanvas';
import { drawStackedBarChart } from '@/features/analytics/charts/bar-chart';
import {
  CRITICAL_SEGMENT_LABELS,
  criticalByUpdateSpec,
  criticalByUpdateTable,
  criticalColumns,
  criticalRows,
  criticalSummary,
  FLOAT_EROSION_COLUMNS,
  floatErosionRows,
  type CriticalSegment,
} from '@/features/analytics/critical';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import {
  AnalysisTable,
  CARD_CLASSES,
  MISSING,
  SECTION_HEADING_CLASSES,
  ShowInScheduleLink,
  type AnalysisColumn,
  type AnalysisColumnKind,
} from '@/features/analytics/tab-parts';
import { cn } from '@/lib/utils';

const CHART_HEIGHT = 280;
const SEGMENTS: readonly CriticalSegment[] = ['joined', 'left', 'still'];

/** How each column of the tab's tables is set; the labels come from `critical.ts`. */
const COLUMN_KINDS: Record<string, AnalysisColumnKind> = {
  Code: 'code',
  Name: 'name',
  'Float before': 'figure',
  'Float now': 'figure',
  'Finish now': 'figure',
  Change: 'figure',
};

function columnsOf(labels: readonly string[]): AnalysisColumn[] {
  return labels.map((label) => ({ label, kind: COLUMN_KINDS[label] ?? 'text' }));
}

/**
 * The chosen segment carries an outline as well as its fill, so it doesn't differ by colour
 * alone.
 */
const SEGMENT_ITEM_CLASSES =
  'px-2.5 text-xs text-muted-foreground tabular-nums focus-visible:ring-ring data-[state=on]:text-foreground data-[state=on]:outline-solid data-[state=on]:outline-2 data-[state=on]:-outline-offset-2 data-[state=on]:outline-ring';

function isSegment(value: string): value is CriticalSegment {
  return (SEGMENTS as readonly string[]).includes(value);
}

/** "Critical activities by update" (R17, R31 d): critical and near critical per member. */
function CriticalByUpdate({ data }: { data: DashboardData }): ReactElement {
  const { members } = data;
  const spec = useMemo(() => criticalByUpdateSpec(members), [members]);
  const table = useMemo(() => criticalByUpdateTable(members), [members]);
  const render = useCallback<ChartCanvasProps['render']>(
    (draw, box, theme) => drawStackedBarChart(draw, box, spec, theme),
    [spec],
  );
  return (
    <div className={CARD_CLASSES}>
      <ChartCanvas title={spec.title} height={CHART_HEIGHT} render={render} table={table} />
    </div>
  );
}

/**
 * One list of the critical-path change (R16), captioned with its name. Each row links to the
 * schedule (R28): From for a removed activity, To otherwise.
 */
function CriticalList({
  data,
  analysis,
  segment,
}: {
  data: DashboardData;
  analysis: PeriodAnalysis;
  segment: CriticalSegment;
}): ReactElement {
  const changes = analysis.critical[segment];
  const cells = criticalRows(analysis, segment);
  if (changes.length === 0) {
    return <p className="text-sm text-muted-foreground">No activities match.</p>;
  }
  return (
    <AnalysisTable
      caption={CRITICAL_SEGMENT_LABELS[segment]}
      columns={columnsOf(criticalColumns(segment))}
      actions
      rows={changes.map((change, index) => ({
        key: change.key,
        cells: cells[index] ?? [],
        action: (
          <ShowInScheduleLink
            data={data}
            scheduleId={change.side === 'from' ? data.from.schedule.id : data.to.schedule.id}
            activityId={change.id}
            code={change.code}
          />
        ),
      }))}
    />
  );
}

/**
 * "Critical path change" (R15, R16): the summary line, the segmented control ("Joined" chosen by
 * default) and the chosen list. While the period analysis loads, skeletons stand in; when it
 * failed, "—", never the error's message.
 */
function CriticalPathChange({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const [segment, setSegment] = useState<CriticalSegment>('joined');
  const { status, analysis } = data.period;
  const loading = status === 'loading';
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className={cn(CARD_CLASSES, 'flex flex-col gap-3')}
    >
      <h3 id={headingId} className={SECTION_HEADING_CLASSES}>
        Critical path change
      </h3>
      {loading ? (
        <div data-testid="critical-change-skeleton" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-8 w-80" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : analysis === null ? (
        <p className="text-sm text-muted-foreground">{MISSING}</p>
      ) : (
        <>
          <p className="text-sm font-medium tabular-nums">{criticalSummary(analysis)}</p>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            aria-label="Critical path change"
            value={segment}
            // A click on the chosen segment would leave none chosen; the list stays as it is.
            onValueChange={(value) => {
              if (isSegment(value)) setSegment(value);
            }}
            className="bg-card"
          >
            {SEGMENTS.map((id) => (
              <ToggleGroupItem key={id} value={id} className={SEGMENT_ITEM_CLASSES}>
                {`${CRITICAL_SEGMENT_LABELS[id]} (${analysis.critical[id].length})`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <CriticalList data={data} analysis={analysis} segment={segment} />
        </>
      )}
    </section>
  );
}

/**
 * "Float erosion" (R17): the activities whose total float fell the most, most negative first.
 * While the period analysis loads, a skeleton stands in; when it failed, "—".
 */
function FloatErosion({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const { status, analysis } = data.period;
  const loading = status === 'loading';
  let body: ReactElement;
  if (loading) {
    body = <Skeleton data-testid="float-erosion-skeleton" className="h-32 w-full" />;
  } else if (analysis === null) {
    body = <p className="text-sm text-muted-foreground">{MISSING}</p>;
  } else if (analysis.floatErosion.length === 0) {
    body = <p className="text-sm text-muted-foreground">No activities match.</p>;
  } else {
    const cells = floatErosionRows(analysis);
    body = (
      // The section's heading shows the title; the caption names the table.
      <AnalysisTable
        caption="Float erosion"
        columns={columnsOf(FLOAT_EROSION_COLUMNS)}
        rows={analysis.floatErosion.map((erosion, index) => ({
          key: erosion.key,
          cells: cells[index] ?? [],
        }))}
      />
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className={cn(CARD_CLASSES, 'flex flex-col gap-3')}
    >
      <h3 id={headingId} className={SECTION_HEADING_CLASSES}>
        Float erosion
      </h3>
      {body}
    </section>
  );
}

/**
 * The Dashboard's "Critical path" tab (Release 2 spec §4.6 R15–R17; §4.8 R28; §4.10 R31 d): the
 * critical activities by update, the critical-path change of the chosen period and the float
 * erosion. The section is busy while the period analysis loads.
 */
export function CriticalPathTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const busy = data.period.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Critical path
      </h2>
      <CriticalByUpdate data={data} />
      <CriticalPathChange data={data} />
      <FloatErosion data={data} />
    </section>
  );
}
