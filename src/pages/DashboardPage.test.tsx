import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SeriesLoading } from '@/features/analytics/SeriesLoading';
import * as report from '@/features/report/export-pdf';
import { usePeriodSplit, useProgressCurves } from '@/hooks/usePeriodAnalyses';
import * as download from '@/lib/download';
import { createTestDataLayer, type TestDataLayer } from '@/test/fakes';
import { renderApp } from '@/test/render';

// Spies that call the real hooks, so the page can be asked which analyses it turns on.
vi.mock('@/hooks/usePeriodAnalyses', { spy: true });

let dataLayer: TestDataLayer;

beforeEach(() => {
  dataLayer = createTestDataLayer({ now: new Date('2026-11-25T12:00:00') });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The Dashboard URL of the seed's project with `code`, in the personal workspace. */
function dashboardUrl(code: string, tab?: string): string {
  const db = dataLayer.store.read();
  const personal = db.workspaces[0]!;
  const project = db.projects.find((p) => p.code === code)!;
  const base = `/w/${personal.id}/p/${project.id}/dashboard`;
  return tab === undefined ? base : `${base}/${tab}`;
}

it("shows Harbor's series, the default period and the tabs (R23, R24, R7)", async () => {
  renderApp(dashboardUrl('003'), { dataLayer });
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Harbor Logistics Hub · Dashboard' }),
  ).toBeInTheDocument();
  expect(
    await screen.findByText('Baseline and 2 updates · latest Update 2, status date 18.11.2026'),
  ).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent(
    'Update 1 (UP-01) · 26.10.2026',
  );
  expect(screen.getByRole('combobox', { name: 'To' })).toHaveTextContent(
    'Update 2 (UP-02) · 18.11.2026',
  );
  const sections = screen.getByRole('navigation', { name: 'Dashboard sections' });
  expect(within(sections).getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

it('keeps the period in the URL when switching tabs (R7)', async () => {
  const user = userEvent.setup();
  const { router } = renderApp(dashboardUrl('003'), { dataLayer });
  await user.click(await screen.findByRole('combobox', { name: 'From' }));
  await user.click(screen.getByRole('option', { name: 'Baseline (BL-01) · 26.09.2026' }));
  await user.click(screen.getByRole('link', { name: 'Delays' }));
  expect(router.state.location.pathname).toMatch(/\/dashboard\/delays$/);
  expect(router.state.location.search).toMatch(/^\?from=.+&to=.+$/);
});

it('lists the members in the Schedules popover (R24)', async () => {
  const user = userEvent.setup();
  renderApp(dashboardUrl('003'), { dataLayer });
  await user.click(await screen.findByRole('button', { name: 'Schedules' }));
  const popover = screen.getByRole('dialog');
  expect(within(popover).getByText('Baseline (BL-01) · 26.09.2026')).toBeInTheDocument();
  expect(within(popover).getByText('Primary baseline')).toBeInTheDocument();
  expect(
    within(popover).getByText(
      'Analyses use the primary baseline and every schedule with an update number.',
    ),
  ).toBeInTheDocument();
});

it('shows the empty state with fewer than two usable schedules (R26)', async () => {
  renderApp(dashboardUrl('004'), { dataLayer });
  expect(
    await screen.findByRole('heading', { name: 'Nothing to analyse yet' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "Analyses compare a project's baseline with its updates. Mark the primary baseline and give each update an update number in Schedule details, or start the next update with New update.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open files' })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/files$/),
  );
});

it("says the schedules couldn't be loaded and retries (R25)", async () => {
  const user = userEvent.setup();
  vi.spyOn(dataLayer.repository, 'listSchedules').mockRejectedValueOnce(new Error('offline'));
  renderApp(dashboardUrl('003'), { dataLayer });
  expect(await screen.findByText("The schedules couldn't be loaded.")).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/^Baseline and 2 updates/)).toBeInTheDocument();
});

it('renders Not found for an unknown tab', async () => {
  renderApp(dashboardUrl('003', 'nope'), { dataLayer });
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});

it('shows reading progress (R25)', () => {
  render(<SeriesLoading done={1} total={3} />);
  expect(screen.getByText('Reading schedules 2 of 3…')).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Reading schedules' })).toHaveAttribute(
    'aria-valuenow',
    '1',
  );
});

it('never reads past the last schedule (R25)', () => {
  render(<SeriesLoading done={3} total={3} />);
  expect(screen.getByText('Reading schedules 3 of 3…')).toBeInTheDocument();
});

it('offers every member but the last under From (R7)', async () => {
  const user = userEvent.setup();
  renderApp(dashboardUrl('003'), { dataLayer });
  await user.click(await screen.findByRole('combobox', { name: 'From' }));
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Baseline (BL-01) · 26.09.2026',
    'Update 1 (UP-01) · 26.10.2026',
  ]);
});

it('tags the updates and the current schedule in the Schedules popover (R24)', async () => {
  const user = userEvent.setup();
  renderApp(dashboardUrl('003'), { dataLayer });
  await user.click(await screen.findByRole('button', { name: 'Schedules' }));
  const popover = screen.getByRole('dialog');
  expect(within(popover).getByText('Update 1')).toBeInTheDocument();
  expect(within(popover).getByText('Update 2')).toBeInTheDocument();
  expect(within(popover).getByText('Current')).toBeInTheDocument();
});

it('offers only the members after From under To (R7)', async () => {
  const user = userEvent.setup();
  renderApp(dashboardUrl('003'), { dataLayer });
  await user.click(await screen.findByRole('combobox', { name: 'To' }));
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Update 2 (UP-02) · 18.11.2026',
  ]);
});

