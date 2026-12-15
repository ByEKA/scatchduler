// @vitest-environment node
import { jsPDF } from 'jspdf';
import { expect, it, vi } from 'vitest';
import { driverRows } from '@/features/analytics/delays';
import { buildAnalysisReportModel } from '@/features/report/analysis-report-model';
import { registerPdfFonts } from '@/features/report/pdf-fonts';
import { renderAnalysisReport } from '@/features/report/render-analysis-report';
import { seedDashboardData, withPeriodLists } from '@/test/analytics';

it('draws one page per chosen page, with the frame and Turkish names (R32)', async () => {
  const data = await seedDashboardData();
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  registerPdfFonts(doc);
  const text = vi.spyOn(doc, 'text');
  const model = buildAnalysisReportModel(
    data,
    [],
    ['overview', 'delays', 'critical-path', 'progress'],
  );
  await renderAnalysisReport(doc, model, {
    paper: 'a4',
    projectCode: '003',
    projectName: 'İzmir Liman Lojistik',
    memberCount: 3,
    fromCode: 'UP-01',
    toCode: 'UP-02',
    statusDate: '2026-11-18T08:00',
    printedAt: '2026-11-25T12:00',
    brandName: 'scatchduler',
  });
  expect(doc.getNumberOfPages()).toBe(4);
  const drawn = text.mock.calls.map(([value]) => String(value));
  expect(drawn).toContain('Analysis of 3 schedules · UP-01 → UP-02');
  expect(drawn).toContain('003 İzmir Liman Lojistik');
  expect(drawn).toContain('Status date 18.11.2026');
  expect(drawn).toContain('Page 4 of 4');
  expect(drawn).toContain("Estimated with this app's calculation.");
});

// Beyond the plan's test: the PDF's own wording for cut and empty lists (R32), as on screen.

/** The strings drawn when `data`'s `pages` are rendered on A4. */
async function drawnText(
  data: Awaited<ReturnType<typeof seedDashboardData>>,
  pages: Parameters<typeof buildAnalysisReportModel>[2],
): Promise<string[]> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  registerPdfFonts(doc);
  const text = vi.spyOn(doc, 'text');
  await renderAnalysisReport(doc, buildAnalysisReportModel(data, [], pages), {
    paper: 'a4',
    projectCode: '003',
    projectName: 'Harbor Logistics Hub',
    memberCount: 3,
    fromCode: 'UP-01',
    toCode: 'UP-02',
    statusDate: '2026-11-18T08:00',
    printedAt: '2026-11-25T12:00',
    brandName: 'scatchduler',
  });
  return text.mock.calls.map(([value]) => String(value));
}

it('says how many rows a cut list shows (R32)', async () => {
  const seed = await seedDashboardData();
  const critical = { criticalOnly: true, tags: new Set<never>() };
  const drivers = driverRows(seed.period.analysis!, critical).total + 30;
  const data = withPeriodLists(seed, {
    extraCriticalDrivers: 30,
    joined: 30,
    left: 27,
    floatErosion: 1,
  });
  const drawn = await drawnText(data, ['delays', 'critical-path']);
  expect(drawn).toContain(`Showing 25 of ${drivers}.`);
  expect(drawn).toContain('Showing 25 of 30.');
  expect(drawn).toContain('Showing 25 of 27.');
  expect(drawn).not.toContain('No activities match.');
});

it('says "No activities match." under an empty Joined, Left or Float erosion (R32)', async () => {
  const data = withPeriodLists(await seedDashboardData(), {
    extraCriticalDrivers: 0,
    joined: 0,
    left: 0,
    floatErosion: 0,
  });
  const drawn = await drawnText(data, ['critical-path']);
  expect(drawn).toEqual(expect.arrayContaining(['Joined', 'Left', 'Float erosion']));
  expect(drawn.filter((value) => value === 'No activities match.')).toHaveLength(3);
  expect(drawn.some((value) => value.startsWith('Showing '))).toBe(false);
});

it('says nothing about the row count under a list that fits (R32)', async () => {
  const drawn = await drawnText(await seedDashboardData(), [
    'overview',
    'delays',
    'critical-path',
    'progress',
  ]);
  expect(drawn).toContain('Progress by update');
  expect(drawn.some((value) => value.startsWith('Showing '))).toBe(false);
});

it('prints the Release 1 footer, never "Includes unsaved changes" (R32)', async () => {
  const drawn = await drawnText(await seedDashboardData(), [
    'overview',
    'delays',
    'critical-path',
    'progress',
  ]);
  expect(drawn.filter((value) => value === 'Printed 25.11.2026 12:00')).toHaveLength(4);
  expect(drawn.filter((value) => value === 'scatchduler')).toHaveLength(4);
  expect(drawn).not.toContain('Includes unsaved changes');
});

it('prints every sheet in landscape on the chosen paper (R32)', async () => {
  const data = withPeriodLists(await seedDashboardData(), {
    extraCriticalDrivers: 0,
    joined: 0,
    left: 0,
    floatErosion: 0,
  });
  const doc = new jsPDF({ unit: 'pt', format: 'a3', orientation: 'landscape' });
  registerPdfFonts(doc);
  const model = buildAnalysisReportModel(
    data,
    [],
    ['overview', 'delays', 'critical-path', 'progress'],
  );
  await renderAnalysisReport(doc, model, {
    paper: 'a3',
    projectCode: '003',
    projectName: 'Harbor Logistics Hub',
    memberCount: 3,
    fromCode: 'UP-01',
    toCode: 'UP-02',
    statusDate: '2026-11-18T08:00',
    printedAt: '2026-11-25T12:00',
    brandName: 'scatchduler',
  });
  const sizes = Array.from({ length: doc.getNumberOfPages() }, (_, index) => {
    doc.setPage(index + 1);
    return [
      Math.round(doc.internal.pageSize.getWidth()),
      Math.round(doc.internal.pageSize.getHeight()),
    ];
  });
  expect(sizes).toHaveLength(4);
  // A3 landscape is 1191 × 842 pt.
  expect(sizes).toEqual(sizes.map(() => [1191, 842]));
});
