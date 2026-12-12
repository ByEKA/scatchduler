# Release 2 — Insight Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, tasks run through `.claude/workflows/plan-task.js` (see `docs/HANDOFF.md`).

**Goal:** The project Dashboard reads the primary baseline and every numbered update, and answers on one page, in plain sentences and in a PDF, three questions: how far the finish moved this period and why, what drives the finish now, and whether progress is where the baseline said it would be.

**Architecture:**
- **Engine.** Four pure modules in `src/engine/analysis/` (`digest`, `period`, `split`, `curves`) compute every figure. Calendar arithmetic stays in the engine. Five new worker requests reach them through `useScheduleEngine`.
- **Hooks.** `useAnalysisSeries` loads the series read-only, two schedules at a time, and calculates out-of-date members in memory (D15). It keeps one digest per member. The period hooks cache the period analysis, the split and the curves by member revisions.
- **Screen.** `DashboardPage` replaces the placeholder with four tabs. The charts are pure modules that draw through `Draw2D`: on a canvas on screen, and through `PdfDraw2D` in the analysis PDF.
- **Data.** No database change. The only stored change is the optional `savedStale` marker (R35).

**Tech Stack:** React 19, TypeScript (strict), Vite, Tailwind v4, TanStack Query, Vitest + Testing Library + fast-check, Playwright, `jspdf` 4.2.1 (present, lazy). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-09-insight-analytics-design.md` (R1–R35, D1–D19). Read the sections each task lists. The verification notes live in `docs/superpowers/plans/2026-12-09-insight-analytics-verification.md`.

## Global Constraints

- **`CLAUDE.md` applies in full**, including:
  - the layer rules 1–9;
  - query keys only from `src/hooks/query-keys.ts`;
  - `localStorage` only through `src/lib/storage.ts`;
  - no hard-coded colors outside the PDF light palettes;
  - `import type`, and no `enum`, `namespace` or `any`;
  - no `setState` in effects, and no `new Date()` during render (use `useNow()`).
- **UI copy** is English and sentence case, verbatim from the spec and this plan, with no exclamation marks.
- **Calendar arithmetic** (working time between dates) happens only in `src/engine/**`. Features get figures in minutes from hooks and format them with `formatWorkingDays` and the calendar's `hoursPerDay`. `src/engine/analysis/**` is pure (rule 9), and its tests run in the 4 engine time zones through `npm run test:engine:tz`.
- **Analysis types** live in `src/data/schedule-types.ts`, under a section headed `Insight analytics (Release 2)`. The engine may import only that file, `types.ts` and `schedule-dates.ts` from `src/data`.
- **Matching across members:** code, trimmed and lower-cased with `toLowerCase()`, first occurrence (R5). Exported as `codeKey` from `src/engine/compare.ts`.
- **Signs:**
  - Figures are working minutes, signed as in P6: negative means later or behind (R6).
  - Days are shown with `formatWorkingDays(minutes, hoursPerDay, { signed: true })`, so `-3 d` and `+2 d`.
  - Points are shown as `-8.4 pts` and `+2.0 pts`.
  - Signs use the ASCII hyphen-minus, as the grid and the Release 1 PDF do.
- **Dates** use `formatScheduleDate` (`DD.MM.YYYY`).
- **Storage:** the only new key is `ui.analysisMilestones.<projectId>`.
- **The Dashboard never writes.** Every member loads as a viewer would load it, and no analysis result is stored.
- **`jspdf` boundary:** `src/features/report/render-analysis-report.ts` joins the PDF report modules in `eslint.config.js`. It loads only through the `import()` calls in `src/features/report/export-pdf.ts`.
- **Commits** use this plan's exact subject lines and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Checks:**
  - every task: `npm run check`;
  - Task 1 and Tasks 9–14: also `npm run test:e2e`;
  - Task 14: also `npm run build && npm run check:workers`;
  - Task 15: also `npm run test:e2e:supabase`.

## Calls this plan makes

The spec leaves these open, or needs them made precise. They are this plan's calls, recorded here so reviewers treat them as intended. They are listed again in the verification notes for the owner.

1. **Reference fallback.** When the primary baseline can't be used (R2), the first usable member is the reference. This extends R1's rule for a project without a primary baseline.
2. **Schedule position (R22) at the edges:**
   - **A ≥ P(S):** T = the earliest t ≥ S with P(t) ≥ A, so a plan that is flat at A reads 0, not "behind".
   - **A < P(S) and A > 0:** T = the earliest t with P(t) ≥ A, as R22 says.
   - **A = 0 < P(S):** T = the last time P(t) is 0, which is the plan's start.
3. **Curve sampling range (R19).** It runs from the earliest of the reference's shown starts, To's shown starts and the members' status dates. It runs to the latest of the reference's late (or shown) finishes, To's forecast finish and the members' status dates. Member digests don't carry the shape of every activity, so their status dates stand in for "the members". Task 6 widened it (spec D24): it also takes in the reference's late starts and the start and end of every planned span.
4. **Singular forms.**
   - **Counts** (R11): the singular for 1, as in "1 duration change" and "1 logic change".
   - **Sentence 6** (R29): "1 is finished".
   - **Days**: "1 day".
5. **Grid colour.** `--chart-grid` is decorative, since the Table view carries the values. It is left out of `check:contrast`. The other seven chart tokens are checked at 3:1 against `--card`.
6. **Digest fields.**
   - Added beyond §5.1, for R28 and R6: the activity's `id`, its `elapsed` flag and the resolved calendar's `hoursPerDay`.
   - The digest holds the resolved `defaultCalendar` instead of `defaultCalendarId`.
7. **A fifth worker request, `finishMovements`.** The waterfall (R31 b) and "{n} vs baseline" (R27) need working time between forecast finishes, and only the engine may compute it.
8. **New copy:**
   - "Showing 200 of {n}." under "Due but not finished".
   - "Choose at least one page." in the export dialog.
   - "The PDF couldn't be created. Try again, or export fewer pages." when the export fails.
   - "No planned curve: the baseline has no activities with a duration."
   - "{name} has no status date, so there is no deviation to show."
   - "Estimating the split…"
   - "No activities match."
   - "Milestones ({n})".
   - Table captions, which equal each table's title.
9. **Critical-path lists (R16)** are ordered by "Finish now" ascending, then code; rows without a finish come last.
10. **"Show in schedule" (R28)** goes to `/w/{workspaceId}/p/{projectId}/schedule?scheduleId={id}&activity={activityId}`.
11. **Split failure copy (R13).** Besides the engine message, the split also says "The analysis calendar has no working time." or "A schedule in this period has no finish date."
12. **Duplicated full stops.** The left-out reason "it couldn't be calculated: {engine message}" drops the message's own final full stop, so the sentence never ends in "..".

## Tasks

| # | Task | Spec | Delivers for later tasks |
|---|---|---|---|
| 1 | Shared float rules, the analysis series and the seed's Update 1 | R1, R3–R5, §5.2 | `activityFloat`, `activityLateDates` in `schedule-dates.ts`; `selectAnalysisSeries`, `outOfOrderMembers`; seed variant `'update1'`, `seedDocumentVariant` |
| 2 | Saved before calculating | R35, D16 | `ComputedScheduleSummary.savedStale` |
| 3 | Engine: version digests | R5, R6, §5.1 | `versionDigest`, `VersionDigest`, `DigestActivity`, `codeKey`, `latestShownFinish`, `activityRollupPercent`, `src/engine/analysis/testing.ts`, engine request `versionDigest` |
| 4 | Engine: period analysis | R8, R10–R12, R15, R17, S2 a–b | `analyzePeriod`, `finishMovements`, `PeriodAnalysis`, requests `analyzePeriod` and `finishMovements` |
| 5 | Engine: progress and plan changes | R13, D11, D17, S2 c | `splitPeriod`, `PeriodSplit`, request `splitPeriod` |
| 6 | Engine: progress curves, schedule position and BEI | R18–R22, D18, S2 d–e | `progressCurves`, `ProgressCurves`, request `progressCurves` |
| 7 | Hooks: series, period analyses, period and milestones | R2–R4, R7, R9, R25, §5.3, D15 | `useAnalysisSeries`, `usePeriodAnalysis`, `usePeriodSplit`, `useProgressCurves`, `useAnalysisPeriod`, `useMilestoneChoice`, `loadScheduleDocument`, `AnalysisMember`, `AnalysisNotice` |
| 8 | Chart core | R30, R31, S3 | `drawLineChart`, `drawWaterfallChart`, `drawStackedBarChart`, `drawSplitBar`, `ChartTheme`, `LIGHT_CHART_THEME`, `ChartCanvas` |
| 9 | Dashboard shell | R2–R4 copy, R7, R23–R26 | `DashboardPage`, `DashboardData`, `labels.ts`, the tab shells |
| 10 | Overview | R9, R27, R29, R31 a | `buildInsights`, `overviewTiles`, `finishTrendSpec`, `seedDashboardData` |
| 11 | Delays | R11–R13, R28, R31 b–c, D19 | `driverRows`, `countItems`, `waterfallSpec`, `splitText`, `splitNote`, `scheduleLink`, the `activity` search parameter |
| 12 | Critical path | R15–R17, R31 d | `criticalRows`, `criticalSummary`, `criticalByUpdateSpec` |
| 13 | Progress | R18–R22, R31 e | `progressCurveSpec`, `deviationFigures`, `memberRows`, `dueRows` |
| 14 | Analysis PDF and the S4 e2e test | R32, R33, S4, S6 | `exportAnalysisPdf`, `analysisFileName`, `ExportAnalysisDialog` |
| 15 | Supabase e2e, guides and verification notes | R34, S5 | — |

## Review Focus

1. **A member without a status date, or a To without one.** The member stays in the finish trend and the periods, with the notice. To without a status date has no deviation, BEI or forecast, and sentences 5 and 6 don't show. Nothing throws or prints `NaN`. Tests:
   - Task 6: `returns no deviation, BEI or forecast without a status date`;
   - Task 10: `leaves out the progress sentences without a status date`.
2. **No working time, and missing finishes.**
   - When the analysis calendar has no working time, or a schedule has no finish, every project figure is `null` and shows "—".
   - Activity slips still use the activity's own calendar.
   - Tests: Task 4 `gives no movement when the analysis calendar has no working time`; Task 10 `shows a dash for figures that don't exist`.
3. **Code clashes across members.** Duplicate codes, codes that differ only in case or surrounding spaces, and activities in only one member are matched once and never crash. Tests:
   - Task 3: `keys activities by trimmed lower-cased code, first occurrence`;
   - Task 4: `matches a code that differs only in case and spaces`.
4. **A baseline without weight.** When every activity of the reference is a milestone or has an original duration of 0, there are no planned curve and no deviation, never `NaN`, and the Progress tab says so. Tests:
   - Task 6: `gives no planned curve when nothing has a duration`;
   - Task 13: `explains a baseline without weight`.
5. **An unusable primary baseline, and update numbers against status dates.**
   - When the primary baseline can't be used, the first usable member becomes the reference, and the left-out line names the baseline.
   - Status dates out of order produce the R4 notice.
   - Tests: Task 7 `uses the first usable member as the reference when the primary baseline can't be used`; Task 1 `names members whose status date is earlier than the previous one`.

---

### Task 1: Shared float rules, the analysis series and the seed's Update 1

**Spec:** §4.1 R1, R3, R4; §4.2 R5 (float, late dates); §5.1 (moved helpers); §5.2 (seed).

**Files:**
- Modify: `src/data/schedule-dates.ts`:
  - add `activityFloat`, moved unchanged from `src/features/schedule/rows.ts:70-97`;
  - add `activityLateDates`.
- Modify: `src/features/schedule/rows.ts` and `src/features/schedule/filters.ts`, which import `activityFloat` from `@/data/schedule-dates`.
- Create: `src/data/analysis-series.ts` and `src/data/analysis-series.test.ts`.
- Modify: `src/data/mock/seed.ts`:
  - the variant `'update1'`;
  - `seedDocumentVariant`;
  - Harbor's "Update 1" gets `seededSnapshot: true`.
- Modify: `src/data/mock/store.ts:110-120` and `integration/seed-loader.ts:225-236`, which choose the variant with `seedDocumentVariant`.
- Test: `src/data/schedule-dates.test.ts`, `src/data/mock/seed.test.ts`.

**Interfaces:**
- Produces:
  - `activityFloat(document: ScheduleDocument, computed: ComputedActivityResult | undefined, act: ScheduleActivity): { totalFloat: number | null; isCritical: boolean; isNearCritical: boolean }`, unchanged.
  - `activityLateDates(document: ScheduleDocument, activity: ScheduleActivity): ProgressDates`:
    - in Calculated mode, the solve's `lateStart` and `lateFinish` when the activity has a result;
    - otherwise `sourceDates.late.start` and `sourceDates.late.finish`;
    - otherwise `null`.
  - `interface AnalysisSeriesPlan { candidates: Schedule[]; capped: boolean }` and `selectAnalysisSeries(schedules: readonly Schedule[]): AnalysisSeriesPlan`.
  - `outOfOrderMembers(members: ReadonlyArray<{ name: string; statusDate: WallClock | null }>): Array<{ name: string; previousName: string }>`.
  - `makeSeedScheduleDocument(statusDate: ISODate | null, options?: { variant?: 'update' | 'baseline' | 'update1' }): ScheduleDocument`.
  - `seedDocumentVariant(schedule: Pick<Schedule, 'baseline' | 'updateNumber'>): 'update' | 'baseline' | 'update1'`.
- Pins:
  - **Reference (R1).** The first non-archived schedule with `baseline === 'primary'`, in list order.
  - **Updates.** Non-archived schedules with an `updateNumber`, the reference excluded, sorted by `updateNumber`, then `createdAt`, then `id`. Without a reference, the first update is the reference.
  - **Cap (R3).** With more than 60 candidates, they become the reference and the last 59 updates, and `capped` is `true`.
  - **R4.** Each member is compared with the nearest earlier member that has a status date. Members without one are skipped.
  - **`seedDocumentVariant`:**
    - `'baseline'` when `baseline !== 'none'`;
    - `'update1'` when `updateNumber === 1`;
    - `'update'` otherwise.
  - **The `'update1'` variant** is the `'update'` document with these changes:
    - A1010: `remainingDuration: 960` and `percent.duration: 33.3`;
    - A1020: `originalDuration` and `remainingDuration` 960;
    - A1030: `originalDuration` and `remainingDuration` 1440;
    - relationship `rel:00002` (A1010 → A1030): `type: 'FS'` and `lagMinutes: 0`.
  - Task 4 checks with the engine that this variant gives what S4 needs. If it doesn't, Task 4 changes only these values and records the change.

- [ ] **Step 1: Write the failing tests**

`src/data/analysis-series.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { outOfOrderMembers, selectAnalysisSeries } from '@/data/analysis-series';
import type { Schedule } from '@/data/types';

function row(code: string, overrides: Partial<Schedule> = {}): Schedule {
  return {
    id: code,
    projectId: 'p1',
    folderId: null,
    copiedFromId: null,
    name: code,
    code,
    notes: null,
    statusDate: null,
    source: 'blank',
    sourceFileName: null,
    sourceFormat: null,
    isCurrent: false,
    baseline: 'none',
    updateNumber: null,
    archivedAt: null,
    activityCount: 1,
    hasImportReport: false,
    hasImportMapping: false,
    lock: null,
    dataRevision: 1,
    hasScheduleData: true,
    calculationMode: 'calculated',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const ARCHIVED = '2026-02-01T00:00:00.000Z';

describe('selectAnalysisSeries (R1, R3)', () => {
  it('takes the primary baseline, then the numbered updates in update-number order', () => {
    const plan = selectAnalysisSeries([
      row('UP-02', { updateNumber: 2 }),
      row('BL-02', { baseline: 'baseline' }),
      row('BL-01', { baseline: 'primary' }),
      row('UP-01', { updateNumber: 1 }),
      row('WIP'),
      row('UP-00', { updateNumber: 0, archivedAt: ARCHIVED }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['BL-01', 'UP-01', 'UP-02']);
    expect(plan.capped).toBe(false);
  });

  it('lists a numbered primary baseline once, as the reference', () => {
    const plan = selectAnalysisSeries([
      row('UP-01', { updateNumber: 1 }),
      row('BL-01', { baseline: 'primary', updateNumber: 0 }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['BL-01', 'UP-01']);
  });

  it('takes the first numbered update as the reference without a usable primary baseline', () => {
    const plan = selectAnalysisSeries([
      row('BL-01', { baseline: 'primary', archivedAt: ARCHIVED }),
      row('UP-02', { updateNumber: 2 }),
      row('UP-01', { updateNumber: 1 }),
    ]);
    expect(plan.candidates.map((s) => s.code)).toEqual(['UP-01', 'UP-02']);
  });

  it('caps the series at the reference and the latest 59 updates', () => {
    const updates = Array.from({ length: 70 }, (_, i) =>
      row(`UP-${String(i + 1).padStart(2, '0')}`, { updateNumber: i + 1 }),
    );
    const plan = selectAnalysisSeries([row('BL-01', { baseline: 'primary' }), ...updates]);
    expect(plan.candidates).toHaveLength(60);
    expect(plan.candidates[0]!.code).toBe('BL-01');
    expect(plan.candidates[1]!.code).toBe('UP-12');
    expect(plan.candidates[59]!.code).toBe('UP-70');
    expect(plan.capped).toBe(true);
  });
});

describe('outOfOrderMembers (R4)', () => {
  it('names members whose status date is earlier than the previous one', () => {
    expect(
      outOfOrderMembers([
        { name: 'Baseline', statusDate: '2026-01-05T08:00' },
        { name: 'Update 1', statusDate: '2026-02-02T08:00' },
        { name: 'Update 2', statusDate: null },
        { name: 'Update 3', statusDate: '2026-01-26T08:00' },
      ]),
    ).toEqual([{ name: 'Update 3', previousName: 'Update 1' }]);
  });
});
```

Add to `src/data/schedule-dates.test.ts` (import `activityFloat` and `activityLateDates` from `@/data/schedule-dates`):
```ts
describe('activityFloat and activityLateDates (Release 2 R5)', () => {
  const imported = makeDocument({ settings: { ...makeDocument().settings, displayMode: 'as_imported' } });
  const source = {
    planned: { start: null, finish: null },
    early: { start: '2026-01-05T08:00', finish: '2026-01-09T17:00' },
    late: { start: '2026-01-12T08:00', finish: '2026-01-16T17:00' },
    remaining: { start: null, finish: null },
    totalFloat: 0,
    freeFloat: null,
  };

  it('reads the imported float against the thresholds and never marks completed work critical', () => {
    const act = makeActivity({ id: 'a', code: 'A', sourceDates: source });
    expect(activityFloat(imported, undefined, act)).toEqual({
      totalFloat: 0,
      isCritical: true,
      isNearCritical: false,
    });
    expect(activityFloat(imported, undefined, { ...act, status: 'completed' })).toEqual({
      totalFloat: 0,
      isCritical: false,
      isNearCritical: false,
    });
  });

  it('reads the imported late dates when nothing is calculated', () => {
    const act = makeActivity({ id: 'a', code: 'A', sourceDates: source });
    expect(activityLateDates(imported, act)).toEqual({
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    });
    expect(activityLateDates(imported, makeActivity({ id: 'b', code: 'B' }))).toEqual({
      start: null,
      finish: null,
    });
  });
});
```

Add to `src/data/mock/seed.test.ts`:
```ts
it("stores Update 1's own document for 003 UP-01 (Release 2 §5.2)", async () => {
  const dl = createTestDataLayer({ now });
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  const up01 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-01')!;
  expect(up01).toMatchObject({ hasScheduleData: true, activityCount: 6 });
  const { document } = await dl.repository.getScheduleDocument(up01.id);
  const byCode = new Map(document!.activities.map((a) => [a.code, a]));
  expect(byCode.get('A1020')!.originalDuration).toBe(960);
  expect(byCode.get('A1030')!.originalDuration).toBe(1440);
  expect(document!.relationships.find((r) => r.id === 'rel:00002')).toMatchObject({
    type: 'FS',
    lagMinutes: 0,
  });
  expect(seedDocumentVariant({ baseline: 'none', updateNumber: 1 })).toBe('update1');
  expect(seedDocumentVariant({ baseline: 'primary', updateNumber: 1 })).toBe('baseline');
  expect(seedDocumentVariant({ baseline: 'none', updateNumber: 2 })).toBe('update');
});
```
(Import `seedDocumentVariant` from `@/data/mock/seed`.)

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/data/analysis-series.test.ts src/data/schedule-dates.test.ts src/data/mock/seed.test.ts`
Expected: FAIL (module `@/data/analysis-series` not found; `activityFloat` not exported from `@/data/schedule-dates`; UP-01 has no data).

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/data src/features/schedule`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS. Update the tests that assumed UP-01 has no data (search for `UP-01`) to the new seed, and list them in the commit body.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: pick the analysis series, share the float rules and seed Update 1's document"
```

---

### Task 2: Saved before calculating

**Spec:** §4.13 R35; §5.2 (`savedStale`); D16.

**Files:**
- Modify: `src/data/schedule-types.ts` (`ComputedScheduleSummary.savedStale?: true`).
- Modify: `src/features/schedule/useScheduleEditor.ts` (initial state, `save`, `discard`).
- Test: `src/features/schedule/useScheduleEditor.test.tsx`.

**Interfaces:**
- Produces: `ComputedScheduleSummary.savedStale?: true`, documented as "Saved while the dates needed calculating (Release 2 R35); a solve never sets it."
- Pins:
  - **Save.** When `staleRef.current` is true and the document's `computed` isn't `null`, the attempt sends `{ ...doc, computed: { ...doc.computed, savedStale: true } }`. Otherwise it sends the document as it is. `savedDocRef` takes the sent document. Dirtiness compares `docRef.current` with the document the attempt started from, not with the marked copy.
  - **No marker without a calculation.** A document never calculated (`computed === null`) gets no marker.
  - **Open.** `stale` and `staleRef` start as `initialDocument.computed?.savedStale === true`. Opening never calculates, even with Auto-calculate on.
  - **Discard.** `stale` goes back to `savedDocRef.current.computed?.savedStale === true`.
  - **Calculate.** Calculating replaces the summary, so the marker goes.

- [ ] **Step 1: Write the failing test**

Add to `src/features/schedule/useScheduleEditor.test.tsx`:
```ts
it('stores the saved-before-calculating marker and reopens as needing calculation (R35)', async () => {
  const dataLayer = createTestDataLayer();
  const schedule = await upTwo(dataLayer);
  const { result, unmount } = renderHook(
    () =>
      useScheduleEditor({
        schedule,
        initialDocument: chainDocument(false),
        initialRevision: schedule.dataRevision,
      }),
    { wrapper: makeWrapper(dataLayer) },
  );
  await act(async () => {
    expect(await result.current.enterEdit()).toBe(true);
  });
  const lengthen = (minutes: number) =>
    act(() => {
      result.current.dispatch({
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: minutes, remainingDuration: minutes },
      });
    });

  // Calculated, then saved: no marker.
  lengthen(4800);
  await act(async () => {
    expect((await result.current.calculate()).ok).toBe(true);
  });
  await act(async () => {
    expect(await result.current.save()).toBe(true);
  });
  let stored = await dataLayer.repository.getScheduleDocument(schedule.id);
  expect(stored.document!.computed?.savedStale).toBeUndefined();

  // Edited and saved without calculating: the marker is stored, and the editor stays clean.
  lengthen(7200);
  expect(result.current.stale).toBe(true);
  await act(async () => {
    expect(await result.current.save()).toBe(true);
  });
  expect(result.current.dirty).toBe(false);
  stored = await dataLayer.repository.getScheduleDocument(schedule.id);
  expect(stored.document!.computed?.savedStale).toBe(true);
  await act(async () => {
    await result.current.discard();
  });
  expect(result.current.stale).toBe(true);
  unmount();

  // Reopened: needs calculating, and nothing calculates on open, even with Auto-calculate on.
  const engine = engineClient.createEngineClient({ createWorker: () => null });
  const solveSpy = vi.spyOn(engine, 'solve');
  vi.spyOn(engineClient, 'createEngineClient').mockReturnValue(engine);
  const reopenedDocument = {
    ...stored.document!,
    settings: { ...stored.document!.settings, autoCalculate: true },
  };
  const reopened = renderHook(
    () =>
      useScheduleEditor({
        schedule,
        initialDocument: reopenedDocument,
        initialRevision: stored.dataRevision,
      }),
    { wrapper: makeWrapper(dataLayer) },
  );
  await waitFor(() => expect(reopened.result.current.rollups.w1?.activityCount).toBe(2));
  expect(reopened.result.current.stale).toBe(true);
  expect(solveSpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run src/features/schedule/useScheduleEditor.test.tsx -t "R35"`
Expected: FAIL (`savedStale` is `undefined` after the second save).

- [ ] **Step 3: Implement** the pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/schedule src/pages`, then `npm run check`.
Expected: PASS, with no other test changed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): keep the needs-calculating state across a save (R35)"
```

---

### Task 3: Engine — version digests

**Spec:** §4.2 R5, R6 (calendar resolution); §5.1 `digest.ts` and the worker.

**Files:**
- Create: `src/engine/analysis/digest.ts`, `src/engine/analysis/digest.test.ts`, `src/engine/analysis/testing.ts`.
- Modify: `src/data/schedule-types.ts` (`DigestActivity`, `VersionDigest`).
- Modify: `src/engine/compare.ts` (export `codeKey` and `latestShownFinish`).
- Modify: `src/engine/rollup.ts` (export the activity percent rule as `activityRollupPercent`).
- Modify: `src/engine/protocol.ts`, `worker.ts`, `in-thread.ts`, `client.ts` and `src/hooks/useScheduleEngine.ts` (the request `versionDigest`).
- Test: `src/engine/client.test.ts`, one case.

**Interfaces:**
- Produces, in `schedule-types.ts`:
```ts
export interface DigestActivity {
  id: string; // the activity's id in this version (R28)
  key: string; // codeKey(code)
  code: string;
  name: string;
  type: ActivityType;
  status: ActivityStatus;
  calendarId: string | null; // resolved as the solve resolves it; null = the 24-hour calendar
  calendarName: string | null;
  elapsed: boolean;
  hoursPerDay: number; // of the resolved calendar; 24 when elapsed or none
  originalDuration: number;
  remainingDuration: number;
  percent: number; // 0–100, as the project rollup reads it
  actualStart: WallClock | null;
  actualFinish: WallClock | null;
  start: WallClock | null; // shown (activityDisplayDates)
  finish: WallClock | null;
  lateStart: WallClock | null; // activityLateDates
  lateFinish: WallClock | null;
  totalFloat: number | null; // activityFloat
  isCritical: boolean;
  isNearCritical: boolean;
  constraintKey: string | null;
  predecessorKeys: string[];
}
export interface VersionDigest {
  statusDate: WallClock | null;
  forecastFinish: WallClock | null; // latestShownFinish over every activity (Release 1 R18)
  percentComplete: number | null; // projectRollup's
  calendars: ScheduleCalendar[];
  defaultCalendar: ScheduleCalendar; // resolved as the solve resolves it
  activities: DigestActivity[]; // first occurrence per key, WBS summaries left out, document order
  duplicateCodes: number;
}
```
- Also produces:
  - **In `digest.ts`:**
    - `versionDigest(document: ScheduleDocument): VersionDigest`;
    - `resolveDefaultCalendar(document: ScheduleDocument): ScheduleCalendar`: the default calendar, else the first, else `TWENTY_FOUR_HOUR_CALENDAR`, which has id `'analysis:24h'`, name `'24 hours'`, every day `[{ start: 0, finish: 1440 }]`, `hoursPerDay: 24` and `hoursPerWeek: 168`.
  - **In `compare.ts`:** `codeKey(code: string): string` and `latestShownFinish(document: ScheduleDocument): WallClock | null`.
  - **In `rollup.ts`:** `activityRollupPercent(act: ScheduleActivity): number`.
  - **Engine request:**
    - `{ id; op: 'versionDigest'; document }`, answered with `{ id; ok: true; op: 'versionDigest'; digest: VersionDigest }`;
    - `EngineSession.versionDigest(document): Promise<VersionDigest>`, `EngineClient.versionDigest(document)` and `useScheduleEngine().versionDigest(document)`.
  - **In `src/engine/analysis/testing.ts`:**
    - `sourceDates(start: WallClock | null, finish: WallClock | null, totalFloat: number | null, late?: { start: WallClock; finish: WallClock }): SourceDateRecord`. Early and planned dates are `start` and `finish`; late dates are `late`, else `null`.
    - `importedActivity(code: string, start: WallClock, finish: WallClock, totalFloat: number | null, overrides?: Partial<ScheduleActivity>): ScheduleActivity`, with id `act:${code}`.
    - `importedDocument(statusDate: WallClock | null, activities: ScheduleActivity[], overrides?: Partial<ScheduleDocument>): ScheduleDocument`, built on `makeDocument`, shown as imported.
    - `calculatedDocument(document: ScheduleDocument): ScheduleDocument`, solved with `calculatedAt: '2026-01-01T00:00:00.000Z'`, in Calculated mode. It throws when the solve fails.
    - `importedDocumentArbitrary(): fc.Arbitrary<ScheduleDocument>`:
      - 1–8 activities with codes drawn from `['A', 'B', 'C', 'D', 'a', ' b ']`;
      - starts on working days from 2026-01-05 to 2026-03-27 at 08:00, and finishes 0–20 working days later at 17:00;
      - total float `null` or −2400…4800 in steps of 480;
      - any status, with consistent actual dates;
      - original durations 0–4800;
      - status date `null` or a Monday 08:00 in that range;
      - shown as imported, on the standard calendar.
- Pins:
  - **`constraintKey`** is `${type}@${date ?? ''}` for the primary constraint, then `|`, then the same for the secondary (empty when absent). It is `null` when both are absent.
  - **`predecessorKeys`** are sorted `${codeKey(predecessor code)}:${type}:${lagMinutes}` strings.

- [ ] **Step 1: Write the failing tests**

`src/engine/analysis/digest.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { activityDisplayDates } from '@/data/schedule-dates';
import { versionDigest } from '@/engine/analysis/digest';
import {
  calculatedDocument,
  importedActivity,
  importedDocument,
  sourceDates,
} from '@/engine/analysis/testing';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';

describe('versionDigest (R5, §5.1)', () => {
  it('keys activities by trimmed lower-cased code, first occurrence', () => {
    const document = importedDocument(
      '2026-01-13T08:00',
      [
        importedActivity(' A1 ', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
          originalDuration: 2400,
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          remainingDuration: 1200,
          percent: { duration: 50, physical: null, type: 'duration' },
        }),
        importedActivity('a1', '2026-01-12T08:00', '2026-01-12T17:00', 0),
        importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 4800, {
          sourceDates: sourceDates('2026-01-12T08:00', '2026-01-16T17:00', 4800, {
            start: '2026-01-19T08:00',
            finish: '2026-01-23T17:00',
          }),
          constraint: { type: 'finish_on_or_before', date: '2026-01-16T17:00' },
        }),
      ],
      {
        relationships: [
          makeRelationship({
            predecessorId: 'act: A1 ',
            successorId: 'act:B',
            type: 'SS',
            lagMinutes: 480,
          }),
        ],
      },
    );
    const digest = versionDigest(document);
    expect(digest.statusDate).toBe('2026-01-13T08:00');
    expect(digest.forecastFinish).toBe('2026-01-16T17:00');
    expect(digest.duplicateCodes).toBe(1);
    expect(digest.activities.map((a) => a.key)).toEqual(['a1', 'b']);
    expect(digest.activities[0]).toMatchObject({
      id: 'act: A1 ',
      code: ' A1 ',
      start: '2026-01-05T08:00',
      finish: '2026-01-09T17:00',
      totalFloat: 0,
      isCritical: true,
      percent: 50,
      status: 'in_progress',
      hoursPerDay: 8,
    });
    expect(digest.activities[1]).toMatchObject({
      lateStart: '2026-01-19T08:00',
      lateFinish: '2026-01-23T17:00',
      isCritical: false,
      isNearCritical: true,
      predecessorKeys: ['a1:SS:480'],
      constraintKey: 'finish_on_or_before@2026-01-16T17:00|',
    });
  });

  it('leaves WBS summaries out but takes the forecast finish over every activity', () => {
    const document = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0),
      importedActivity('S', '2026-01-05T08:00', '2026-01-30T17:00', 0, { type: 'wbs_summary' }),
    ]);
    const digest = versionDigest(document);
    expect(digest.activities.map((a) => a.code)).toEqual(['A']);
    expect(digest.forecastFinish).toBe('2026-01-30T17:00');
  });

  it('resolves calendars as the solve does', () => {
    const document = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { calendarId: 'missing' }),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
        flags: { manual: false, elapsed: true, resourceDependent: false },
      }),
    ]);
    const [a, b] = versionDigest(document).activities;
    expect(a).toMatchObject({ calendarId: 'cal:standard', calendarName: 'Standard', hoursPerDay: 8 });
    expect(b).toMatchObject({ elapsed: true, hoursPerDay: 24 });
    const bare = versionDigest(makeDocument({ calendars: [] }));
    expect(bare.defaultCalendar).toMatchObject({ id: 'analysis:24h', hoursPerDay: 24 });
  });

  it('reads the calculated values in Calculated mode', () => {
    const document = calculatedDocument(
      makeDocument({
        activities: [
          makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
          makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
        ],
        relationships: [makeRelationship({ predecessorId: 'a', successorId: 'b' })],
      }),
    );
    const digest = versionDigest(document);
    const b = document.activities[1]!;
    expect(digest.activities[1]!.finish).toBe(activityDisplayDates(document, b).finish);
    expect(digest.activities[1]!.isCritical).toBe(document.computed!.activities.b!.isCritical);
    expect(digest.forecastFinish).toBe(activityDisplayDates(document, b).finish);
  });
});
```

Add to `src/engine/client.test.ts`:
```ts
it('digests a document in-thread (Release 2 §5.1)', async () => {
  const client = createEngineClient({ createWorker: () => null });
  const digest = await client.versionDigest(
    makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })] }),
  );
  expect(digest.activities.map((a) => a.key)).toEqual(['a']);
  client.dispose();
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/engine/analysis/digest.test.ts src/engine/client.test.ts`
Expected: FAIL (module `@/engine/analysis/digest` not found).

- [ ] **Step 3: Implement** the interfaces and pins above. `versionDigest` reads calculated results only in Calculated mode, as `activityDisplayDates` does.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/engine src/hooks/useScheduleEngine.test.tsx`, then `npm run check`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): version digests for the analyses"
```

---

### Task 4: Engine — period analysis

**Spec:** §4.2 R6; §4.3 R8; §4.4 R10–R12 (engine side); §4.6 R15, R17; §2.2 S2 a–b; §5.2 (what the seed must give S4).

**Files:**
- Create: `src/engine/analysis/period.ts`, `src/engine/analysis/period.test.ts`.
- Modify: `src/data/schedule-types.ts` (the period types).
- Modify: `src/engine/protocol.ts`, `worker.ts`, `in-thread.ts`, `client.ts` and `src/hooks/useScheduleEngine.ts` (the requests `analyzePeriod` and `finishMovements`).
- Test: `src/data/mock/seed.test.ts` (the seed check).

**Interfaces:**
- Consumes: `VersionDigest` and `DigestActivity` (Task 3).
- Produces, in `schedule-types.ts`:
```ts
export type ChangeTag =
  | 'added' | 'started_late' | 'finished_late' | 'duration_changed'
  | 'logic_changed' | 'constraint_changed' | 'calendar_changed';
export interface PeriodActivity {
  key: string; id: string; code: string; name: string;
  type: ActivityType; status: ActivityStatus; // To's
  finishBefore: WallClock | null; finishNow: WallClock | null;
  slip: number | null; // working time from finishNow to finishBefore on To's activity calendar
  floatBefore: number | null; floatNow: number | null;
  criticalBefore: boolean; criticalNow: boolean; nearCriticalNow: boolean;
  hoursPerDay: number; // To's activity calendar
  tags: ChangeTag[]; // in ChangeTag's order
}
export interface RemovedActivity {
  key: string; id: string; code: string; name: string;
  finishBefore: WallClock | null; floatBefore: number | null; criticalBefore: boolean;
  hoursPerDay: number;
}
export type CriticalReason = 'added' | 'now_critical' | 'completed' | 'removed' | 'no_longer_critical';
export interface CriticalChange {
  key: string; side: 'from' | 'to'; id: string; code: string; name: string;
  floatBefore: number | null; floatNow: number | null; finishNow: WallClock | null;
  reason: CriticalReason | null; // null for "Still critical"
  hoursPerDay: number;
}
export interface FloatErosion {
  key: string; id: string; code: string; name: string;
  floatBefore: number; floatNow: number; change: number; criticalNow: boolean; hoursPerDay: number;
}
export interface PeriodCounts {
  added: number; removed: number; durationChanged: number; logicChanged: number;
  constraintChanged: number; calendarChanged: number; startedLate: number; finishedLate: number;
}
export interface PeriodAnalysis {
  movement: number | null; // R8
  activities: PeriodActivity[]; // one per To activity, in To's order
  removed: RemovedActivity[];
  counts: PeriodCounts;
  critical: {
    before: number; now: number;
    joined: CriticalChange[]; left: CriticalChange[]; still: CriticalChange[];
  };
  floatErosion: FloatErosion[]; // at most 20
}
```
- Also produces:
  - `analyzePeriod(from: VersionDigest, to: VersionDigest, analysisCalendar: ScheduleCalendar): PeriodAnalysis`.
  - `finishMovements(finishes: ReadonlyArray<WallClock | null>, analysisCalendar: ScheduleCalendar): Array<number | null>`. Entry i is the working time from `finishes[i]` to `finishes[0]`.
  - The matching engine requests, `EngineSession` and `EngineClient` methods, and the hook functions `analyzePeriod(from, to, calendar)` and `finishMovements(finishes, calendar)`.
- Pins:
  - **Movement (R8).** `workingMinutesBetween(analysis calendar, to.forecastFinish, from.forecastFinish)`. It is `null` when either finish is missing or the calendar has no working time; the same holds in `finishMovements`.
  - **Slip.** Measured on To's activity calendar: `calendarId` among `to.calendars`, the 24-hour calendar when `elapsed` or `calendarId === null`. It is `null` for an Added activity, when a finish is missing, or when the calendar has no working time.
  - **Tags (R10)** compare times exactly with `toMinutes`. Without a To status date there is no "Started late" or "Finished late".
    - **Started late:** From's start < S, and in To the activity is not started, or its actual start is later than From's start.
    - **Finished late:** From's finish < S, and in To the activity isn't completed, or its actual finish is later than From's finish.
    - **Duration changed:** the original duration differs.
    - **Logic changed:** `predecessorKeys` differ.
    - **Constraint changed:** `constraintKey` differs.
    - **Calendar changed:** `calendarName` differs.
  - **Critical change (R15).**
    - Joined: critical in To, and either Added (`'added'`) or not critical in From (`'now_critical'`).
    - Left: critical in From, and then: no match in To (`'removed'`, `side: 'from'`), completed in To (`'completed'`), or else not critical in To (`'no_longer_critical'`).
    - Still critical: critical in both.
    - Every list is ordered by `finishNow` ascending, then code; rows without a finish come last.
  - **Float erosion (R17).** Activities matched in both, not completed in To, with both floats known and `change = floatNow − floatBefore < 0`. The 20 most negative come first; ties go by code.

- [ ] **Step 1: Write the failing tests**

`src/engine/analysis/period.test.ts`:
```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { activityDisplayDates } from '@/data/schedule-dates';
import type { ScheduleDocument } from '@/data/schedule-types';
import { versionDigest } from '@/engine/analysis/digest';
import { analyzePeriod, finishMovements } from '@/engine/analysis/period';
import {
  importedActivity,
  importedDocument,
  importedDocumentArbitrary,
} from '@/engine/analysis/testing';
import { makeRelationship, makeStandardCalendar } from '@/engine/testing';

const CALENDAR = makeStandardCalendar();
/** No activity is overdue against the member's own status date (S2 a, D22). */
function noOverdueWork(document: ScheduleDocument): boolean {
  const status = document.settings.statusDate;
  if (status === null) return true;
  return document.activities.every((a) => {
    const { start, finish } = activityDisplayDates(document, a);
    if (a.status === 'not_started' && start !== null && start < status) return false;
    return a.status === 'completed' || finish === null || finish >= status;
  });
}
const rel = (from: string, to: string, lagMinutes = 0) =>
  makeRelationship({ predecessorId: `act:${from}`, successorId: `act:${to}`, lagMinutes });

