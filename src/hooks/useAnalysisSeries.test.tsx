import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataLayerProvider } from '@/data/DataLayerProvider';
import type { ID, Schedule } from '@/data/types';
import { solve as engineSolve } from '@/engine';
import * as engineClient from '@/engine/client';
import { useAnalysisSeries } from '@/hooks/useAnalysisSeries';
import { loadScheduleDocument } from '@/hooks/useScheduleDocument';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';
import { createTestDataLayer, makeImportScheduleInput, type TestDataLayer } from '@/test/fakes';

let dataLayer: TestDataLayer;
let harborId: ID;
let wrapper: (props: { children: ReactNode }) => ReactNode;

beforeEach(() => {
  dataLayer = createTestDataLayer({ now: new Date('2026-11-25T12:00:00') });
  harborId = dataLayer.store.read().projects.find((p) => p.code === '003')!.id;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  wrapper = function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <DataLayerProvider value={dataLayer}>{children}</DataLayerProvider>
      </QueryClientProvider>
    );
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAnalysisSeries (R1–R4, R25)', () => {
  it("loads Harbor's baseline and both updates (R1, R2, R25)", async () => {
    const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.members.map((m) => [m.schedule.code, m.isReference])).toEqual([
      ['BL-01', true],
      ['UP-01', false],
      ['UP-02', false],
    ]);
    expect(result.current.leftOut).toEqual([]);
    expect(result.current.notices).toEqual([]);
    expect(result.current.progress).toEqual({ done: 3, total: 3 });
    expect(result.current.analysisCalendar?.id).toBe('cal:standard');
    expect(result.current.movements[0]).toBe(0);
    expect(result.current.movements[2]).toBeLessThan(0);
  });

  it("fails only when the schedule list can't be read", async () => {
    vi.spyOn(dataLayer.repository, 'listSchedules').mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('error'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });

  it('starts no engine after the page closes while members load (R25)', async () => {
    const createClient = vi.spyOn(engineClient, 'createEngineClient');
    const read = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    const resumes: Array<() => void> = [];
    let loads = 0;
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockImplementation(async (scheduleId) => {
      loads += 1;
      const load = loads;
      const stored = await read(scheduleId);
      await new Promise<void>((resume) => resumes.push(resume));
      if (load !== 2 || stored.document === null) return stored;
      // The second member was calculated before it was saved, so it goes straight to its digest.
      const solved = engineSolve(stored.document, { calculatedAt: '2026-01-01T00:00:00.000Z' });
      if (!solved.ok) throw new Error(solved.error.message);
      return { ...stored, document: { ...stored.document, computed: solved.summary } };
    });
    const { unmount } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(resumes).toHaveLength(2));
    unmount();
    resumes.forEach((resume) => resume());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loads).toBe(2);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('leaves out a member the engine fails on, with its message (R2)', async () => {
    const { result } = renderHook(
      () =>
        useAnalysisSeries(harborId, {
          ...useScheduleEngine(),
          versionDigest: () => Promise.reject(new Error('The engine stopped.')),
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.members).toEqual([]);
    expect(result.current.leftOut.map((l) => [l.schedule.code, l.reason])).toEqual([
      ['BL-01', { kind: 'not_calculated', message: 'The engine stopped.' }],
      ['UP-01', { kind: 'not_calculated', message: 'The engine stopped.' }],
      ['UP-02', { kind: 'not_calculated', message: 'The engine stopped.' }],
    ]);
  });

  it('reads movements the engine fails on as missing, and stays ready (R8)', async () => {
    const { result } = renderHook(
      () =>
        useAnalysisSeries(harborId, {
          ...useScheduleEngine(),
          finishMovements: () => Promise.reject(new Error('The engine stopped.')),
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.members).toHaveLength(3);
    expect(result.current.movements).toEqual([null, null, null]);
  });

  it('notes the cap before any other notice (R3)', async () => {
    const rows = await dataLayer.repository.listSchedules(harborId);
    const baseline = rows.find((s) => s.code === 'BL-01')!;
    const updates = Array.from({ length: 60 }, (_, index): Schedule => ({
      ...baseline,
      id: `blank-${index + 1}`,
      code: `UP-${index + 1}`,
      name: `Update ${index + 1}`,
      baseline: 'none',
      updateNumber: index + 1,
      source: 'blank',
      sourceFormat: null,
      hasScheduleData: false,
      dataRevision: 0,
    }));
    vi.spyOn(dataLayer.repository, 'listSchedules').mockResolvedValue([baseline, ...updates]);
    const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.candidates).toBe(60);
    expect(result.current.leftOut[0]).toMatchObject({
      schedule: { code: 'UP-2' },
      reason: { kind: 'no_activities' },
    });
    expect(result.current.notices).toEqual([{ kind: 'capped' }]);
  });

  it("notes the cap before the members' own notices (R3)", async () => {
    const rows = await dataLayer.repository.listSchedules(harborId);
    const baseline = rows.find((s) => s.code === 'BL-01')!;
    const updates = Array.from({ length: 60 }, (_, index): Schedule => ({
      ...baseline,
      id: `blank-${index + 1}`,
      code: `UP-${index + 1}`,
      name: `Update ${index + 1}`,
      baseline: 'none',
      updateNumber: index + 1,
      source: 'blank',
      sourceFormat: null,
      hasScheduleData: false,
      dataRevision: 0,
    }));
    vi.spyOn(dataLayer.repository, 'listSchedules').mockResolvedValue([
      { ...baseline, statusDate: '2020-01-01' },
      ...updates,
    ]);
    const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.notices.map((notice) => notice.kind)).toEqual([
      'capped',
      'status_date_moved',
    ]);
    expect(result.current.notices[1]).toMatchObject({
      name: baseline.name,
      to: '2020-01-01T08:00',
    });
  });

  it("uses the latest member's default calendar as the analysis calendar (R6)", async () => {
    const up02 = (await dataLayer.repository.listSchedules(harborId)).find(
      (s) => s.code === 'UP-02',
    )!;
    const read = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockImplementation(async (scheduleId) => {
      const stored = await read(scheduleId);
      if (scheduleId !== up02.id || stored.document === null) return stored;
      // Every Harbor member uses cal:standard; the latest one gets a default calendar of its own.
      const standard = stored.document.calendars.find((c) => c.id === 'cal:standard')!;
      return {
        ...stored,
        document: {
          ...stored.document,
          calendars: [
            ...stored.document.calendars,
            { ...standard, id: 'cal:six-day', name: 'Six-day' },
          ],
          settings: { ...stored.document.settings, defaultCalendarId: 'cal:six-day' },
        },
      };
    });
    const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.members.map((m) => m.digest.defaultCalendar.id)).toEqual([
      'cal:standard',
      'cal:standard',
      'cal:six-day',
    ]);
    expect(result.current.analysisCalendar?.id).toBe('cal:six-day');
  });
});

