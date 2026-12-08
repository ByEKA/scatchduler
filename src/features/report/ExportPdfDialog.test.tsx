import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { brand } from '@/config/brand';
import type {
  ComputedScheduleSummary,
  ScheduleComparison,
  ScheduleDocument,
} from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import { solve } from '@/engine';
import { makeActivity, makeDocument } from '@/engine/testing';
import { exportSchedulePdf, reportFileName } from '@/features/report/export-pdf';
import { ExportPdfDialog, type ExportPdfDialogProps } from '@/features/report/ExportPdfDialog';
import { buildVisibleRows } from '@/features/schedule/rows';
import type { ScheduleEditorController } from '@/features/schedule/useScheduleEditor';

vi.mock('@/features/report/export-pdf', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  exportSchedulePdf: vi.fn(async () => new Blob(['%PDF-1.3'], { type: 'application/pdf' })),
}));

/** Two chained activities, calculated with the document's status date. */
function calculatedDocument(): ScheduleDocument {
  const document = makeDocument({
    activities: [
      makeActivity({ id: 'a', code: 'A1000', name: 'Excavation', order: 0 }),
      makeActivity({ id: 'b', code: 'A1010', name: 'Foundations', order: 1 }),
    ],
  });
  const solved = solve(document, { calculatedAt: '2026-01-05T09:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...document, computed: solved.summary };
}

const DOCUMENT = calculatedDocument();
const SUMMARY: ComputedScheduleSummary = DOCUMENT.computed!;

const MOVED_STATUS_DATE = '2026-01-12T08:00';
/** DOCUMENT with a later status date; its solve is still the one with the old date (R27). */
const MOVED_DOCUMENT: ScheduleDocument = {
  ...DOCUMENT,
  settings: { ...DOCUMENT.settings, statusDate: MOVED_STATUS_DATE },
};
const MOVED_SUMMARY: ComputedScheduleSummary = (() => {
  const solved = solve(MOVED_DOCUMENT, { calculatedAt: '2026-01-12T09:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return solved.summary;
})();
/** MOVED_DOCUMENT as the editor keeps it once it has calculated it. */
const RECALCULATED: ScheduleDocument = {
  ...MOVED_DOCUMENT,
  computed: MOVED_SUMMARY,
  settings: { ...MOVED_DOCUMENT.settings, displayMode: 'calculated' },
};

/** A comparison in which A1000 finishes `finishVariance` working minutes from its baseline. */
function comparisonWith(finishVariance: number): ScheduleComparison {
  const match = {
    baselineStart: '2026-01-05T08:00',
    baselineFinish: '2026-01-05T17:00',
    startVariance: 0,
  };
  return {
    activities: { a: { ...match, finishVariance }, b: { ...match, finishVariance: 0 } },
    added: 0,
    removed: 0,
    duplicateCodes: 0,
    baselineFinish: '2026-01-05T17:00',
    forecastFinish: '2026-01-05T17:00',
    finishVariance,
  };
}
/** The comparison from before the latest calculation, and the one made for the printed dates. */
const OLD_COMPARISON = comparisonWith(0);
const FRESH_COMPARISON = comparisonWith(-480);
const BASELINE = { name: 'Baseline', code: 'BL-01' };

const SCHEDULE: Schedule = {
  id: 'sched-3',
  projectId: 'proj-3',
  folderId: null,
  copiedFromId: 'sched-2',
  name: 'Update 3',
  code: 'UP-03',
  isCurrent: true,
  baseline: 'none',
  updateNumber: 3,
  statusDate: '2026-01-05',
  notes: null,
  activityCount: 2,
  source: 'import',
  sourceFormat: 'xer',
  sourceFileName: 'plan.xer',
  hasImportReport: true,
  hasImportMapping: true,
  hasScheduleData: true,
  dataRevision: 1,
  calculationMode: 'as_imported',
  lock: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-05T00:00:00Z',
};

/** A ScheduleEditorController over the small calculated document, with `overrides` applied. */
function fakeEditor(overrides: Partial<ScheduleEditorController> = {}): ScheduleEditorController {
  return {
    document: DOCUMENT,
    summary: SUMMARY,
    rollups: SUMMARY.wbsRollups,
    mode: 'view',
    dirty: false,
    stale: false,
    revisionConflict: false,
    isCalculating: false,
    isSaving: false,
    cycleError: null,
    selection: { anchor: null, keys: new Set() },
    selectedKey: null,
    selectedActivityId: null,
    collapsedWbsIds: new Set(),
    showCritical: true,
    showLinks: true,
    drivingPath: null,
    canUndo: false,
    canRedo: false,
    lastAnnouncement: '',
    movedStatusDate: null,
    dataRevision: 1,
    lock: {
      lock: null,
      isMine: false,
      lost: false,
      acquire: vi.fn(async () => undefined),
      release: vi.fn(async () => undefined),
      forceRelease: vi.fn(async () => undefined),
    },
    dispatch: vi.fn(() => ({ ok: false as const, error: 'Not in this test.' })),
    undo: vi.fn(),
    redo: vi.fn(),
    calculate: vi.fn(async () => ({ ok: true as const, summary: SUMMARY })),
    enterEdit: vi.fn(async () => true),
    applyPendingStatusDate: vi.fn(() => false),
    exitEdit: vi.fn(async () => undefined),
    save: vi.fn(async () => true),
    discard: vi.fn(async () => undefined),
    downloadChanges: vi.fn(),
    selectKey: vi.fn(),
    selectRow: vi.fn(),
    selectAll: vi.fn(),
    clearSelection: vi.fn(),
    jumpToActivity: vi.fn(),
    toggleWbs: vi.fn(),
    setShowCritical: vi.fn(),
    setShowLinks: vi.fn(),
    toggleDrivingPath: vi.fn(async () => undefined),
    ...overrides,
  };
}

function props(editor: ScheduleEditorController): ExportPdfDialogProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    editor,
    schedule: SCHEDULE,
    project: { code: '003', name: 'Harbor Logistics Hub' },
    comparison: null,
    comparedWith: null,
    shownRows: [],
    buildShownRows: vi.fn(() => []),
    view: 'progress',
  };
}

/** The export's one call to exportSchedulePdf, once the dialog has closed. */
async function exported(onOpenChange: ReturnType<typeof vi.fn>) {
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(exportSchedulePdf).toHaveBeenCalledOnce();
  return vi.mocked(exportSchedulePdf).mock.calls[0]![0];
}

function spyOnDownload() {
  return {
    createObjectURL: vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:report'),
    revokeObjectURL: vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined),
    // jsdom can't follow the download link.
    linkClick: vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined),
  };
}

