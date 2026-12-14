// Dashboard fixtures for the analytics component tests (Release 2 plan Task 10): Harbor's series
// as the Dashboard would analyse it, computed in the test thread with the engine's own functions.
import { selectAnalysisSeries } from '@/data/analysis-series';
import { makeSeedScheduleDocument } from '@/data/mock/seed';
import type { ScheduleDocument } from '@/data/schedule-types';
import type { ISODate, ISODateTime } from '@/data/types';
import { solve } from '@/engine';
import { progressCurves } from '@/engine/analysis/curves';
import { versionDigest } from '@/engine/analysis/digest';
import { analyzePeriod, finishMovements } from '@/engine/analysis/period';
import { splitPeriod } from '@/engine/analysis/split';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { createTestDataLayer } from '@/test/fakes';

/** Harbor's series: its three documents as the seed stores them (Release 2 spec §5.2). */
const HARBOR_SERIES: ReadonlyArray<{
  code: string;
  statusDate: ISODate;
  variant: 'baseline' | 'update1' | 'update';
}> = [
  { code: 'BL-01', statusDate: '2026-09-26', variant: 'baseline' },
  { code: 'UP-01', statusDate: '2026-10-26', variant: 'update1' },
  { code: 'UP-02', statusDate: '2026-11-18', variant: 'update' },
];

const SEED_NOW = new Date('2026-11-25T12:00:00');
const CALCULATED_AT: ISODateTime = '2026-11-25T12:00:00.000Z';

/** A seed document calculated in memory, as the Dashboard calculates one never calculated (R2). */
function calculated(document: ScheduleDocument): ScheduleDocument {
  const result = solve(document, { calculatedAt: CALCULATED_AT });
  if (!result.ok) throw new Error(result.error.message);
  return { ...document, computed: result.summary };
}

/**
 * The Dashboard's data for "003 Harbor Logistics Hub" with the period UP-01 → UP-02 (Release 2
 * plan Task 10). The schedule rows come from the mock seed at 2026-11-25 12:00; the documents are
 * `makeSeedScheduleDocument`'s, solved and digested. The finish movements, the period analysis,
 * the split and the progress curves are computed with the engine's functions, and every analysis
 * is ready.
 */
export async function seedDashboardData(): Promise<DashboardData> {
  const dataLayer = createTestDataLayer({ now: SEED_NOW });
  const project = dataLayer.store.read().projects.find((candidate) => candidate.code === '003');
  if (project === undefined) throw new Error('The seed has no project 003.');
  const { candidates } = selectAnalysisSeries(await dataLayer.repository.listSchedules(project.id));

  const documents = HARBOR_SERIES.map((entry) =>
    calculated(makeSeedScheduleDocument(entry.statusDate, { variant: entry.variant })),
  );
  const members: AnalysisMember[] = HARBOR_SERIES.map((entry, index) => {
    const schedule = candidates.find((candidate) => candidate.code === entry.code);
    if (schedule === undefined) throw new Error(`Harbor's series has no ${entry.code}.`);
    return { schedule, digest: versionDigest(documents[index]!), isReference: index === 0 };
  });

  const [, from, to] = members as [AnalysisMember, AnalysisMember, AnalysisMember];
  const [referenceDocument, fromDocument, toDocument] = documents as [
    ScheduleDocument,
    ScheduleDocument,
    ScheduleDocument,
  ];
  const analysisCalendar = to.digest.defaultCalendar;
  const points = members.flatMap((member) =>
    member.digest.statusDate === null || member.digest.percentComplete === null
      ? []
      : [
          {
            scheduleId: member.schedule.id,
            statusDate: member.digest.statusDate,
            percentComplete: member.digest.percentComplete,
          },
        ],
  );

  return {
    workspaceId: project.workspaceId,
    project: { id: project.id, code: project.code, name: project.name },
    members,
    movements: finishMovements(
      members.map((member) => member.digest.forecastFinish),
      analysisCalendar,
    ),
    analysisCalendar,
    from,
    to,
    period: { status: 'ready', analysis: analyzePeriod(from.digest, to.digest, analysisCalendar) },
    split: {
      status: 'ready',
      split: splitPeriod(fromDocument, toDocument, analysisCalendar, CALCULATED_AT),
    },
    curves: {
      status: 'ready',
      curves: progressCurves({
        reference: referenceDocument,
        to: toDocument,
        points,
        analysisCalendar,
      }),
    },
  };
}
