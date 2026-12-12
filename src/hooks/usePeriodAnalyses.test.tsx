import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataLayerProvider } from '@/data/DataLayerProvider';
import type { ID } from '@/data/types';
import * as engineClient from '@/engine/client';
import { useAnalysisPeriod } from '@/hooks/useAnalysisPeriod';
import { useAnalysisSeries } from '@/hooks/useAnalysisSeries';
import { usePeriodAnalysis, usePeriodSplit, useProgressCurves } from '@/hooks/usePeriodAnalyses';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';
import { createTestDataLayer, type TestDataLayer } from '@/test/fakes';

let dataLayer: TestDataLayer;
let harborId: ID;

beforeEach(() => {
  dataLayer = createTestDataLayer({ now: new Date('2026-11-25T12:00:00') });
  harborId = dataLayer.store.read().projects.find((p) => p.code === '003')!.id;
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The data layer and a fresh test QueryClient inside a `MemoryRouter` at `path`. */
function routerWrapper(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <DataLayerProvider value={dataLayer}>
          <MemoryRouter initialEntries={[path]} useTransitions={false}>
            {children}
          </MemoryRouter>
        </DataLayerProvider>
      </QueryClientProvider>
    );
  };
}

describe('the period hooks (R8, R13, R18–R22)', () => {
  it('analyses the default period, its split and the curves on the seed', async () => {
    const { result } = renderHook(
      () => {
        const engine = useScheduleEngine();
        const series = useAnalysisSeries(harborId, engine);
        const { from, to } = useAnalysisPeriod(series.members);
        return {
          period: usePeriodAnalysis(engine, series, from, to),
          split: usePeriodSplit(engine, series, from, to, true),
          curves: useProgressCurves(engine, series, to, true),
          idle: usePeriodSplit(engine, series, from, to, false),
        };
      },
      { wrapper: routerWrapper('/') },
    );
    await waitFor(() => expect(result.current.curves.status).toBe('ready'));
    await waitFor(() => expect(result.current.split.status).toBe('ready'));
    expect(result.current.period.analysis!.movement).toBeLessThan(0);
    expect(result.current.split.split).toMatchObject({ ok: true });
    expect(result.current.curves.curves!.members).toHaveLength(3);
    expect(result.current.idle.status).toBe('idle');
  });

  it('gives no curve point for a member without a status date (R2, R20)', async () => {
    const rows = await dataLayer.repository.listSchedules(harborId);
    const idOf = (code: string) => rows.find((s) => s.code === code)!.id;
    const up01 = idOf('UP-01');
    vi.spyOn(dataLayer.repository, 'listSchedules').mockResolvedValue(
      rows.map((s) => (s.id === up01 ? { ...s, statusDate: null } : s)),
    );
    const read = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockImplementation(async (scheduleId) => {
      const stored = await read(scheduleId);
      if (scheduleId !== up01 || stored.document === null) return stored;
      return {
        ...stored,
        document: {
          ...stored.document,
          settings: { ...stored.document.settings, statusDate: null },
        },
      };
    });
    const { result } = renderHook(
      () => {
        const engine = useScheduleEngine();
        const series = useAnalysisSeries(harborId, engine);
        const { to } = useAnalysisPeriod(series.members);
        return { series, curves: useProgressCurves(engine, series, to, true) };
      },
      { wrapper: routerWrapper('/') },
    );
    await waitFor(() => expect(result.current.curves.status).toBe('ready'));
    // UP-01 stays in the series with its % complete, but has no point on the curve.
    expect(result.current.series.members.map((m) => m.schedule.id)).toEqual([
      idOf('BL-01'),
      up01,
      idOf('UP-02'),
    ]);
    expect(result.current.series.members[1]!.digest.percentComplete).not.toBeNull();
    expect(result.current.curves.curves!.members.map((m) => m.scheduleId)).toEqual([
      idOf('BL-01'),
      idOf('UP-02'),
    ]);
  });

  it('starts no engine after the page closes while a document loads', async () => {
    const createClient = vi.spyOn(engineClient, 'createEngineClient');
    const { result, rerender, unmount } = renderHook(
      ({ enabled }: { enabled: boolean }) => {
        const engine = useScheduleEngine();
        const series = useAnalysisSeries(harborId, engine);
        const { from, to } = useAnalysisPeriod(series.members);
        return {
          period: usePeriodAnalysis(engine, series, from, to),
          split: usePeriodSplit(engine, series, from, to, enabled),
        };
      },
      { wrapper: routerWrapper('/'), initialProps: { enabled: false } },
    );
    await waitFor(() => expect(result.current.period.status).toBe('ready'));
    const clients = createClient.mock.calls.length;
    const read = dataLayer.repository.getScheduleDocument.bind(dataLayer.repository);
    const resumes: Array<() => void> = [];
    // The seed's documents were never calculated, so each one is calculated in memory once read.
    vi.spyOn(dataLayer.repository, 'getScheduleDocument').mockImplementation(async (scheduleId) => {
      const stored = await read(scheduleId);
      await new Promise<void>((resume) => resumes.push(resume));
      return stored;
    });
    rerender({ enabled: true });
    await waitFor(() => expect(resumes).toHaveLength(2));
    unmount();
    resumes.forEach((resume) => resume());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createClient).toHaveBeenCalledTimes(clients);
  });
});