function fromDocument(): ScheduleDocument {
  return importedDocument(
    '2026-01-05T08:00',
    [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
      importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, { originalDuration: 2400 }),
      importedActivity('C', '2026-01-12T08:00', '2026-01-13T17:00', 1440, { originalDuration: 960 }),
      importedActivity('D', '2026-01-14T08:00', '2026-01-15T17:00', 2400, { originalDuration: 960 }),
      importedActivity('F', '2026-01-19T08:00', '2026-01-20T17:00', 0, { originalDuration: 960 }),
      importedActivity('R', '2026-01-05T08:00', '2026-01-06T17:00', 4800, { originalDuration: 960 }),
    ],
    { relationships: [rel('A', 'B'), rel('A', 'C'), rel('C', 'D')] },
  );
}

function toDocument(): ScheduleDocument {
  return importedDocument(
    '2026-01-13T08:00',
    [
      importedActivity('A', '2026-01-05T08:00', '2026-01-12T12:00', null, {
        originalDuration: 2400,
        remainingDuration: 0,
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-12T12:00',
      }),
      importedActivity('B', '2026-01-13T08:00', '2026-01-21T17:00', 0, { originalDuration: 3360 }),
      importedActivity('C', '2026-01-13T08:00', '2026-01-14T17:00', -480, {
        originalDuration: 960,
        status: 'in_progress',
        actualStart: '2026-01-13T08:00',
      }),
      importedActivity('D', '2026-01-19T08:00', '2026-01-20T17:00', 960, {
        originalDuration: 960,
        calendarId: 'cal:six',
        constraint: { type: 'start_on_or_after', date: '2026-01-19T08:00' },
      }),
      importedActivity('E', '2026-01-19T08:00', '2026-01-23T17:00', 0, { originalDuration: 2400 }),
      importedActivity('F', '2026-01-19T08:00', '2026-01-20T17:00', 480, { originalDuration: 960 }),
    ],
    {
      calendars: [makeStandardCalendar(), makeStandardCalendar('cal:six', { name: 'Six-day' })],
      relationships: [rel('A', 'B'), rel('A', 'C', 480), rel('C', 'D'), rel('B', 'E')],
    },
  );
}

