import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RepositoryError } from '@/data/errors';
import type { ISODate } from '@/data/types';
import depot from '@/import/__fixtures__/project.xml?bytes';
import turkish from '@/import/__fixtures__/turkish-1254.csv?bytes';
import xer from '@/import/__fixtures__/two-projects.xer?bytes';
import { createImportClient } from '@/import/client';
import { ImportScheduleDialog } from '@/features/import/ImportScheduleDialog';
import {
  ImportClientFactoryContext,
  type ImportClient,
  type InspectOutcome,
} from '@/hooks/useImportParser';
import { createTestDataLayer } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';

const realClient = () => createImportClient({ createWorker: () => null });

function renderImport(
  options: {
    projectCode?: string;
    projectStatusDate?: ISODate | null;
    client?: () => ImportClient;
  } = {},
) {
  const dataLayer = createTestDataLayer();
  if (options.projectStatusDate !== undefined) {
    dataLayer.store.write((db) => {
      db.projects.find((p) => p.code === options.projectCode)!.statusDate =
        options.projectStatusDate!;
    });
  }
  const project = options.projectCode
    ? dataLayer.store.read().projects.find((p) => p.code === options.projectCode)!
    : undefined;
  const utils = renderWithProviders(
    <ImportClientFactoryContext value={options.client ?? realClient}>
      <ImportScheduleDialog projectId={project?.id} />
    </ImportClientFactoryContext>,
    { route: '/home', path: '/home', dataLayer },
  );
  return { ...utils, project, dataLayer };
}

const dropzone = () => screen.getByLabelText('Schedule file', { selector: 'input' });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** A real in-thread client whose `analyze` answers can be held back (PR1-1). */
function gatedClient() {
  const client = realClient();
  const answer = client.analyze.bind(client);
  let gate: Promise<void> | null = null;
  let open = () => {};
  const analyze = vi.spyOn(client, 'analyze').mockImplementation(async (mapping, options) => {
    const held = gate;
    const outcome = await answer(mapping, options);
    if (held !== null) await held;
    return outcome;
  });
  return {
    client,
    analyze,
    hold: () => {
      gate = new Promise<void>((resolve) => {
        open = resolve;
      });
    },
    release: () => {
      gate = null;
      open();
    },
  };
}

/**
 * A real in-thread client whose `analyze` answers, once `hold` is called, wait until the test
 * lets each one through by its call index, in any order (F9 fixup: a newer change wins).
 */
