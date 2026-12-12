import { afterEach, describe, expect, it, vi } from 'vitest';
import { solve } from '@/engine';
import type { ProgressCurves, ProgressCurvesInput } from '@/data/schedule-types';
import { createEngineClient, EngineClientError, type WorkerLike } from '@/engine/client';
import { progressCurves } from '@/engine/analysis/curves';
import { splitPeriod } from '@/engine/analysis/split';
import { calculatedDocument, importedActivity, importedDocument } from '@/engine/analysis/testing';
import { compareSchedules } from '@/engine/compare';
import { progressAsPlanned } from '@/engine/progress-update';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';

function fakeWorker(): WorkerLike & { sent: unknown[]; terminated: boolean } {
  const w: WorkerLike & { sent: unknown[]; terminated: boolean } = {
    sent: [],
    terminated: false,
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(msg) {
      this.sent.push(msg);
    },
    terminate() {
      this.terminated = true;
    },
  };
  return w;
}

afterEach(() => vi.useRealTimers());

describe('engine client', () => {
  it('solves, caches for traceDrivingPath and computes rollups via in-thread fallback', async () => {
    const client = createEngineClient({ createWorker: () => null });
    const doc = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({ id: 'a', code: 'A10', wbsId: 'w1' }),
        makeActivity({ id: 'b', code: 'A20', wbsId: 'w1' }),
      ],
      relationships: [makeRelationship({ id: 'r1', predecessorId: 'a', successorId: 'b' })],
    });
    await expect(client.traceDrivingPath('b')).rejects.toMatchObject({
      code: 'failed',
      message: 'No calculated schedule available.',
    });

    const res = await client.solve(doc, { calculatedAt: '2026-01-05T08:00:00.000Z' });
    expect(res.ok).toBe(true);
    const path = await client.traceDrivingPath('b');
    expect(path.activityIds).toEqual(['b', 'a']);
    expect(path.relationshipIds).toEqual(['r1']);
    expect(path.hops).toBe(1);

    const rollups = await client.rollup(doc, res.ok ? res.summary : null);
    expect(rollups.w1?.activityCount).toBe(2);
    client.dispose();
  });

  it('times out and terminates a hung worker, ignores stale replies after cancel, and rejects on dispose', async () => {
    vi.useFakeTimers();
    const workers: Array<ReturnType<typeof fakeWorker>> = [];
    const client = createEngineClient({
      createWorker: () => {
        const w = fakeWorker();
        workers.push(w);
        return w;
      },
      watchdogMs: 500,
    });
    const doc = makeDocument();
    const pending = client.solve(doc, { calculatedAt: '2026-01-05T08:00:00.000Z' });
    const rejection = expect(pending).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(501);
    await rejection;
    expect(workers[0]!.terminated).toBe(true);

    const p2 = client.solve(doc, { calculatedAt: '2026-01-05T08:00:00.000Z' });
    expect(workers).toHaveLength(2);
    client.cancel();
    await expect(p2).rejects.toBeInstanceOf(EngineClientError);
    await expect(p2).rejects.toMatchObject({ code: 'cancelled' });
    expect(workers[1]!.terminated).toBe(true);

    // Worker error rejects pending and resets transport cleanly
    const p3 = client.solve(doc, { calculatedAt: '2026-01-05T08:00:00.000Z' });
    workers[2]!.onerror?.({ message: 'Worker crashed' });
    await expect(p3).rejects.toMatchObject({ code: 'failed', message: 'Worker crashed' });

    client.dispose();
    await expect(
      client.solve(doc, { calculatedAt: '2026-01-05T08:00:00.000Z' }),
    ).rejects.toMatchObject({
      code: 'disposed',
    });
  });

  it('progresses activities as planned via the in-thread fallback (R13)', async () => {
    const base = makeDocument({
      activities: [
        makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
        makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
        makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
        makeActivity({ id: 'm', code: 'M', type: 'finish_milestone' }),
      ],
      relationships: [
        makeRelationship({ predecessorId: 'a', successorId: 'b' }),
        makeRelationship({ predecessorId: 'b', successorId: 'c' }),
        makeRelationship({ predecessorId: 'a', successorId: 'm' }),
      ],
    });
    const solved = solve(base, { calculatedAt: '2026-01-01T00:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    const doc = { ...base, computed: solved.summary };
    const client = createEngineClient({ createWorker: () => null });
    await expect(client.progressAsPlanned(doc, 'all', '2026-01-14T08:00')).resolves.toEqual(
      progressAsPlanned(doc, 'all', '2026-01-14T08:00'),
    );
    client.dispose();
  });

  it('compares a schedule with another via the in-thread fallback (R15–R18)', async () => {
    const calculated = (durations: Record<string, number>) => {
      const ids = Object.keys(durations);
      const base = makeDocument({
        activities: ids.map((id) =>
          makeActivity({ id, code: id.toUpperCase(), originalDuration: durations[id] }),
        ),
        relationships: ids
          .slice(1)
          .map((id, i) => makeRelationship({ predecessorId: ids[i]!, successorId: id })),
      });
      const solved = solve(base, { calculatedAt: '2026-01-01T00:00:00.000Z' });
      if (!solved.ok) throw new Error(solved.error.message);
      return { ...base, computed: solved.summary };
    };
    const current = calculated({ a: 2400, b: 2400, c: 2400 });
    const baseline = calculated({ a: 2400, b: 1920, c: 2400 });
    const client = createEngineClient({ createWorker: () => null });
    await expect(client.compare(current, baseline)).resolves.toEqual(
      compareSchedules(current, baseline),
    );
    client.dispose();
  });

  it('splits a period in-thread (Release 2 R13)', async () => {
    const from = calculatedDocument(
      makeDocument({
        settings: { ...makeDocument().settings, statusDate: '2026-01-05T08:00' },
        activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })],
      }),
    );
    const to = calculatedDocument({
      ...from,
      settings: { ...from.settings, statusDate: '2026-01-06T08:00' },
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          originalDuration: 2400,
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          remainingDuration: 2400,
        }),
      ],
    });
    const calendar = from.calendars[0]!;
    const client = createEngineClient({ createWorker: () => null });
    const split = await client.splitPeriod(from, to, calendar, '2026-01-20T00:00:00.000Z');
    expect(split).toEqual(splitPeriod(from, to, calendar, '2026-01-20T00:00:00.000Z'));
    expect(split).toMatchObject({ ok: true, progress: -480, planChanges: 0 });
    client.dispose();
  });

  it('returns the split from a worker reply (Release 2 R13)', async () => {
    const worker = fakeWorker();
    const client = createEngineClient({ createWorker: () => worker });
    const doc = makeDocument();
    const pending = client.splitPeriod(doc, doc, doc.calendars[0]!, '2026-01-20T00:00:00.000Z');
    const request = worker.sent[0] as { id: number; op: string };
    expect(request.op).toBe('splitPeriod');
    const split = { ok: true as const, progress: 480, planChanges: -960, engineFinishGap: 0 };
    worker.onmessage?.({ data: { id: request.id, ok: true, op: 'splitPeriod', split } });
    await expect(pending).resolves.toEqual(split);
    client.dispose();
  });

  it('draws the progress curves in-thread (Release 2 R18–R22)', async () => {
    const document = importedDocument('2026-01-07T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
    ]);
    const input: ProgressCurvesInput = {
      reference: document,
      to: document,
      points: [],
      analysisCalendar: document.calendars[0]!,
    };
    const client = createEngineClient({ createWorker: () => null });
    const curves = await client.progressCurves(input);
    expect(curves).toEqual(progressCurves(input));
    expect(curves).toMatchObject({ totalWeight: 2400, deviation: { plannedEarly: 40 } });
    client.dispose();
  });

  it('returns the progress curves from a worker reply (Release 2 R18–R22)', async () => {
    const worker = fakeWorker();
    const client = createEngineClient({ createWorker: () => worker });
    const doc = makeDocument();
    const pending = client.progressCurves({
      reference: doc,
      to: doc,
      points: [],
      analysisCalendar: doc.calendars[0]!,
    });
    const request = worker.sent[0] as { id: number; op: string };
    expect(request.op).toBe('progressCurves');
    const curves: ProgressCurves = {
      samples: [],
      hasLateDates: false,
      totalWeight: 0,
      forecastStart: null,
      deviation: null,
      members: [],
      bei: null,
      dueNotFinished: [],
      dueNotFinishedTotal: 0,
    };
    worker.onmessage?.({ data: { id: request.id, ok: true, op: 'progressCurves', curves } });
    await expect(pending).resolves.toEqual(curves);
    client.dispose();
  });

  it('digests a document in-thread (Release 2 §5.1)', async () => {
    const client = createEngineClient({ createWorker: () => null });
    const digest = await client.versionDigest(
      makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })] }),
    );
    expect(digest.activities.map((a) => a.key)).toEqual(['a']);
    client.dispose();
  });
});