/** An import whose snapshot was never stored, with or without its mapping. */
async function unmaterializedImport(options: { withMapping: boolean }) {
  const metro = dataLayer.store.read().projects.find((p) => p.code === '002')!;
  const imported = await dataLayer.repository.importSchedule(
    await makeImportScheduleInput(metro.id),
  );
  dataLayer.store.write((db) => {
    const row = db.schedules.find((s) => s.id === imported.id)!;
    row.dataFilePath = null;
    row.dataRevision = 0;
    if (!options.withMapping) row.importMapping = null;
  });
  return (await dataLayer.repository.listSchedules(metro.id)).find((s) => s.id === imported.id)!;
}

describe("loadScheduleDocument, the members' loader (R2)", () => {
  it('builds a blank document for a blank schedule without data, at revision 0', async () => {
    const tower = dataLayer.store.read().projects.find((p) => p.code === '001')!;
    const [main] = await dataLayer.repository.listSchedules(tower.id);
    expect(main).toMatchObject({ source: 'blank', hasScheduleData: false });
    const loaded = await loadScheduleDocument(dataLayer.repository, main!);
    expect(loaded.dataRevision).toBe(0);
    expect(loaded.document.activities).toEqual([]);
  });

  it('parses an import without data in memory and never stores it', async () => {
    const schedule = await unmaterializedImport({ withMapping: true });
    const materialize = vi.spyOn(dataLayer.repository, 'materializeScheduleDocument');
    const save = vi.spyOn(dataLayer.repository, 'saveScheduleDocument');
    const loaded = await loadScheduleDocument(dataLayer.repository, schedule);
    expect(loaded.dataRevision).toBe(0);
    expect(loaded.document.activities).toHaveLength(6);
    expect(materialize).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect((await dataLayer.repository.getScheduleDocument(schedule.id)).document).toBeNull();
  });

  it("fills a stored activity's missing duration % as the editor does (Release 1 R4)", async () => {
    const [stored] = (await dataLayer.repository.listSchedules(harborId)).filter(
      (schedule) => schedule.hasScheduleData,
    );
    const saved = await dataLayer.repository.getScheduleDocument(stored!.id);
    const [first, ...rest] = saved.document!.activities;
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockResolvedValue({
      ...saved,
      document: {
        ...saved.document!,
        activities: [{ ...first!, percent: { ...first!.percent, duration: null } }, ...rest],
      },
    });
    const loaded = await loadScheduleDocument(dataLayer.repository, stored!);
    expect(loaded.document.activities[0]!.percent.duration).not.toBeNull();
  });

  it('fails for an import without a mapping', async () => {
    const schedule = await unmaterializedImport({ withMapping: false });
    await expect(loadScheduleDocument(dataLayer.repository, schedule)).rejects.toThrow(
      'Import mapping is unavailable for this schedule.',
    );
  });
});