let download: ReturnType<typeof spyOnDownload>;

beforeEach(() => {
  // Back to the factory's implementation, so a test's unused once-implementation never leaks.
  vi.mocked(exportSchedulePdf).mockReset();
  download = spyOnDownload();
});

afterEach(() => {
  vi.useRealTimers();
});

it('calculates before exporting when the dates are stale', async () => {
  const editor = fakeEditor({
    stale: true,
    calculate: vi.fn().mockResolvedValue({ ok: true, summary: SUMMARY }),
  });
  render(<ExportPdfDialog {...props(editor)} />);
  expect(
    screen.getByText(
      "The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made.",
    ),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Calculate and export' }));
  expect(editor.calculate).toHaveBeenCalledOnce();
  expect(exportSchedulePdf).toHaveBeenCalledOnce();
});
it('stops when the calculation fails', async () => {
  const editor = fakeEditor({
    stale: true,
    calculate: vi.fn().mockResolvedValue({
      ok: false,
      error: {
        code: 'SCHEDULE_CYCLE',
        cycleIds: [],
        cycleCodes: [],
        message: 'The schedule has a loop.',
      },
    }),
  });
  render(
    <>
      <Toaster />
      <ExportPdfDialog {...props(editor)} />
    </>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Calculate and export' }));
  expect(await screen.findByText('The schedule has a loop.')).toBeInTheDocument();
  expect(exportSchedulePdf).not.toHaveBeenCalled();
});
it('needs one content part and names the file after the project, schedule and status date', async () => {
  render(<ExportPdfDialog {...props(fakeEditor({ stale: false }))} />);
  await userEvent.click(screen.getByRole('checkbox', { name: 'Summary page' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Activity table and Gantt chart' }));
  await userEvent.click(screen.getByRole('button', { name: 'Export' }));
  expect(screen.getByText('Choose at least one part.')).toBeInTheDocument();
  expect(reportFileName('003', 'UP-03', '2026-11-25T08:00')).toBe('003_UP-03_2026-11-25.pdf');
  expect(reportFileName('003', 'UP-03', null)).toBe('003_UP-03_nodate.pdf');
});

it('calculates first when the dates were calculated with another status date (R27)', async () => {
  const names: string[] = [];
  download.linkClick.mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  const calculate = vi.fn(async () => ({ ok: true as const, summary: MOVED_SUMMARY }));
  const onOpenChange = vi.fn();
  // Not marked stale, but the solve on screen used the old status date. Edit mode, nothing edited.
  const editor = fakeEditor({ document: MOVED_DOCUMENT, mode: 'edit', dirty: false, calculate });
  render(<ExportPdfDialog {...props(editor)} onOpenChange={onOpenChange} />);

  expect(
    screen.getByText(
      "The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made.",
    ),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Calculate and export' }));

  const input = await exported(onOpenChange);
  expect(calculate).toHaveBeenCalledOnce();
  // The dates are the calculation's, not the solve's on screen.
  expect(input.model.rows).toEqual(
    buildVisibleRows(RECALCULATED, MOVED_SUMMARY, MOVED_SUMMARY.wbsRollups, new Set(), null, null),
  );
  expect(input.model.rows.map((row) => row.start)).toEqual([MOVED_STATUS_DATE, MOVED_STATUS_DATE]);
  expect(input.model.summary.projectStart).toBe(MOVED_STATUS_DATE);
  expect(input.context.statusDate).toBe(MOVED_STATUS_DATE);
  // In Edit mode the calculation is an unsaved change.
  expect(input.context.unsaved).toBe(true);
  expect(names).toEqual(['003_UP-03_2026-01-12.pdf']);
});

it('compares the calculated dates again and builds the rows shown now for them (R27, R28)', async () => {
  const compareDocument = vi.fn(async () => FRESH_COMPARISON);
  const shownRows = buildVisibleRows(
    RECALCULATED,
    MOVED_SUMMARY,
    MOVED_SUMMARY.wbsRollups,
    new Set(),
    null,
    FRESH_COMPARISON,
  ).slice(0, 1);
  const buildShownRows = vi.fn(() => shownRows);
  const onOpenChange = vi.fn();
  const editor = fakeEditor({
    document: MOVED_DOCUMENT,
    stale: true,
    calculate: vi.fn(async () => ({ ok: true as const, summary: MOVED_SUMMARY })),
  });
  render(
    <ExportPdfDialog
      {...props(editor)}
      onOpenChange={onOpenChange}
      comparison={OLD_COMPARISON}
      comparedWith={BASELINE}
      compareDocument={compareDocument}
      buildShownRows={buildShownRows}
    />,
  );

  await userEvent.click(screen.getByRole('radio', { name: 'Rows shown now' }));
  await userEvent.click(screen.getByRole('button', { name: 'Calculate and export' }));

  const input = await exported(onOpenChange);
  expect(compareDocument).toHaveBeenCalledExactlyOnceWith(RECALCULATED);
  expect(buildShownRows).toHaveBeenCalledExactlyOnceWith({
    document: RECALCULATED,
    summary: MOVED_SUMMARY,
    rollups: MOVED_SUMMARY.wbsRollups,
    comparison: FRESH_COMPARISON,
  });
  expect(input.model.rows).toBe(shownRows);
  expect(input.model.summary.behindBaseline).toBe(1);
  expect(input.context.comparedWith).toEqual(BASELINE);
  // View mode: the calculation changes only what's on screen.
  expect(input.context.unsaved).toBe(false);
});

it('compares the dates on screen again instead of printing the comparison shown (R27)', async () => {
  // After a calculation the page keeps the earlier comparison on screen while a newer one runs.
  const compareDocument = vi.fn(async () => FRESH_COMPARISON);
  const onOpenChange = vi.fn();
  render(
    <ExportPdfDialog
      {...props(fakeEditor())}
      onOpenChange={onOpenChange}
      comparison={OLD_COMPARISON}
      comparedWith={BASELINE}
      compareDocument={compareDocument}
    />,
  );

  await userEvent.click(screen.getByRole('button', { name: 'Export' }));

  const input = await exported(onOpenChange);
  expect(compareDocument).toHaveBeenCalledExactlyOnceWith(DOCUMENT);
  expect(input.model.summary.behindBaseline).toBe(1);
  expect(input.model.rows.find((row) => row.id === 'a')?.finishVariance).toBe(-480);
  expect(input.context.comparedWith).toEqual(BASELINE);
});

it('keeps Export disabled while the compared schedule is loading', async () => {
  const onOpenChange = vi.fn();
  const loading = { ...props(fakeEditor()), onOpenChange, comparedWith: BASELINE };
  const { rerender } = render(<ExportPdfDialog {...loading} />);
  expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();

  const compareDocument = vi.fn(async () => FRESH_COMPARISON);
  rerender(<ExportPdfDialog {...loading} compareDocument={compareDocument} />);
  await userEvent.click(screen.getByRole('button', { name: 'Export' }));

  const input = await exported(onOpenChange);
  expect(input.model.summary.behindBaseline).toBe(1);
  expect(input.context.comparedWith).toEqual(BASELINE);
});

it('shows the paper, content and rows fields with their defaults (R28)', () => {
  render(<ExportPdfDialog {...props(fakeEditor())} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });

  const paper = within(dialog).getByRole('radiogroup', { name: 'Paper' });
  expect(within(paper).getAllByRole('radio')).toHaveLength(2);
  expect(within(paper).getByRole('radio', { name: 'A3 landscape' })).toBeChecked();
  expect(within(paper).getByRole('radio', { name: 'A4 landscape' })).not.toBeChecked();

  const content = within(dialog).getByRole('group', { name: 'Content' });
  expect(within(content).getByRole('checkbox', { name: 'Summary page' })).toBeChecked();
  expect(
    within(content).getByRole('checkbox', { name: 'Activity table and Gantt chart' }),
  ).toBeChecked();

  const rows = within(dialog).getByRole('radiogroup', { name: 'Rows' });
  expect(within(rows).getAllByRole('radio')).toHaveLength(2);
  expect(within(rows).getByRole('radio', { name: 'All activities' })).toBeChecked();
  expect(within(rows).getByRole('radio', { name: 'Rows shown now' })).not.toBeChecked();

  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
  expect(within(dialog).getByRole('button', { name: 'Export' })).toBeEnabled();
  expect(within(dialog).queryByText(/aren't calculated/)).not.toBeInTheDocument();
  expect(within(dialog).queryByText('Large schedules can take a minute.')).not.toBeInTheDocument();
});

it('says large schedules can take a minute over 5,000 rows (R28)', () => {
  function editorWith(activityCount: number): ScheduleEditorController {
    const activities = Array.from({ length: activityCount }, (_, index) =>
      makeActivity({ id: `x${index}`, code: `X${index}`, order: index }),
    );
    return fakeEditor({ document: { ...DOCUMENT, activities } });
  }
  const { unmount } = render(<ExportPdfDialog {...props(editorWith(5_000))} />);
  expect(screen.queryByText('Large schedules can take a minute.')).not.toBeInTheDocument();
  unmount();

  render(<ExportPdfDialog {...props(editorWith(5_001))} />);
  expect(screen.getByText('Large schedules can take a minute.')).toBeInTheDocument();
});

it('exports the chosen paper and rows with the header and footer details, and downloads the file', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 6, 14, 30));
  const clicked: { download: string; href: string; connected: boolean }[] = [];
  download.linkClick.mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ download: this.download, href: this.href, connected: this.isConnected });
  });
  const shownRows = buildVisibleRows(
    DOCUMENT,
    SUMMARY,
    SUMMARY.wbsRollups,
    new Set(),
    null,
    null,
  ).slice(0, 1);
  const buildShownRows = vi.fn(() => shownRows);
  const onOpenChange = vi.fn();
  render(
    <ExportPdfDialog
      {...props(fakeEditor({ dirty: true }))}
      onOpenChange={onOpenChange}
      shownRows={shownRows}
      buildShownRows={buildShownRows}
    />,
  );

  await userEvent.click(screen.getByRole('radio', { name: 'A4 landscape' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Rows shown now' }));
  await userEvent.click(screen.getByRole('button', { name: 'Export' }));

  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(exportSchedulePdf).toHaveBeenCalledOnce();
  const [input] = vi.mocked(exportSchedulePdf).mock.calls[0]!;
  expect(input.context).toEqual({
    paper: 'a4',
    projectCode: '003',
    projectName: 'Harbor Logistics Hub',
    scheduleName: 'Update 3',
    scheduleCode: 'UP-03',
    statusDate: '2026-01-05T08:00',
    comparedWith: null,
    printedAt: '2026-01-06T14:30',
    unsaved: true,
    brandName: brand.name,
  });
  expect(buildShownRows).toHaveBeenCalledExactlyOnceWith({
    document: DOCUMENT,
    summary: SUMMARY,
    rollups: SUMMARY.wbsRollups,
    comparison: null,
  });
  expect(input.model.rows).toBe(shownRows);

  const blob = await vi.mocked(exportSchedulePdf).mock.results[0]!.value;
  expect(download.createObjectURL).toHaveBeenCalledWith(blob);
  expect(clicked).toEqual([
    { download: '003_UP-03_2026-01-05.pdf', href: 'blob:report', connected: true },
  ]);
  expect(document.querySelector('a[download]')).toBeNull();
  // Revoked later, so the click's download still reads the URL.
  expect(download.revokeObjectURL).not.toHaveBeenCalled();
});

it('shows the page progress while preparing the PDF (R28, R33)', async () => {
  let finish: (blob: Blob) => void = () => undefined;
  vi.mocked(exportSchedulePdf).mockImplementationOnce(async (_input, onProgress) => {
    onProgress?.(1, 3);
    return new Promise<Blob>((resolve) => {
      finish = resolve;
    });
  });
  const onOpenChange = vi.fn();
  render(<ExportPdfDialog {...props(fakeEditor())} onOpenChange={onOpenChange} />);
  // Mounted, empty, before the export starts, so the first page is announced too.
  const progress = within(screen.getByRole('dialog', { name: 'Export PDF' })).getByRole('status');
  expect(progress).toBeEmptyDOMElement();

  await userEvent.click(screen.getByRole('button', { name: 'Export' }));

  expect(await screen.findByRole('button', { name: 'Preparing PDF…' })).toBeDisabled();
  expect(screen.getByText('Page 1 of 3')).toBe(progress);
  expect(vi.mocked(exportSchedulePdf).mock.calls[0]![0].context.unsaved).toBe(false);

  finish(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

it('says when the PDF could not be created and keeps the dialog open (R33)', async () => {
  vi.mocked(exportSchedulePdf).mockRejectedValueOnce(new Error('Out of memory.'));
  const onOpenChange = vi.fn();
  render(
    <>
      <Toaster />
      <ExportPdfDialog {...props(fakeEditor())} onOpenChange={onOpenChange} />
    </>,
  );

  await userEvent.click(screen.getByRole('button', { name: 'Export' }));

  expect(
    await screen.findByText("The PDF couldn't be created. Try again, or export fewer rows."),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(download.createObjectURL).not.toHaveBeenCalled();
});