const analysis = () =>
  analyzePeriod(versionDigest(fromDocument()), versionDigest(toDocument()), CALENDAR);

describe('analyzePeriod (R8, R10–R12, R15, R17)', () => {
  it('measures the finish movement on the analysis calendar (R8)', () => {
    expect(analysis().movement).toBe(-1440);
  });

  it('tags each activity with its changes and counts them (R10, R11)', () => {
    const { activities, removed, counts } = analysis();
    expect(activities.map((a) => [a.code, a.tags])).toEqual([
      ['A', ['finished_late']],
      ['B', ['started_late', 'duration_changed']],
      ['C', ['started_late', 'logic_changed']],
      ['D', ['constraint_changed', 'calendar_changed']],
      ['E', ['added']],
      ['F', []],
    ]);
    expect(removed.map((a) => a.code)).toEqual(['R']);
    expect(counts).toEqual({
      added: 1,
      removed: 1,
      durationChanged: 1,
      logicChanged: 1,
      constraintChanged: 1,
      calendarChanged: 1,
      startedLate: 2,
      finishedLate: 1,
    });
  });

  it("measures slips on To's activity calendar (R12)", () => {
    const slips = Object.fromEntries(analysis().activities.map((a) => [a.code, a.slip]));
    expect(slips).toEqual({ A: -240, B: -1440, C: -480, D: -1440, E: null, F: 0 });
  });

  it('lists what joined and left the critical path, with reasons (R15)', () => {
    const { critical } = analysis();
    expect(critical.before).toBe(3);
    expect(critical.now).toBe(3);
    expect(critical.joined.map((c) => [c.code, c.reason])).toEqual([
      ['C', 'now_critical'],
      ['E', 'added'],
    ]);
    expect(critical.left.map((c) => [c.code, c.reason, c.side])).toEqual([
      ['A', 'completed', 'to'],
      ['F', 'no_longer_critical', 'to'],
    ]);
    expect(critical.still.map((c) => c.code)).toEqual(['B']);
  });

  it('lists float erosion, most negative first (R17)', () => {
    expect(analysis().floatErosion.map((f) => [f.code, f.change])).toEqual([
      ['C', -1920],
      ['D', -1440],
    ]);
  });

  it('matches a code that differs only in case and spaces', () => {
    const from = importedDocument('2026-01-05T08:00', [
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const to = importedDocument('2026-01-05T08:00', [
      importedActivity(' b ', '2026-01-05T08:00', '2026-01-09T17:00', 0),
    ]);
    const result = analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR);
    expect(result.activities[0]!.tags).toEqual([]);
    expect(result.removed).toEqual([]);
  });

  it('gives no movement when the analysis calendar has no working time', () => {
    const closed = makeStandardCalendar('cal:closed', { week: [[], [], [], [], [], [], []] });
    const result = analyzePeriod(versionDigest(fromDocument()), versionDigest(toDocument()), closed);
    expect(result.movement).toBeNull();
    expect(result.activities.find((a) => a.code === 'B')!.slip).toBe(-1440);
  });

  it('finds nothing when a version is compared with itself (S2 a)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), (document) => {
        // An overdue activity is late even against itself (R10), so S2 a covers members
        // without overdue work (D22).
        fc.pre(noOverdueWork(document));
        const digest = versionDigest(document);
        const result = analyzePeriod(digest, digest, CALENDAR);
        expect(result.movement).toBe(0);
        expect(result.activities.every((a) => a.tags.length === 0)).toBe(true);
        expect(result.critical.joined).toEqual([]);
        expect(result.critical.left).toEqual([]);
      }),
    );
  });

  it('adds the period movements up to the movement from first to last (S2 b)', () => {
    fc.assert(
      fc.property(fc.array(importedDocumentArbitrary(), { minLength: 2, maxLength: 5 }), (documents) => {
        const digests = documents.map(versionDigest);
        let sum = 0;
        for (let i = 1; i < digests.length; i++) {
          sum += analyzePeriod(digests[i - 1]!, digests[i]!, CALENDAR).movement!;
        }
        expect(sum).toBe(analyzePeriod(digests[0]!, digests.at(-1)!, CALENDAR).movement);
      }),
    );
  });
});

