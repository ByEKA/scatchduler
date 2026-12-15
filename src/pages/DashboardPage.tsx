import { ChartColumn, Info, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { PAGE_HEADING_CLASSES } from '@/components/common/PlaceholderPage';
import { SectionError } from '@/components/common/SectionError';
import { FOCUS_OUTLINE_CLASSES } from '@/components/layout/top-bar-parts';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ID, ProjectSummary } from '@/data/types';
import { CriticalPathTab } from '@/features/analytics/CriticalPathTab';
import { DashboardHeader } from '@/features/analytics/DashboardHeader';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { DelaysTab } from '@/features/analytics/DelaysTab';
import { ExportAnalysisDialog } from '@/features/analytics/ExportAnalysisDialog';
import { leftOutText, noticeText } from '@/features/analytics/labels';
import { OverviewTab } from '@/features/analytics/OverviewTab';
import { ProgressTab } from '@/features/analytics/ProgressTab';
import { SeriesLoading } from '@/features/analytics/SeriesLoading';
import type { AnalysisNotice, LeftOutMember } from '@/hooks/analysis-members';
import { useAnalysisPeriod } from '@/hooks/useAnalysisPeriod';
import { useAnalysisSeries } from '@/hooks/useAnalysisSeries';
import { usePeriodAnalysis, usePeriodSplit, useProgressCurves } from '@/hooks/usePeriodAnalyses';
import { useWorkspaceProjects } from '@/hooks/useProjects';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';
import { isNotFoundError } from '@/lib/format';
import { cn } from '@/lib/utils';
import { NotFoundPage } from '@/pages/NotFoundPage';

/** The Dashboard's tabs (Release 2 spec §4.8 R23); Overview is the default, at `…/dashboard`. */
const TABS = [
  { slug: 'overview', label: 'Overview', Tab: OverviewTab },
  { slug: 'delays', label: 'Delays', Tab: DelaysTab },
  { slug: 'critical-path', label: 'Critical path', Tab: CriticalPathTab },
  { slug: 'progress', label: 'Progress', Tab: ProgressTab },
] as const;

type DashboardTab = (typeof TABS)[number];

/** The tab of the `:tab` segment: Overview without one, `null` for an unknown one. */
function tabOf(segment: string | undefined): DashboardTab | null {
  if (segment === undefined) return TABS[0];
  return TABS.find((tab) => tab.slug === segment) ?? null;
}

const TAB_LINK_CLASSES = cn(
  'inline-flex h-8 items-center border-b-2 px-1 text-sm font-medium',
  'border-transparent text-muted-foreground hover:text-foreground',
  'aria-[current=page]:border-primary aria-[current=page]:text-foreground',
  FOCUS_OUTLINE_CLASSES,
);