it('lists the notices under Analysis notices (R2–R4)', async () => {
  // A row status date that differs from the document's gives a status_date_moved notice.
  const read = dataLayer.repository.listSchedules.bind(dataLayer.repository);
  vi.spyOn(dataLayer.repository, 'listSchedules').mockImplementation(async (projectId) =>
    (await read(projectId)).map((schedule) =>
      schedule.code === 'BL-01' ? { ...schedule, statusDate: '2020-01-01' } : schedule,
    ),
  );
  renderApp(dashboardUrl('003'), { dataLayer });
  await screen.findByText(/^Baseline and 2 updates/);
  const notices = screen.getByRole('region', { name: 'Analysis notices' });
  expect(
    within(notices).getByText(
      "Baseline's dates were calculated with the status date 26.09.2026. Open it in Edit mode, calculate and save to analyse it at 01.01.2020.",
    ),
  ).toBeInTheDocument();
});

describe('a schedule left out of the series (R2)', () => {
  // Update 1 can't be read, so the series is the Baseline and Update 2; a row status date on the
  // Baseline that differs from its document's adds a notice.
  beforeEach(() => {
    const db = dataLayer.store.read();
    const harbor = db.projects.find((p) => p.code === '003')!;
    const update1 = db.schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-01')!;
    const getDocument = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockImplementation(async (id) => {
      if (id === update1.id) throw new Error('unreadable');
      return getDocument(id);
    });
    const read = dataLayer.repository.listSchedules.bind(dataLayer.repository);
    vi.spyOn(dataLayer.repository, 'listSchedules').mockImplementation(async (projectId) =>
      (await read(projectId)).map((schedule) =>
        schedule.code === 'BL-01' ? { ...schedule, statusDate: '2020-01-01' } : schedule,
      ),
    );
  });

  it('lists the schedules left out first, then the notices', async () => {
    renderApp(dashboardUrl('003'), { dataLayer });
    await screen.findByText(/^Baseline and 1 update/);
    const notices = screen.getByRole('region', { name: 'Analysis notices' });
    expect(
      within(notices)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      "Update 1 (UP-01) is left out: it couldn't be read.",
      "Baseline's dates were calculated with the status date 26.09.2026. Open it in Edit mode, calculate and save to analyse it at 01.01.2020.",
    ]);
  });

  it('lists a single schedule left out in the Schedules popover', async () => {
    const user = userEvent.setup();
    renderApp(dashboardUrl('003'), { dataLayer });
    await user.click(await screen.findByRole('button', { name: 'Schedules' }));
    const popover = screen.getByRole('dialog');
    expect(
      within(popover).getByText("Update 1 (UP-01) is left out: it couldn't be read."),
    ).toBeInTheDocument();
  });
});

describe('the analyses each tab turns on', () => {
  beforeEach(() => {
    vi.mocked(usePeriodSplit).mockClear();
    vi.mocked(useProgressCurves).mockClear();
  });

  it.each([
    ['overview', true, true],
    ['delays', true, false],
    ['critical-path', false, false],
    ['progress', false, true],
  ] as const)(
    'runs the split on Overview and Delays and the curves on Overview and Progress (%s)',
    async (tab, split, curves) => {
      renderApp(dashboardUrl('003', tab === 'overview' ? undefined : tab), { dataLayer });
      await screen.findByRole('navigation', { name: 'Dashboard sections' });
      expect(vi.mocked(usePeriodSplit).mock.lastCall?.[4]).toBe(split);
      expect(vi.mocked(useProgressCurves).mock.lastCall?.[3]).toBe(curves);
    },
  );
});

describe('the export dialog', () => {
  beforeEach(() => {
    vi.mocked(usePeriodSplit).mockClear();
    vi.mocked(useProgressCurves).mockClear();
  });

  it('runs the split and the curves while it is open, and exports once they are ready (R32)', async () => {
    const user = userEvent.setup();
    vi.spyOn(download, 'saveFile').mockImplementation(() => {});
    const exportPdf = vi
      .spyOn(report, 'exportAnalysisPdf')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
    renderApp(dashboardUrl('003', 'critical-path'), { dataLayer });
    const open = await screen.findByRole('button', { name: 'Export PDF' });
    expect(vi.mocked(usePeriodSplit).mock.lastCall?.[4]).toBe(false);
    expect(vi.mocked(useProgressCurves).mock.lastCall?.[3]).toBe(false);

    // The split and the curves read From's, To's and the reference's documents: hold them back.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const getDocument = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    const reads = vi
      .spyOn(dataLayer.repository, 'getScheduleDocument')
      .mockImplementation(async (id) => {
        await held;
        return getDocument(id);
      });

    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Export PDF' });
    expect(vi.mocked(usePeriodSplit).mock.lastCall?.[4]).toBe(true);
    expect(vi.mocked(useProgressCurves).mock.lastCall?.[3]).toBe(true);
    await waitFor(() => expect(reads).toHaveBeenCalled());
    const exportButton = within(dialog).getByRole('button', { name: 'Export' });
    expect(exportButton).toBeDisabled();

    release();
    await waitFor(() => expect(exportButton).toBeEnabled(), { timeout: 10_000 });
    await user.click(exportButton);
    await waitFor(() => expect(exportPdf).toHaveBeenCalledOnce());
    // The PDF prints the split and the curves, not "—", though the tab shows neither.
    const [input] = exportPdf.mock.calls[0]!;
    expect(input.model.pages.find((page) => page.id === 'delays')).toMatchObject({
      split: { kind: 'ready' },
    });
    expect(input.model.pages.find((page) => page.id === 'progress')).toMatchObject({
      curve: expect.anything(),
      members: expect.anything(),
    });
  });
});
