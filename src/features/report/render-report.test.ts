import { jsPDF } from 'jspdf';
import { describe, expect, it, vi, type MockInstance } from 'vitest';
import type { ScheduleComparison, ScheduleDocument } from '@/data/schedule-types';
import { solve } from '@/engine';
import { compareSchedules } from '@/engine/compare';
import { generateLargeDocument, makeActivity, makeDocument } from '@/engine/testing';
import { registerPdfFonts } from '@/features/report/pdf-fonts';
import {
  closestZoom,
  fitTimescales,
  renderReport,
  type ReportContext,
} from '@/features/report/render-report';
import {
  buildReportModel,
  PAGE_SIZES_PT,
  REPORT_LAYOUT,
  type ReportModel,
  type ReportOptions,
} from '@/features/report/report-model';
import type { GridViewId } from '@/features/schedule/grid-views';
import {
  GANTT_HEADER_HEIGHT,
  GANTT_ROW_HEIGHT,
  type GanttRow,
} from '@/features/schedule/gantt/renderer';
import { LIGHT_GANTT_THEME } from '@/features/schedule/gantt/theme';
import { civilDaysFromYmd, MINUTES_PER_DAY } from '@/lib/civil-date';

function calculated(document: ScheduleDocument): ScheduleDocument {
  const solved = solve(document, { calculatedAt: '2026-01-05T09:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...document, computed: solved.summary };
}

/** One WBS node and 39 chained activities, calculated: 40 table rows. */
function fortyRowDocument(): ScheduleDocument {
  return calculated(generateLargeDocument(39, 38));
}

function modelFor(
  document: ScheduleDocument,
  comparison: ScheduleComparison | null,
  options: Partial<ReportOptions> & { view?: GridViewId } = {},
): ReportModel {
  const { view = 'progress', ...rest } = options;
  const summary = document.computed;
  return buildReportModel(
    {
      document,
      summary,
      rollups: summary?.wbsRollups ?? {},
      comparison,
      shownRows: [],
      view,
    },
    { paper: 'a4', summaryPage: true, tablePages: true, rows: 'all', ...rest },
  );
}

const CONTEXT: ReportContext = {
  paper: 'a4',
  projectCode: '003',
  projectName: 'Harbor Logistics Hub',
  scheduleName: 'Update 3',
  scheduleCode: 'UP-03',
  statusDate: '2026-01-05T08:00',
  comparedWith: { name: 'Baseline', code: 'BL-01' },
  printedAt: '2026-01-05T14:30',
  unsaved: true,
  brandName: 'AppName',
};

const LEGEND_LABELS = [
  'Current',
  'Progress',
  'Critical',
  'Baseline',
  'WBS summary',
  'Milestone',
  'Status date',
];

interface DrawnText {
  value: string;
  x: number;
  y: number;
}

interface DrawnLine {
  color: string;
  x1: number;
  y1: number;
}

/** The 0-based page each recorded call was made on, from the order of the `addPage` calls. */
function pageOfCall(spy: MockInstance, addPage: MockInstance, call: number): number {
  const order = spy.mock.invocationCallOrder[call]!;
  return addPage.mock.invocationCallOrder.filter((pageOrder) => pageOrder < order).length;
}

/** Renders `model` into a fresh A4/A3 document and returns its text and lines, page by page. */
async function render(model: ReportModel, context: ReportContext = CONTEXT) {
  const doc = new jsPDF({ unit: 'pt', format: context.paper, orientation: 'landscape' });
  registerPdfFonts(doc);
  const text = vi.spyOn(doc, 'text');
  const line = vi.spyOn(doc, 'line');
  const setDrawColor = vi.spyOn(doc, 'setDrawColor');
  const addPage = vi.spyOn(doc, 'addPage');
  await renderReport(doc, model, context);

  const pageCount = doc.getNumberOfPages();
  const texts: DrawnText[][] = Array.from({ length: pageCount }, () => []);
  text.mock.calls.forEach((call, index) => {
    texts[pageOfCall(text, addPage, index)]!.push({
      value: String(call[0]),
      x: Number(call[1]),
      y: Number(call[2]),
    });
  });
  const lines: DrawnLine[][] = Array.from({ length: pageCount }, () => []);
  line.mock.calls.forEach((call, index) => {
    // The colour is the one set last before the line.
    const order = line.mock.invocationCallOrder[index]!;
    let color = '';
    setDrawColor.mock.calls.forEach((colorCall, colorIndex) => {
      if (setDrawColor.mock.invocationCallOrder[colorIndex]! < order) color = String(colorCall[0]);
    });
    lines[pageOfCall(line, addPage, index)]!.push({
      color,
      x1: Number(call[0]),
      y1: Number(call[1]),
    });
  });
  const values = texts.map((page) => page.map((drawn) => drawn.value));
  /** The width of `value` in the footer's 7 pt regular font. */
  const footerWidth = (value: string) => {
    doc.setFont('Inter', 'normal');
    doc.setFontSize(7);
    return doc.getTextWidth(value);
  };
  return { doc, texts, values, lines, footerWidth };
}

describe('renderReport (R29–R33)', () => {
  it('renders a 40-row A4 report as a summary page and two table pages', async () => {
    const document = fortyRowDocument();
    const model = modelFor(document, compareSchedules(document, document));
    expect(model.rows).toHaveLength(40);

    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    registerPdfFonts(doc);
    const text = vi.spyOn(doc, 'text');
    const onProgress = vi.fn();
    await renderReport(doc, model, CONTEXT, onProgress);

    expect(doc.getNumberOfPages()).toBe(3);
    expect(onProgress).toHaveBeenLastCalledWith(3, 3);
    const drawn = text.mock.calls.map((call) => call[0]);
    expect(drawn).toContain('Page 2 of 3');
    expect(drawn).toContain('Status date 05.01.2026');
    expect(drawn).toContain('Includes unsaved changes');
  });

  it('prints the header and footer on every page, and the legend on the last page only', async () => {
    const document = fortyRowDocument();
    const { values } = await render(modelFor(document, compareSchedules(document, document)));
    expect(values).toHaveLength(3);
    values.forEach((page, index) => {
      expect(page).toEqual(
        expect.arrayContaining([
          '003 Harbor Logistics Hub',
          'Update 3 (UP-03)',
          'Status date 05.01.2026',
          'Compared with Baseline (BL-01)',
          'Printed 05.01.2026 14:30',
          `Page ${index + 1} of 3`,
          'AppName',
          'Includes unsaved changes',
        ]),
      );
    });
    for (const label of LEGEND_LABELS) {
      expect(values[2]).toContain(label);
      expect(values[0]).not.toContain(label);
      expect(values[1]).not.toContain(label);
    }
  });

  it('splits the rows over the table pages', async () => {
    const document = fortyRowDocument();
    const { values } = await render(modelFor(document, null));
    // Row 0 is the WBS node, rows 1–30 are A00001–A00030, rows 31–39 A00031–A00039.
    expect(values[1]).toContain('A00001');
    expect(values[1]).not.toContain('A00039');
    expect(values[2]).toContain('A00039');
    expect(values[2]).not.toContain('A00001');
  });

  it('reads "No schedule compared" on the summary page without a comparison', async () => {
    const document = fortyRowDocument();
    const { values } = await render(modelFor(document, null), { ...CONTEXT, comparedWith: null });
    expect(values[0]).toContain('No schedule compared');
    expect(values.flat().some((value) => value.startsWith('Compared with'))).toBe(false);
  });

  it('keeps the Turkish letters of a name it cuts short', async () => {
    const name =
      'Çelik konstrüksiyon montajı ve İkinci kat döşeme betonu dökümü, şantiye ölçüm işleri';
    const generated = fortyRowDocument();
    const document: ScheduleDocument = {
      ...generated,
      activities: generated.activities.map((activity, index) =>
        index === 0 ? { ...activity, name } : activity,
      ),
    };
    const { values } = await render(modelFor(document, null));
    const drawn = values[1]!.find((value) => value.startsWith('Çelik'));
    expect(drawn).toBeDefined();
    expect(drawn!.endsWith('…')).toBe(true);
    expect(drawn!.length).toBeGreaterThan(12);
    expect(name.startsWith(drawn!.slice(0, -1))).toBe(true);
  });

  it('names the edge months of a fitted span in the timescale', async () => {
    // 05.01–13.03.2026: 50 working days. March's centre is past the Gantt's right edge.
    const document = calculated(
      makeDocument({
        activities: [makeActivity({ id: 'act:a', code: 'A', originalDuration: 50 * 480 })],
      }),
    );
    expect(document.computed?.activities['act:a']?.earlyFinish).toBe('2026-03-13T17:00');
    const { values } = await render(modelFor(document, null, { summaryPage: false }));
    expect(values[0]).toEqual(expect.arrayContaining(['Jan', 'Feb', 'Mar']));
  });

  it('draws the status-date line inside the Gantt when the status date is after every finish', async () => {
    const document = fortyRowDocument();
    const { lines } = await render(modelFor(document, null, { summaryPage: false }), {
      ...CONTEXT,
      statusDate: '2026-03-02T08:00',
    });
    const bodyTop =
      REPORT_LAYOUT.margin + REPORT_LAYOUT.headerHeight + REPORT_LAYOUT.tableHeaderHeight;
    const statusLines = lines[0]!.filter(
      (drawn) => drawn.color === LIGHT_GANTT_THEME.statusLine && drawn.y1 === bodyTop,
    );
    expect(statusLines).toHaveLength(1);
    expect(statusLines[0]!.x1).toBeGreaterThan(PAGE_SIZES_PT.a4.width / 2);
    expect(statusLines[0]!.x1).toBeLessThan(PAGE_SIZES_PT.a4.width - REPORT_LAYOUT.margin);
  });

  it('cuts a long brand name short on the last page so it keeps clear of the legend', async () => {
    const brandName = 'Digital Construction Laboratory Scheduling and Reporting Suite';
    const document = fortyRowDocument();
    const { texts, footerWidth } = await render(modelFor(document, null), {
      ...CONTEXT,
      brandName,
      unsaved: true,
    });
    expect(texts[0]!.map((drawn) => drawn.value)).toContain(brandName);

    const last = texts[2]!;
    const brand = last.find((drawn) => drawn.value.startsWith('Digital'));
    const legendEnd = last.find((drawn) => drawn.value === 'Status date');
    expect(brand?.value.endsWith('…')).toBe(true);
    expect(brandName.startsWith(brand!.value.slice(0, -1))).toBe(true);
    // The brand is right-aligned at its x; the legend's last label is left-aligned at its x.
    const brandLeft = brand!.x - footerWidth(brand!.value);
    const legendRight = legendEnd!.x + footerWidth('Status date');
    expect(brandLeft - legendRight).toBeGreaterThanOrEqual(16 - 1e-6);
  });
});

describe('report timescale (R31)', () => {
  const GANTT_SCALE = REPORT_LAYOUT.rowHeight / GANTT_ROW_HEIGHT;
  const TIMESCALE_SCALE = REPORT_LAYOUT.tableHeaderHeight / GANTT_HEADER_HEIGHT;
  const EDGE_PX = 8;
  const at = (month: number, day: number) => civilDaysFromYmd(2026, month, day) * MINUTES_PER_DAY;
  const row = (overrides: Partial<GanttRow>): GanttRow => ({
    key: 'act:a',
    kind: 'activity',
    activityType: 'task',
    start: null,
    finish: null,
    progressFinish: null,
    isCritical: false,
    isNearCritical: false,
    label: 'A',
    baselineStart: null,
    baselineFinish: null,
    ...overrides,
  });

  it('picks the zoom whose screen scale is closest, a tie going to the coarser one', () => {
    expect(closestZoom(40)).toBe('day');
    expect(closestZoom(12)).toBe('week');
    expect(closestZoom(7.5)).toBe('month');
    expect(closestZoom(2)).toBe('quarter');
    expect(closestZoom(0.2)).toBe('quarter');
  });

  it('fits the span, baseline dates included, to the Gantt width', () => {
    const ganttWidth = 300;
    const rows = [
      row({ start: at(1, 5), finish: at(2, 20) }),
      row({ key: 'act:b', start: at(1, 12), finish: at(3, 6), baselineFinish: at(3, 13) }),
    ];
    const { body, header } = fitTimescales(rows, ganttWidth, null);
    // In points: the earliest start sits one edge in, the latest (baseline) finish one edge short.
    expect(body.x(at(1, 5)) * GANTT_SCALE).toBeCloseTo(EDGE_PX * GANTT_SCALE, 6);
    expect(body.x(at(3, 13)) * GANTT_SCALE).toBeCloseTo(ganttWidth - EDGE_PX * GANTT_SCALE, 6);
    // The header has the same origin and the same points per day, and its zoom is the closest.
    expect(header.x(at(2, 1)) * TIMESCALE_SCALE).toBeCloseTo(body.x(at(2, 1)) * GANTT_SCALE, 6);
    expect(header.zoom).toBe(closestZoom(header.pxPerDay));
    expect(body.zoom).toBe(header.zoom);
  });

  it('covers the status date too', () => {
    const ganttWidth = 300;
    const rows = [row({ start: at(1, 5), finish: at(1, 30) })];
    const after = fitTimescales(rows, ganttWidth, at(3, 2)).body;
    expect(after.x(at(3, 2)) * GANTT_SCALE).toBeCloseTo(ganttWidth - EDGE_PX * GANTT_SCALE, 6);
    const before = fitTimescales(rows, ganttWidth, at(1, 1)).body;
    expect(before.x(at(1, 1)) * GANTT_SCALE).toBeCloseTo(EDGE_PX * GANTT_SCALE, 6);
  });
});