function orderedClient() {
  const client = realClient();
  const answer = client.analyze.bind(client);
  const gates = new Map<number, () => void>();
  let calls = 0;
  let holding = false;
  const analyze = vi.spyOn(client, 'analyze').mockImplementation(async (mapping, options) => {
    const call = calls++;
    const gate = deferred<void>();
    if (holding) gates.set(call, () => gate.resolve());
    else gate.resolve();
    const outcome = await answer(mapping, options);
    await gate.promise;
    return outcome;
  });
  return {
    client,
    analyze,
    hold: () => {
      holding = true;
    },
    /** Lets the given calls answer and waits until the dialog has handled the answers. */
    release: async (...indexes: number[]) => {
      await act(async () => {
        for (const index of indexes) gates.get(index)!();
      });
      await waitFor(() => {
        for (const index of indexes) {
          expect(analyze.mock.settledResults[index]?.type).toBe('fulfilled');
        }
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
  };
}

/** two-projects.xer with NTH-B's last_recalc_date removed and B2000 finished on 2026-10-20 (PR1-2). */
function annexWithoutStatusDate() {
  const text = new TextDecoder()
    .decode(xer)
    .replace('%R\t102\tNTH-B\tN\t2026-10-15 17:00\t', '%R\t102\tNTH-B\tN\t\t')
    .replace(
      '%R\t11\t102\t2002\t1\tB2000\tAnnex start\tTT_Mile\tTK_NotStart\t0\tCP_Drtn\t0\t0\t\t\t',
      '%R\t11\t102\t2002\t1\tB2000\tAnnex start\tTT_Mile\tTK_Complete\t100\tCP_Drtn\t0\t0\t2026-10-20 08:00\t2026-10-20 08:00\t',
    );
  expect(text).toContain('%R\t102\tNTH-B\tN\t\t');
  expect(text).toContain('TK_Complete\t100');
  return new TextEncoder().encode(text);
}

/** project.xml with every task ID moved up by 100, so "Unique ID" and "ID" give different codes. */
function depotWithShiftedIds() {
  const text = new TextDecoder()
    .decode(depot)
    .replace(/<ID>(\d+)<\/ID>/g, (_match, id: string) => `<ID>${Number(id) + 100}</ID>`);
  return new TextEncoder().encode(text);
}

describe('ImportScheduleDialog — File and Columns', () => {
  it('asks for the project first from Home and shows where the import goes', async () => {
    renderImport();
    const dialog = await screen.findByRole('dialog', { name: 'Import schedule' });
    expect(dialog).toHaveAccessibleDescription(
      'Upload a schedule exported from your planning tool.',
    );
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Project')).toHaveTextContent('Riverside Office Tower'),
    );
    expect(
      within(dialog).getByText('Into My workspace › 001 Riverside Office Tower'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Primavera P6 (.xer), MS Project XML (.xml), Excel (.xlsx) or CSV · up to 50 MB',
      ),
    ).toBeInTheDocument();
  });

  it('reads an XER and shows its format', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await user.upload(dropzone(), new File([xer], 'north.xer'));
    expect(await screen.findByText('Primavera P6 XER 20.12')).toBeInTheDocument();
    expect(screen.queryByText('Columns')).not.toBeInTheDocument();
  });

  it('refuses a file by its name, its size or its content, and copies the details', async () => {
    const refused: InspectOutcome = {
      kind: 'refused',
      message:
        'This is a database file, not a schedule export. Export the project as XER from P6 or as XML from Microsoft Project.',
      fileName: 'db.xer',
      size: 16,
      parserVersion: '1.0.0',
    };
    const client = {
      inspect: vi.fn(async () => refused),
      dispose: vi.fn(),
    } as unknown as ImportClient;
    const { user } = renderImport({ projectCode: '003', client: () => client });
    await user.upload(dropzone(), new File(['x'], 'plan.mpp'));
    expect(
      await screen.findByText(
        "MPP files can't be imported. In Microsoft Project, save the file as XML and import that.",
      ),
    ).toBeInTheDocument();
    await user.upload(dropzone(), new File(['SQLite format 3'], 'db.xer'));
    expect(await screen.findByText(refused.message)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy details' }));
    expect(await navigator.clipboard.readText()).toContain('Message: This is a database file');
    expect(await screen.findByText('Details copied')).toBeInTheDocument();
  });

  it('drops a stale answer when another file is chosen, and disposes the parser on close', async () => {
    const first = deferred<InspectOutcome>();
    const client = {
      inspect: vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce({
        kind: 'refused',
        message: 'Second answer',
        fileName: 'b.xer',
        size: 1,
        parserVersion: '1.0.0',
      }),
      dispose: vi.fn(),
    } as unknown as ImportClient;
    const { user, unmount } = renderImport({ projectCode: '003', client: () => client });
    await user.upload(dropzone(), new File(['a'], 'a.xer'));
    await user.upload(dropzone(), new File(['b'], 'b.xer'));
    expect(await screen.findByText('Second answer')).toBeInTheDocument();
    await act(async () =>
      first.resolve({
        kind: 'refused',
        message: 'First answer',
        fileName: 'a.xer',
        size: 1,
        parserVersion: '1.0.0',
      }),
    );
    expect(screen.queryByText('First answer')).not.toBeInTheDocument();
    unmount();
    expect(client.dispose).toHaveBeenCalledOnce();
  });

  it('goes to Columns for a CSV with its detected options, mapping and preview', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await user.upload(dropzone(), new File([turkish], 'liste.csv'));
    expect(await screen.findByText('CSV file')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Columns · liste.csv')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Import schedule' })).toHaveAccessibleDescription(
      "Match the file's columns to schedule fields.",
    );
    expect(screen.getByText('Detected: Turkish (Windows-1254)')).toBeInTheDocument();
    expect(screen.getByLabelText('Delimiter')).toHaveTextContent('Semicolon');
    expect(screen.getByLabelText('Decimal separator')).toHaveTextContent('Comma (2,5)');
    expect(screen.getByLabelText('Activity code')).toHaveTextContent('A · Aktivite Kodu');
    expect(screen.getByLabelText('Task ID')).toHaveTextContent('Not used');
    const preview = screen.getByRole('table', { name: 'First 10 rows' });
    expect(within(preview).getByText('Şantiye kurulumu')).toBeInTheDocument();
  });

  it('checks the Columns step before moving on', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await user.upload(dropzone(), new File([turkish], 'liste.csv'));
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByText('Columns · liste.csv');
    await user.click(screen.getByLabelText('Activity code'));
    await user.click(await screen.findByRole('option', { name: 'Not used' }));
    await user.click(screen.getByLabelText('Notes'));
    await user.click(await screen.findByRole('option', { name: 'B · Aktivite Adı' }));
    const header = screen.getByLabelText('Header row');
    await user.clear(header);
    await user.type(header, '0');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Map a column to Activity code')).toBeInTheDocument();
    expect(screen.getAllByText('Each column can be used once').length).toBeGreaterThan(0);
    expect(screen.getByText('Enter a row number from 1 to 50')).toBeInTheDocument();
  });

  it('reads the preview again when an option changes', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await user.upload(dropzone(), new File([turkish], 'liste.csv'));
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByText('Columns · liste.csv');
    await user.click(screen.getByLabelText('Text encoding'));
    await user.click(
      await screen.findByRole('option', { name: 'Western European (Windows-1252)' }),
    );
    const preview = screen.getByRole('table', { name: 'First 10 rows' });
    expect(await within(preview).findByText('Kazý iþleri')).toBeInTheDocument();
  });
});

