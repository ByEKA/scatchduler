import { Check, Info } from 'lucide-react';
import { Fragment, useCallback, useId, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { POPOVER_SHELL_CLASSES } from '@/components/common/popover-classes';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import type { ChangeTag, PeriodAnalysis, RemovedActivity } from '@/data/schedule-types';
import { ChartCanvas, type ChartCanvasProps } from '@/features/analytics/ChartCanvas';
import { drawSplitBar, drawWaterfallChart } from '@/features/analytics/charts/bar-chart';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import {
  countItems,
  driverRows,
  splitBarSpec,
  splitBarTable,
  splitNote,
  splitText,
  splitUnavailableText,
  waterfallSpec,
  waterfallTable,
  type ReadySplit,
} from '@/features/analytics/delays';
import { CHANGE_TAG_LABELS, formatDays } from '@/features/analytics/labels';
import {
  AnalysisTable,
  CARD_CLASSES,
  MISSING,
  SECTION_HEADING_CLASSES,
  ShowInScheduleLink,
  type AnalysisColumn,
} from '@/features/analytics/tab-parts';
import { formatScheduleDate } from '@/features/schedule/format-schedule';
import { cn } from '@/lib/utils';

const WATERFALL_HEIGHT = 280;
const SPLIT_HEIGHT = 120;

/** "Finish movement by update" (R31 b): the waterfall over the series, To's bar outlined. */
function FinishMovement({ data }: { data: DashboardData }): ReactElement {
  const { members, movements } = data;
  const hoursPerDay = data.analysisCalendar.hoursPerDay;
  const toIndex = members.findIndex((member) => member.schedule.id === data.to.schedule.id);
  const spec = useMemo(
    () => waterfallSpec(members, movements, toIndex, hoursPerDay),
    [members, movements, toIndex, hoursPerDay],
  );
  const table = useMemo(
    () => waterfallTable(members, movements, toIndex, hoursPerDay),
    [members, movements, toIndex, hoursPerDay],
  );
  const render = useCallback<ChartCanvasProps['render']>(
    (draw, box, theme) => drawWaterfallChart(draw, box, spec, theme),
    [spec],
  );
  return (
    <div className={CARD_CLASSES}>
      <ChartCanvas title={spec.title} height={WATERFALL_HEIGHT} render={render} table={table} />
    </div>
  );
}

/** The split once the engine made it (R13): the words, the bar, the muted line and any note. */
function SplitReady({
  split,
  fromName,
  hoursPerDay,
}: {
  split: ReadySplit;
  fromName: string;
  hoursPerDay: number;
}): ReactElement {
  const spec = useMemo(() => splitBarSpec(split, hoursPerDay), [split, hoursPerDay]);
  const table = useMemo(() => splitBarTable(split, hoursPerDay), [split, hoursPerDay]);
  const render = useCallback<ChartCanvasProps['render']>(
    (draw, box, theme) => drawSplitBar(draw, box, spec, theme),
    [spec],
  );
  const note = splitNote(split, fromName, hoursPerDay);
  return (
    <>
      <p className="text-sm font-medium tabular-nums">{splitText(split, hoursPerDay)}</p>
      <ChartCanvas title={spec.title} height={SPLIT_HEIGHT} render={render} table={table} />
      <p className="text-xs text-muted-foreground">{"Estimated with this app's calculation."}</p>
      {note !== null && (
        <p className="flex items-start gap-2 text-xs">
          <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{note}</span>
        </p>
      )}
    </>
  );
}

/**
 * "Progress and plan changes" (R13): "Estimating the split…" while it loads, then the split, or
 * why it isn't available. A split whose hook failed shows "—", never the error's message.
 */
function ProgressAndPlanChanges({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const { status, split } = data.split;
  const loading = status === 'loading';
  let body: ReactElement;
  if (loading) {
    body = (
      <>
        <p className="text-sm text-muted-foreground">Estimating the split…</p>
        {/* Sized like the split bar (SPLIT_HEIGHT), so the section doesn't shift when it loads. */}
        <Skeleton data-testid="split-skeleton" className="h-30 w-full" />
      </>
    );
  } else if (split === null) {
    body = <p className="text-sm text-muted-foreground">{MISSING}</p>;
  } else if (!split.ok) {
    body = <p className="text-sm wrap-anywhere">{splitUnavailableText(split.message)}</p>;
  } else {
    body = (
      <SplitReady
        split={split}
        fromName={data.from.schedule.name}
        hoursPerDay={data.analysisCalendar.hoursPerDay}
      />
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className={cn(CARD_CLASSES, 'flex flex-col gap-2')}
    >
      <h3 id={headingId} className={SECTION_HEADING_CLASSES}>
        Progress and plan changes
      </h3>
      {body}
    </section>
  );
}

/** "{r} removed" (R11): opens the list of the removed activities, code and name. */
function RemovedButton({
  text,
  removed,
}: {
  text: string;
  removed: readonly RemovedActivity[];
}): ReactElement {
  const titleId = useId();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="xs" disabled={removed.length === 0}>
          {text}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        aria-labelledby={titleId}
        // The popover itself scrolls: Radix focuses it on open and nothing inside is focusable, so
        // the arrow keys and Page Down reach every removed activity.
        className={cn(
          POPOVER_SHELL_CLASSES,
          'flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-80 flex-col gap-2 overflow-y-auto p-3 text-xs',
        )}
      >
        <p id={titleId} className="font-semibold">
          Removed activities
        </p>
        <ul className="flex flex-col gap-1.5">
          {removed.map((activity) => (
            <li key={activity.key} className="flex min-w-0 gap-2">
              <span className="shrink-0 font-mono">{activity.code}</span>
              <span className="min-w-0 wrap-anywhere">{activity.name}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The change counts (R11), separated by " · ". Each count but removed is a toggle; "{r} removed"
 * opens the removed activities.
 */
function ChangeCounts({
  analysis,
  tags,
  onToggle,
}: {
  analysis: PeriodAnalysis;
  tags: ReadonlySet<ChangeTag>;
  onToggle(tag: ChangeTag): void;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
      {countItems(analysis.counts).map((item, index) => {
        const { id } = item;
        return (
          <Fragment key={id}>
            {index > 0 && (
              <span aria-hidden="true" className="text-xs text-muted-foreground">
                {' · '}
              </span>
            )}
            {id === 'removed' ? (
              <RemovedButton text={item.text} removed={analysis.removed} />
            ) : (
              <Button
                type="button"
                variant={tags.has(id) ? 'secondary' : 'ghost'}
                size="xs"
                aria-pressed={tags.has(id)}
                onClick={() => onToggle(id)}
              >
                {tags.has(id) && <Check className="size-3" aria-hidden="true" />}
                {item.text}
              </Button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

/** The drivers table's columns (R12). */
const DRIVER_COLUMNS: readonly AnalysisColumn[] = [
  { label: 'Code', kind: 'code' },
  { label: 'Name', kind: 'name' },
  { label: 'Finish before', kind: 'figure' },
  { label: 'Finish now', kind: 'figure' },
  { label: 'Slip', kind: 'figure' },
  { label: 'Critical', kind: 'text' },
  { label: 'Changes', kind: 'text' },
];

/** The drivers table (R12): at most 500 rows, each with "Show in schedule" (R28). */
function DriversTable({
  data,
  analysis,
  criticalOnly,
  tags,
}: {
  data: DashboardData;
  analysis: PeriodAnalysis;
  criticalOnly: boolean;
  tags: ReadonlySet<ChangeTag>;
}): ReactElement {
  const { rows, total } = useMemo(
    () => driverRows(analysis, { criticalOnly, tags }),
    [analysis, criticalOnly, tags],
  );
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No activities match.</p>;
  }
  return (
    <>
      {/* The section's heading shows the title; the caption names the table. */}
      <AnalysisTable
        caption="Activities that moved"
        columns={DRIVER_COLUMNS}
        actions
        rows={rows.map((activity) => ({
          key: activity.key,
          cells: [
            activity.code,
            activity.name,
            formatScheduleDate(activity.finishBefore),
            formatScheduleDate(activity.finishNow),
            formatDays(activity.slip, activity.hoursPerDay),
            activity.criticalNow ? 'Yes' : '',
            activity.tags.map((tag) => CHANGE_TAG_LABELS[tag]).join(', '),
          ],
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
      {total > rows.length && (
        <p className="text-xs text-muted-foreground">{`Showing ${rows.length} of ${total}.`}</p>
      )}
    </>
  );
}

/**
 * "Activities that moved" (R11, R12, D19): the change counts, the "Critical activities only"
 * switch (on by default) and the drivers table. Switching a tag on turns the switch off; the user
 * can switch it on again. While the period analysis loads, skeletons stand in; when it failed, "—".
 */
function ActivitiesThatMoved({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const switchId = useId();
  const [tags, setTags] = useState<ReadonlySet<ChangeTag>>(() => new Set());
  const [criticalOnly, setCriticalOnly] = useState(true);
  const { status, analysis } = data.period;
  const loading = status === 'loading';

  const toggleTag = (tag: ChangeTag) => {
    const next = new Set(tags);
    if (next.has(tag)) {
      next.delete(tag);
    } else {
      next.add(tag);
      setCriticalOnly(false);
    }
    setTags(next);
  };

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className={cn(CARD_CLASSES, 'flex flex-col gap-3')}
    >
      <h3 id={headingId} className={SECTION_HEADING_CLASSES}>
        Activities that moved
      </h3>
      {loading ? (
        <div data-testid="drivers-skeleton" className="flex flex-col gap-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : analysis === null ? (
        <p className="text-sm text-muted-foreground">{MISSING}</p>
      ) : (
        <>
          <ChangeCounts analysis={analysis} tags={tags} onToggle={toggleTag} />
          <div className="flex items-center gap-2">
            <Switch id={switchId} checked={criticalOnly} onCheckedChange={setCriticalOnly} />
            <Label htmlFor={switchId} className="text-xs font-normal">
              Critical activities only
            </Label>
          </div>
          <DriversTable data={data} analysis={analysis} criticalOnly={criticalOnly} tags={tags} />
        </>
      )}
    </section>
  );
}

/**
 * The Dashboard's "Delays" tab (Release 2 spec §4.4 R11, R12; §4.5 R13; §4.8 R28; §4.10 R31 b–c):
 * the finish movement by update, the split of the chosen period into progress and plan changes,
 * and the activities that moved. The section is busy while the period analysis or the split loads.
 */
export function DelaysTab({ data }: { data: DashboardData }): ReactElement {
  const headingId = useId();
  const busy = data.period.status === 'loading' || data.split.status === 'loading';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-4">
      <h2 id={headingId} className="sr-only">
        Delays
      </h2>
      <FinishMovement data={data} />
      <ProgressAndPlanChanges data={data} />
      <ActivitiesThatMoved data={data} />
    </section>
  );
}
