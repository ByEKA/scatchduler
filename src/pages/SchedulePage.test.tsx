import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  ActivityStatus,
  ProgressAsPlannedResult,
  ScheduleDocument,
} from '@/data/schedule-types';
import { solve } from '@/engine';
import { compareSchedules } from '@/engine/compare';
import * as engineClient from '@/engine/client';
import type { EngineClient } from '@/engine/client';
import * as exportPdfModule from '@/features/report/export-pdf';
import { FILTER_LABELS, type FilterId } from '@/features/schedule/filters';
import { SCHEDULE_ROW_HEIGHT } from '@/features/schedule/rows';
import { saveFile } from '@/lib/download';
import { createTestDataLayer, makeSampleScheduleDocument, type TestDataLayer } from '@/test/fakes';
import { renderApp } from '@/test/render';

vi.mock('@/lib/download', () => ({ saveFile: vi.fn() }));

/**
 * Starts Update 3 from seed 003's UP-02 as the New update dialog does (R21). UP-02 is first
 * calculated and saved with the status date Mon 05.10.2026, so "as planned" progress has calculated
 * dates to work from. The new update's row holds Thu 08.10.2026; its stored document still holds
 * the source's dates and status date.
 */
async function startUpdate3(dataLayer: TestDataLayer) {
  const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
  const up02 = dataLayer.store
    .read()
    .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
  const stored = await dataLayer.repository.getScheduleDocument(up02.id);
  const atSourceDate: ScheduleDocument = {
    ...stored.document!,
    settings: { ...stored.document!.settings, statusDate: '2026-10-05T08:00' },
  };
  const solved = solve(atSourceDate, { calculatedAt: '2026-10-05T08:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  await dataLayer.repository.acquireScheduleLock(up02.id);
  await dataLayer.repository.saveScheduleDocument({
    scheduleId: up02.id,
    expectedRevision: stored.dataRevision,
    document: { ...atSourceDate, computed: solved.summary },
  });
  await dataLayer.repository.releaseScheduleLock(up02.id);
  const update3 = await dataLayer.repository.startScheduleUpdate({
    scheduleId: up02.id,
    name: 'Update 3',
    code: 'UP-03',
    statusDate: '2026-10-08',
    updateNumber: 3,
    makeCurrent: true,
  });
  return { harbor, update3 };
}

/**
 * Engine clients that run in the test's thread. Each run of `progressAsPlanned` is recorded with
 * its status date; `progressAsPlanned` replaces the engine's own when given.
 */
function spyOnProgressAsPlanned(progressAsPlanned?: () => Promise<ProgressAsPlannedResult>) {
  const createClient = engineClient.createEngineClient;
  const runs = vi.fn<(statusDate: string) => void>();
  vi.spyOn(engineClient, 'createEngineClient').mockImplementation(() => {
    const client = createClient({ createWorker: () => null });
    const progress: EngineClient['progressAsPlanned'] = (document, activityIds, statusDate) => {
      runs(statusDate);
      return progressAsPlanned?.() ?? client.progressAsPlanned(document, activityIds, statusDate);
    };
    return { ...client, progressAsPlanned: progress };
  });
  return runs;
}

/** The Status cell of activity `code` in the activity grid (Progress view). */
function statusOf(grid: HTMLElement, code: string): string | null {
  const headers = within(grid)
    .getAllByRole('columnheader')
    .map((h) => h.textContent);
  const row = within(grid)
    .getAllByRole('row')
    .find((r) => within(r).queryByText(code) !== null)!;
  return within(row).getAllByRole('gridcell')[headers.indexOf('Status')]!.textContent;
}

/** The schedule route of a new update, with the New update dialog's request (R22). */
function startUpdateRoute(
  harbor: { id: string; workspaceId: string },
  scheduleId: string,
  progressAsPlanned: boolean,
) {
  return {
    pathname: `/w/${harbor.workspaceId}/p/${harbor.id}/schedule`,
    search: `?scheduleId=${scheduleId}`,
    state: { startUpdate: { progressAsPlanned, updateNumber: 3 } },
  };
}

describe('SchedulePage', () => {
  it('shows Not found for an unknown scheduleId', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=does-not-exist`, {
      dataLayer,
    });
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('shows EmptyState when a project has zero schedules', async () => {
    const dataLayer = createTestDataLayer();
    const metro = dataLayer.store.read().projects.find((p) => p.code === '002')!;
    renderApp(`/w/${metro.workspaceId}/p/${metro.id}/schedule`, { dataLayer });
    expect(await screen.findByText('No schedules yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New schedule' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import schedule' })).toBeInTheDocument();
  });

  it('shows the legacy P2 notice with a Download original file button', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const legacyId = crypto.randomUUID();
    dataLayer.store.write((db) => {
      const base = db.schedules.find((s) => s.projectId === harbor.id)!;
      db.schedules.push({
        ...base,
        id: legacyId,
        name: 'Legacy P2 schedule',
        code: 'LEG-01',
        isCurrent: false,
        source: 'import',
        sourceFileName: 'legacy.xer',
        sourceFormat: 'xer',
        importMapping: null,
        dataFilePath: null,
        dataRevision: 0,
      });
    });

    renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=${legacyId}`, {
      dataLayer,
    });
    expect(
      await screen.findByText(
        'This schedule was imported before the schedule editor was added. Download the original file and import it again to open it.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download original file' })).toBeInTheDocument();
  });

  it('opens a materialized schedule (003/UP-02) with the resizable split pane', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

    expect(
      await screen.findByRole('separator', { name: 'Resize grid and Gantt panes' }),
    ).toBeInTheDocument();
  });

  it('blocks navigation when dirty and releases lock on Discard', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const { user, router } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, {
      dataLayer,
    });

    const editBtn = await screen.findByRole('button', { name: 'Edit' });
    await user.click(editBtn);
    await user.click(await screen.findByRole('button', { name: '+ Activity' }));

    // Trigger route navigation while dirty
    await user.click(screen.getByRole('link', { name: /home/i }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });

    // Keep editing stays on schedule
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toContain('/schedule');

    // Leaving again and clicking Discard proceeds and releases lock
    await user.click(screen.getByRole('link', { name: /home/i }));
    const secondDialog = await screen.findByRole('alertdialog', {
      name: 'Discard unsaved changes?',
    });
    await user.click(within(secondDialog).getByRole('button', { name: 'Discard' }));
    await screen.findByRole('heading', { level: 1, name: /Hello,/ });
    const up2 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    expect(up2.lock).toBeNull();
  });

  it('shows the lost-lock banner with a download of the unsaved document when another user holds the lock', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.click(await screen.findByRole('button', { name: '+ Activity' }));

    // Mert takes the lock (as after this tab's lock expired).
    const mert = dataLayer.store.read().users.find((u) => u.email === 'mert.demir@example.com')!;
    dataLayer.store.write((db) => {
      db.schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!.lock = {
        userId: mert.id,
        userName: 'Mert Demir',
        lockedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      };
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('This schedule is being edited by Mert Demir.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        'Your edit lock expired. Download your changes or reload the schedule.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download your changes' }));

    expect(saveFile).toHaveBeenCalledOnce();
    const [blob, fileName] = vi.mocked(saveFile).mock.calls[0]!;
    expect(fileName).toBe('Update 2 - unsaved changes.json');
    expect(blob.type).toBe('application/json');
    const downloaded = JSON.parse(await blob.text()) as ScheduleDocument;
    expect(downloaded.activities).toHaveLength(7); // the seeded 6 plus the new one
    const up2 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    expect(up2.dataRevision).toBe(1); // nothing overwritten
  });

  it('shows the changed-elsewhere banner with a download of the unsaved document after a revision-conflict save (PR3-9)', async () => {
    vi.mocked(saveFile).mockClear();
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.click(await screen.findByRole('button', { name: '+ Activity' }));

    // The lock expired; another editor took it, saved revision 2 and released it.
    dataLayer.store.write((db) => {
      const row = db.schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
      row.lock = null;
      row.dataRevision = 2;
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('This schedule was changed elsewhere. Reload and try again.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        'This schedule was changed elsewhere. Download your changes or reload the schedule.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Your edit lock expired. Download your changes or reload the schedule.'),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download your changes' }));

    expect(saveFile).toHaveBeenCalledOnce();
    const [blob, fileName] = vi.mocked(saveFile).mock.calls[0]!;
    expect(fileName).toBe('Update 2 - unsaved changes.json');
    expect(blob.type).toBe('application/json');
    const downloaded = JSON.parse(await blob.text()) as ScheduleDocument;
    expect(downloaded.activities).toHaveLength(7); // the seeded 6 plus the new one
    const up2 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    expect(up2.dataRevision).toBe(2); // the other editor's revision is kept
    expect(up2.lock).toBeNull(); // this tab gave the re-taken lock back
  });

  it('keeps the editor, its edits and the banner when another tab saves a blank schedule first, and opens that save after Discard (PR3-9)', async () => {
    vi.mocked(saveFile).mockClear();
    const dataLayer = createTestDataLayer();
    const tower = dataLayer.store.read().projects.find((p) => p.code === '001')!;
    const { user } = renderApp(`/w/${tower.workspaceId}/p/${tower.id}/schedule`, { dataLayer });
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.click(await screen.findByRole('button', { name: '+ Activity' }));
    expect(await screen.findByText('1 activity')).toBeInTheDocument();

    // Another tab of the same user saves the first revision and gives the lock back.
    const main = dataLayer.store.read().schedules.find((s) => s.projectId === tower.id)!;
    expect(main).toMatchObject({ source: 'blank', dataFilePath: null, dataRevision: 0 });
    await dataLayer.repository.acquireScheduleLock(main.id);
    await dataLayer.repository.saveScheduleDocument({
      scheduleId: main.id,
      expectedRevision: 0,
      document: makeSampleScheduleDocument(),
    });
    await dataLayer.repository.releaseScheduleLock(main.id);
    const listSpy = vi.spyOn(dataLayer.repository, 'listSchedules');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('This schedule was changed elsewhere. Reload and try again.'),
    ).toBeInTheDocument();
    // The list refetches after the refused save and shows the schedule saved at revision 1.
    await vi.waitFor(() => expect(listSpy).toHaveBeenCalled());
    await act(async () => {
      await Promise.allSettled(listSpy.mock.results.map((r) => r.value));
    });
    expect(
      await screen.findByText(
        'This schedule was changed elsewhere. Download your changes or reload the schedule.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('1 activity')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download your changes' }));
    const [blob] = vi.mocked(saveFile).mock.calls[0]!;
    expect((JSON.parse(await blob.text()) as ScheduleDocument).activities).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Discard' }));
    expect(await screen.findByText('2 activities')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(dataLayer.store.read().schedules.find((s) => s.id === main.id)!.lock).toBeNull();
  });

  it('shows the status date moved on the schedule row in View mode and applies it in Edit mode without calculating (R2)', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    let stored = '';
    dataLayer.store.write((db) => {
      const row = db.schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
      stored = row.statusDate!;
      // The files page set a new status date after the snapshot was saved.
      row.statusDate = '2020-01-06';
    });
    const storedText = `${stored.slice(8, 10)}.${stored.slice(5, 7)}.${stored.slice(0, 4)}`;
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

    const notice = `Dates were calculated with the status date ${storedText}. Edit and calculate to use 06.01.2020.`;
    expect(await screen.findByText(notice)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const bannerText = await screen.findByText(
      'The status date moved to 06.01.2020. Update progress, or calculate.',
    );
    expect(screen.queryByText(notice)).toBeNull();
    expect(screen.getByRole('region', { name: 'Schedule status' })).toHaveTextContent(
      'Status date 06.01.2020 · Recalculate needed',
    );

    const banner = bannerText.closest<HTMLElement>('[role="status"]')!;
    await user.click(within(banner).getByRole('button', { name: 'Calculate' }));
    await vi.waitFor(() =>
      expect(
        screen.queryByText('The status date moved to 06.01.2020. Update progress, or calculate.'),
      ).toBeNull(),
    );
    expect(screen.getByRole('region', { name: 'Schedule status' })).not.toHaveTextContent(
      'Recalculate needed',
    );
  });

  it('opens a new update progressed as planned from its stored dates, as one edit, once under StrictMode (R22, D14)', async () => {
    const progressRuns = spyOnProgressAsPlanned();
    const dataLayer = createTestDataLayer();
    const { harbor, update3 } = await startUpdate3(dataLayer);
    localStorage.setItem(`ui.gridView.${update3.id}`, 'progress');
    const acquireLock = vi.spyOn(dataLayer.repository, 'acquireScheduleLock');
    const { user, router } = renderApp(startUpdateRoute(harbor, update3.id, true), {
      dataLayer,
      reactStrictMode: true,
    });

    expect(
      await screen.findByText('Update 3 created. Review the progress and save.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByText(/The status date moved to/)).toBeNull();
    const statusBar = screen.getByRole('region', { name: 'Schedule status' });
    expect(statusBar).toHaveTextContent('Status date 08.10.2026');
    // Progressed against the dates calculated with 05.10.2026, before any calculation.
    const grid = screen.getByRole('treegrid', { name: 'Schedule activities' });
    expect(statusOf(grid, 'A1010')).toBe('Completed');
    expect(statusOf(grid, 'A1020')).toBe('In progress');
    expect(statusOf(grid, 'A1030')).toBe('Completed');
    expect(statusOf(grid, 'A1040')).toBe('Not started');
    // StrictMode runs effects twice; the flow still runs once, and the route state is cleared.
    expect(acquireLock).toHaveBeenCalledTimes(1);
    expect(progressRuns).toHaveBeenCalledTimes(1);
    expect(progressRuns).toHaveBeenCalledWith('2026-10-08T08:00');
    expect(router.state.location.state).toBeNull();

    // One Undo takes back the status date and the progress together.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(statusBar).toHaveTextContent('Status date 05.10.2026');
    expect(statusOf(grid, 'A1010')).toBe('In progress');
    expect(statusOf(grid, 'A1020')).toBe('Not started');
    expect(statusOf(grid, 'A1030')).toBe('Not started');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it.each([
    [
      'progress as planned fails',
      () => Promise.reject(new Error('The engine stopped.')),
      'Something went wrong. Please try again.',
    ],
    [
      'the editor refuses the progress',
      () =>
        Promise.resolve<ProgressAsPlannedResult>({
          changes: {
            'act:missing': {
              status: 'completed',
              actualStart: '2026-10-05T08:00',
              actualFinish: '2026-10-05T17:00',
              remainingDuration: 0,
              percent: { duration: 100, physical: 100, type: 'duration' },
            },
          },
          counts: { completed: 1, inProgress: 0, unchanged: 0 },
        }),
      'Activity not found.',
    ],
  ])(
    'applies the new status date as R2 does when %s, so a Save keeps it (R22)',
    async (_case, progressAsPlanned, error) => {
      spyOnProgressAsPlanned(progressAsPlanned);
      const dataLayer = createTestDataLayer();
      const { harbor, update3 } = await startUpdate3(dataLayer);
      renderApp(startUpdateRoute(harbor, update3.id, true), { dataLayer });

      expect(await screen.findByText(error)).toBeInTheDocument();
      const bannerText = await screen.findByText(
        'The status date moved to 08.10.2026. Update progress, or calculate.',
      );
      const banner = bannerText.closest<HTMLElement>('[role="status"]')!;
      expect(within(banner).getByRole('button', { name: 'Update progress…' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
      expect(screen.getByRole('region', { name: 'Schedule status' })).toHaveTextContent(
        'Status date 08.10.2026 · Recalculate needed',
      );
      expect(screen.queryByText('Update 3 created. Review the progress and save.')).toBeNull();
    },
  );

  it('switches the grid view from the toolbar and keeps it per schedule (R24)', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

    const grid = await screen.findByRole('treegrid', { name: 'Schedule activities' });
    expect(within(grid).getByRole('columnheader', { name: 'Predecessors' })).toBeInTheDocument();

    const viewSelect = screen.getByRole('combobox', { name: 'Grid view' });
    expect(viewSelect).toHaveTextContent('Planning');
    await user.click(viewSelect);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Planning',
      'Progress',
      'Baseline',
    ]);
    await user.click(screen.getByRole('option', { name: 'Progress' }));

    expect(viewSelect).toHaveTextContent('Progress');
    expect(within(grid).getByRole('columnheader', { name: 'Actual start' })).toBeInTheDocument();
    expect(within(grid).queryByRole('columnheader', { name: 'Predecessors' })).toBeNull();
    expect(localStorage.getItem(`ui.gridView.${schedule.id}`)).toBe('progress');
  });

  it('asks for a schedule to compare with in the Baseline view while comparison is off (R24)', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    localStorage.setItem(`ui.gridView.${schedule.id}`, 'baseline');
    localStorage.setItem(`ui.compareWith.${schedule.id}`, 'none');
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

    await screen.findByRole('treegrid', { name: 'Schedule activities' });
    const statusBar = screen.getByRole('region', { name: 'Schedule status' });
    expect(statusBar).toHaveTextContent('Choose a schedule to compare with.');

    await user.click(screen.getByRole('combobox', { name: 'Compare with' }));
    await user.click(screen.getByRole('option', { name: /Baseline \(BL-01\)/ }));
    expect(statusBar).not.toHaveTextContent('Choose a schedule to compare with.');
  });

  it('fills the Baseline view from the primary baseline by default (R14, R16, R17)', async () => {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedule = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    localStorage.setItem(`ui.gridView.${schedule.id}`, 'baseline');
    const { user } = renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

    const grid = await screen.findByRole('treegrid', { name: 'Schedule activities' });
    expect(screen.getByRole('combobox', { name: 'Compare with' })).toHaveTextContent(
      'Baseline (BL-01) · Primary baseline',
    );
    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    const cellText = (header: string) => {
      const row = within(grid)
        .getAllByRole('row')
        .find((r) => within(r).queryByText('A1050') !== null)!;
      return within(row).getAllByRole('gridcell')[headers.indexOf(header)]!.textContent;
    };
    // The seed baseline was never calculated; the comparison calculates it in memory (R16).
    await vi.waitFor(() => expect(cellText('BL finish')).toMatch(/^\d{2}\.\d{2}\.\d{4}$/), {
      timeout: 5000,
    });

    // The seed's Update 2 isn't calculated either. Once it is, it is behind its unprogressed
    // baseline.
    await user.click(screen.getByRole('button', { name: 'Calculate' }));
    await vi.waitFor(() => expect(cellText('Finish var.')).toMatch(/^-\d+(\.\d+)? d$/), {
      timeout: 5000,
    });
  });

  it.each([
    [1, '1 activity code appears more than once; the first of each is compared.'],
    [2, '2 activity codes appear more than once; the first of each is compared.'],
  ])(
    'says how many codes appear more than once in the compared schedule (%i, R15)',
    async (count, notice) => {
      const dataLayer = createTestDataLayer();
      const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
      const baseline = dataLayer.store
        .read()
        .schedules.find((s) => s.projectId === harbor.id && s.code === 'BL-01')!;
      // `count` of the baseline's activities take the code of the activity before them.
      const stored = await dataLayer.repository.getScheduleDocument(baseline.id);
      const activities = stored.document!.activities.map((activity, index, all) =>
        index % 2 === 1 && index < count * 2
          ? { ...activity, code: all[index - 1]!.code }
          : activity,
      );
      await dataLayer.repository.acquireScheduleLock(baseline.id);
      await dataLayer.repository.saveScheduleDocument({
        scheduleId: baseline.id,
        expectedRevision: stored.dataRevision,
        document: { ...stored.document!, activities },
      });
      await dataLayer.repository.releaseScheduleLock(baseline.id);
      renderApp(`/w/${harbor.workspaceId}/p/${harbor.id}/schedule`, { dataLayer });

      await screen.findByRole('treegrid', { name: 'Schedule activities' });
      const statusBar = screen.getByRole('region', { name: 'Schedule status' });
      await vi.waitFor(() => expect(statusBar).toHaveTextContent(notice), { timeout: 5000 });
    },
  );

  it('selects the activity a dashboard link names (R28)', async () => {
    // Harbor's UP-02 with ?scheduleId={UP-02 id}&activity=act:00002, as the other SchedulePage tests render it.
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const up02 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    // The Progress view has no Predecessors column, so only A1020's own row names A1020.
    localStorage.setItem(`ui.gridView.${up02.id}`, 'progress');
    renderApp(
      `/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=${up02.id}&activity=act:00002`,
      { dataLayer },
    );
    const row = await screen.findByRole('row', { name: /A1020/ });
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
  });

  /**
   * Harbor's UP-02 in the Progress view, opened through a dashboard link to `activityId` (A1020 by
   * default), with the stored filters `choose` picks from the linked activity's status.
   */
  async function linkWithFilters(
    choose: (status: ActivityStatus) => FilterId[],
    activityId = 'act:00002',
  ) {
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const up02 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    const stored = await dataLayer.repository.getScheduleDocument(up02.id);
    const status = stored.document!.activities.find((a) => a.id === activityId)!.status;
    const filters = choose(status);
    const key = `ui.scheduleFilters.${up02.id}`;
    localStorage.setItem(key, JSON.stringify(filters));
    localStorage.setItem(`ui.gridView.${up02.id}`, 'progress');
    renderApp(
      `/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=${up02.id}&activity=${activityId}`,
      { dataLayer },
    );
    const grid = await screen.findByRole('treegrid', { name: 'Schedule activities' });
    return { grid, key, filters, dataLayer, harbor, up02 };
  }

  /** A status filter that hides an activity of `status`. */
  const hiding = (status: ActivityStatus): FilterId[] => [
    status === 'completed' ? 'notStarted' : 'completed',
  ];
  const OWN_STATUS: Record<ActivityStatus, FilterId> = {
    not_started: 'notStarted',
    in_progress: 'inProgress',
    completed: 'completed',
  };

  it('turns off stored filters that hide the linked activity, and says so (D28)', async () => {
    const user = userEvent.setup();
    const { grid, key, filters } = await linkWithFilters(hiding);
    const notice = await screen.findByRole('status', { name: 'Filters are off to show A1020.' });
    const row = within(grid).getByRole('row', { name: /A1020/ });
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
    // The stored choice is kept, and the Filter menu still shows it.
    expect(screen.getByRole('button', { name: '1 filter' })).toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe(JSON.stringify(filters));
    const statusBar = screen.getByRole('region', { name: 'Schedule status' });
    expect(statusBar).not.toHaveTextContent(/\d of \d+ activities/);

    await user.click(within(notice).getByRole('button', { name: 'Turn filters back on' }));
    await waitFor(() =>
      expect(within(grid).queryByRole('row', { name: /A1020/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('status', { name: /^Filters are off/ })).not.toBeInTheDocument();
    // The button left with the notice; focus is on the grid it changed.
    expect(grid).toHaveFocus();
    expect(statusBar).toHaveTextContent(/\d of \d+ activities/);
    expect(localStorage.getItem(key)).toBe(JSON.stringify(filters));
  });

  it('applies the filters again once the user changes them, even to ones that hide it (D28)', async () => {
    const user = userEvent.setup();
    const { grid, filters } = await linkWithFilters(hiding);
    await screen.findByRole('status', { name: 'Filters are off to show A1020.' });
    // Unchecking and checking the same filter again ends with the stored choice it started from.
    await user.click(screen.getByRole('button', { name: '1 filter' }));
    const item = screen.getByRole('menuitemcheckbox', { name: FILTER_LABELS[filters[0]!] });
    await user.click(item);
    await user.click(item);
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(within(grid).queryByRole('row', { name: /A1020/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('status', { name: /^Filters are off/ })).not.toBeInTheDocument();
  });

  it('keeps stored filters that show the linked activity (D28)', async () => {
    const { grid } = await linkWithFilters((status) => [OWN_STATUS[status]]);
    const row = await within(grid).findByRole('row', { name: /A1020/ });
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByRole('status', { name: /^Filters are off/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Schedule status' })).toHaveTextContent(
      /\d of \d+ activities/,
    );
  });

  it('judges Behind baseline once the comparison is ready (D28)', async () => {
    // UP-02 is compared with the primary baseline BL-01 by default. Both seed documents are
    // calculated in memory, so the comparison here reads the same dates as the page's.
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const schedules = dataLayer.store.read().schedules.filter((s) => s.projectId === harbor.id);
    const calculatedOf = async (code: string) => {
      const id = schedules.find((s) => s.code === code)!.id;
      const document = (await dataLayer.repository.getScheduleDocument(id)).document!;
      const solved = solve(document, { calculatedAt: '2026-01-01T00:00:00.000Z' });
      if (!solved.ok) throw new Error(solved.error.message);
      return { ...document, computed: solved.summary };
    };
    const current = await calculatedOf('UP-02');
    const comparison = compareSchedules(current, await calculatedOf('BL-01'));
    // An activity that isn't behind baseline.
    const onTime = current.activities.find((a) => {
      const variance = comparison.activities[a.id]?.finishVariance;
      return a.type !== 'wbs_summary' && variance !== undefined && (variance ?? 0) >= 0;
    });
    expect(onTime).toBeDefined();

    // Its own status AND Behind baseline: until the comparison is ready only the status filter
    // applies and keeps it; once ready, Behind baseline hides it, so the filters go off.
    const { grid } = await linkWithFilters(
      (status) => [OWN_STATUS[status], 'behindBaseline'],
      onTime!.id,
    );
    await screen.findByRole('status', { name: `Filters are off to show ${onTime!.code}.` });
    const row = within(grid).getByRole('row', { name: new RegExp(onTime!.code) });
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
  });

  it('prints the rows the grid shows while the filters are off (D28)', async () => {
    const user = userEvent.setup();
    const exportPdf = vi
      .spyOn(exportPdfModule, 'exportSchedulePdf')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
    await linkWithFilters(hiding);
    await screen.findByRole('status', { name: 'Filters are off to show A1020.' });
    await user.click(screen.getByRole('button', { name: 'Export PDF' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Rows shown now' }));
    await user.click(within(dialog).getByRole('button', { name: /^(Calculate and )?export$/i }));
    await waitFor(() => expect(exportPdf).toHaveBeenCalledOnce());
    const rows = exportPdf.mock.calls[0]![0].model.rows;
    // Row keys carry the activity id after `act:`.
    expect(rows.some((row) => row.key === 'act:act:00002')).toBe(true);
  });

  it('scrolls the activity a dashboard link names into view (R28)', async () => {
    // Harbor's UP-02 linked to A1040 (act:00004), far enough down the grid to scroll.
    const dataLayer = createTestDataLayer();
    const harbor = dataLayer.store.read().projects.find((p) => p.code === '003')!;
    const up02 = dataLayer.store
      .read()
      .schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
    // The Progress view has no Predecessors column, so only A1040's own row names A1040.
    localStorage.setItem(`ui.gridView.${up02.id}`, 'progress');
    renderApp(
      `/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=${up02.id}&activity=act:00004`,
      { dataLayer },
    );
    const grid = await screen.findByRole('treegrid', { name: 'Schedule activities' });
    const row = await within(grid).findByRole('row', { name: /A1040/ });
    // aria-rowindex counts the header row and is 1-based; the grid scrolls the row to the third.
    const index = Number(row.getAttribute('aria-rowindex')) - 2;
    expect(index).toBeGreaterThan(2);
    await waitFor(() => expect(grid.scrollTop).toBe((index - 2) * SCHEDULE_ROW_HEIGHT));
  });
});