describe('ImportScheduleDialog — Review and import', () => {
  async function toReview(user: ReturnType<typeof renderImport>['user'], file: File) {
    await user.upload(dropzone(), file);
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    if (file.name.endsWith('.csv'))
      await user.click(await screen.findByRole('button', { name: 'Next' }));
    return screen.findByText('Check what will be imported.');
  }

  it('lists the projects of a two-project XER and starts on the flagged one', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await toReview(user, new File([xer], 'north.xer'));
    const table = await screen.findByRole('table', { name: 'Projects in this file' });
    expect(within(table).getByRole('radio', { name: 'Use NTH-A · North Plant' })).toBeChecked();
    expect(within(table).getByText('north.xer · NTH-B')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('North Plant');
    expect(screen.getByLabelText('Code')).toHaveValue('NTH-A');
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-B · North Annex' }));
    await waitFor(() => expect(screen.getByLabelText('Code')).toHaveValue('NTH-B'));
  });

  it('shows the report view of the chosen schedule', async () => {
    const { user } = renderImport({ projectCode: '003' });
    await toReview(user, new File([xer], 'north.xer'));
    const counts = await screen.findByRole('table', { name: 'Counts' });
    expect(
      within(counts)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([
      'ReadAcceptedAdjustedSkipped',
      'Calendars3310',
      'WBS elements2200',
      'Activities6610',
      'Relationships6511',
    ]);
    expect(screen.getByText('Primavera P6 XER 20.12')).toBeInTheDocument();
    expect(
      screen.getByText('Links to other projects or files').nextElementSibling,
    ).toHaveTextContent('1 findings');
    expect(
      screen.getByText('Progress without an actual start').nextElementSibling,
    ).toHaveTextContent('No findings');
    expect(screen.getByText('0 errors · 4 warnings · 3 notes')).toBeInTheDocument();
    expect(screen.getByText('The original file is kept with the schedule.')).toBeInTheDocument();
    expect(screen.getByText('Mobilisation')).toBeInTheDocument();
  });

  it('runs the checks again with the status date it will store', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user } = renderImport({ projectCode: '003', client: () => client });
    await toReview(user, new File([xer], 'north.xer'));
    const date = screen.getByLabelText('Status date');
    expect(date).toHaveValue('2026-10-15');
    expect(screen.getByText('From the file')).toBeInTheDocument();
    await user.clear(date);
    await user.type(date, '2026-09-01');
    await waitFor(() =>
      expect(analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceProjectId: expect.any(String) }),
        { statusDate: '2026-09-01' },
      ),
    );
  });

  it('imports once, lands on the files page and offers the report', async () => {
    const { user, dataLayer, project } = renderImport({ projectCode: '003' });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([xer], 'north.xer'));
    const button = screen.getByRole('button', { name: 'Import' });
    act(() => {
      button.click();
      button.click();
    });
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    expect(importSchedule).toHaveBeenCalledTimes(1);
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      name: 'North Plant',
      code: 'NTH-A',
      statusDate: '2026-10-15',
      activityCount: 6,
      sourceProjectCode: 'NTH-A',
      mapping: { sourceProjectId: '101' },
      calculationMode: 'as_imported',
    });
    expect(submitted.dataStored).toBeInstanceOf(Blob);
    expect(submitted.dataStored.size).toBeGreaterThan(0);
    const created = await importSchedule.mock.results[0]!.value;
    const loaded = await dataLayer.repository.getScheduleDocument(created.id);
    expect(loaded.dataRevision).toBe(1);
    expect(loaded.document?.activities).toHaveLength(6);
    expect(loaded.document?.activities[0]?.code).toBe('A1000');
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/w/${project!.workspaceId}/p/${project!.id}/files`,
    );
    await user.click(screen.getByRole('button', { name: 'View report' }));
    expect(screen.getByTestId('dialog')).toHaveTextContent('importReport');
  });

  it('shows a taken code under Code', async () => {
    const { user, dataLayer } = renderImport({ projectCode: '003' });
    dataLayer.repository.importSchedule = () =>
      Promise.reject(new RepositoryError('conflict', 'This code is already used in this project.'));
    await toReview(user, new File([xer], 'north.xer'));
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText('This code is already used in this project.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Code')).toHaveFocus());
  });

  it('names what blocks Import when every schedule has errors', async () => {
    const broken = new TextEncoder().encode(
      'ERMHDR\t20.12\n%T\tPROJECT\n%F\tproj_id\tproj_short_name\n%R\t1\tP1\n%R\t2\tP2\n%E\n',
    );
    const { user } = renderImport({ projectCode: '003' });
    await toReview(user, new File([broken], 'empty.xer'));
    expect(
      screen.getAllByText(
        "Fix the errors before importing. This schedule can't be imported as it is.",
      ).length,
    ).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose at least one schedule to import.',
    );
  });

  it('refuses to import a single schedule with errors', async () => {
    const duplicate = new TextEncoder().encode('Code,Name\nA1,One\nA1,Two\n');
    const { user } = renderImport({ projectCode: '003' });
    await toReview(user, new File([duplicate], 'dup.csv'));
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Fix the errors before importing. This schedule can't be imported as it is.",
    );
  });

  it('keeps Import disabled while the checks run again and imports what was checked', async () => {
    const gated = gatedClient();
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => gated.client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([xer], 'north.xer'));
    gated.hold();
    const date = screen.getByLabelText('Status date');
    await user.clear(date);
    await user.type(date, '2026-09-01');
    await waitFor(() =>
      expect(gated.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceProjectId: '101' }),
        { statusDate: '2026-09-01' },
      ),
    );
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.getByText('0 errors · 4 warnings · 3 notes')).toBeInTheDocument();
    await act(async () => gated.release());
    const button = await screen.findByRole('button', { name: 'Import' });
    expect(button).toBeEnabled();
    expect(screen.getByText('0 errors · 6 warnings · 2 notes')).toBeInTheDocument();
    await user.click(button);
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    expect(importSchedule).toHaveBeenCalledTimes(1);
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      statusDate: '2026-09-01',
      mapping: { sourceProjectId: '101' },
    });
    expect(submitted.report.statusDate).toEqual({ date: '2026-09-01', time: null, source: 'user' });
    expect(submitted.report.issueTotals).toEqual({ error: 0, warning: 6, info: 2 });
  });

  it('stores the activity-code field only with its analysis', async () => {
    const gated = gatedClient();
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => gated.client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([depotWithShiftedIds()], 'depot.xml'));
    gated.hold();
    await user.click(screen.getByLabelText('Activity codes'));
    await user.click(await screen.findByRole('option', { name: 'ID' }));
    await waitFor(() =>
      expect(gated.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ activityCodeField: 'ID' }),
        { statusDate: null },
      ),
    );
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    await act(async () => gated.release());
    expect(await screen.findByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByLabelText('Activity codes')).not.toHaveTextContent('Unique ID');
    expect(
      screen.getByText('IDs change when rows are inserted, so later updates may not match.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      statusDate: '2026-03-20',
      activityCount: 6,
      mapping: { activityCodeField: 'ID' },
    });
    expect(submitted.report.activityCodeField).toBe('ID');
    const created = await importSchedule.mock.results[0]!.value;
    const loaded = await dataLayer.repository.getScheduleDocument(created.id);
    expect(loaded.document?.activities.slice(0, 3).map((a) => a.code)).toEqual([
      '102',
      '103',
      '104',
    ]);
  });

  it('keeps the analyzed mapping when a re-check fails', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([depotWithShiftedIds()], 'depot.xml'));
    analyze.mockRejectedValueOnce(new Error('The parser stopped.'));
    await user.click(screen.getByLabelText('Activity codes'));
    await user.click(await screen.findByRole('option', { name: 'ID' }));
    expect(await screen.findByText('The parser stopped.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted.mapping.activityCodeField).toBe('UID');
    expect(submitted.report.activityCodeField).toBe('UID');
    const created = await importSchedule.mock.results[0]!.value;
    const loaded = await dataLayer.repository.getScheduleDocument(created.id);
    expect(loaded.document?.activities.slice(0, 3).map((a) => a.code)).toEqual(['2', '3', '4']);
  });

  it('shows a refused re-check and keeps the analyzed mapping', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([depotWithShiftedIds()], 'depot.xml'));
    analyze.mockResolvedValueOnce({ kind: 'refused', message: 'Refused for the test.' });
    await user.click(screen.getByLabelText('Activity codes'));
    await user.click(await screen.findByRole('option', { name: 'ID' }));
    expect(await screen.findByText('Refused for the test.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted.mapping.activityCodeField).toBe('UID');
    expect(submitted.report.activityCodeField).toBe('UID');
    const created = await importSchedule.mock.results[0]!.value;
    const loaded = await dataLayer.repository.getScheduleDocument(created.id);
    expect(loaded.document?.activities.slice(0, 3).map((a) => a.code)).toEqual(['2', '3', '4']);
  });

  it('checks a row without a file status date against the project date when it is chosen', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({
      projectCode: '003',
      projectStatusDate: '2026-10-15',
      client: () => client,
    });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([annexWithoutStatusDate()], 'north.xer'));
    const table = screen.getByRole('table', { name: 'Projects in this file' });
    expect(within(table).getByText('0 errors · 2 warnings')).toBeInTheDocument();
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-B · North Annex' }));
    await waitFor(() =>
      expect(analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceProjectId: '102' }),
        { statusDate: '2026-10-15' },
      ),
    );
    expect(await screen.findByText('0 errors · 4 warnings · 2 notes')).toBeInTheDocument();
    expect(within(table).queryByText('0 errors · 2 warnings')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Status date')).toHaveValue('');
    expect(
      screen.getByText("Not in the file. Leave it empty to use the project's status date."),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Checks' })).getByText(
        'Actual dates after the status date',
      ).nextElementSibling,
    ).toHaveTextContent('2 findings');
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      code: 'NTH-B',
      statusDate: null,
      activityCount: 3,
      sourceProjectCode: 'NTH-B',
      mapping: { sourceProjectId: '102' },
    });
    expect(submitted.report.statusDate).toEqual({ date: '2026-10-15', time: null, source: 'user' });
    expect(submitted.report.issueTotals).toEqual({ error: 0, warning: 4, info: 2 });
  });

  it('resets a row to its file status date when it is chosen again', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({
      projectCode: '003',
      projectStatusDate: '2026-10-15',
      client: () => client,
    });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([annexWithoutStatusDate()], 'north.xer'));
    const date = screen.getByLabelText('Status date');
    await user.clear(date);
    await user.type(date, '2026-09-01');
    expect(await screen.findByText('0 errors · 6 warnings · 2 notes')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Projects in this file' });
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-B · North Annex' }));
    expect(await screen.findByText('0 errors · 4 warnings · 2 notes')).toBeInTheDocument();
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-A · North Plant' }));
    await waitFor(() =>
      expect(analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceProjectId: '101' }),
        { statusDate: null },
      ),
    );
    expect(await screen.findByText('0 errors · 4 warnings · 3 notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Status date')).toHaveValue('2026-10-15');
    expect(screen.getByText('From the file')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      code: 'NTH-A',
      statusDate: '2026-10-15',
      mapping: { sourceProjectId: '101' },
    });
    expect(submitted.report.statusDate).toEqual({
      date: '2026-10-15',
      time: '08:00',
      source: 'file',
    });
  });

  it('keeps the project date when the encoding changes', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({
      projectCode: '003',
      projectStatusDate: '2026-10-15',
      client: () => client,
    });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([annexWithoutStatusDate()], 'north.xer'));
    await user.click(screen.getByRole('radio', { name: 'Use NTH-B · North Annex' }));
    expect(await screen.findByText('0 errors · 4 warnings · 2 notes')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Text encoding'));
    await user.click(await screen.findByRole('option', { name: 'Turkish (Windows-1254)' }));
    await waitFor(() =>
      expect(analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceProjectId: '102', encoding: 'windows-1254' }),
        { statusDate: '2026-10-15' },
      ),
    );
    expect(analyze).toHaveBeenCalledWith(
      expect.objectContaining({ sourceProjectId: '101', encoding: 'windows-1254' }),
      { statusDate: null },
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Text encoding')).toHaveTextContent('Turkish (Windows-1254)'),
    );
    expect(screen.getByText('0 errors · 4 warnings · 2 notes')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted.mapping).toMatchObject({ encoding: 'windows-1254', sourceProjectId: '102' });
    expect(submitted.report.statusDate).toEqual({ date: '2026-10-15', time: null, source: 'user' });
    expect(submitted.report.encoding).toEqual({ name: 'windows-1254', detectedBy: 'user' });
  });

  it('puts the status date back to the checked one when a chosen row fails its re-check', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({
      projectCode: '003',
      projectStatusDate: '2026-10-15',
      client: () => client,
    });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([annexWithoutStatusDate()], 'north.xer'));
    const date = screen.getByLabelText('Status date');
    await user.clear(date);
    await user.type(date, '2026-09-01');
    expect(await screen.findByText('0 errors · 6 warnings · 2 notes')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Projects in this file' });
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-B · North Annex' }));
    expect(await screen.findByText('0 errors · 4 warnings · 2 notes')).toBeInTheDocument();
    analyze.mockRejectedValueOnce(new Error('The parser stopped.'));
    await user.click(within(table).getByRole('radio', { name: 'Use NTH-A · North Plant' }));
    expect(await screen.findByText('The parser stopped.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByLabelText('Status date')).toHaveValue('2026-09-01');
    expect(screen.getByText('0 errors · 6 warnings · 2 notes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      code: 'NTH-A',
      statusDate: '2026-09-01',
      mapping: { sourceProjectId: '101' },
    });
    expect(submitted.report.statusDate).toEqual({ date: '2026-09-01', time: null, source: 'user' });
    expect(submitted.report.issueTotals).toEqual({ error: 0, warning: 6, info: 2 });
  });

  it('puts the status date back to the checked one when its re-check is refused', async () => {
    const client = realClient();
    const analyze = vi.spyOn(client, 'analyze');
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([xer], 'north.xer'));
    analyze.mockResolvedValueOnce({ kind: 'refused', message: 'Refused for the test.' });
    fireEvent.change(screen.getByLabelText('Status date'), { target: { value: '2026-08-01' } });
    expect(await screen.findByText('Refused for the test.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByLabelText('Status date')).toHaveValue('2026-10-15');
    expect(screen.getByText('From the file')).toBeInTheDocument();
    expect(screen.getByText('0 errors · 4 warnings · 3 notes')).toBeInTheDocument();
    // The field is unedited again, so the next re-check keeps the file's own date.
    await user.click(screen.getByLabelText('Text encoding'));
    await user.click(await screen.findByRole('option', { name: 'Turkish (Windows-1254)' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Text encoding')).toHaveTextContent('Turkish (Windows-1254)'),
    );
    expect(analyze).toHaveBeenCalledWith(
      expect.objectContaining({ sourceProjectId: '101', encoding: 'windows-1254' }),
      { statusDate: null },
    );
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      statusDate: '2026-10-15',
      mapping: { sourceProjectId: '101' },
    });
    expect(submitted.report.statusDate).toEqual({
      date: '2026-10-15',
      time: '08:00',
      source: 'file',
    });
  });

  it('keeps Back available while the checks run again and ignores their late answer', async () => {
    const gated = gatedClient();
    const { user } = renderImport({ projectCode: '003', client: () => gated.client });
    await toReview(user, new File([depotWithShiftedIds()], 'depot.xml'));
    gated.hold();
    await user.click(screen.getByLabelText('Activity codes'));
    await user.click(await screen.findByRole('option', { name: 'ID' }));
    await waitFor(() =>
      expect(gated.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ activityCodeField: 'ID' }),
        { statusDate: null },
      ),
    );
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back).toBeEnabled();
    await user.click(back);
    const dialog = screen.getByRole('dialog', { name: 'Import schedule' });
    expect(dialog).toHaveAccessibleDescription(
      'Upload a schedule exported from your planning tool.',
    );
    const calls = gated.analyze.mock.calls.length;
    await act(async () => gated.release());
    await waitFor(() =>
      expect(gated.analyze.mock.settledResults[calls - 1]?.type).toBe('fulfilled'),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(dialog).toHaveAccessibleDescription(
      'Upload a schedule exported from your planning tool.',
    );
    const next = screen.getByRole('button', { name: 'Next' });
    expect(next).toBeEnabled();
    await user.click(next);
    await screen.findByText('Check what will be imported.');
    expect(gated.analyze).toHaveBeenLastCalledWith(
      expect.objectContaining({ activityCodeField: 'UID' }),
      { statusDate: null },
    );
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
  });

  it('keeps the newest change when an older re-check answers after it', async () => {
    const ordered = orderedClient();
    const { user, dataLayer } = renderImport({ projectCode: '003', client: () => ordered.client });
    const importSchedule = vi.spyOn(dataLayer.repository, 'importSchedule');
    await toReview(user, new File([depotWithShiftedIds()], 'depot.xml'));
    expect(screen.getByText('0 errors · 0 warnings · 2 notes')).toBeInTheDocument();
    const lastCall = () => ordered.analyze.mock.calls.length - 1;
    ordered.hold();
    // The older change: the activity-code field.
    await user.click(screen.getByLabelText('Activity codes'));
    await user.click(await screen.findByRole('option', { name: 'ID' }));
    await waitFor(() =>
      expect(ordered.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ activityCodeField: 'ID' }),
        { statusDate: null },
      ),
    );
    const older = lastCall();
    // The newer change: the status date, checked with the mapping still in force.
    const date = screen.getByLabelText('Status date');
    fireEvent.change(date, { target: { value: '2026-03-01' } });
    await waitFor(() =>
      expect(ordered.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ activityCodeField: 'UID' }),
        { statusDate: '2026-03-01' },
      ),
    );
    const newer = lastCall();
    await ordered.release(newer);
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByText('0 errors · 2 warnings · 1 notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    // A third change is pending when the older answer arrives.
    fireEvent.change(date, { target: { value: '2026-04-30' } });
    await waitFor(() =>
      expect(ordered.analyze).toHaveBeenLastCalledWith(
        expect.objectContaining({ activityCodeField: 'UID' }),
        { statusDate: '2026-04-30' },
      ),
    );
    const newest = lastCall();
    await ordered.release(older);
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    expect(screen.getByText('0 errors · 2 warnings · 1 notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    await ordered.release(newest);
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled();
    expect(screen.getByText('0 errors · 0 warnings · 1 notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Activity codes')).toHaveTextContent('Unique ID');
    await user.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Schedule imported')).toBeInTheDocument();
    expect(importSchedule).toHaveBeenCalledTimes(1);
    const submitted = importSchedule.mock.calls[0]![0];
    expect(submitted).toMatchObject({
      statusDate: '2026-04-30',
      mapping: { activityCodeField: 'UID' },
    });
    expect(submitted.report.activityCodeField).toBe('UID');
    expect(submitted.report.statusDate).toEqual({ date: '2026-04-30', time: null, source: 'user' });
    expect(submitted.report.issueTotals).toEqual({ error: 0, warning: 0, info: 1 });
  });
});