describe('finishMovements (R8, R31 b)', () => {
  it('measures each finish against the first one', () => {
    expect(
      finishMovements(
        ['2026-01-16T17:00', '2026-01-21T17:00', null, '2026-01-14T17:00'],
        CALENDAR,
      ),
    ).toEqual([0, -1440, null, 960]);
  });
});
```

Add to `src/data/mock/seed.test.ts`. This is the S4 seed check; import `solve` from `@/engine`, `versionDigest` from `@/engine/analysis/digest` and `analyzePeriod` from `@/engine/analysis/period`.
```ts
it("gives the Dashboard's S4 checks between UP-01 and UP-02 (Release 2 §5.2)", () => {
  const digestOf = (document: ScheduleDocument) => {
    const solved = solve(document, { calculatedAt: '2026-11-25T12:00:00.000Z' });
    if (!solved.ok) throw new Error(solved.error.message);
    return versionDigest({ ...document, computed: solved.summary });
  };
  const up01 = digestOf(makeSeedScheduleDocument('2026-10-26', { variant: 'update1' }));
  const up02 = digestOf(makeSeedScheduleDocument('2026-11-18'));
  const result = analyzePeriod(up01, up02, up02.defaultCalendar);
  expect(result.movement).toBeLessThan(0);
  expect(result.activities.flatMap((a) => a.tags)).toEqual(
    expect.arrayContaining(['logic_changed', 'duration_changed', 'started_late']),
  );
  expect(result.critical.joined.length).toBeGreaterThanOrEqual(1);
  expect(up02.activities.some((a) => a.type === 'finish_milestone')).toBe(true);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/engine/analysis/period.test.ts src/data/mock/seed.test.ts`
Expected: FAIL (module `@/engine/analysis/period` not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

  If the seed check fails because the engine schedules the seed differently from what Task 1 assumed, change only the `'update1'` values listed in Task 1. Record what was changed and why in the commit body.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/engine src/data`, then `npm run check`.
Expected: PASS in all 4 time zones (`test:engine:tz` is part of `check`).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): analyse a period's finish movement, changes and critical path"
```

---

### Task 5: Engine — progress and plan changes

**Spec:** §4.5 R13, R14; D11, D17; §2.2 S2 c; §6 (the split tests).

**Files:**
- Create: `src/engine/analysis/split.ts`, `src/engine/analysis/split.test.ts`.
- Modify: `src/data/schedule-types.ts` (`PeriodSplit`).
- Modify: `src/engine/protocol.ts`, `worker.ts`, `in-thread.ts`, `client.ts` and `src/hooks/useScheduleEngine.ts` (the request `splitPeriod`). The hook supplies `calculatedAt` as `solve` does.

**Interfaces:**
- Consumes: `solve` (`src/engine/index.ts`), `latestShownFinish` (Task 3), `analyzePeriod` (Task 4, tests only).
- Produces:
  - `type PeriodSplit = { ok: true; progress: number; planChanges: number; engineFinishGap: number | null } | { ok: false; message: string }`, in `schedule-types.ts`.
  - `splitPeriod(from: ScheduleDocument, to: ScheduleDocument, analysisCalendar: ScheduleCalendar, calculatedAt: ISODateTime): PeriodSplit`.
  - `buildHalfStep(from: ScheduleDocument, to: ScheduleDocument): ScheduleDocument`, exported for tests.
  - The engine request, and the hook function `splitPeriod(from, to, calendar)`.
- Pins:
  - **Engine finish (D23).** A solved document's finish is the latest `earlyFinish` over `result.summary.activities`: level of effort included, as the forecast finish counts it, and WBS summaries left out, since they get no result. Not `summary.projectFinish`, which leaves level of effort out. H takes To's status date, or From's when To has none.
  - **The figures:**
    - Movement is measured as in Task 4, from each document's `latestShownFinish`.
    - `progress = workingMinutesBetween(cal, finish(H*), finish(A*))`.
    - `planChanges = movement − progress`.
    - `engineFinishGap = workingMinutesBetween(cal, finish(A*), latestShownFinish(from))`, or `null` when either is missing.
  - **H (R13, D17).**
    - Activities matched in To that are in progress or completed there take To's `status`, `actualStart`, `actualFinish`, `remainingDuration`, `percent.duration` and `percent.physical`. They keep From's `percent.type`.
    - Matched activities not started in To become `not_started`, with no actual dates, `remainingDuration` set to From's `originalDuration`, and both % values 0.
    - Unmatched activities keep their own progress.
    - H takes To's status date, keeps From's relationships, calendars and other settings, and has `computed: null`.
  - **Failures:**
    - a failed solve of A or H gives `{ ok: false, message: <the solver's message> }`;
    - an analysis calendar without working time gives `'The analysis calendar has no working time.'`;
    - a missing finish gives `'A schedule in this period has no finish date.'`.

- [ ] **Step 1: Write the failing tests**

`src/engine/analysis/split.test.ts`:
```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScheduleActivity, ScheduleDocument } from '@/data/schedule-types';
import { versionDigest } from '@/engine/analysis/digest';
import { analyzePeriod } from '@/engine/analysis/period';
import { buildHalfStep, splitPeriod } from '@/engine/analysis/split';
import { calculatedDocument, importedActivity, sourceDates } from '@/engine/analysis/testing';
import { makeActivity, makeDocument, makeRelationship, makeStandardCalendar } from '@/engine/testing';

const CALENDAR = makeStandardCalendar();
const CALCULATED_AT = '2026-01-20T00:00:00.000Z';

/** A (5 d) and B (5 d, or `bDuration`); B after A when linked. Nothing started. */
function plan(options: { linked: boolean; bDuration?: number }): ScheduleDocument {
  const b = options.bDuration ?? 2400;
  return makeDocument({
    activities: [
      makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
      makeActivity({ id: 'b', code: 'B', originalDuration: b }),
    ],
    relationships: options.linked ? [makeRelationship({ predecessorId: 'a', successorId: 'b' })] : [],
  });
}

function withProgress(
  document: ScheduleDocument,
  statusDate: string,
  changes: Record<string, Partial<ScheduleActivity>>,
): ScheduleDocument {
  return {
    ...document,
    settings: { ...document.settings, statusDate },
    activities: document.activities.map((a) => ({ ...a, ...changes[a.code] })),
  };
}

const movement = (from: ScheduleDocument, to: ScheduleDocument) =>
  analyzePeriod(versionDigest(from), versionDigest(to), CALENDAR).movement!;

describe('buildHalfStep (R13, D17)', () => {
  it("inserts only To's progress into From", () => {
    const from = plan({ linked: true });
    const to = withProgress(plan({ linked: true, bDuration: 4800 }), '2026-01-12T08:00', {
      A: {
        status: 'in_progress',
        actualStart: '2026-01-05T08:00',
        remainingDuration: 1200,
        percent: { duration: 50, physical: 40, type: 'duration' },
      },
    });
    const half = buildHalfStep(from, to);
    expect(half.settings.statusDate).toBe('2026-01-12T08:00');
    expect(half.activities[0]).toMatchObject({
      status: 'in_progress',
      actualStart: '2026-01-05T08:00',
      remainingDuration: 1200,
      percent: { duration: 50, physical: 40, type: 'duration' },
    });
    expect(half.activities[1]).toMatchObject({
      status: 'not_started',
      actualStart: null,
      originalDuration: 2400,
      remainingDuration: 2400,
      percent: { duration: 0, physical: 0, type: 'duration' },
    });
    expect(half.relationships).toEqual(from.relationships);
    expect(half.computed).toBeNull();
  });
});

describe('splitPeriod (R13)', () => {
  it('gives slower progress alone to progress', () => {
    const from = calculatedDocument(plan({ linked: true }));
    const to = calculatedDocument(
      withProgress(plan({ linked: true }), '2026-01-12T08:00', {
        A: { status: 'in_progress', actualStart: '2026-01-05T08:00', remainingDuration: 2400 },
      }),
    );
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toEqual({
      ok: true,
      progress: moved,
      planChanges: 0,
      engineFinishGap: 0,
    });
  });

  it('gives a logic change alone to plan changes', () => {
    const from = calculatedDocument(plan({ linked: false }));
    const to = calculatedDocument(plan({ linked: true }));
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toMatchObject({
      ok: true,
      progress: 0,
      planChanges: moved,
    });
  });

  it('gives a longer duration of work not yet started to plan changes (D17)', () => {
    const from = calculatedDocument(plan({ linked: true }));
    const to = calculatedDocument(plan({ linked: true, bDuration: 4800 }));
    const moved = movement(from, to);
    expect(moved).toBeLessThan(0);
    expect(splitPeriod(from, to, CALENDAR, CALCULATED_AT)).toMatchObject({
      ok: true,
      progress: 0,
      planChanges: moved,
    });
  });

  it("reports how far this app's finish is from the dates From shows", () => {
    const shown = makeDocument({
      settings: { ...makeDocument().settings, displayMode: 'as_imported' },
      activities: [
        importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
        importedActivity('B', '2026-01-12T08:00', '2026-01-14T17:00', 0, {
          originalDuration: 2400,
          sourceDates: sourceDates('2026-01-12T08:00', '2026-01-14T17:00', 0),
        }),
      ],
      relationships: [makeRelationship({ predecessorId: 'act:A', successorId: 'act:B' })],
    });
    const split = splitPeriod(shown, calculatedDocument(plan({ linked: true })), CALENDAR, CALCULATED_AT);
    expect(split.ok && split.engineFinishGap).toBeLessThan(-480);
  });

  it('says why the split is not available', () => {
    const cyclic = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A' }), makeActivity({ id: 'b', code: 'B' })],
      relationships: [
        makeRelationship({ predecessorId: 'a', successorId: 'b' }),
        makeRelationship({ predecessorId: 'b', successorId: 'a' }),
      ],
    });
    const split = splitPeriod(cyclic, calculatedDocument(plan({ linked: true })), CALENDAR, CALCULATED_AT);
    expect(split.ok).toBe(false);
    expect(!split.ok && split.message.length).toBeGreaterThan(0);
  });

  it('splits into two parts that add up to the movement (S2 c)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 480, max: 4800 }),
        fc.integer({ min: 480, max: 4800 }),
        fc.integer({ min: 0, max: 2400 }),
        (bBefore, bAfter, remaining) => {
          const from = calculatedDocument(plan({ linked: true, bDuration: bBefore }));
          const to = calculatedDocument(
            withProgress(plan({ linked: true, bDuration: bAfter }), '2026-01-08T08:00', {
              A: { status: 'in_progress', actualStart: '2026-01-05T08:00', remainingDuration: remaining },
            }),
          );
          const split = splitPeriod(from, to, CALENDAR, CALCULATED_AT);
          if (!split.ok) throw new Error(split.message);
          expect(split.progress + split.planChanges).toBe(movement(from, to));
        },
      ),
      { numRuns: 25 },
    );
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/engine/analysis/split.test.ts`
Expected: FAIL (module `@/engine/analysis/split` not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/engine`, then `npm run check`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): split a period's movement into progress and plan changes"
```

---

### Task 6: Engine — progress curves, schedule position and BEI

**Spec:** §4.7 R18–R22; D18; §2.2 S2 d–e; V3 (budget).

**Files:**
- Create: `src/engine/analysis/curves.ts`, `src/engine/analysis/curves.test.ts`.
- Modify: `src/data/schedule-types.ts` (the curve types).
- Modify: `src/engine/protocol.ts`, `worker.ts`, `in-thread.ts`, `client.ts` and `src/hooks/useScheduleEngine.ts` (the request `progressCurves`).
- Test: `src/engine/budget.test.ts`, one case.

**Interfaces:**
- Produces, in `schedule-types.ts`:
```ts
export interface ProgressCurvesInput {
  reference: ScheduleDocument;
  to: ScheduleDocument;
  points: ReadonlyArray<{ scheduleId: string; statusDate: WallClock; percentComplete: number }>;
  analysisCalendar: ScheduleCalendar;
}
export interface CurveSample { t: WallClock; early: number; late: number | null; forecast: number | null }
export interface CurveDeviation {
  statusDate: WallClock;
  plannedEarly: number | null; plannedLate: number | null; actual: number;
  difference: number | null; // actual − plannedEarly, unrounded
  positionMinutes: number | null; positionDate: WallClock | null;
}
export interface MemberDeviation extends CurveDeviation { scheduleId: string }
export interface DueNotFinished {
  key: string; id: string; code: string; name: string; // To's activity
  baselineFinish: WallClock | null; finishNow: WallClock | null; status: ActivityStatus;
}
export interface ProgressCurves {
  samples: CurveSample[]; // [] when totalWeight is 0
  hasLateDates: boolean;
  totalWeight: number; // Σ original durations of the reference (R18)
  forecastStart: { t: WallClock; value: number } | null; // F at To's status date
  deviation: CurveDeviation | null; // at To's status date, with To's rollup %
  members: MemberDeviation[]; // one per point, in points order
  bei: { due: number; finished: number; value: number | null } | null;
  dueNotFinished: DueNotFinished[]; // at most 200, by baseline finish, then code
  dueNotFinishedTotal: number;
}
```
- Also produces: `progressCurves(input: ProgressCurvesInput): ProgressCurves`, the engine request, and the hook function `progressCurves(input)`.
- Pins:
  - **Weights and fractions (R18, R19).**
    - Weights and pᵢ follow the rollup: the original duration (≥ 0) and `activityRollupPercent`. WBS summaries are left out.
    - fᵢ uses `workingMinutesBetween` on the activity's resolved calendar.
    - An activity whose shown start equals its shown finish steps from 0 to 1 at the finish.
    - The late curve uses `activityLateDates`, and falls back to the shown dates.
    - `hasLateDates` is false when no reference activity has late dates; `late` is then `null` everywhere.
  - **Samples (R19).**
    - They fall at 00:00 of each civil day. The range is the one in "Calls this plan makes", item 3.
    - The first sample is the day start of the range start; the last is the first day start after the range end.
    - Every 7th day is sampled when the range is longer than 4,000 days.
    - `forecast` is `null` before S.
  - **Forecast (R21).** It uses gᵢ(t) = 0 for t ≤ S. After S, gᵢ is the share of working time from max(S, shown start) to the shown finish. When that span has no working time, gᵢ is 1.
  - **Exact values.** Values at status dates are computed exactly. Position T is found to the minute (item 2 of "Calls this plan makes").
  - **No status date or no weight.** Without To's status date, `deviation`, `bei` and `forecastStart` are `null` and `dueNotFinished` is empty. With `totalWeight` 0, the planned values, `difference` and `position*` are `null`.
  - **BEI (R22, D18).**
    - It counts tasks and milestones only (types `task`, `start_milestone` and `finish_milestone`) matched by `codeKey` between the reference and To.
    - Due: the reference's shown finish ≤ S.
    - Finished: completed in To.
    - The value is finished / due, or `null` when due is 0.

- [ ] **Step 1: Write the failing tests**

`src/engine/analysis/curves.test.ts`:
```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { progressCurves } from '@/engine/analysis/curves';
import {
  importedActivity,
  importedDocument,
  importedDocumentArbitrary,
  sourceDates,
} from '@/engine/analysis/testing';
import { projectRollup } from '@/engine/rollup';
import { makeStandardCalendar } from '@/engine/testing';
import { toMinutes } from '@/engine/time';

const CALENDAR = makeStandardCalendar();

const reference = importedDocument('2026-01-05T08:00', [
  importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, {
    originalDuration: 2400,
    sourceDates: sourceDates('2026-01-05T08:00', '2026-01-09T17:00', 0, {
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    }),
  }),
  importedActivity('B', '2026-01-12T08:00', '2026-01-16T17:00', 0, {
    originalDuration: 2400,
    sourceDates: sourceDates('2026-01-12T08:00', '2026-01-16T17:00', 0, {
      start: '2026-01-12T08:00',
      finish: '2026-01-16T17:00',
    }),
  }),
  importedActivity('M', '2026-01-09T17:00', '2026-01-09T17:00', 0, {
    type: 'finish_milestone',
    originalDuration: 0,
  }),
]);

const to = importedDocument('2026-01-14T12:00', [
  importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', null, {
    originalDuration: 2400,
    remainingDuration: 0,
    status: 'completed',
    actualStart: '2026-01-05T08:00',
    actualFinish: '2026-01-09T17:00',
  }),
  importedActivity('B', '2026-01-14T12:00', '2026-01-21T12:00', 0, { originalDuration: 2400 }),
  importedActivity('M', '2026-01-21T17:00', '2026-01-21T17:00', 0, {
    type: 'finish_milestone',
    originalDuration: 0,
  }),
]);

const curves = () =>
  progressCurves({
    reference,
    to,
    analysisCalendar: CALENDAR,
    points: [
      { scheduleId: 'ref', statusDate: '2026-01-05T08:00', percentComplete: 0 },
      { scheduleId: 'late', statusDate: '2026-01-07T08:00', percentComplete: 0 },
      { scheduleId: 'to', statusDate: '2026-01-14T12:00', percentComplete: 50 },
    ],
  });

describe('progressCurves (R18–R22)', () => {
  it('samples the early and late curves daily over the range (R19)', () => {
    const { samples, hasLateDates, totalWeight } = curves();
    expect(totalWeight).toBe(4800);
    expect(hasLateDates).toBe(true);
    expect(samples[0]).toMatchObject({ t: '2026-01-05T00:00', early: 0, late: 0 });
    expect(samples.at(-1)).toMatchObject({ t: '2026-01-22T00:00', early: 100, late: 100 });
    expect(samples.find((s) => s.t === '2026-01-07T00:00')).toMatchObject({ early: 20, late: 0 });
  });

  it('draws the forecast from the status date (R21)', () => {
    const result = curves();
    expect(result.forecastStart).toEqual({ t: '2026-01-14T12:00', value: 50 });
    expect(result.samples.find((s) => s.t === '2026-01-14T00:00')!.forecast).toBeNull();
    expect(result.samples.find((s) => s.t === '2026-01-15T00:00')!.forecast).toBe(55);
  });

  it('measures the deviation and the schedule position at each status date (R22)', () => {
    const result = curves();
    expect(result.deviation).toEqual({
      statusDate: '2026-01-14T12:00',
      plannedEarly: 75,
      plannedLate: 50,
      actual: 50,
      difference: -25,
      positionMinutes: -1200,
      positionDate: '2026-01-09T17:00',
    });
    expect(result.members.map((m) => [m.scheduleId, m.positionMinutes, m.positionDate])).toEqual([
      ['ref', 0, '2026-01-05T08:00'],
      ['late', -960, '2026-01-05T08:00'],
      ['to', -1200, '2026-01-09T17:00'],
    ]);
  });

  it('reads a position ahead of the plan forwards from the status date', () => {
    const ahead = { ...to, settings: { ...to.settings, statusDate: '2026-01-07T08:00' } };
    const result = progressCurves({ reference, to: ahead, analysisCalendar: CALENDAR, points: [] });
    expect(result.deviation).toMatchObject({
      plannedEarly: 20,
      actual: 50,
      positionMinutes: 1440,
      positionDate: '2026-01-09T17:00',
    });
  });

  it('counts early finishes in BEI and lists what is due but not finished (R22, D18)', () => {
    const due = importedDocument('2026-01-12T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T17:00',
      }),
      importedActivity('B', '2026-01-05T08:00', '2026-01-09T12:00', null, {
        status: 'completed',
        actualStart: '2026-01-05T08:00',
        actualFinish: '2026-01-09T12:00',
      }),
      importedActivity('M', '2026-01-13T17:00', '2026-01-13T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({ reference, to: due, analysisCalendar: CALENDAR, points: [] });
    expect(result.bei).toEqual({ due: 2, finished: 2, value: 1 });
    expect(result.dueNotFinished).toEqual([
      {
        key: 'm',
        id: 'act:M',
        code: 'M',
        name: 'M',
        baselineFinish: '2026-01-09T17:00',
        finishNow: '2026-01-13T17:00',
        status: 'not_started',
      },
    ]);
    expect(result.dueNotFinishedTotal).toBe(1);
  });

  it('returns no deviation, BEI or forecast without a status date', () => {
    const undated = { ...to, settings: { ...to.settings, statusDate: null } };
    const result = progressCurves({ reference, to: undated, analysisCalendar: CALENDAR, points: [] });
    expect(result.deviation).toBeNull();
    expect(result.bei).toBeNull();
    expect(result.forecastStart).toBeNull();
    expect(result.samples.every((s) => s.forecast === null)).toBe(true);
  });

  it('hides the late curve when the baseline has no late dates (R19)', () => {
    const early = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2026-01-09T17:00', 0, { originalDuration: 2400 }),
    ]);
    const result = progressCurves({ reference: early, to, analysisCalendar: CALENDAR, points: [] });
    expect(result.hasLateDates).toBe(false);
    expect(result.samples.every((s) => s.late === null)).toBe(true);
  });

  it('gives no planned curve when nothing has a duration', () => {
    const milestones = importedDocument('2026-01-05T08:00', [
      importedActivity('M', '2026-01-09T17:00', '2026-01-09T17:00', 0, {
        type: 'finish_milestone',
        originalDuration: 0,
      }),
    ]);
    const result = progressCurves({ reference: milestones, to, analysisCalendar: CALENDAR, points: [] });
    expect(result.totalWeight).toBe(0);
    expect(result.samples).toEqual([]);
    expect(result.deviation).toMatchObject({ plannedEarly: null, difference: null, positionMinutes: null });
  });

  it('samples weekly beyond 4,000 days (R19)', () => {
    const long = importedDocument('2026-01-05T08:00', [
      importedActivity('A', '2026-01-05T08:00', '2037-01-05T17:00', 0, { originalDuration: 2400 }),
    ]);
    const { samples } = progressCurves({ reference: long, to: long, analysisCalendar: CALENDAR, points: [] });
    expect(toMinutes(samples[1]!.t) - toMinutes(samples[0]!.t)).toBe(7 * 1440);
  });

  it('keeps every curve within 0–100 and never falling (S2 d)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), importedDocumentArbitrary(), (ref, now) => {
        const { samples } = progressCurves({ reference: ref, to: now, analysisCalendar: CALENDAR, points: [] });
        for (const key of ['early', 'late', 'forecast'] as const) {
          const values = samples.map((s) => s[key]).filter((v): v is number => v !== null);
          values.forEach((v, i) => {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
            if (i > 0) expect(v).toBeGreaterThanOrEqual(values[i - 1]! - 1e-9);
          });
        }
      }),
    );
  });

  it('starts the forecast at the actual % (S2 e)', () => {
    fc.assert(
      fc.property(importedDocumentArbitrary(), importedDocumentArbitrary(), (ref, now) => {
        const weight = now.activities.reduce((sum, a) => sum + Math.max(0, a.originalDuration), 0);
        fc.pre(now.settings.statusDate !== null && weight > 0);
        const result = progressCurves({ reference: ref, to: now, analysisCalendar: CALENDAR, points: [] });
        const actual = projectRollup(now, null)!.percentComplete!;
        expect(Math.abs(result.forecastStart!.value - actual)).toBeLessThanOrEqual(0.05);
      }),
    );
  });
});
```

Add to `src/engine/budget.test.ts`, using the file's existing large-document set-up and solving once outside the timer:
```ts
it('digests, analyses and draws the curves of a 2,000-activity schedule within budget (V3)', () => {
  // `solved`: generateLargeDocument(2000, 3000), solved and in Calculated mode.
  const started = performance.now();
  const digest = versionDigest(solved);
  analyzePeriod(digest, digest, digest.defaultCalendar);
  progressCurves({ reference: solved, to: solved, points: [], analysisCalendar: digest.defaultCalendar });
  expect(performance.now() - started).toBeLessThan(3000);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/engine/analysis/curves.test.ts`
Expected: FAIL (module `@/engine/analysis/curves` not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

  Accumulate each activity's share sample by sample (one day of working time at a time), so the cost follows the number of samples in each activity's span.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/engine`, then `npm run check`.
Expected: PASS in all 4 time zones.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): progress curves, schedule position and BEI"
```

---

### Task 7: Hooks — series, period analyses, period and milestones

**Spec:** §4.1 R2–R4; §4.3 R7, R9 (choice); §4.8 R25; §5.3; D15.

**Files:**
- Modify: `src/hooks/useScheduleDocument.ts`. Export `loadScheduleDocument`; the hook's viewer path for stored documents uses it.
- Create: `src/hooks/analysis-members.ts` (with `.test.ts`).
- Create: `src/hooks/useAnalysisSeries.ts` (with `.test.tsx`).
- Create: `src/hooks/usePeriodAnalyses.ts` (with `.test.tsx`).
- Create: `src/hooks/useAnalysisPeriod.ts` (with `.test.tsx`).
- Create: `src/hooks/useMilestoneChoice.ts` (with `.test.tsx`).
- Modify: `src/hooks/query-keys.ts` and `src/hooks/useScheduleEngine.ts` (export `type AnalysisEngine`).

**Interfaces:**
- Consumes: Tasks 1, 3–6.
- Produces:
```ts
// useScheduleEngine.ts
export type AnalysisEngine = Pick<
  ReturnType<typeof useScheduleEngine>,
  'solve' | 'versionDigest' | 'analyzePeriod' | 'finishMovements' | 'splitPeriod' | 'progressCurves'
>;

// useScheduleDocument.ts — the viewer path, never writes:
export function loadScheduleDocument(
  repository: DataRepository,
  schedule: Schedule,
): Promise<{ document: ScheduleDocument; dataRevision: number }>;

// analysis-members.ts
export type AnalysisNotice =
  | { kind: 'calculated_in_memory'; name: string }
  | { kind: 'status_date_moved'; name: string; from: WallClock | null; to: WallClock | null }
  | { kind: 'no_status_date'; name: string }
  | { kind: 'capped' }
  | { kind: 'out_of_order'; name: string; previousName: string };
export type LeftOutReason =
  | { kind: 'no_activities' } | { kind: 'unreadable' } | { kind: 'not_calculated'; message: string };
export interface AnalysisMember { schedule: Schedule; digest: VersionDigest; isReference: boolean }
export interface LeftOutMember { schedule: Schedule; reason: LeftOutReason }
export type PreparedMember =
  | { ok: true; document: ScheduleDocument; notices: AnalysisNotice[] }
  | { ok: false; reason: LeftOutReason };
export function prepareAnalysisMember(input: {
  schedule: Schedule;
  load: (schedule: Schedule) => Promise<ScheduleDocument>;
  solve: (document: ScheduleDocument) => Promise<SolveResult>;
}): Promise<PreparedMember>;
export function assembleSeries(
  entries: ReadonlyArray<{
    schedule: Schedule;
    result:
      | { ok: true; digest: VersionDigest; notices: AnalysisNotice[] }
      | { ok: false; reason: LeftOutReason };
  }>,
): { members: AnalysisMember[]; leftOut: LeftOutMember[]; notices: AnalysisNotice[] };
export function createLimiter(concurrency: number): <T>(task: () => Promise<T>) => Promise<T>;
export function memberStamp(schedule: Schedule): string; // `${id}@${dataRevision}@${statusDate ?? ''}`

// useAnalysisSeries.ts
export interface AnalysisSeriesState {
  status: 'loading' | 'ready' | 'error';
  candidates: number;
  members: AnalysisMember[];
  leftOut: LeftOutMember[];
  notices: AnalysisNotice[];
  progress: { done: number; total: number };
  analysisCalendar: ScheduleCalendar | null; // the latest member's digest.defaultCalendar
  movements: Array<number | null>; // finishMovements over the members' forecast finishes (R8)
  retry(): void;
}
export function useAnalysisSeries(projectId: ID | undefined, engine: AnalysisEngine): AnalysisSeriesState;

// usePeriodAnalyses.ts
export type AnalysisStatus = 'idle' | 'loading' | 'ready' | 'error';
export function usePeriodAnalysis(engine: AnalysisEngine, series: AnalysisSeriesState,
  from: AnalysisMember | null, to: AnalysisMember | null,
): { status: AnalysisStatus; analysis: PeriodAnalysis | null };
export function usePeriodSplit(engine: AnalysisEngine, series: AnalysisSeriesState,
  from: AnalysisMember | null, to: AnalysisMember | null, enabled: boolean,
): { status: AnalysisStatus; split: PeriodSplit | null };
export function useProgressCurves(engine: AnalysisEngine, series: AnalysisSeriesState,
  to: AnalysisMember | null, enabled: boolean,
): { status: AnalysisStatus; curves: ProgressCurves | null };

// useAnalysisPeriod.ts
export function useAnalysisPeriod(members: readonly AnalysisMember[]): {
  from: AnalysisMember | null; to: AnalysisMember | null;
  setFrom(scheduleId: ID): void; setTo(scheduleId: ID): void;
};

// useMilestoneChoice.ts
export function useMilestoneChoice(projectId: ID, milestones: ReadonlyArray<{ key: string }>): {
  chosen: string[]; setChosen(keys: readonly string[]): void;
};
```
- Query keys added to `query-keys.ts`, each documented:
  - `analysisDigest(stamp)` → `['analysis', 'digest', stamp]`;
  - `analysisDocument(stamp)` → `['analysis', 'document', stamp]`;
  - `analysisMovements(stamps)` → `['analysis', 'movements', ...stamps]`;
  - `periodAnalysis(fromStamp, toStamp, calendarStamp)` → `['analysis', 'period', …]`;
  - `periodSplit(fromStamp, toStamp, calendarStamp)` → `['analysis', 'split', …]`;
  - `progressCurves(referenceStamp, toStamp, pointsStamp, calendarStamp)` → `['analysis', 'curves', …]`;
  - `calendarStamp` is the latest member's stamp.
- Pins:
  - **`loadScheduleDocument`:**
    - stored data → `repository.getScheduleDocument`, which throws when the document is `null`;
    - a blank schedule without data → `createBlankScheduleDocument(schedule.statusDate)`, revision 0;
    - an import with a mapping but no data → parsed in memory and never stored;
    - an import without a mapping → throws.
    - The result passes through `normalizeScheduleDocument`.
  - **`prepareAnalysisMember` (R2, D15):**
    - a load that throws → `unreadable`; no activities → `no_activities`;
    - **calculated in memory:** in Calculated mode, a document whose `computed` is `null`, or whose `computed.statusDate` is set and differs from `settings.statusDate`, or that has `computed.savedStale`. The stale and marked cases add `calculated_in_memory`. A failed solve → `not_calculated` with the solver's message;
    - a document shown as imported is never calculated;
    - `statusDateChange(document, schedule.statusDate)` (from `@/data/status-date`) adds `status_date_moved`;
    - a document without a status date adds `no_status_date`.
  - **`assembleSeries`:**
    - usable entries become members in order, and the first is the reference;
    - unusable entries are left out;
    - notices come in series order, followed by `out_of_order` notices from `outOfOrderMembers` on the members' digest status dates.
  - **`useAnalysisSeries`:**
    - **Candidates.** `useProjectSchedules(projectId)` → `selectAnalysisSeries`; a `capped` notice comes first.
    - **Loading members.** `useQueries` runs one query per candidate (key `analysisDigest(memberStamp)`, `staleTime: Infinity`, `retry: retryOnNewEngineClient`, `retryDelay: 0`). Each query function runs through one limiter of 2 per hook instance. It does `prepareAnalysisMember`, then `engine.versionDigest`, and then drops the document.
    - **Movements.** Then `analysisMovements(stamps)` → `engine.finishMovements`.
    - **Status.** `'error'` only when the schedule list fails; `retry` refetches it. `'loading'` until every candidate has settled and the movements are in. `progress.done` counts settled candidates.
  - **`usePeriodSplit` and `useProgressCurves`:**
    - They load the documents they need with `useQuery(analysisDocument(stamp))` through `prepareAnalysisMember`, with `staleTime: Infinity`.
    - Points are the members whose digest has a status date and a % complete, in series order.
    - `enabled: false` gives `'idle'`.
  - **`useAnalysisPeriod` (R7):**
    - It reads and writes `?from=` and `?to=` with `replace: true`.
    - The default is the last two members, and an unknown id falls back to it.
    - When To is not after From, To becomes the member after From. `setFrom` moves To when needed.
  - **`useMilestoneChoice` (R9):**
    - The key is `ui.analysisMilestones.<projectId>`, holding a JSON array of keys.
    - With nothing stored, the default is every key when there are 6 or fewer, else none.
    - Stored keys that aren't in `milestones` are dropped. At most 8 are kept (the first 8).

- [ ] **Step 1: Write the failing tests**

`src/hooks/analysis-members.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import type { ScheduleDocument, VersionDigest } from '@/data/schedule-types';
import type { Schedule } from '@/data/types';
import { solve as engineSolve } from '@/engine';
import { makeActivity, makeDocument } from '@/engine/testing';
import {
  assembleSeries,
  createLimiter,
  prepareAnalysisMember,
} from '@/hooks/analysis-members';
import { createTestDataLayer } from '@/test/fakes';

const harborSchedules = async () => {
  const dl = createTestDataLayer();
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  return dl.repository.listSchedules(harbor.id);
};
const solve = async (document: ScheduleDocument) =>
  engineSolve(document, { calculatedAt: '2026-01-01T00:00:00.000Z' });
const document = (overrides: Partial<ScheduleDocument> = {}) =>
  makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })], ...overrides });

describe('prepareAnalysisMember (R2, D15)', () => {
  it('calculates a never-calculated member in memory without a notice', async () => {
    const schedule = { ...(await harborSchedules())[0]!, name: 'Update 2', statusDate: '2026-01-05' };
    const spy = vi.fn(solve);
    const prepared = await prepareAnalysisMember({ schedule, load: async () => document(), solve: spy });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(prepared).toMatchObject({ ok: true, notices: [] });
    expect(prepared.ok && prepared.document.computed).not.toBeNull();
  });

  it('never analyses dates calculated with another status date or saved before calculating', async () => {
    const schedule = { ...(await harborSchedules())[0]!, name: 'Update 2', statusDate: '2026-01-05' };
    const solved = await solve(document());
    if (!solved.ok) throw new Error(solved.error.message);
    for (const computed of [
      { ...solved.summary, statusDate: '2026-01-02T08:00' },
      { ...solved.summary, savedStale: true as const },
    ]) {
      const spy = vi.fn(solve);
      const prepared = await prepareAnalysisMember({
        schedule,
        load: async () => document({ computed }),
        solve: spy,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(prepared).toMatchObject({
        ok: true,
        notices: [{ kind: 'calculated_in_memory', name: 'Update 2' }],
      });
    }
  });

  it('reads a member shown as imported as stored', async () => {
    const schedule = { ...(await harborSchedules())[0]!, statusDate: '2026-01-05' };
    const spy = vi.fn(solve);
    const imported = document({ settings: { ...makeDocument().settings, displayMode: 'as_imported' } });
    await prepareAnalysisMember({ schedule, load: async () => imported, solve: spy });
    expect(spy).not.toHaveBeenCalled();
  });

  it('says why a member is left out', async () => {
    const schedule = (await harborSchedules())[0]!;
    await expect(
      prepareAnalysisMember({ schedule, load: () => Promise.reject(new Error('gone')), solve }),
    ).resolves.toEqual({ ok: false, reason: { kind: 'unreadable' } });
    await expect(
      prepareAnalysisMember({ schedule, load: async () => makeDocument(), solve }),
    ).resolves.toEqual({ ok: false, reason: { kind: 'no_activities' } });
    await expect(
      prepareAnalysisMember({
        schedule,
        load: async () => document(),
        solve: async () => ({
          ok: false,
          error: { code: 'SCHEDULE_CYCLE', cycleIds: [], cycleCodes: [], message: 'The schedule has a cycle.' },
        }),
      }),
    ).resolves.toEqual({
      ok: false,
      reason: { kind: 'not_calculated', message: 'The schedule has a cycle.' },
    });
  });

  it('notes a moved status date and a missing one', async () => {
    const schedule = { ...(await harborSchedules())[0]!, name: 'Update 2', statusDate: '2026-01-12' };
    const moved = await prepareAnalysisMember({ schedule, load: async () => document(), solve });
    expect(moved.ok && moved.notices).toEqual([
      { kind: 'status_date_moved', name: 'Update 2', from: '2026-01-05T08:00', to: '2026-01-12T08:00' },
    ]);
    const undated = await prepareAnalysisMember({
      schedule: { ...schedule, statusDate: null },
      load: async () => document({ settings: { ...makeDocument().settings, statusDate: null } }),
      solve,
    });
    expect(undated.ok && undated.notices).toEqual([{ kind: 'no_status_date', name: 'Update 2' }]);
  });
});

describe('assembleSeries (R1–R4)', () => {
  it("uses the first usable member as the reference when the primary baseline can't be used", async () => {
    const schedules = await harborSchedules();
    const byCode = (code: string) => schedules.find((s) => s.code === code)!;
    const digest = (statusDate: string) => ({ statusDate }) as unknown as VersionDigest;
    const result = assembleSeries([
      { schedule: byCode('BL-01'), result: { ok: false, reason: { kind: 'unreadable' } } },
      { schedule: byCode('UP-01'), result: { ok: true, digest: digest('2026-02-02T08:00'), notices: [] } },
      { schedule: byCode('UP-02'), result: { ok: true, digest: digest('2026-01-26T08:00'), notices: [] } },
    ]);
    expect(result.members.map((m) => [m.schedule.code, m.isReference])).toEqual([
      ['UP-01', true],
      ['UP-02', false],
    ]);
    expect(result.leftOut.map((l) => l.schedule.code)).toEqual(['BL-01']);
    expect(result.notices).toEqual([
      { kind: 'out_of_order', name: 'Update 2', previousName: 'Update 1' },
    ]);
  });
});

describe('createLimiter', () => {
  it('runs at most two tasks at a time', async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const task = () =>
      limit(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
      });
    await Promise.all([task(), task(), task(), task(), task()]);
    expect(peak).toBe(2);
  });
});
```

`src/hooks/useAnalysisSeries.test.tsx`. It uses a wrapper like `useScheduleEditor.test.tsx` and `createTestDataLayer({ now: new Date('2026-11-25T12:00:00') })`.
```ts
it("loads Harbor's baseline and both updates (R1, R2, R25)", async () => {
  const { result } = renderHook(
    () => useAnalysisSeries(harborId, useScheduleEngine()),
    { wrapper },
  );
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
  const { result } = renderHook(() => useAnalysisSeries(harborId, useScheduleEngine()), { wrapper });
  await waitFor(() => expect(result.current.status).toBe('error'));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('ready'));
});
```

`src/hooks/usePeriodAnalyses.test.tsx`. It uses the same providers inside a `MemoryRouter` at `path` (`routerWrapper(path)`, written in the test), and a hook that composes `useAnalysisSeries`, `useAnalysisPeriod` and the three period hooks.
```ts
it('analyses the default period, its split and the curves on the seed', async () => {
  const { result } = renderHook(() => {
    const engine = useScheduleEngine();
    const series = useAnalysisSeries(harborId, engine);
    const { from, to } = useAnalysisPeriod(series.members);
    return {
      period: usePeriodAnalysis(engine, series, from, to),
      split: usePeriodSplit(engine, series, from, to, true),
      curves: useProgressCurves(engine, series, to, true),
      idle: usePeriodSplit(engine, series, from, to, false),
    };
  }, { wrapper: routerWrapper('/') });
  await waitFor(() => expect(result.current.curves.status).toBe('ready'));
  await waitFor(() => expect(result.current.split.status).toBe('ready'));
  expect(result.current.period.analysis!.movement).toBeLessThan(0);
  expect(result.current.split.split).toMatchObject({ ok: true });
  expect(result.current.curves.curves!.members).toHaveLength(3);
  expect(result.current.idle.status).toBe('idle');
});
```

`src/hooks/useAnalysisPeriod.test.tsx`. It renders with a `MemoryRouter` at `initialEntries`, using members built from three schedules with minimal digests:
```ts
it('defaults to the last two members and keeps the period in the URL (R7)', () => {
  const { result } = renderPeriod('/');
  expect([result.current.from?.schedule.code, result.current.to?.schedule.code]).toEqual(['UP-01', 'UP-02']);
  act(() => result.current.setFrom('BL-01'));
  expect(result.current.from?.schedule.code).toBe('BL-01');
  expect(result.current.to?.schedule.code).toBe('UP-02');
  expect(location().search).toBe('?from=BL-01&to=UP-02');
});

it('falls back to the default for unknown ids and moves To after From', () => {
  expect(renderPeriod('/?from=nope&to=UP-02').result.current.from?.schedule.code).toBe('UP-01');
  const { result } = renderPeriod('/?from=BL-01&to=UP-01');
  act(() => result.current.setFrom('UP-01'));
  expect(result.current.to?.schedule.code).toBe('UP-02');
});
```
(The schedule ids equal their codes in this test, and `location()` reads the router's current location.)

`src/hooks/useMilestoneChoice.test.tsx` (with `createMemoryStorage` from `@/lib/storage` installed as the test does for other storage hooks):
```ts
it('chooses every milestone by default when there are six or fewer, and keeps the choice (R9)', () => {
  const few = [{ key: 'a1000' }, { key: 'a1050' }];
  const { result } = renderHook(() => useMilestoneChoice('p1', few));
  expect(result.current.chosen).toEqual(['a1000', 'a1050']);
  act(() => result.current.setChosen(['a1050', 'gone']));
  expect(readKey('ui.analysisMilestones.p1')).toBe('["a1050","gone"]');
  expect(result.current.chosen).toEqual(['a1050']);
});

it('chooses none by default over six, and at most eight', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ key: `m${i}` }));
  const { result } = renderHook(() => useMilestoneChoice('p2', many));
  expect(result.current.chosen).toEqual([]);
  act(() => result.current.setChosen(many.map((m) => m.key)));
  expect(result.current.chosen).toHaveLength(8);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/hooks/analysis-members.test.ts src/hooks/useAnalysisSeries.test.tsx src/hooks/usePeriodAnalyses.test.tsx src/hooks/useAnalysisPeriod.test.tsx src/hooks/useMilestoneChoice.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/hooks`, then `npm run check`.
Expected: PASS, with `useScheduleDocument.test.tsx` unchanged.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(hooks): load the analysis series and the period analyses"
```

---

### Task 8: Chart core

**Spec:** §4.10 R30, R31 (drawing); §5.4 `charts/`; §2.2 S3.

**Files:**
- Create: `src/features/analytics/charts/scale.ts`, `axes.ts`, `line-chart.ts`, `bar-chart.ts`, `chart-theme.ts` and `chart-light-theme.ts`.
- Test: `scale.test.ts`, `line-chart.test.ts`, `bar-chart.test.ts` and `chart-theme.test.ts`.
- Create: `src/features/analytics/ChartCanvas.tsx`, `src/features/analytics/ChartCanvas.test.tsx`.
- Modify: `src/index.css`. Add the tokens to `:root` and to both dark blocks; add `--color-chart-*` in `@theme inline` for the legend swatches.
- Modify: `scripts/check-contrast.mjs`. Check seven tokens (all but `--chart-grid`) as `NON_TEXT` against `--card`.
- Modify: `eslint.config.js`. Add `src/features/analytics/charts/*.ts` to the pure Gantt modules block.

**Interfaces:**
```ts
// chart-theme.ts
export type ChartColor =
  | 'plan' | 'planLate' | 'actual' | 'forecast' | 'reference' | 'later' | 'earlier' | 'grid' | 'statusLine';
export interface ChartTheme extends Record<ChartColor, string> {
  card: string; foreground: string; mutedForeground: string; border: string;
}
export function readChartTheme(root?: Element): ChartTheme; // no hex literals; statusLine = --gantt-status-line
// chart-light-theme.ts
export const LIGHT_CHART_THEME: ChartTheme; // equal to the :root values (tested)

// scale.ts
export interface Scale { map(value: number): number; ticks: Array<{ value: number; label: string }> }
export function linearScale(domain: readonly [number, number], range: readonly [number, number],
  format: (value: number) => string, maxTicks?: number): Scale; // steps 1, 2 or 5 × 10^k
export function timeScale(domain: readonly [number, number], range: readonly [number, number],
  maxTicks?: number): Scale; // civil minutes; day, week, month, quarter or year steps
export function categoryScale(count: number, range: readonly [number, number]): {
  map(index: number): number; band: number;
};

// axes.ts
export interface ChartBox { x: number; y: number; width: number; height: number }
export interface ChartPoint { x: number; y: number; title: string; lines: string[] }
export interface ChartLayout { plot: ChartBox; points: ChartPoint[] } // points in reading order
export type MarkerShape = 'circle' | 'square' | 'diamond' | 'triangle';
export interface LegendEntry {
  label: string; color: ChartColor; dash: number[] | null; marker: MarkerShape | null; swatch: 'line' | 'box';
}
export function drawFrame(draw: Draw2D, box: ChartBox,
  options: { title: string; xTitle: string; yTitle: string; legend: LegendEntry[] }, theme: ChartTheme): ChartBox;
export function drawAxes(draw: Draw2D, plot: ChartBox, x: Scale, y: Scale, theme: ChartTheme): void;
export function drawMarker(draw: Draw2D, shape: MarkerShape, x: number, y: number, color: string): void;

// line-chart.ts
export interface LineSeries {
  label: string; color: ChartColor; dash: number[] | null; marker: MarkerShape | null;
  points: ReadonlyArray<{ x: number; y: number | null; tooltip: string[] }>; // y null breaks the line
}
export interface LineChartSpec {
  title: string; xTitle: string; yTitle: string;
  x: { kind: 'category'; labels: string[] } | { kind: 'time'; domain: [number, number] };
  y: { kind: 'percent' } | { kind: 'time'; domain: [number, number] };
  series: LineSeries[];
  band?: { lower: number; upper: number; color: ChartColor }; // series indices; filled at alpha 0.15
  rules?: Array<{ axis: 'x' | 'y'; at: number; color: ChartColor; dash: number[] | null; label: string }>;
}
export function drawLineChart(draw: Draw2D, box: ChartBox, spec: LineChartSpec, theme: ChartTheme): ChartLayout;

// bar-chart.ts
export interface WaterfallSpec {
  title: string; xTitle: string; yTitle: string;
  labels: string[];
  cumulative: ReadonlyArray<number | null>; // days since the reference per member; [0] is 0
  highlight: number | null; // the To member's index; its bar is outlined
  format(days: number): string;
}
export function drawWaterfallChart(draw: Draw2D, box: ChartBox, spec: WaterfallSpec, theme: ChartTheme): ChartLayout;
export interface StackedBarSpec {
  title: string; xTitle: string; yTitle: string; labels: string[];
  series: Array<{ label: string; color: ChartColor; outlined: boolean; values: number[] }>;
}
export function drawStackedBarChart(draw: Draw2D, box: ChartBox, spec: StackedBarSpec, theme: ChartTheme): ChartLayout;
export interface SplitBarSpec { title: string; parts: Array<{ label: string; value: number; color: ChartColor; text: string }> }
export function drawSplitBar(draw: Draw2D, box: ChartBox, spec: SplitBarSpec, theme: ChartTheme): ChartLayout;

// ChartCanvas.tsx
export interface ChartCanvasProps {
  title: string;
  height: number;
  render(draw: Draw2D, box: ChartBox, theme: ChartTheme): ChartLayout;
  table: { columns: string[]; rows: string[][] };
}
export function ChartCanvas(props: ChartCanvasProps): ReactElement;
```
- Pins:
  - **Tokens, light and then dark:**

    | Token | Light | Dark |
    |---|---|---|
    | `--chart-plan` | `#4f46e5` | `#818cf8` |
    | `--chart-plan-late` | `#7c3aed` | `#a78bfa` |
    | `--chart-actual` | `#047857` | `#34d399` |
    | `--chart-forecast` | `#0369a1` | `#38bdf8` |
    | `--chart-reference` | `#52525b` | `#a1a1aa` |
    | `--chart-later` | `#dc2626` | `#f87171` |
    | `--chart-earlier` | `#15803d` | `#4ade80` |
    | `--chart-grid` | `#e4e4e7` | `#2a2a30` |

    A value may change only to pass `check:contrast`; `LIGHT_CHART_THEME` follows `:root`.
  - **Waterfall.** Bar i (i ≥ 1) runs from `cumulative[i − 1]` to `cumulative[i]`. A negative step is drawn in `later` and a positive one in `earlier`; a zero step is a 1-pt rule. The value label is `format(step)`. No bar is drawn where either end is `null`.
  - **Bars.** Series with `outlined: true` are filled at alpha 0.5, with a 1-pt `foreground` outline, so bars don't differ by colour alone.
  - **Layout points.**
    - Line charts give one point per drawn value, titled with the series label.
    - The waterfall gives one point per bar, titled with the bar's label, at the bar's end.
    - Stacked bars give one point per category; the split bar gives one point per part.
  - **`ChartCanvas`:**
    - a heading `h3` holding the title, and a "Table" toggle button with `aria-pressed`;
    - a canvas with `role="img"`, `aria-label={title}` and `tabIndex={0}`;
    - **drawing.** `CanvasDraw2D` draws at the element's width and `devicePixelRatio`, with `readChartTheme()`, and redraws when the theme changes (`useTheme`). Without a 2D context (jsdom), the layout comes from `createRecordingDraw2D`. Without `ResizeObserver`, the width is 640;
    - **tooltip.** Pointer move shows the nearest point. ArrowRight and ArrowLeft move between points, Home and End jump to the ends, and Escape hides the tooltip. The tooltip has `role="status"` and shows the point's title and lines;
    - **table.** The toggle replaces the canvas with a `<table>`: caption = the title, `th scope="col"` for each column.

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/charts/scale.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { categoryScale, linearScale, timeScale } from '@/features/analytics/charts/scale';
import { wallClockToCivilMinutes } from '@/lib/civil-date';

describe('chart scales', () => {
  it('picks nice linear ticks', () => {
    const scale = linearScale([0, 100], [200, 0], (v) => `${v} %`, 6);
    expect(scale.ticks.map((t) => t.label)).toEqual(['0 %', '20 %', '40 %', '60 %', '80 %', '100 %']);
    expect(scale.map(50)).toBe(100);
  });

  it('labels days, then months, as the span grows', () => {
    const day = (wc: string) => wallClockToCivilMinutes(wc)!;
    expect(timeScale([day('2026-01-05T00:00'), day('2026-01-09T00:00')], [0, 400]).ticks[0]!.label).toBe(
      '05.01.2026',
    );
    expect(timeScale([day('2026-01-01T00:00'), day('2026-12-31T00:00')], [0, 400]).ticks[0]!.label).toBe(
      '01.2026',
    );
  });

  it('spaces categories evenly', () => {
    const scale = categoryScale(4, [0, 400]);
    expect(scale.band).toBe(100);
    expect(scale.map(0)).toBe(50);
  });
});
```

`src/features/analytics/charts/line-chart.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { drawLineChart } from '@/features/analytics/charts/line-chart';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';

const box = { x: 0, y: 0, width: 640, height: 320 };

describe('drawLineChart (R30, R31)', () => {
  it('draws each series with its dash and markers, breaks lines at gaps, and fills the band', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawLineChart(
      draw,
      box,
      {
        title: 'Progress curve',
        xTitle: 'Date',
        yTitle: '% complete',
        x: { kind: 'category', labels: ['BL-01', 'UP-01', 'UP-02'] },
        y: { kind: 'percent' },
        series: [
          { label: 'Planned (early)', color: 'plan', dash: null, marker: null,
            points: [{ x: 0, y: 0, tooltip: [] }, { x: 1, y: 50, tooltip: [] }, { x: 2, y: 100, tooltip: [] }] },
          { label: 'Planned (late)', color: 'planLate', dash: [2, 3], marker: null,
            points: [{ x: 0, y: 0, tooltip: [] }, { x: 1, y: 20, tooltip: [] }, { x: 2, y: 90, tooltip: [] }] },
          { label: 'Actual', color: 'actual', dash: null, marker: 'circle',
            points: [{ x: 0, y: 0, tooltip: ['0 %'] }, { x: 1, y: null, tooltip: [] }, { x: 2, y: 40, tooltip: ['40 %'] }] },
        ],
        band: { lower: 1, upper: 0, color: 'plan' },
      },
      LIGHT_CHART_THEME,
    );
    const polylines = draw.calls.filter((c) => c.op === 'polyline');
    expect(polylines.some((c) => c.args[1] === LIGHT_CHART_THEME.planLate && (c.args[2] as { dash?: number[] })?.dash?.join() === '2,3')).toBe(true);
    // The actual line breaks at the missing point, so it has no segment of its own.
    expect(polylines.filter((c) => c.args[1] === LIGHT_CHART_THEME.actual)).toHaveLength(0);
    expect(draw.calls.some((c) => c.op === 'setAlpha' && c.args[0] === 0.15)).toBe(true);
    expect(draw.calls.some((c) => c.op === 'fillPolygon')).toBe(true);
    expect(draw.calls.some((c) => c.op === 'text' && c.args[2] === 'Progress curve')).toBe(true);
    expect(layout.points.filter((p) => p.title === 'Actual')).toHaveLength(2);
  });
});
```

`src/features/analytics/charts/bar-chart.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { drawSplitBar, drawStackedBarChart, drawWaterfallChart } from '@/features/analytics/charts/bar-chart';
import { LIGHT_CHART_THEME } from '@/features/analytics/charts/chart-light-theme';
import { createRecordingDraw2D } from '@/features/schedule/gantt/draw2d';

const box = { x: 0, y: 0, width: 640, height: 320 };

describe('bar charts (R31 b–d)', () => {
  it('draws each waterfall step from the cumulative movement before it to the one after it', () => {
    const draw = createRecordingDraw2D(640, 320);
    const layout = drawWaterfallChart(draw, box, {
      title: 'Finish movement by update', xTitle: 'Update', yTitle: 'Days since baseline',
      labels: ['BL-01', 'UP-01', 'UP-02'], cumulative: [0, -3, -1], highlight: 2,
      format: (d) => `${d > 0 ? '+' : ''}${d} d`,
    }, LIGHT_CHART_THEME);
    // One point per bar, at the bar's end: -3 days sits lower on screen than -1 day.
    expect(layout.points.map((p) => p.title)).toEqual(['UP-01', 'UP-02']);
    expect(layout.points[0]!.y).toBeGreaterThan(layout.points[1]!.y);
    const fills = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args[4]);
    expect(fills).toEqual(expect.arrayContaining([LIGHT_CHART_THEME.later, LIGHT_CHART_THEME.earlier]));
    const labels = draw.calls.filter((c) => c.op === 'text').map((c) => c.args[2]);
    expect(labels).toEqual(expect.arrayContaining(['-3 d', '+2 d']));
    expect(draw.calls.some((c) => c.op === 'strokeRect')).toBe(true);
  });

  it('outlines a stacked series so bars never differ by colour alone', () => {
    const draw = createRecordingDraw2D(640, 320);
    drawStackedBarChart(draw, box, {
      title: 'Critical activities by update', xTitle: 'Update', yTitle: 'Activities', labels: ['BL-01', 'UP-01'],
      series: [
        { label: 'Critical', color: 'later', outlined: false, values: [3, 4] },
        { label: 'Near critical', color: 'plan', outlined: true, values: [2, 1] },
      ],
    }, LIGHT_CHART_THEME);
    // Both near-critical segments are outlined (the legend swatch may add one more).
    expect(
      draw.calls.filter((c) => c.op === 'strokeRect' && c.args[4] === LIGHT_CHART_THEME.foreground).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('stacks the split from zero, part after part', () => {
    const draw = createRecordingDraw2D(640, 120);
    const layout = drawSplitBar(draw, { x: 0, y: 0, width: 640, height: 120 }, {
      title: 'Progress and plan changes',
      parts: [
        { label: 'Progress', value: -5, color: 'actual', text: '-5 d' },
        { label: 'Plan changes', value: 2, color: 'plan', text: '+2 d' },
      ],
    }, LIGHT_CHART_THEME);
    expect(layout.points.map((p) => p.title)).toEqual(['Progress', 'Plan changes']);
  });
});
```

`src/features/analytics/charts/chart-theme.test.ts` mirrors `src/features/schedule/gantt/theme.test.ts`. It checks that every `LIGHT_CHART_THEME` field equals its token's `:root` value in `src/index.css`. It also checks that `chart-theme.ts` holds no hex literal (`/#[0-9a-f]{3,8}\b/i`).

`src/features/analytics/ChartCanvas.test.tsx`:
```ts
it('offers the data as a table and a keyboard tooltip (R30)', async () => {
  const user = userEvent.setup();
  render(
    <ChartCanvas
      title="Finish date trend"
      height={240}
      render={(_draw, box) => ({
        plot: box,
        points: [
          { x: 10, y: 10, title: 'UP-01', lines: ['Forecast finish 30.11.2026'] },
          { x: 20, y: 20, title: 'UP-02', lines: ['Forecast finish 04.12.2026'] },
        ],
      })}
      table={{ columns: ['Schedule', 'Forecast finish'], rows: [['UP-01', '30.11.2026'], ['UP-02', '04.12.2026']] }}
    />,
  );
  const canvas = screen.getByRole('img', { name: 'Finish date trend' });
  canvas.focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('status')).toHaveTextContent(/UP-01.*Forecast finish 30\.11\.2026/);
  await user.keyboard('{End}');
  expect(screen.getByRole('status')).toHaveTextContent('UP-02');
  await user.click(screen.getByRole('button', { name: 'Table' }));
  expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  const table = screen.getByRole('table', { name: 'Finish date trend' });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** the interfaces and pins above. Fonts follow the Gantt's: `600 11px Inter` for titles and `400 10px Inter` for ticks.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics`, then `npm run check`.
Expected: PASS; the `check:contrast` line counts seven more checks.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(analytics): chart core on Draw2D"
```

---

### Task 9: Dashboard shell

**Spec:** §4.1 R2–R4 (copy); §4.3 R7; §4.8 R23–R26; D7.

**Files:**
- Create: `src/pages/DashboardPage.tsx`, `src/pages/DashboardPage.test.tsx`.
- Create: `src/features/analytics/labels.ts`, `labels.test.ts` and `dashboard-data.ts`.
- Create: `src/features/analytics/DashboardHeader.tsx`, `PeriodPicker.tsx`, `SchedulesPopover.tsx` and `SeriesLoading.tsx`.
- Create: the tab shells `OverviewTab.tsx`, `DelaysTab.tsx`, `CriticalPathTab.tsx` and `ProgressTab.tsx`. Each is a `section` labelled by an `h2` with the tab's name; Tasks 10–13 fill them.
- Modify: `src/app/router.tsx`. Add the route `w/:workspaceId/p/:projectId/dashboard/:tab?` → `DashboardPage`.
- Modify: `src/app/router.test.tsx`. The heading assertions stay; the Dashboard no longer shows the later-phase notice.

**Interfaces:**
- Consumes: Task 7's hooks and types.
- Produces:
```ts
// dashboard-data.ts
export interface DashboardData {
  workspaceId: ID;
  project: { id: ID; code: string; name: string };
  members: readonly AnalysisMember[]; // [0] is the reference
  movements: ReadonlyArray<number | null>;
  analysisCalendar: ScheduleCalendar;
  from: AnalysisMember;
  to: AnalysisMember;
  period: { status: AnalysisStatus; analysis: PeriodAnalysis | null };
  split: { status: AnalysisStatus; split: PeriodSplit | null };
  curves: { status: AnalysisStatus; curves: ProgressCurves | null };
}
// labels.ts
export const HELP_TEXT = 'Analyses use the primary baseline and every schedule with an update number.';
export const CHANGE_TAG_LABELS: Record<ChangeTag, string>; // 'Added', 'Started late', 'Finished late',
// 'Duration changed', 'Logic changed', 'Constraint changed', 'Calendar changed'
export const CRITICAL_REASON_LABELS: Record<CriticalReason, string>; // 'Added', 'Now critical',
// 'Completed', 'Removed', 'No longer critical'
export function noticeText(notice: AnalysisNotice): string;
export function leftOutText(member: { schedule: Pick<Schedule, 'name' | 'code'>; reason: LeftOutReason }): string;
export function seriesLine(members: ReadonlyArray<{ schedule: Pick<Schedule, 'name'>; digest: Pick<VersionDigest, 'statusDate'> }>): string;
export function memberLabel(member: { schedule: Pick<Schedule, 'name' | 'code'>; digest: Pick<VersionDigest, 'statusDate'> }): string;
export function formatDays(minutes: number | null, hoursPerDay: number): string; // formatWorkingDays, signed
export function formatPoints(points: number | null): string; // '-8.4 pts', '+2.0 pts', '0.0 pts', '—'
export function formatPercentValue(value: number | null): string; // '15.5 %', '50 %', '—'
export function wholeDays(minutes: number, hoursPerDay: number): number; // Math.round(|m| / (h × 60))
```
- Pins:
  - **Page heading:** `{project name} · Dashboard` with the project code chip, as the placeholder had.
  - **Tabs:** a `nav` with `aria-label="Dashboard sections"`, holding links "Overview", "Delays", "Critical path" and "Progress" to `…/dashboard`, `…/dashboard/delays`, `…/dashboard/critical-path` and `…/dashboard/progress`. Each link keeps `location.search`; the current one has `aria-current="page"`. An unknown `:tab` renders `NotFoundPage`.
  - **States:**
    - a list failure shows "The schedules couldn't be loaded." with "Retry";
    - while loading, `SeriesLoading` shows "Reading schedules {i} of {n}…" with a `role="progressbar"` labelled "Reading schedules", where i = min(done + 1, n);
    - with fewer than two candidates, or fewer than two usable members, the empty state of R26 shows, with the "Open files" link to `/w/{ws}/p/{project}/files`.
  - **Header:**
    - `seriesLine`, with the muted `HELP_TEXT` under it;
    - the "Schedules" popover button;
    - `PeriodPicker`, two selects labelled "From" (every member but the last) and "To" (members after From), with options `memberLabel`.
  - **Schedules popover:** every member as `memberLabel` with its tags ("Primary baseline", "Update {n}", "Current"), then every `leftOutText`, then `HELP_TEXT`.
  - **Notices:** a `role="region"` labelled "Analysis notices", shown when there are any. It lists every `leftOutText` and then every `noticeText`.
  - **Copy:**
    - `seriesLine`: "{reference name} and {n} updates · latest {name}, status date {date}", with "1 update" for one;
    - `memberLabel`: "{name} ({code}) · {status date}", where "—" stands for a missing code or date;
    - `leftOutText`: "{name} ({code}) is left out: {reason}.", where the reason is "it has no activities", "it couldn't be read" or "it couldn't be calculated: {message}" (the message without its own final full stop);
    - the `noticeText` strings are spec R2–R4's.
  - **Hooks:**
    - `DashboardPage` creates one `useScheduleEngine()` and passes it to every analysis hook.
    - It enables `usePeriodSplit` on Overview and Delays, and `useProgressCurves` on Overview and Progress.
    - It passes `DashboardData` to the current tab.

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/labels.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  formatDays,
  formatPercentValue,
  formatPoints,
  leftOutText,
  memberLabel,
  noticeText,
  seriesLine,
} from '@/features/analytics/labels';

const member = (name: string, code: string | null, statusDate: string | null) => ({
  schedule: { name, code },
  digest: { statusDate },
});

describe('analysis labels (R2–R4, R24)', () => {
  it('words the notices', () => {
    expect(noticeText({ kind: 'calculated_in_memory', name: 'Update 2' })).toBe(
      'Update 2 was saved before its dates were calculated. The analysis calculates them in memory; open it in Edit mode, calculate and save to keep them.',
    );
    expect(
      noticeText({ kind: 'status_date_moved', name: 'Update 2', from: '2026-01-05T08:00', to: '2026-01-12T08:00' }),
    ).toBe("Update 2's dates were calculated with the status date 05.01.2026. Open it in Edit mode, calculate and save to analyse it at 12.01.2026.");
    expect(noticeText({ kind: 'no_status_date', name: 'Update 2' })).toBe(
      'Update 2 has no status date, so it has no point on the progress curve.',
    );
    expect(noticeText({ kind: 'capped' })).toBe('Only the reference and the latest 59 updates are analysed.');
    expect(noticeText({ kind: 'out_of_order', name: 'Update 3', previousName: 'Update 2' })).toBe(
      'Update numbers and status dates disagree: Update 3 has an earlier status date than Update 2.',
    );
  });

  it('says why a schedule is left out', () => {
    const schedule = { name: 'Update 4', code: 'UP-04' };
    expect(leftOutText({ schedule, reason: { kind: 'no_activities' } })).toBe(
      'Update 4 (UP-04) is left out: it has no activities.',
    );
    expect(leftOutText({ schedule, reason: { kind: 'unreadable' } })).toBe(
      "Update 4 (UP-04) is left out: it couldn't be read.",
    );
    expect(leftOutText({ schedule, reason: { kind: 'not_calculated', message: 'The schedule has a cycle.' } })).toBe(
      "Update 4 (UP-04) is left out: it couldn't be calculated: The schedule has a cycle.",
    );
  });

  it('describes the series and its members', () => {
    expect(
      seriesLine([
        member('Baseline', 'BL-01', '2026-09-26T08:00'),
        member('Update 1', 'UP-01', '2026-10-26T08:00'),
        member('Update 2', 'UP-02', '2026-11-18T08:00'),
      ]),
    ).toBe('Baseline and 2 updates · latest Update 2, status date 18.11.2026');
    expect(seriesLine([member('Baseline', 'BL-01', null), member('Update 1', 'UP-01', null)])).toBe(
      'Baseline and 1 update · latest Update 1, status date —',
    );
    expect(memberLabel(member('Update 1', null, '2026-10-26T08:00'))).toBe('Update 1 (—) · 26.10.2026');
  });

  it('formats days, points and percentages', () => {
    expect(formatDays(-1440, 8)).toBe('-3 d');
    expect(formatDays(2400, 8)).toBe('+5 d');
    expect(formatDays(null, 8)).toBe('—');
    expect(formatPoints(-25)).toBe('-25.0 pts');
    expect(formatPoints(2)).toBe('+2.0 pts');
    expect(formatPoints(0.04)).toBe('0.0 pts');
    expect(formatPercentValue(15.5)).toBe('15.5 %');
    expect(formatPercentValue(50)).toBe('50 %');
    expect(formatPercentValue(null)).toBe('—');
  });
});
```

`src/pages/DashboardPage.test.tsx`. It uses `renderApp` from `@/test/render` with `createTestDataLayer({ now: new Date('2026-11-25T12:00:00') })`; `dashboardUrl(code, tab?)` builds the URL from the seed's personal workspace and the project with that code.
```ts
it("shows Harbor's series, the default period and the tabs (R23, R24, R7)", async () => {
  renderApp(dashboardUrl('003'), { dataLayer });
  expect(await screen.findByRole('heading', { level: 1, name: 'Harbor Logistics Hub · Dashboard' })).toBeInTheDocument();
  expect(await screen.findByText('Baseline and 2 updates · latest Update 2, status date 18.11.2026')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent('Update 1 (UP-01) · 26.10.2026');
  expect(screen.getByRole('combobox', { name: 'To' })).toHaveTextContent('Update 2 (UP-02) · 18.11.2026');
  const sections = screen.getByRole('navigation', { name: 'Dashboard sections' });
  expect(within(sections).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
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
  expect(within(popover).getByText('Analyses use the primary baseline and every schedule with an update number.')).toBeInTheDocument();
});

it('shows the empty state with fewer than two usable schedules (R26)', async () => {
  renderApp(dashboardUrl('004'), { dataLayer });
  expect(await screen.findByRole('heading', { name: 'Nothing to analyse yet' })).toBeInTheDocument();
  expect(
    screen.getByText(
      "Analyses compare a project's baseline with its updates. Mark the primary baseline and give each update an update number in Schedule details, or start the next update with New update.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open files' })).toHaveAttribute('href', expect.stringMatching(/\/files$/));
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
  expect(screen.getByRole('progressbar', { name: 'Reading schedules' })).toHaveAttribute('aria-valuenow', '1');
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics/labels.test.ts src/pages/DashboardPage.test.tsx src/app/router.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** the interfaces and pins above, with the existing shadcn `Select`, `Popover`, `Button` and `Progress` components and the empty-state pattern of `ProjectFilesPage`.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics src/pages src/app`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(dashboard): the project dashboard with its series, period and tabs"
```

---

### Task 10: Overview

**Spec:** §4.3 R9; §4.8 R27; §4.9 R29; §4.10 R31 a.

**Files:**
- Create: `src/features/analytics/insights.ts` and `insights.test.ts`.
- Create: `src/features/analytics/overview.ts` and `overview.test.ts` (tiles, the finish trend spec and table, milestone options).
- Create: `src/features/analytics/MilestonePicker.tsx`.
- Modify: `src/features/analytics/OverviewTab.tsx`; create `OverviewTab.test.tsx`.
- Create: `src/test/analytics.ts` (`seedDashboardData`).

**Interfaces:**
- Consumes: `DashboardData` (Task 9), the chart core (Task 8), the labels (Task 9).
- Produces:
```ts
// insights.ts
export interface InsightInput {
  fromCode: string; toCode: string;
  forecastFinish: WallClock | null; baselineFinish: WallClock | null;
  movement: number | null; sinceBaseline: number | null;
  split: PeriodSplit | null;
  joined: ReadonlyArray<{ code: string; name: string; slip: number | null }>;
  deviation: CurveDeviation | null;
  bei: ProgressCurves['bei'];
  hoursPerDay: number;
}
export function buildInsights(input: InsightInput): string[];
export function insightInput(data: DashboardData): InsightInput;
// overview.ts
export interface OverviewTileInput extends InsightInput { criticalNow: number | null; joinedCount: number; leftCount: number }
export function overviewTiles(input: OverviewTileInput): Array<{ label: string; value: string; sub: string }>;
export function overviewTileInput(data: DashboardData): OverviewTileInput;
export function milestoneOptions(latest: AnalysisMember): Array<{ key: string; label: string }>; // '{code} {name}'
export function finishTrendSpec(members: readonly AnalysisMember[], chosen: readonly string[]): LineChartSpec;
export function finishTrendTable(members: readonly AnalysisMember[], chosen: readonly string[]): { columns: string[]; rows: string[][] };
// src/test/analytics.ts
export function seedDashboardData(): Promise<DashboardData>;
```
- Pins:
  - **Sentences (R29).**
    - Whole days are `wholeDays`. A figure that rounds to 0 takes the "didn't move" or "matches" form.
    - `sinceBaseline` = `movements[index of To]`.
    - **Sentence 2** shows only when the split is ok and sentence 1 moved. Its three forms are: "Progress moved it {n} and plan changes {m}."; "Progress didn't move it and plan changes moved it {m}."; and "Progress moved it {n} and plan changes didn't move it." Here {n} and {m} read "{k} day(s) later|earlier".
    - **Sentence 4** names the joined activity with the most negative slip (null last), then the lowest code.
    - **Sentence 5** uses `formatPercentValue` for A, and `|difference|.toFixed(1)` points. It drops ", where the plan was on {date}" when `positionDate` is `null`, and reads "on the baseline plan" when |difference| < 0.05.
    - **Sentence 6** gives BEI with `toFixed(2)`, and says "1 is finished" for 1.
  - **Tiles (R27)**, in order:
    - "Forecast finish": the date, with "{formatDays(sinceBaseline)} vs baseline";
    - "Period": `formatDays(movement)`, with "{from code} → {to code}";
    - "Progress": `formatPercentValue(actual)`, with "Plan {formatPercentValue(plannedEarly)}";
    - "Schedule position": `formatDays(positionMinutes)`, with "vs baseline plan";
    - "BEI": the value, with "{finished} finished · {due} due";
    - "Critical activities": the count now, with "{j} joined · {l} left".
    - A missing value is "—".
  - **Overview layout:** the tiles; then a `role="region"` labelled "What changed" with one `li` per sentence; then a `ChartCanvas` titled "Finish date trend" with the "Milestones ({n})" picker.
  - **Finish date trend (R9, R31 a):**
    - x is a category axis with labels "{code} · {DD.MM.YYYY}"; y is a time axis padded by one day.
    - "Forecast finish" is drawn in `plan`, solid, with circle markers. "Baseline finish" is a dashed `reference` rule.
    - Milestone i is drawn in `planLate`, with marker `['square', 'diamond', 'triangle'][i % 3]` and dash `[null, [4, 3], [1, 3]][Math.floor(i / 3)]`. A member without the milestone has `y: null`.
  - **Milestone picker:** a popover of checkboxes. When 8 are chosen, the unchecked boxes are disabled.
  - **`seedDashboardData`:**
    - It builds Harbor's three documents with `makeSeedScheduleDocument` at status dates 2026-09-26, 2026-10-26 and 2026-11-18 (variants `baseline`, `update1`, `update`).
    - It solves them with `solve`, digests them, and computes `finishMovements`, `analyzePeriod`, `splitPeriod` and `progressCurves` for UP-01 → UP-02.
    - It takes the schedule rows from `createTestDataLayer({ now: new Date('2026-11-25T12:00:00') })`.

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/insights.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildInsights, type InsightInput } from '@/features/analytics/insights';

const base: InsightInput = {
  fromCode: 'UP-01',
  toCode: 'UP-02',
  forecastFinish: '2026-11-30T17:00',
  baselineFinish: '2026-10-19T17:00',
  movement: -8640,
  sinceBaseline: -14880,
  split: { ok: true, progress: -2400, planChanges: -6240, engineFinishGap: 0 },
  joined: [
    { code: 'A1030', name: 'Utility relocation', slip: -480 },
    { code: 'A1020', name: 'Excavation and shoring', slip: -2400 },
  ],
  deviation: {
    statusDate: '2026-11-18T08:00',
    plannedEarly: 100,
    plannedLate: 100,
    actual: 15.5,
    difference: -84.5,
    positionMinutes: -12000,
    positionDate: '2026-10-07T12:00',
  },
  bei: { due: 6, finished: 1, value: 1 / 6 },
  hoursPerDay: 8,
};

describe('buildInsights (R29)', () => {
  it('writes the six sentences in order', () => {
    expect(buildInsights(base)).toEqual([
      'The forecast finish moved 18 days later from UP-01 to UP-02, to 30.11.2026.',
      'Progress moved it 5 days later and plan changes 13 days later.',
      'It is 31 days later than the baseline finish (19.10.2026).',
      '2 activities joined the critical path, among them A1020 Excavation and shoring.',
      'Progress (15.5 %) is 84.5 points behind the baseline plan, where the plan was on 07.10.2026.',
      'By the status date 6 activities were due and 1 is finished (BEI 0.17).',
    ]);
  });

  it('words standstills, earlier finishes and single counts', () => {
    const lines = buildInsights({
      ...base,
      movement: 0,
      sinceBaseline: 480,
      joined: [{ code: 'A1020', name: 'Excavation and shoring', slip: null }],
      deviation: { ...base.deviation!, actual: 15.5, difference: 0.04 },
      bei: { due: 1, finished: 1, value: 1 },
    });
    expect(lines).toEqual([
      "The forecast finish didn't move from UP-01 to UP-02 (30.11.2026).",
      'It is 1 day earlier than the baseline finish (19.10.2026).',
      '1 activity joined the critical path: A1020 Excavation and shoring.',
      'Progress (15.5 %) is on the baseline plan.',
      'By the status date 1 activity was due and 1 is finished (BEI 1.00).',
    ]);
  });

  it('words a part of the split that did not move', () => {
    const lines = buildInsights({
      ...base,
      movement: 960,
      split: { ok: true, progress: 0, planChanges: 960, engineFinishGap: 0 },
    });
    expect(lines[0]).toBe('The forecast finish moved 2 days earlier from UP-01 to UP-02, to 30.11.2026.');
    expect(lines[1]).toBe("Progress didn't move it and plan changes moved it 2 days earlier.");
  });

  it('leaves out the progress sentences without a status date', () => {
    const lines = buildInsights({ ...base, deviation: null, bei: null, split: null });
    expect(lines).toHaveLength(3);
    expect(lines.some((l) => l.startsWith('Progress ('))).toBe(false);
  });
});
```

`src/features/analytics/overview.test.ts`:
```ts
it('fills the six tiles (R27)', () => {
  expect(overviewTiles({ ...base, criticalNow: 3, joinedCount: 1, leftCount: 1 })).toEqual([
    { label: 'Forecast finish', value: '30.11.2026', sub: '-31 d vs baseline' },
    { label: 'Period', value: '-18 d', sub: 'UP-01 → UP-02' },
    { label: 'Progress', value: '15.5 %', sub: 'Plan 100 %' },
    { label: 'Schedule position', value: '-25 d', sub: 'vs baseline plan' },
    { label: 'BEI', value: '0.17', sub: '1 finished · 6 due' },
    { label: 'Critical activities', value: '3', sub: '1 joined · 1 left' },
  ]);
});

it("shows a dash for figures that don't exist", () => {
  const tiles = overviewTiles({ ...base, movement: null, deviation: null, bei: null, criticalNow: null, joinedCount: 0, leftCount: 0 });
  expect(tiles.find((t) => t.label === 'Period')!.value).toBe('—');
  expect(tiles.find((t) => t.label === 'BEI')!.value).toBe('—');
  expect(tiles.find((t) => t.label === 'Schedule position')!.value).toBe('—');
});

it('breaks a milestone line where a member lacks it (R9)', async () => {
  const data = await seedDashboardData();
  const spec = finishTrendSpec(data.members, ['a1050']);
  expect(spec.series.map((s) => s.label)).toEqual(['Forecast finish', 'A1050 Substructure complete']);
  expect(spec.series[1]!.points).toHaveLength(3);
  expect(spec.rules![0]).toMatchObject({ axis: 'y', color: 'reference' });
});
```
(`base` is the `InsightInput` of `insights.test.ts`, repeated in this file.)

`src/features/analytics/OverviewTab.test.tsx`:
```ts
it('shows the tiles, what changed and the finish trend (R27, R29, R9)', async () => {
  const data = await seedDashboardData();
  renderWithProviders(<OverviewTab data={data} />);
  for (const label of ['Forecast finish', 'Period', 'Progress', 'Schedule position', 'BEI', 'Critical activities']) {
    expect(screen.getByText(label)).toBeInTheDocument();
  }
  const changed = screen.getByRole('region', { name: 'What changed' });
  expect(within(changed).getAllByRole('listitem')[0]).toHaveTextContent(
    /^The forecast finish moved \d+ days? later from UP-01 to UP-02, to \d{2}\.\d{2}\.\d{4}\.$/,
  );
  expect(screen.getByRole('img', { name: 'Finish date trend' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Milestones (2)' })).toBeInTheDocument();
});
```
(`renderWithProviders` is the helper `src/test/render.tsx` already offers for components; use its name there.)

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics src/pages`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(dashboard): overview sentences, tiles and the finish trend"
```

---

### Task 11: Delays

**Spec:** §4.4 R11, R12; §4.5 R13 (display); §4.8 R28; §4.10 R31 b–c; D19.

**Files:**
- Create: `src/features/analytics/delays.ts`, `delays.test.ts` and `links.ts`.
- Modify: `src/features/analytics/DelaysTab.tsx`; create `DelaysTab.test.tsx`.
- Modify: `src/pages/SchedulePage.tsx` (the `activity` search parameter) and `src/pages/SchedulePage.test.tsx` (one case).

**Interfaces:**
- Produces:
```ts
// delays.ts
export function driverRows(analysis: PeriodAnalysis, filter: { criticalOnly: boolean; tags: ReadonlySet<ChangeTag> }): { rows: PeriodActivity[]; total: number };
export function countItems(counts: PeriodCounts): Array<{ id: ChangeTag | 'removed'; text: string }>;
export function waterfallSpec(members: readonly AnalysisMember[], movements: ReadonlyArray<number | null>, toIndex: number, hoursPerDay: number): WaterfallSpec;
export function waterfallTable(...same arguments): { columns: string[]; rows: string[][] };
export function splitText(split: Extract<PeriodSplit, { ok: true }>, hoursPerDay: number): string; // 'Progress -5 d · Plan changes +2 d'
export function splitNote(split: Extract<PeriodSplit, { ok: true }>, fromName: string, hoursPerDay: number): string | null;
// links.ts
export function scheduleLink(workspaceId: ID, projectId: ID, scheduleId: ID, activityId: string): string;
```
- Pins:
  - **`driverRows` (R12, D19):**
    - With no tags chosen, the rows are To's activities that are critical now, or have `slip < 0`, or are Added. With tags chosen, they are every activity with any chosen tag.
    - `criticalOnly` keeps those critical now.
    - Sort: critical first, then slip ascending (null last), then code.
    - At most 500 rows; `total` counts the rows before the cap.
  - **`countItems` (R11):** the R11 order: added, removed, duration, logic, constraint, calendar, started late, finished late. The singular is used for 1, as in "1 duration change".
  - **`waterfallSpec`:** `cumulative[i] = movements[i] / (hoursPerDay × 60)`, labels are the member codes, `highlight` is `toIndex`, and `format` is `formatDays` of the step.
  - **`splitNote`:** shown when |engineFinishGap| > hoursPerDay × 60. It reads "This app calculates {From name}'s finish {n} day(s) {earlier|later} than the dates it shows, so the split is approximate.", where a negative gap means later.
  - **Tab layout:**
    1. `ChartCanvas` "Finish movement by update".
    2. Section "Progress and plan changes":
       - while the split loads, "Estimating the split…";
       - when it is ready, `splitText`, a `drawSplitBar` canvas (Progress in `actual`, Plan changes in `plan`), the muted line "Estimated with this app's calculation." and any note;
       - when it isn't available, "The split isn't available: {message}."
    3. Section "Activities that moved":
       - the `countItems` as toggle buttons (`aria-pressed`), separated by " · ". "{r} removed" opens a popover titled "Removed activities" listing code and name.
       - The switch "Critical activities only", on by default. Switching any tag on turns it off (D19), and the user can switch it on again.
       - The table, with caption "Activities that moved" and columns "Code", "Name", "Finish before", "Finish now", "Slip", "Critical", "Changes", plus a last column whose header is visually hidden and reads "Actions". Each row there has a "Show in schedule" link labelled `Show {code} in schedule`.
       - "—" stands for a missing value. Critical reads "Yes" or is empty. Changes lists the tag labels joined by ", ".
       - "Showing 500 of {n}." appears when capped, and "No activities match." when there are no rows.
  - **`scheduleLink`:** `/w/{ws}/p/{p}/schedule?scheduleId={id}&activity={activityId}`.
  - **`SchedulePage`:** once the editor's document is ready, it selects `act:{activity}` once per (schedule, activity) when that activity exists, and scrolls it into view. Unknown ids are ignored.

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/delays.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { PeriodActivity, PeriodAnalysis } from '@/data/schedule-types';
import { countItems, driverRows, splitNote, splitText } from '@/features/analytics/delays';

const act = (overrides: Partial<PeriodActivity> & { code: string }): PeriodActivity => ({
  key: overrides.code.toLowerCase(), id: `act:${overrides.code}`, name: overrides.code, type: 'task',
  status: 'not_started', finishBefore: null, finishNow: null, slip: 0, floatBefore: 0, floatNow: 0,
  criticalBefore: false, criticalNow: false, nearCriticalNow: false, hoursPerDay: 8, tags: [], ...overrides,
});
const analysisOf = (activities: PeriodActivity[]) => ({ activities }) as unknown as PeriodAnalysis;
const sample = analysisOf([
  act({ code: 'B', criticalNow: true, slip: -1440 }),
  act({ code: 'A', slip: -240 }),
  act({ code: 'E', criticalNow: true, slip: null, tags: ['added'] }),
  act({ code: 'C', criticalNow: true, slip: -480, tags: ['logic_changed'] }),
  act({ code: 'F', slip: 0 }),
  act({ code: 'D', slip: -1440, tags: ['constraint_changed'] }),
]);
const codes = (result: { rows: PeriodActivity[] }) => result.rows.map((r) => r.code);

describe('driverRows (R12, D19)', () => {
  it('lists critical, slipped and added activities, critical first, then by slip', () => {
    expect(codes(driverRows(sample, { criticalOnly: false, tags: new Set() }))).toEqual(['B', 'C', 'E', 'D', 'A']);
    expect(codes(driverRows(sample, { criticalOnly: true, tags: new Set() }))).toEqual(['B', 'C', 'E']);
  });

  it('lists every activity with a chosen tag', () => {
    expect(codes(driverRows(sample, { criticalOnly: false, tags: new Set(['constraint_changed']) }))).toEqual(['D']);
  });

  it('shows at most 500 rows', () => {
    const many = analysisOf(Array.from({ length: 600 }, (_, i) => act({ code: `X${i}`, criticalNow: true })));
    const result = driverRows(many, { criticalOnly: false, tags: new Set() });
    expect(result.rows).toHaveLength(500);
    expect(result.total).toBe(600);
  });
});

describe('countItems (R11)', () => {
  it('counts the changes, singular for one', () => {
    expect(
      countItems({ added: 1, removed: 2, durationChanged: 1, logicChanged: 3, constraintChanged: 0,
        calendarChanged: 1, startedLate: 1, finishedLate: 2 }).map((c) => c.text),
    ).toEqual(['1 added', '2 removed', '1 duration change', '3 logic changes', '0 constraint changes',
      '1 calendar change', '1 started late', '2 finished late']);
  });
});

describe('the split (R13)', () => {
  it('words the two parts and notes a finish this app calculates differently', () => {
    const split = { ok: true as const, progress: -2400, planChanges: 960, engineFinishGap: -960 };
    expect(splitText(split, 8)).toBe('Progress -5 d · Plan changes +2 d');
    expect(splitNote(split, 'Update 1', 8)).toBe(
      "This app calculates Update 1's finish 2 days later than the dates it shows, so the split is approximate.",
    );
    expect(splitNote({ ...split, engineFinishGap: -480 }, 'Update 1', 8)).toBeNull();
  });
});
```

`src/features/analytics/DelaysTab.test.tsx`:
```ts
it('lists the activities with a chosen change and links them to the schedule (R11, R12, R28, D19)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<DelaysTab data={data} />);
  expect(screen.getByRole('img', { name: 'Finish movement by update' })).toBeInTheDocument();
  expect(screen.getByText("Estimated with this app's calculation.")).toBeInTheDocument();
  const criticalOnly = screen.getByRole('switch', { name: 'Critical activities only' });
  expect(criticalOnly).toBeChecked();
  await user.click(screen.getByRole('button', { name: /logic changes?$/ }));
  expect(criticalOnly).not.toBeChecked();
  const table = screen.getByRole('table', { name: 'Activities that moved' });
  const row = within(table).getAllByRole('row').find((r) => /Logic changed/.test(r.textContent ?? ''))!;
  const link = within(row).getByRole('link', { name: /^Show .+ in schedule$/ });
  expect(link.getAttribute('href')).toMatch(/\/schedule\?scheduleId=.+&activity=act%3A|\/schedule\?scheduleId=.+&activity=act:/);
});
```

Add to `src/pages/SchedulePage.test.tsx`:
```ts
it('selects the activity a dashboard link names (R28)', async () => {
  // Harbor's UP-02 with ?scheduleId={UP-02 id}&activity=act:00002, as the other SchedulePage tests render it.
  const row = await screen.findByRole('row', { name: /A1020/ });
  await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics/delays.test.ts src/features/analytics/DelaysTab.test.tsx src/pages/SchedulePage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces and pins above. The table is not virtualized; it has at most 500 rows.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics src/pages`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(dashboard): the delays tab"
```

---

### Task 12: Critical path

**Spec:** §4.6 R15–R17; §4.10 R31 d.

**Files:**
- Create: `src/features/analytics/critical.ts` and `critical.test.ts`.
- Modify: `src/features/analytics/CriticalPathTab.tsx`; create `CriticalPathTab.test.tsx`.

**Interfaces:**
- Produces:
```ts
export type CriticalSegment = 'joined' | 'left' | 'still';
export function criticalRows(analysis: PeriodAnalysis, segment: CriticalSegment): string[][]; // display cells
export function criticalSummary(analysis: PeriodAnalysis): string; // 'Critical activities: 3 → 3 · 2 joined · 2 left'
export function floatErosionRows(analysis: PeriodAnalysis): string[][];
export function criticalByUpdateSpec(members: readonly AnalysisMember[]): StackedBarSpec;
export function criticalByUpdateTable(members: readonly AnalysisMember[]): { columns: string[]; rows: string[][] };
```
- Pins:
  - **Segmented control:** a radio group labelled "Critical path change" with "Joined ({n})", "Left ({n})" and "Still critical ({n})"; Joined is chosen by default.
  - **Lists:**
    - Each list is a table captioned "Joined", "Left" or "Still critical", with columns "Code", "Name", "Float before", "Float now", "Finish now" and "Reason". "Still critical" has no Reason column.
    - Floats use `formatDays`; reasons use `CRITICAL_REASON_LABELS`; a value that doesn't exist is "—".
    - The last column holds the `Show {code} in schedule` link, which opens From for Removed rows and To otherwise.
  - **"Float erosion":** a table with columns "Code", "Name", "Float before", "Float now", "Change" and "Critical".
  - **Chart "Critical activities by update":**
    - per member, the activities that aren't completed and are critical, and those near critical;
    - "Critical" is drawn in `later`; "Near critical" in `plan` with `outlined: true`.

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/critical.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { CriticalChange, PeriodAnalysis } from '@/data/schedule-types';
import { criticalRows, criticalSummary } from '@/features/analytics/critical';

const change = (overrides: Partial<CriticalChange> & { code: string }): CriticalChange => ({
  key: overrides.code.toLowerCase(), side: 'to', id: `act:${overrides.code}`, name: overrides.code,
  floatBefore: 0, floatNow: 0, finishNow: '2026-01-16T17:00', reason: null, hoursPerDay: 8, ...overrides,
});
const analysis = {
  critical: {
    before: 3,
    now: 3,
    joined: [change({ code: 'C', floatBefore: 1440, floatNow: -480, reason: 'now_critical' }),
      change({ code: 'E', floatBefore: null, reason: 'added' })],
    left: [change({ code: 'R', side: 'from', floatNow: null, finishNow: null, reason: 'removed' })],
    still: [change({ code: 'B' })],
  },
} as unknown as PeriodAnalysis;

describe('critical path change (R15, R16)', () => {
  it('summarises the change', () => {
    expect(criticalSummary(analysis)).toBe('Critical activities: 3 → 3 · 2 joined · 1 left');
  });

  it('fills the lists, with a dash for values that do not exist', () => {
    expect(criticalRows(analysis, 'joined')).toEqual([
      ['C', 'C', '+3 d', '-1 d', '16.01.2026', 'Now critical'],
      ['E', 'E', '—', '0 d', '16.01.2026', 'Added'],
    ]);
    expect(criticalRows(analysis, 'left')).toEqual([['R', 'R', '0 d', '—', '—', 'Removed']]);
    expect(criticalRows(analysis, 'still')).toEqual([['B', 'B', '0 d', '0 d', '16.01.2026']]);
  });
});
```

`src/features/analytics/CriticalPathTab.test.tsx`:
```ts
it('switches between joined, left and still critical (R16, R17)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<CriticalPathTab data={data} />);
  expect(screen.getByText(/^Critical activities: \d+ → \d+ · \d+ joined · \d+ left$/)).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /^Joined \(\d+\)$/ })).toBeChecked();
  expect(within(screen.getByRole('table', { name: 'Joined' })).getAllByRole('row').length).toBeGreaterThan(1);
  await user.click(screen.getByRole('radio', { name: /^Still critical \(\d+\)$/ }));
  const still = screen.getByRole('table', { name: 'Still critical' });
  expect(within(still).queryByRole('columnheader', { name: 'Reason' })).not.toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Float erosion' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Critical activities by update' })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics/critical.test.ts src/features/analytics/CriticalPathTab.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(dashboard): the critical path tab"
```

---

### Task 13: Progress

**Spec:** §4.7 R18–R22; §4.10 R31 e.

**Files:**
- Create: `src/features/analytics/progress.ts` and `progress.test.ts`.
- Modify: `src/features/analytics/ProgressTab.tsx`; create `ProgressTab.test.tsx`.

**Interfaces:**
- Produces:
```ts
export function progressCurveSpec(curves: ProgressCurves, members: readonly AnalysisMember[], to: AnalysisMember): LineChartSpec;
export function deviationFigures(curves: ProgressCurves, hoursPerDay: number): Array<[string, string]>;
export function memberRows(curves: ProgressCurves, members: readonly AnalysisMember[], hoursPerDay: number): string[][];
export function dueRows(curves: ProgressCurves): string[][];
```
- Pins:
  - **Curve chart, "Progress curve":**
    - x is a time axis titled "Date"; y is a percent axis titled "% complete".
    - "Planned (early)" is drawn in `plan`, solid. "Planned (late)" is drawn in `planLate`, dashed `[2, 3]`, and only when `hasLateDates`. The band between them is filled in `plan`.
    - "Actual" is drawn in `actual`, solid, with circle markers at the members' status dates.
    - "Forecast" is drawn in `forecast`, dashed `[6, 4]`, from `forecastStart` through the samples whose `forecast` isn't null.
    - A vertical `statusLine` rule marks To's status date, labelled "Status date".
  - **Figures (R22):** "Planned (early)", "Planned (late)", "Actual", "Difference" (`formatPoints`), "Schedule position" (`formatDays`), and "BEI" with "{finished} finished · {due} due". "—" stands for a missing value.
  - **Notes:**
    - always: "Weighted by original duration. Curves weighted by labour hours or cost will follow resource import.";
    - when `!hasLateDates`: "The baseline has no late dates. Calculate it to see the late curve.";
    - when `totalWeight === 0`: "No planned curve: the baseline has no activities with a duration.";
    - when To has no status date: "{To name} has no status date, so there is no deviation to show."
  - **Tables:**
    - "Due but not finished": columns "Code", "Name", "Baseline finish", "Finish now" and "Status" (`ACTIVITY_STATUS_LABELS`), the Show in schedule link, and "Showing 200 of {n}." when capped.
    - The per-member table, captioned "Progress by update", is also the chart's Table view. Its columns are "Schedule", "Status date", "Planned (early)", "Planned (late)", "Actual", "Difference" and "Schedule position".

- [ ] **Step 1: Write the failing tests**

`src/features/analytics/progress.test.ts`:
```ts
it('lists the deviation figures (R22)', () => {
  expect(deviationFigures(curvesFixture, 8)).toEqual([
    ['Planned (early)', '75 %'],
    ['Planned (late)', '50 %'],
    ['Actual', '50 %'],
    ['Difference', '-25.0 pts'],
    ['Schedule position', '-2.5 d'],
    ['BEI', '1.00'],
  ]);
});

it('draws the curves in their own styles (R31 e)', async () => {
  const data = await seedDashboardData();
  const spec = progressCurveSpec(data.curves.curves!, data.members, data.to);
  expect(spec.series.map((s) => [s.label, s.color, s.dash, s.marker])).toEqual([
    ['Planned (early)', 'plan', null, null],
    ['Planned (late)', 'planLate', [2, 3], null],
    ['Actual', 'actual', null, 'circle'],
    ['Forecast', 'forecast', [6, 4], null],
  ]);
  expect(spec.rules).toEqual([expect.objectContaining({ axis: 'x', color: 'statusLine', label: 'Status date' })]);
});
```
(`curvesFixture` is a `ProgressCurves` literal in the test with the deviation of Task 6's `to` and `bei: { due: 2, finished: 2, value: 1 }`.)

`src/features/analytics/ProgressTab.test.tsx`:
```ts
it('shows the curve, the deviation and what is due (R18–R22)', async () => {
  const data = await seedDashboardData();
  renderWithProviders(<ProgressTab data={data} />);
  expect(screen.getByRole('img', { name: 'Progress curve' })).toBeInTheDocument();
  expect(screen.getByText('Schedule position')).toBeInTheDocument();
  expect(
    screen.getByText('Weighted by original duration. Curves weighted by labour hours or cost will follow resource import.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Due but not finished' })).toBeInTheDocument();
});

it('explains a baseline without weight', async () => {
  const data = await seedDashboardData();
  const weightless = { ...data, curves: { status: 'ready' as const, curves: { ...data.curves.curves!, totalWeight: 0, samples: [] } } };
  renderWithProviders(<ProgressTab data={weightless} />);
  expect(screen.getByText('No planned curve: the baseline has no activities with a duration.')).toBeInTheDocument();
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/analytics/progress.test.ts src/features/analytics/ProgressTab.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features/analytics`, then `npm run check`, then `npm run test:e2e`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(dashboard): the progress tab"
```

---

### Task 14: Analysis PDF and the S4 e2e test

**Spec:** §4.11 R32, R33; §2.2 S4, S6; D14; Release 1 R28, R29 and R33 (the frame and the dialog).

**Files:**
- Create: `src/features/report/page-frame.ts`, holding `PageFrame`, `pageFrame`, `fitText`, `headerLines`, `rule`, the fonts, `drawHeader` and `drawFooter`, moved from `render-report.ts`. `drawHeader` takes its second line as a parameter; `drawFooter` takes the legend as an option.
- Modify: `src/features/report/render-report.ts`, which uses `page-frame.ts`. Its output is unchanged, and `render-report.test.ts` passes unchanged.
- Create: `src/features/report/analysis-report-model.ts` (with `.test.ts`) and `src/features/report/render-analysis-report.ts` (with `.test.ts`).
- Modify: `src/features/report/export-pdf.ts` (`exportAnalysisPdf`, `analysisFileName`).
- Modify: `eslint.config.js`. `render-analysis-report.ts` joins `PDF_REPORT_FILES` and `pdfModulesPattern([... 'render-analysis-report'])`.
- Create: `src/features/analytics/ExportAnalysisDialog.tsx` and `ExportAnalysisDialog.test.tsx`.
- Modify: `src/features/analytics/DashboardHeader.tsx` and `src/pages/DashboardPage.tsx`. Add the "Export PDF" button; while the dialog is open, the split and the curves are enabled.
- Create: `e2e/analytics.spec.ts`.

**Interfaces:**
- Consumes: the spec builders of Tasks 10–13; `PdfDraw2D` and `registerPdfFonts` (Release 1).
- Produces:
```ts
export type AnalysisPageId = 'overview' | 'delays' | 'critical-path' | 'progress';
export interface AnalysisReportContext {
  paper: PaperSize; projectCode: string; projectName: string;
  memberCount: number; fromCode: string; toCode: string;
  statusDate: WallClock | null; printedAt: WallClock; brandName: string;
}
export interface AnalysisReportModel { pages: AnalysisPageModel[] } // in AnalysisPageId order
export function buildAnalysisReportModel(data: DashboardData, milestones: readonly string[],
  pages: readonly AnalysisPageId[]): AnalysisReportModel;
export function renderAnalysisReport(doc: jsPDF, model: AnalysisReportModel, context: AnalysisReportContext,
  onProgress?: (page: number, total: number) => void): Promise<void>;
export function exportAnalysisPdf(input: { model: AnalysisReportModel; context: AnalysisReportContext },
  onProgress?: (page: number, total: number) => void): Promise<Blob>;
export function analysisFileName(projectCode: string, statusDate: WallClock | null): string;
// ExportAnalysisDialog.tsx
export function ExportAnalysisDialog(props: {
  open: boolean; onOpenChange(open: boolean): void; data: DashboardData;
}): ReactElement; // reads the milestone choice with useMilestoneChoice, the print time with useNow
```
- Pins:
  - **Pages (R32):**
    - Overview: the tiles as a two-column table, the sentences and the finish trend with the chosen milestones.
    - Delays: the waterfall, the split with "Estimated with this app's calculation." and any note, the counts line, and the first 25 `driverRows` with Critical activities only on.
    - Critical path: the summary line, up to 25 Joined and 25 Left, and the float erosion table.
    - Progress: the curve, the deviation figures and the per-member table.
    - Every chart is drawn with `LIGHT_CHART_THEME` through `PdfDraw2D`.
  - **Header and footer:** the header's first line is "{project code} {project name}". The second line reads "Analysis of {n} schedules · {from code} → {to code}". The right side reads "Status date {To's}". The footer is Release 1's, without the legend and never "Includes unsaved changes".
  - **File name:** `{project code}_analysis_{YYYY-MM-DD}.pdf`, or `nodate`.
  - **Dialog:**
    - title "Export PDF";
    - "Paper" radios "A4 landscape" (default) and "A3 landscape";
    - "Pages" checkboxes "Overview", "Delays", "Critical path" and "Progress", all checked; the error "Choose at least one page.";
    - submit "Export", with the pending label "Preparing PDF…"; the submit is disabled while the split or the curves are loading;
    - a failure toast "The PDF couldn't be created. Try again, or export fewer pages.";
    - the download goes through `saveFile`.

- [ ] **Step 1: Write the failing tests**

`src/features/report/analysis-report-model.test.ts`:
```ts
it('builds the chosen pages, with at most 25 rows per list (R32)', async () => {
  const data = await seedDashboardData();
  const model = buildAnalysisReportModel(data, ['a1050'], ['overview', 'progress']);
  expect(model.pages.map((p) => p.id)).toEqual(['overview', 'progress']);
  const all = buildAnalysisReportModel(data, [], ['progress', 'delays', 'critical-path', 'overview']);
  expect(all.pages.map((p) => p.id)).toEqual(['overview', 'delays', 'critical-path', 'progress']);
  const delays = all.pages.find((p) => p.id === 'delays')!;
  expect(delays.kind === 'delays' && delays.drivers.length).toBeLessThanOrEqual(25);
});

it('names the file after the project and the status date (R32)', () => {
  expect(analysisFileName('003', '2026-11-18T08:00')).toBe('003_analysis_2026-11-18.pdf');
  expect(analysisFileName('003', null)).toBe('003_analysis_nodate.pdf');
});
```

`src/features/report/render-analysis-report.test.ts` (node environment with a real `jsPDF`, as `render-report.test.ts` does):
```ts
it('draws one page per chosen page, with the frame and Turkish names (R32)', async () => {
  const data = await seedDashboardData();
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  registerPdfFonts(doc);
  const text = vi.spyOn(doc, 'text');
  const model = buildAnalysisReportModel(data, [], ['overview', 'delays', 'critical-path', 'progress']);
  await renderAnalysisReport(doc, model, {
    paper: 'a4', projectCode: '003', projectName: 'İzmir Liman Lojistik', memberCount: 3,
    fromCode: 'UP-01', toCode: 'UP-02', statusDate: '2026-11-18T08:00',
    printedAt: '2026-11-25T12:00', brandName: 'scatchduler',
  });
  expect(doc.getNumberOfPages()).toBe(4);
  const drawn = text.mock.calls.map(([value]) => String(value));
  expect(drawn).toContain('Analysis of 3 schedules · UP-01 → UP-02');
  expect(drawn).toContain('003 İzmir Liman Lojistik');
  expect(drawn).toContain('Status date 18.11.2026');
  expect(drawn).toContain('Page 4 of 4');
  expect(drawn).toContain("Estimated with this app's calculation.");
});
```

`src/features/analytics/ExportAnalysisDialog.test.tsx`:
```ts
it('exports the chosen pages on A4 by default (R32)', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  expect(within(dialog).getByRole('radio', { name: 'A4 landscape' })).toBeChecked();
  for (const page of ['Overview', 'Delays', 'Critical path', 'Progress']) {
    await user.click(within(dialog).getByRole('checkbox', { name: page }));
  }
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  expect(within(dialog).getByText('Choose at least one page.')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('checkbox', { name: 'Overview' }));
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), '003_analysis_2026-11-18.pdf'));
});
```

`e2e/analytics.spec.ts`:
```ts
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function openProject(page: Page, projectName: string) {
  await page.goto('/home');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('link', { name: projectName }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(projectName) })).toBeVisible();
}

test('analyses Harbor Logistics Hub and exports the analysis PDF (S4)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Harbor Logistics Hub · Dashboard' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'What changed' }).getByText(/^The forecast finish moved/),
  ).toBeVisible();

  const sections = page.getByRole('navigation', { name: 'Dashboard sections' });
  await sections.getByRole('link', { name: 'Delays' }).click();
  await page.getByRole('button', { name: /logic changes?$/ }).click();
  await expect(
    page.getByRole('table', { name: 'Activities that moved' }).getByRole('cell', { name: /Logic changed/ }).first(),
  ).toBeVisible();

  await sections.getByRole('link', { name: 'Critical path' }).click();
  await expect(page.getByRole('radio', { name: /^Joined \(\d+\)$/ })).toBeChecked();
  await expect(page.getByRole('table', { name: 'Joined' }).getByRole('row').nth(1)).toBeVisible();

  await sections.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText('Schedule position').first()).toBeVisible();

  await page.getByRole('button', { name: 'Export PDF' }).click();
  const download = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export PDF' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('003_analysis_2026-11-18.pdf');
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect((bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(4);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/features/report src/features/analytics/ExportAnalysisDialog.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** the interfaces and pins above.

- [ ] **Step 4: Run the suites**

Run: `npx vitest run src/features`, then `npm run check`, then `npm run test:e2e`, then `npm run build && npm run check:workers`.
Expected: PASS. `jspdf`, the font and `render-analysis-report` sit only in lazy chunks.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(report): export the analysis as a PDF"
```

---

### Task 15: Supabase e2e, guides and verification notes

**Spec:** §4.12 R34; §2.2 S1–S6; §6 (owner checks V1–V4).

**Files:**
- Modify: `e2e-supabase/supabase.spec.ts` (S5).
- Create: `docs/guides/insight-analytics.md`.
- Modify: `docs/guides/update-cycle.md`, adding a last step "Review the dashboard".
- Modify: `CLAUDE.md` (status, sources of truth) and `docs/HANDOFF.md` (Release 2 state and follow-ups).
- Modify: `docs/product/app-map.md` and `docs/product/roadmap.md`. The Dashboard is no longer a placeholder, and piece 2 is done.
- Modify: `docs/superpowers/plans/2026-12-09-insight-analytics-verification.md`: the S1–S6 results, V1–V4 for the owner, D3–D19 to check, and the controller notes.

**Interfaces:**
- Pins:
  - **S5** signs in as Deniz Kaya and starts a new update of Harbor from "Update 2" with today's status date, leaving "Make it the current schedule" unchecked. It saves, chooses "Done editing", opens the Dashboard, and waits for the series line `^Baseline and \d+ updates · latest {name}, status date {DD.MM.YYYY}$`.
  - **The guide** uses the app's labels and says plainly that:
    - the split is estimated with this app's calculation;
    - the curves are weighted by original duration;
    - members whose dates are out of date are calculated in memory and not stored.

- [ ] **Step 1: Write the S5 test**

Add to `e2e-supabase/supabase.spec.ts`, after the S6 test:
```ts
test('a saved new update joins the dashboard series (S5)', async ({ page }) => {
  test.setTimeout(90_000);
  const today = new Date();
  const yyyy = String(today.getFullYear());
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');

  await signIn(page, 'deniz.kaya@example.com');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('link', { name: 'Harbor Logistics Hub' }).first().click();
  await page.getByRole('button', { name: 'Actions for Update 2', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New update' }).click();
  const dialog = page.getByRole('dialog', { name: 'New update' });
  const name = await dialog.getByLabel('Name', { exact: true }).inputValue();
  await dialog.getByLabel('Status date', { exact: true }).fill(`${yyyy}-${mm}-${dd}`);
  await dialog.getByRole('checkbox', { name: 'Make it the current schedule' }).click();
  await dialog.getByRole('button', { name: 'Create update' }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Done editing' })).toBeVisible();
  await page.getByRole('button', { name: 'Done editing' }).click();

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(
    page.getByText(new RegExp(`^Baseline and \\d+ updates · latest ${name}, status date ${dd}\\.${mm}\\.${yyyy}$`)),
  ).toBeVisible({ timeout: 30_000 });
});
```

- [ ] **Step 2: Run it**

Run: `npm run test:e2e:supabase` (local stack running; `npm run db:reset` first if the seed is older than Task 1).
Expected: PASS, S5 included.

- [ ] **Step 3: Write the guide and update the documents** listed above.

- [ ] **Step 4: Run every check**

Run: `npm run check`, `npm run test:e2e`, `npm run test:e2e:supabase`, `npm run build && npm run check:workers`, `npm run check:secrets`.
Expected: PASS. Record the results in the verification notes.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "docs: insight analytics guide, the Supabase check and the verification notes"
```
