import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ScheduleDocument } from '@/data/schedule-types';
import { saveFile } from '@/lib/download';
import { createTestDataLayer, makeSampleScheduleDocument } from '@/test/fakes';
import { renderApp } from '@/test/render';

vi.mock('@/lib/download', () => ({ saveFile: vi.fn() }));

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
});