/** "Overview", "Delays", "Critical path" and "Progress", each keeping the period (R7, R23). */
function DashboardTabs({
  basePath,
  current,
}: {
  basePath: string;
  current: DashboardTab;
}): ReactElement {
  const { search } = useLocation();
  return (
    <nav aria-label="Dashboard sections" className="border-b border-edge">
      <ul className="flex flex-wrap gap-4">
        {TABS.map((tab) => (
          <li key={tab.slug}>
            <Link
              to={{
                pathname: tab.slug === 'overview' ? basePath : `${basePath}/${tab.slug}`,
                search,
              }}
              aria-current={tab.slug === current.slug ? 'page' : undefined}
              className={cn(TAB_LINK_CLASSES, '-mb-px rounded-t-sm')}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Every schedule left out (R2), then every notice (R2–R4); nothing when there are none. */
function AnalysisNotices({
  leftOut,
  notices,
}: {
  leftOut: readonly LeftOutMember[];
  notices: readonly AnalysisNotice[];
}): ReactElement | null {
  if (leftOut.length === 0 && notices.length === 0) return null;
  return (
    <section
      aria-label="Analysis notices"
      className="rounded-lg bg-card px-4 py-3 text-sm ring-1 ring-edge"
    >
      <ul className="flex flex-col gap-1.5">
        {leftOut.map((member) => (
          <li key={`left-out-${member.schedule.id}`} className="flex items-start gap-2">
            <TriangleAlert
              className="mt-0.5 size-3.5 shrink-0 text-warning-foreground"
              aria-hidden="true"
            />
            <span className="min-w-0 wrap-anywhere">{leftOutText(member)}</span>
          </li>
        ))}
        {notices.map((notice, index) => (
          <li key={`notice-${index}`} className="flex items-start gap-2">
            <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">{noticeText(notice)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Fewer than two usable schedules (R26). */
function NothingToAnalyse({ filesPath }: { filesPath: string }): ReactElement {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="py-16">
      <div className="mx-auto flex max-w-[320px] flex-col items-center gap-2 text-center">
        <div
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-dashed border-input bg-muted"
        >
          <ChartColumn className="size-7 text-muted-foreground" />
        </div>
        <h2 id={headingId} className="text-sm font-semibold">
          Nothing to analyse yet
        </h2>
        <p className="text-sm text-muted-foreground">
          {
            "Analyses compare a project's baseline with its updates. Mark the primary baseline and give each update an update number in Schedule details, or start the next update with New update."
          }
        </p>
        <Button asChild size="sm">
          <Link to={filesPath}>Open files</Link>
        </Button>
      </div>
    </section>
  );
}

/** The schedule list failed (R25): the page's only failure. */
function SeriesError({ onRetry }: { onRetry(): void }): ReactElement {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 p-4 py-16">
      <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
      <p className="text-sm">{"The schedules couldn't be loaded."}</p>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/**
 * The analyses of one project (Release 2 spec §4.8): one engine for every analysis hook, the
 * series, the period from the URL, and the current tab. The split runs only on Overview and Delays,
 * the curves only on Overview and Progress, and both while the export dialog is open, since the
 * analysis PDF prints them (R32). Nothing here writes.
 */
function ProjectDashboard({
  workspaceId,
  project,
  tab,
}: {
  workspaceId: ID;
  project: ProjectSummary;
  tab: DashboardTab;
}): ReactElement {
  const engine = useScheduleEngine();
  const [exportOpen, setExportOpen] = useState(false);
  const series = useAnalysisSeries(project.id, engine);
  const { from, to, setFrom, setTo } = useAnalysisPeriod(series.members);
  const period = usePeriodAnalysis(engine, series, from, to);
  const split = usePeriodSplit(
    engine,
    series,
    from,
    to,
    exportOpen || tab.slug === 'overview' || tab.slug === 'delays',
  );
  const curves = useProgressCurves(
    engine,
    series,
    to,
    exportOpen || tab.slug === 'overview' || tab.slug === 'progress',
  );

  const basePath = `/w/${workspaceId}/p/${project.id}/dashboard`;
  const filesPath = `/w/${workspaceId}/p/${project.id}/files`;

  if (series.status === 'error') return <SeriesError onRetry={series.retry} />;
  // The schedule list is still loading: there are no candidates to count yet.
  if (series.status === 'loading' && series.candidates === 0) {
    return <Skeleton className="h-24 w-full" />;
  }
  if (series.candidates < 2) return <NothingToAnalyse filesPath={filesPath} />;
  if (series.status === 'loading') {
    return <SeriesLoading done={series.progress.done} total={series.progress.total} />;
  }

  const { members, analysisCalendar } = series;
  if (members.length < 2 || from === null || to === null || analysisCalendar === null) {
    return (
      <div className="flex flex-col gap-4">
        <AnalysisNotices leftOut={series.leftOut} notices={[]} />
        <NothingToAnalyse filesPath={filesPath} />
      </div>
    );
  }

  const data: DashboardData = {
    workspaceId,
    project: { id: project.id, code: project.code, name: project.name },
    members,
    movements: series.movements,
    analysisCalendar,
    from,
    to,
    period,
    split,
    curves,
  };
  const { Tab } = tab;
  return (
    <div className="flex flex-col gap-4">
      <DashboardHeader
        members={members}
        leftOut={series.leftOut}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
        onExportPdf={() => setExportOpen(true)}
      />
      <AnalysisNotices leftOut={series.leftOut} notices={series.notices} />
      <DashboardTabs basePath={basePath} current={tab} />
      <Tab data={data} />
      <ExportAnalysisDialog open={exportOpen} onOpenChange={setExportOpen} data={data} />
    </div>
  );
}

/**
 * The project Dashboard (Release 2 spec §4.8 R23–R26) at `/w/:workspaceId/p/:projectId/dashboard`
 * and `…/dashboard/:tab`. The project comes from the URL, as on the other project pages: an
 * unknown project or tab shows the Not found content, and a failed project read shows Retry.
 */
export function DashboardPage(): ReactElement {
  const { workspaceId, projectId, tab: tabSegment } = useParams();
  const { data: projects, error, isPending, refetch } = useWorkspaceProjects(workspaceId);
  const tab = tabOf(tabSegment);

  if (workspaceId === undefined || projectId === undefined || tab === null) {
    return <NotFoundPage />;
  }

  if (projects === undefined) {
    // Sized like the heading row below (20 px line), so the page doesn't shift when it loads.
    if (isPending) {
      return <Skeleton data-testid="project-heading-skeleton" className="h-5 w-64 max-w-full" />;
    }
    if (isNotFoundError(error)) return <NotFoundPage />;
    return <SectionError error={error} onRetry={() => void refetch()} className="py-16" />;
  }

  const project = projects.find((p) => p.id === projectId);
  if (project === undefined) return <NotFoundPage />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 items-baseline gap-2">
        <h1 className={cn('min-w-0 wrap-anywhere', PAGE_HEADING_CLASSES)}>
          {`${project.name} · Dashboard`}
        </h1>
        <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px font-mono text-2xs font-medium text-muted-foreground">
          {project.code}
        </span>
      </div>
      <ProjectDashboard workspaceId={workspaceId} project={project} tab={tab} />
    </div>
  );
}
