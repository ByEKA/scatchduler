# Release 1 — Update Cycle and Progress Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, tasks run through `.claude/workflows/plan-task.js` (see `docs/HANDOFF.md`).

**Goal:** One periodic schedule update is quick and correct, and ends in a one-click PDF progress report. That means: the status date the user sets is the one used, P6 progress imports faithfully, progress can be entered inline and in bulk "as planned", schedules can be compared with a baseline, the next update starts in one step, and filters and grid views fit the job.

**Architecture:**
- **Engine.** Calendar arithmetic stays in `src/engine` (pure). New worker requests `progressAsPlanned` and `compare` are reached through `useScheduleEngine`.
- **Progress rules.** They live in one pure module, `src/features/schedule/progress.ts`, behind new editor commands, so the grid, the Details panel and the Gantt agree.
- **Next update.** A single RPC, `start_schedule_update`, creates it.
- **PDF.** Built in the browser with `jspdf`, through a `Draw2D` implementation, so the existing Gantt renderer draws the report.

**Tech Stack:** React 19, TypeScript (strict), Vite, Tailwind v4, TanStack Query/Table/Virtual, Vitest + Testing Library + fast-check, Playwright, Supabase (Postgres + pgTAP), `jspdf` (new, lazy-loaded).

**Spec:** `docs/superpowers/specs/2026-12-03-update-cycle-report-design.md` (R1–R36, D1–D18). Read the sections each task lists.

## Global Constraints

- Every rule in `CLAUDE.md` applies, including:
  - the layer rules 1–9;
  - query keys only from `src/hooks/query-keys.ts`;
  - `localStorage` only through `src/lib/storage.ts`;
  - no hard-coded colors outside the PDF light palette (Task 16);
  - `import type`, no `enum` / `namespace` / `any`;
  - no `setState` in effects, and no `new Date()` during render (use `useNow()`).
- UI copy is English, sentence case, verbatim from the spec and this plan, with no exclamation marks.
- Calendar arithmetic (working time between dates, adding working time) happens only in `src/engine/**`. Features reach it through `useScheduleEngine`. Reading `ScheduleCalendar.week` for a time-of-day lookup (R7) is allowed in features.
- Status-date comparisons are by exact wall-clock time (D16). Date-only values are parsed with the civil helpers in `src/lib/civil-date.ts` / `src/engine/time.ts`, never `new Date(value)`.
- Each successful `dispatch` is one undo step. A batch change must be a single command (`applyProgressUpdate`, `deleteActivities`).
- Variances are working minutes, signed as in P6: negative means later than the compared schedule (R17).
- Activity matching across schedules uses the code, trimmed and lower-cased with `toLowerCase()` (R15).
- `jspdf` is pinned to the exact version installed in Task 16 (4.2.1 or the latest at that time). It is imported only by `src/features/report/pdf-draw2d.ts` and `src/features/report/render-report.ts`, which only `src/features/report/export-pdf.ts` loads with a dynamic `import()`.
- New storage keys follow `ui.<camelCase>.<scheduleId>`:
  - `ui.gridView.<id>`
  - `ui.compareWith.<id>`
  - `ui.scheduleFilters.<id>`
- New database objects:
  - one migration, `supabase/migrations/20261203120000_r1_schedule_updates.sql`;
  - pgTAP `supabase/tests/14_schedule_updates.test.sql`;
  - the privilege registry `supabase/tests/02_privileges.test.sql` lists the new function;
  - `npm run db:types` runs in the same commit.
- Commits use this plan's exact subject lines and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `npm run check` passes after every task. UI-flow tasks also pass `npm run test:e2e`. Database tasks also pass `npm run test:db` and `npm run test:integration`. Task 16 and later also pass `npm run build && npm run check:workers`.

## Tasks

| # | Task | Spec | Delivers for later tasks |
|---|---|---|---|
| 1 | Shared shown dates, duration % and solve metadata | R4 (helper), R30, §5.1 | `src/data/schedule-dates.ts`, `ProgressChanges` in `schedule-types.ts`, `summary.statusDate`, `summary.projectRollup` |
| 2 | P6 duration % on import and on load | R4, D15 | `normalizeScheduleDocument` applied by the loader |
| 3 | The schedule row's status date wins | R1–R3, D6 | `statusDateChanged` from the loader, `dispatch(cmd, { calculate })`, the moved-status-date banner |
| 4 | Progress rules and commands | R5–R10, D7, D16 | commands `setPercentComplete` (R5), `setActualDate`, `setRemainingDuration`, `setActivityStatus` |
| 5 | Engine: progress as planned | R11, R13, D10, D14 | `progressAsPlanned`, command `applyProgressUpdate` |
| 6 | Engine: compare schedules | R15–R18, D8, D9 | `compareSchedules`, `ScheduleComparison` |
| 7 | Grid views and read-only progress and baseline columns | R24, D11 | `GridViewId`, `GRID_VIEWS`, `useGridView`, the new `VisibleRow` fields |
| 8 | Inline progress editing in the grid | R7–R10, R24 | — |
| 9 | Multi-select and multi-delete | R25 | `selection.ts`, `editor.selection`, `editor.selectRow` |
| 10 | Update progress dialog | R11–R13 | `UpdateProgressDialog` |
| 11 | Compare with | R14–R18 | `useCompareChoice`, `useScheduleComparison`, the seed baseline document |
| 12 | Gantt baseline bars | R26 | `GanttRow.baselineStart/Finish`, `--gantt-baseline` |
| 13 | Filters | R23 | `filters.ts`, `useScheduleFilters`, `FilterMenu` |
| 14 | `start_schedule_update` in the database and both adapters | R19–R21, D13 | `repository.startScheduleUpdate` |
| 15 | New update dialog and guided start | R19–R22 | `NewUpdateDialog`, the `startUpdate` route state |
| 16 | PDF drawing surface, font and lazy chunk | R32, R33, D5 | `PdfDraw2D`, `LIGHT_GANTT_THEME`, `vendor/fonts/` |
| 17 | Report model and rendering | R28–R31 | `buildReportModel`, `renderReport` |
| 18 | Export PDF dialog and the full-cycle e2e test | R27, R28, R33, D18, S5 | — |
| 19 | Privacy notice, runbook, user guide and verification notes | R34–R36, S8, S9 | — |

## Review Focus

1. **A schedule without a status date** (`settings.statusDate === null`). Actual-date edits show R7's message. "Update progress" requires a new status date and does nothing without one. The "Needs progress" filter matches nothing. Nothing throws. Tests: Task 4 (`refuses actual dates without a status date`), Task 13 (`needs progress matches nothing without a status date`).
2. **Zero-duration activities.** Milestones and tasks with an original duration of 0 never divide by zero: duration % is 0 or 100, never `NaN`, and milestones complete when their date is reached. Tests: Task 1 (`derives 0 for a zero original duration`), Task 5 (`completes a milestone whose date is reached`).
3. **Code clashes across schedules.** Duplicate codes on either side, codes differing only in case or surrounding spaces, and activities present on one side only are counted, never matched twice, and never crash the grid. Tests: Task 6 (`matches codes trimmed and case-insensitive and counts duplicates once`).
4. **Stale or unsaved dates in a report.** A report never prints dates calculated with an older status date or before the latest edits. Unsaved edits are marked in the footer. Tests: Task 18 (`calculates before exporting when the dates are stale`).
5. **Turkish text and date inputs across time zones.** Turkish names (İ, ı, ğ, ş) reach the PDF as written, with the embedded font. A date picked in a date input keeps its calendar day in every time zone (unit tests run in `America/Los_Angeles`). Tests: Task 16 (`draws Turkish text with the embedded font`), Task 4 (`keeps the picked day for actual dates`).

---

### Task 1: Shared shown dates, duration % and solve metadata

**Spec:** §4.2 R4 (formula), §4.11 R30 (project %), §5.1.

**Files:**
- Create: `src/data/schedule-dates.ts`, `src/data/schedule-dates.test.ts`
- Modify: `src/data/schedule-types.ts` (`ProgressChanges`, `ComputedScheduleSummary.statusDate?`, `ComputedScheduleSummary.projectRollup?`)
- Modify: `src/features/schedule/progress.ts` (re-export `activityDisplayDates` / `ProgressDates` from the new module; import `ProgressChanges` from `schedule-types`)
- Modify: `src/features/schedule/rows.ts:139-165` and `src/features/schedule/ScheduleDetailsPanel.tsx:199-208` (use `activityDisplayDates` instead of their inline copies)
- Modify: `src/engine/rollup.ts` (export `projectRollup`), `src/engine/index.ts` (`solve` sets `statusDate` and `projectRollup`)
- Test: `src/engine/rollup.test.ts`, `src/engine/properties.test.ts` (one added case each)

**Interfaces:**
- Produces:
  - `activityDisplayDates(document: ScheduleDocument, activity: ScheduleActivity): ProgressDates` and `interface ProgressDates { start: WallClock | null; finish: WallClock | null }`. They move unchanged to `src/data/schedule-dates.ts`, and `progress.ts` re-exports both.
  - `deriveDurationPercent(activity: Pick<ScheduleActivity, 'status' | 'originalDuration' | 'remainingDuration'>): number`, implementing R4: not started → 0, completed → 100, in progress → `round1(clamp((OD − RD) / OD × 100, 0, 100))`, and 0 when OD ≤ 0.
  - `type ProgressChanges = Pick<ScheduleActivity, 'status' | 'actualStart' | 'actualFinish' | 'remainingDuration' | 'percent'>`, now in `src/data/schedule-types.ts`.
  - `ComputedScheduleSummary` gains `statusDate?: WallClock | null` and `projectRollup?: ComputedWbsRollup | null`.
  - `projectRollup(document: ScheduleDocument, summary: ComputedScheduleSummary | null): ComputedWbsRollup | null`, in `rollup.ts`. It uses the WBS rollup's own accumulation over **all** activities except `wbs_summary`, including activities with `wbsId === null`. It returns `null` when there are no activities.

- [ ] **Step 1: Write the failing tests**

`src/data/schedule-dates.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { deriveDurationPercent } from '@/data/schedule-dates';

describe('deriveDurationPercent (R4)', () => {
  it('is 0 before the start and 100 once completed', () => {
    expect(deriveDurationPercent({ status: 'not_started', originalDuration: 2400, remainingDuration: 2400 })).toBe(0);
    expect(deriveDurationPercent({ status: 'completed', originalDuration: 2400, remainingDuration: 600 })).toBe(100);
  });
  it('is (OD − RD) / OD for an activity in progress, rounded to one decimal', () => {
    expect(deriveDurationPercent({ status: 'in_progress', originalDuration: 4800, remainingDuration: 2400 })).toBe(50);
    expect(deriveDurationPercent({ status: 'in_progress', originalDuration: 7200, remainingDuration: 4800 })).toBe(33.3);
  });
  it('clamps a remaining duration above the original to 0', () => {
    expect(deriveDurationPercent({ status: 'in_progress', originalDuration: 480, remainingDuration: 960 })).toBe(0);
  });
  it('derives 0 for a zero original duration', () => {
    expect(deriveDurationPercent({ status: 'in_progress', originalDuration: 0, remainingDuration: 0 })).toBe(0);
  });
});
```

Add to `src/engine/rollup.test.ts`:
```ts
it('rolls every activity up to the project, root activities included (R30)', () => {
  const doc = makeDocument({
    wbs: [{ id: 'w1', parentId: null, code: '1', name: 'One', order: 0 }],
    activities: [
      makeActivity({ id: 'a', code: 'A', wbsId: 'w1', originalDuration: 2400, status: 'completed' }),
      makeActivity({ id: 'b', code: 'B', wbsId: null, originalDuration: 2400 }),
    ],
  });
  expect(projectRollup(doc, null)?.percentComplete).toBe(50);
  expect(projectRollup(makeDocument(), null)).toBeNull();
});
```

Add to `src/engine/properties.test.ts`:
```ts
it('records the status date the solve used and the project rollup', () => {
  const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })] });
  const result = solve(doc, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!result.ok) throw new Error(result.error.message);
  expect(result.summary.statusDate).toBe('2026-01-05T08:00');
  expect(result.summary.projectRollup?.activityCount).toBe(1);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/data/schedule-dates.test.ts src/engine/rollup.test.ts src/engine/properties.test.ts`
Expected: FAIL (module `@/data/schedule-dates` not found; `projectRollup` not exported; `statusDate` undefined).

- [ ] **Step 3: Implement**

- Move `activityDisplayDates` and `ProgressDates`. `progress.ts` keeps `export { activityDisplayDates, type ProgressDates } from '@/data/schedule-dates'`.
- `rows.ts` and `ScheduleDetailsPanel.tsx` call `activityDisplayDates` for activity dates. WBS rows keep their rollup dates.
- `solve` sets `statusDate: document.settings.statusDate` and `projectRollup: projectRollup(calculatedDoc, partialSummary)`.

- [ ] **Step 4: Run the tests and the suite**

Run: `npx vitest run src/data src/engine src/features/schedule` then `npm run check`
Expected: PASS; no other test changes.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "refactor: share shown dates and record the solve's status date and project rollup"
```

---

### Task 2: P6 duration % on import and on load

**Spec:** §4.2 R4, D15.

**Files:**
- Modify: `src/import/xer/read.ts:734-738` (duration % from `deriveDurationPercent`)
- Modify: the parser version constant (search for `PARSER_VERSION`, and raise it by one); goldens under `src/import/__fixtures__/*.model.json` via `npm run goldens`
- Modify: `src/data/schedule-dates.ts` (add `normalizeScheduleDocument`)
- Modify: `src/hooks/useScheduleDocument.ts` (every `ready` document passes through `normalizeScheduleDocument`, memoized per document object)
- Test: `src/import/xer/read.test.ts`, `src/data/schedule-dates.test.ts`, `src/hooks/useScheduleDocument.test.tsx`

**Interfaces:**
- Consumes: `deriveDurationPercent` (Task 1).
- Produces: `normalizeScheduleDocument(document: ScheduleDocument): ScheduleDocument`. It returns the **same object** when no activity has `percent.duration === null`. Otherwise it returns a copy in which each such activity gets `percent.duration = deriveDurationPercent(activity)`.

- [ ] **Step 1: Write the failing tests**

Add to `src/import/xer/read.test.ts` (inside `describe('readXer')`):
```ts
it('derives the duration % from original and remaining durations, as P6 does (R4)', () => {
  const { model } = readXer(file(), '101');
  expect(model.activities.map((a) => [a.code, a.percent.duration])).toEqual([
    ['A1000', 100],
    ['A1010', 100],
    ['A1020', 50],
    ['A1030', 0],
    ['A1040', 0],
    ['A1050', 33.3],
  ]);
});
```
(Use the same `model` access as the neighbouring NTH-A test if `readXer` returns the model under a different key.)

Add to `src/data/schedule-dates.test.ts`:
```ts
describe('normalizeScheduleDocument (R4, D15)', () => {
  it('fills only a missing duration % and keeps the document when nothing is missing', () => {
    const done = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A', percent: { duration: 20, physical: null, type: 'duration' } })] });
    expect(normalizeScheduleDocument(done)).toBe(done);
    const old = makeDocument({
      activities: [makeActivity({ id: 'b', code: 'B', status: 'in_progress', originalDuration: 4800, remainingDuration: 1200 })],
    });
    expect(normalizeScheduleDocument(old).activities[0]!.percent).toEqual({ duration: 75, physical: null, type: 'duration' });
    expect(old.activities[0]!.percent.duration).toBeNull();
  });
});
```
(Import `makeActivity`, `makeDocument` from `@/engine/testing`. Data tests may import it because `src/test`-style helpers are allowed in tests; if lint objects, copy the two helpers' minimal shapes into the test.)

Add to `src/hooks/useScheduleDocument.test.tsx`:
```ts
it('derives a missing duration % when a stored document loads, without changing the store (R4)', async () => {
  const dl = createTestDataLayer();
  const wrapper = createQueryWrapper(dl);
  const harbor = dl.store.read().projects.find((p) => p.code === '003')!;
  const up02 = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
  const stored = (await dl.repository.getScheduleDocument(up02.id)).document!;
  const inProgress = stored.activities.find((a) => a.status === 'in_progress')!;
  await dl.repository.acquireScheduleLock(up02.id);
  await dl.repository.saveScheduleDocument({
    scheduleId: up02.id,
    expectedRevision: 1,
    document: { ...stored, activities: stored.activities.map((a) => (a.id === inProgress.id ? { ...a, percent: { ...a.percent, duration: null } } : a)) },
  });
  await dl.repository.releaseScheduleLock(up02.id);
  const schedule = (await dl.repository.listSchedules(harbor.id)).find((s) => s.code === 'UP-02')!;
  const { result } = renderHook(() => useScheduleDocument(schedule, 'owner'), { wrapper });
  await waitFor(() => expect(result.current.status).toBe('ready'));
  if (result.current.status !== 'ready') return;
  expect(result.current.document.activities.find((a) => a.id === inProgress.id)!.percent.duration).toBe(66.7);
});
```
(The seed's in-progress A1010 has OD 1440 and RD 480, which gives 66.7. Use the repository's lock method names as `src/data/repository.ts` declares them.)

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/import/xer/read.test.ts src/data/schedule-dates.test.ts src/hooks/useScheduleDocument.test.tsx`
Expected: FAIL. The XER duration % is `null`, and `normalizeScheduleDocument` is not exported.

- [ ] **Step 3: Implement**

- In the XER reader: `percent.duration = deriveDurationPercent({ status, originalDuration, remainingDuration })`, computed from the already-read minutes. A `null` OD or RD gives `null` duration %.
- Raise the parser version by one.
- Run `npm run goldens`. Review the diff: only `"duration"` values in the XER goldens and the version may change.
- In `useScheduleDocument`, normalize in a `useMemo` keyed on the document object, so the editor gets a stable reference.

- [ ] **Step 4: Run**

Run: `npm run check`
Expected: PASS. The golden diff contains only duration % values and the version.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "fix(import): derive the P6 duration % complete on import and on load"
```

---

### Task 3: The schedule row's status date wins

**Spec:** §4.1 R1–R3, D6, D14 (no auto-calculation for the adopted date).

**Files:**
- Create: `src/data/status-date.ts` (pure), `src/data/status-date.test.ts`
- Modify: `src/hooks/useScheduleDocument.ts` (the `ready` state gains `statusDateChanged`)
- Modify: `src/features/schedule/useScheduleEditor.ts`:
  - param `pendingStatusDate?: WallClock | null`;
  - `dispatch(command, options?: { calculate?: boolean })`;
  - state `movedStatusDate: WallClock | null`;
  - on `enterEdit` success, dispatch the pending date with `{ calculate: false }`.
- Modify: `src/pages/SchedulePage.tsx`:
  - pass `pendingStatusDate`;
  - the View-mode status-bar notice;
  - the Edit-mode banner with "Calculate". Task 10 adds "Update progress…".
- Modify: `src/features/schedule/ScheduleStatusBar.tsx` (prop `notices?: readonly string[]`, shown after the mode text, joined with ` · `)
- Modify: `src/features/files/ScheduleDetailsDialog.tsx` (R3 hint)
- Test: `src/features/schedule/useScheduleEditor.test.tsx`, `src/features/schedule/ScheduleStatusBar.test.tsx`, `src/features/files/ScheduleDetailsDialog.test.tsx` (create the test file if it doesn't exist; otherwise add to it)

**Interfaces:**
- Produces:
  - `statusDateChange(document: ScheduleDocument, rowStatusDate: ISODate | null): { from: WallClock | null; to: WallClock | null } | null`, in `src/data/status-date.ts`. It returns `null` when the row's date equals the date part of `document.settings.statusDate`, both `null` included. Otherwise `to` is `${row}T${stored time ?? '08:00'}`, or `null` when the row is `null`.
  - `ScheduleDocumentState`'s `ready` member gains `statusDateChanged: { from: WallClock | null; to: WallClock | null } | null`. Only stored, materialized documents compute it; prepared ones get `null`.
  - Editor:
    - `dispatch(command: ScheduleCommand, options?: { calculate?: boolean }): CommandResult`. `calculate: false` skips auto-calculation for that edit.
    - `movedStatusDate: WallClock | null` is set when the pending date is applied, and cleared by a successful calculation, by an `applyProgressUpdate` (Task 5), and by `discard`.
    - The `pendingStatusDate` param is the `to` value.
    - `enterEdit(options?: { applyPendingStatusDate?: boolean }): Promise<boolean>`. The default `true` dispatches the pending date after the lock is taken. Task 15 passes `false` so that it can apply the date together with progress.
- Copy:
  - Status bar notice: `Dates were calculated with the status date {from}. Edit and calculate to use {to}.`
  - Banner: `The status date moved to {to}. Update progress, or calculate.`
  - Dialog hint: `The schedule is recalculated with this date the next time it's edited.`
  - Format dates with `formatScheduleDate` (`DD.MM.YYYY`, `—` for null).

- [ ] **Step 1: Write the failing tests**

`src/data/status-date.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { statusDateChange } from '@/data/status-date';
import { makeDocument } from '@/engine/testing';

describe('statusDateChange (R1)', () => {
  const doc = makeDocument({ settings: { statusDate: '2026-01-05T08:00' } as never });
  it('is null when the row and the document agree on the day', () => {
    expect(statusDateChange(doc, '2026-01-05')).toBeNull();
  });
  it('moves to the row date at the stored time of day', () => {
    expect(statusDateChange({ ...doc, settings: { ...doc.settings, statusDate: '2026-01-05T07:00' } }, '2026-02-02')).toEqual({ from: '2026-01-05T07:00', to: '2026-02-02T07:00' });
  });
  it('uses 08:00 when the document had no status date, and null when the row has none', () => {
    expect(statusDateChange({ ...doc, settings: { ...doc.settings, statusDate: null } }, '2026-02-02')).toEqual({ from: null, to: '2026-02-02T08:00' });
    expect(statusDateChange(doc, null)).toEqual({ from: '2026-01-05T08:00', to: null });
  });
});
```
(If `makeDocument`'s settings override type complains, pass a full settings spread instead of `as never`.)

Add to `src/features/schedule/useScheduleEditor.test.tsx` (reuse the file's existing render helper for the editor hook):
```ts
it('applies a moved status date as the first edit without calculating (R2, D14)', async () => {
  // Render the editor with autoCalculate on and pendingStatusDate '2026-02-02T08:00'.
  // After enterEdit(): document.settings.statusDate === '2026-02-02T08:00', dirty === true,
  // stale === true, movedStatusDate === '2026-02-02T08:00', and the engine's solve was not called.
  // After undo(): settings.statusDate is back to the stored value.
});
```
Write that test body concretely with the helpers the file already uses (`renderHook` with the editor, a spy on the engine's `solve`). The assertions are the ones in the comment.

Add to `src/features/schedule/ScheduleStatusBar.test.tsx`:
```ts
it('shows notices after the code and status date', () => {
  render(<ScheduleStatusBar {...baseProps} notices={['Dates were calculated with the status date 05.01.2026. Edit and calculate to use 02.02.2026.']} />);
  expect(screen.getByRole('region', { name: 'Schedule status' })).toHaveTextContent('Dates were calculated with the status date 05.01.2026. Edit and calculate to use 02.02.2026.');
});
```
(`baseProps` is the file's existing props fixture. Create one if the file has none.)

Add a Schedule details dialog test: for a schedule with `hasScheduleData: true`, the "Status date" field's description contains `The schedule is recalculated with this date the next time it's edited.`

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/data/status-date.test.ts src/features/schedule/useScheduleEditor.test.tsx src/features/schedule/ScheduleStatusBar.test.tsx src/features/files`
Expected: FAIL (missing module, prop and behaviour).

- [ ] **Step 3: Implement**

- In `useScheduleDocument`, compute `statusDateChange(persisted document, schedule.statusDate)` for the materialized branch.
- `SchedulePage` passes `docState.statusDateChanged?.to ?? null` as `pendingStatusDate` when `statusDateChanged !== null`.
- In View mode, `SchedulePage` passes the notice to the status bar in `notices`.
- In Edit mode, it shows the banner (`role="status"`) while `editor.movedStatusDate !== null`. The banner's "Calculate" button calls `editor.calculate()`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "fix: calculate with the status date set on the schedule's row"
```

---

### Task 4: Progress rules and commands

**Spec:** §4.2 R5–R6, §4.3 R7–R10, D7, D16.

**Files:**
- Modify: `src/features/schedule/progress.ts`:
  - `progressChanges` follows R5;
  - new `actualDateChanges`, `remainingDurationChanges`, `statusChanges`, `actualTimeOfDay`.
- Modify: `src/features/schedule/commands.ts`. New commands:
  - `setActualDate { activityId; field: 'start' | 'finish'; date: ISODate | null }`
  - `setRemainingDuration { activityId; minutes }`
  - `setActivityStatus { activityId; status }`
- Modify: `src/features/schedule/ScheduleDetailsPanel.tsx` (status select, actual start, actual finish and remaining duration dispatch the new commands)
- Test: `src/features/schedule/progress.test.ts`, `src/features/schedule/commands.test.ts`

**Interfaces:**
- Consumes: `activityDisplayDates`, `ProgressChanges` (Task 1).
- Produces:
  - `progressChanges(activity, percentComplete, dates, statusDate): ProgressChanges` (same signature, R5 semantics)
  - `actualTimeOfDay(calendar: ScheduleCalendar | undefined, date: ISODate, edge: 'start' | 'finish'): WallClock`
  - `actualDateChanges(activity: ScheduleActivity, field: 'start' | 'finish', date: ISODate | null, ctx: { calendar: ScheduleCalendar | undefined; dates: ProgressDates; statusDate: WallClock | null }): { ok: true; changes: ProgressChanges } | { ok: false; error: string }`
  - `remainingDurationChanges(activity: ScheduleActivity, minutes: number): { ok: true; changes: ProgressChanges } | { ok: false; error: string }`
  - `statusChanges(activity: ScheduleActivity, status: ActivityStatus, ctx: { dates: ProgressDates; statusDate: WallClock | null }): ProgressChanges`
- Error copy (verbatim):
  - `Set the status date in Settings before entering actual dates.`
  - `Actual dates can't be after the status date ({date} {time}).`, where `{date}` is `formatScheduleDate` and `{time}` is `HH:mm`
  - `Actual finish can't be before actual start.`
  - `Remaining duration can be changed only on an activity in progress.`
  - `Remaining duration can't be negative.`

- [ ] **Step 1: Write the failing tests**

In `src/features/schedule/progress.test.ts`, update R5 in the existing D13 tests. For a **duration-type** activity between 0 and 100 %, `physical` stays as it was. With `makeActivity` that is `null`, so the expected `physical: <pct>` becomes `physical: null` in those cases. At 0 % and 100 %, both values are set (0 / 100). Then add:
```ts
describe('progress rules R5–R10', () => {
  const cal = makeStandardCalendar();
  const dates = { start: '2026-01-12T08:00', finish: '2026-01-16T17:00' };
  const status = '2026-01-14T08:00';
  const physical = makeActivity({ id: 'p', code: 'P', originalDuration: 2400, percent: { duration: null, physical: null, type: 'physical' } });
  const started = makeActivity({ id: 's', code: 'S', originalDuration: 2400, remainingDuration: 1200, status: 'in_progress', actualStart: '2026-01-12T08:00', percent: { duration: 50, physical: 30, type: 'duration' } });

  it('a physical % edit leaves the remaining duration and duration % alone (R5)', () => {
    expect(progressChanges(physical, 40, dates, status)).toMatchObject({ status: 'in_progress', remainingDuration: 2400, percent: { duration: null, physical: 40, type: 'physical' } });
  });
  it('0 and 100 set both percentages for every type (R5)', () => {
    expect(progressChanges(physical, 100, dates, status).percent).toEqual({ duration: 100, physical: 100, type: 'physical' });
    expect(progressChanges(physical, 0, dates, status)).toMatchObject({ remainingDuration: 2400, percent: { duration: 0, physical: 0, type: 'physical' } });
  });
  it('a remaining-duration edit recomputes the duration % only (R6)', () => {
    expect(remainingDurationChanges(started, 600)).toEqual({ ok: true, changes: expect.objectContaining({ remainingDuration: 600, percent: { duration: 75, physical: 30, type: 'duration' } }) });
    expect(remainingDurationChanges(started, 4800)).toEqual({ ok: true, changes: expect.objectContaining({ percent: { duration: 0, physical: 30, type: 'duration' } }) });
    expect(remainingDurationChanges(physical, 600)).toEqual({ ok: false, error: 'Remaining duration can be changed only on an activity in progress.' });
    expect(remainingDurationChanges(started, -1)).toEqual({ ok: false, error: "Remaining duration can't be negative." });
  });
  it('refuses actual dates without a status date (R7)', () => {
    expect(actualDateChanges(physical, 'start', '2026-01-12', { calendar: cal, dates, statusDate: null })).toEqual({ ok: false, error: 'Set the status date in Settings before entering actual dates.' });
  });
  it('compares with the status date by exact time and shows the time (R7, D16)', () => {
    expect(actualDateChanges(started, 'finish', '2026-01-14', { calendar: cal, dates, statusDate: status })).toEqual({ ok: false, error: "Actual dates can't be after the status date (14.01.2026 08:00)." });
    expect(actualDateChanges(started, 'finish', '2026-01-13', { calendar: cal, dates, statusDate: status })).toMatchObject({ ok: true, changes: { status: 'completed', actualFinish: '2026-01-13T17:00', remainingDuration: 0, percent: { duration: 100, physical: 100, type: 'duration' } } });
  });
  it('keeps the picked day for actual dates and uses the calendar’s working hours (R7)', () => {
    expect(actualTimeOfDay(cal, '2026-01-12', 'start')).toBe('2026-01-12T08:00');
    expect(actualTimeOfDay(cal, '2026-01-12', 'finish')).toBe('2026-01-12T17:00');
    expect(actualTimeOfDay(cal, '2026-01-10', 'finish')).toBe('2026-01-10T17:00');
  });
  it('refuses an actual finish before the actual start (R7)', () => {
    expect(actualDateChanges(started, 'finish', '2026-01-09', { calendar: cal, dates, statusDate: status })).toEqual({ ok: false, error: "Actual finish can't be before actual start." });
  });
  it('an actual start starts the activity and keeps RD and the % values (R8)', () => {
    expect(actualDateChanges(physical, 'start', '2026-01-12', { calendar: cal, dates, statusDate: status })).toMatchObject({ ok: true, changes: { status: 'in_progress', actualStart: '2026-01-12T08:00', remainingDuration: 2400 } });
  });
  it('an actual finish with no actual start fills the shown start, capped at the finish (R8)', () => {
    expect(actualDateChanges(physical, 'finish', '2026-01-13', { calendar: cal, dates, statusDate: status })).toMatchObject({ ok: true, changes: { actualStart: '2026-01-12T08:00', actualFinish: '2026-01-13T17:00' } });
  });
  it('clearing dates steps the status back (R9)', () => {
    expect(actualDateChanges(started, 'start', null, { calendar: cal, dates, statusDate: status })).toMatchObject({ ok: true, changes: { status: 'not_started', actualStart: null, actualFinish: null, remainingDuration: 2400, percent: { duration: 0, physical: 0, type: 'duration' } } });
    const done = { ...started, status: 'completed' as const, actualFinish: '2026-01-13T17:00', remainingDuration: 0, percent: { duration: 100, physical: 100, type: 'duration' as const } };
    expect(actualDateChanges(done, 'finish', null, { calendar: cal, dates, statusDate: status })).toMatchObject({ ok: true, changes: { status: 'in_progress', actualFinish: null, remainingDuration: 2400, percent: { duration: 0, physical: 100, type: 'duration' } } });
  });
  it('the status select follows R10', () => {
    expect(statusChanges(physical, 'in_progress', { dates, statusDate: status })).toMatchObject({ status: 'in_progress', actualStart: '2026-01-12T08:00', actualFinish: null });
    expect(statusChanges(started, 'completed', { dates, statusDate: status })).toMatchObject({ status: 'completed', remainingDuration: 0 });
    expect(statusChanges(started, 'not_started', { dates, statusDate: status })).toMatchObject({ status: 'not_started', actualStart: null });
  });
});
```
Add the imports: `makeStandardCalendar` from `@/engine/testing`, and the four new helpers from `@/features/schedule/progress`.

Add to `src/features/schedule/commands.test.ts`:
```ts
it('setActualDate, setRemainingDuration and setActivityStatus are one stale undo step each and return errors as messages', () => {
  const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })] });
  const started = applyCommand(doc, { type: 'setActualDate', activityId: 'a', field: 'start', date: '2026-01-05' });
  expect(started).toMatchObject({ ok: true, stale: true, selectId: 'a' });
  expect(applyCommand(doc, { type: 'setActualDate', activityId: 'a', field: 'start', date: '2026-01-06' })).toEqual({ ok: false, error: "Actual dates can't be after the status date (05.01.2026 08:00)." });
  expect(applyCommand(doc, { type: 'setRemainingDuration', activityId: 'a', minutes: 60 })).toEqual({ ok: false, error: 'Remaining duration can be changed only on an activity in progress.' });
  expect(applyCommand(doc, { type: 'setActivityStatus', activityId: 'a', status: 'completed' })).toMatchObject({ ok: true, stale: true });
});
```
(`makeDocument`'s status date is `2026-01-05T08:00`; `formatScheduleDate` prints `05.01.2026`.)

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/progress.test.ts src/features/schedule/commands.test.ts`
Expected: FAIL (helpers and commands are missing; the R5 expectations differ).

- [ ] **Step 3: Implement**

- `actualTimeOfDay` reads `calendar.week[dayOfWeek]`, using the first period's `start` or the last period's `finish`. On a non-working day it uses 08:00 / 17:00. The day of the week comes from `civilDaysFromYmd` + `dayOfWeekFromDays` (`src/lib/civil-date.ts`), never `Date`.
- Each command resolves the activity, its calendar, `activityDisplayDates` and `settings.statusDate`, calls its helper, and applies the changes the way `updateActivity` does.
- The Details panel's status select and date and remaining fields commit on change or blur through these commands, and show a returned error with `toast.error`.

- [ ] **Step 4: Run**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): progress rules for status, actual dates and remaining duration"
```

---

### Task 5: Engine — progress as planned

**Spec:** §4.4 R11–R13, D10, D14; §5.1.

**Files:**
- Create: `src/engine/progress-update.ts`, `src/engine/progress-update.test.ts`
- Modify: `src/engine/protocol.ts`, `src/engine/in-thread.ts`, `src/engine/worker.ts`, `src/engine/client.ts` (request `progressAsPlanned`; follow the five steps in the client's existing pattern: union member, session method, worker case, `runInThread` case, `extractWorkerResult` case, client method)
- Modify: `src/hooks/useScheduleEngine.ts` (wrapper `progressAsPlanned`)
- Modify: `src/features/schedule/commands.ts` (command `applyProgressUpdate`)
- Test: `src/engine/client.test.ts`, `src/features/schedule/commands.test.ts`

**Interfaces:**
- Consumes: `activityDisplayDates`, `deriveDurationPercent`, `ProgressChanges` (Task 1); `compileCalendar` and `workingMinutesBetween` (`src/engine/calendar.ts`); `toMinutes` (`src/engine/time.ts`).
- Produces:
  - `progressAsPlanned(document: ScheduleDocument, activityIds: readonly string[] | 'all', statusDate: WallClock): ProgressAsPlannedResult`, with `interface ProgressAsPlannedResult { changes: Record<string, ProgressChanges>; counts: { completed: number; inProgress: number; unchanged: number } }` declared in `src/data/schedule-types.ts`, so features can use the type without importing the engine. Skipped kinds (WBS summary, LOE) and already-completed activities count as `unchanged`, and `changes` holds only activities that change.
  - `EngineClient.progressAsPlanned(document, activityIds, statusDate): Promise<ProgressAsPlannedResult>`, and the same on `useScheduleEngine()`.
  - Command `{ type: 'applyProgressUpdate'; statusDate: WallClock; changes: Record<string, ProgressChanges> }`. It writes `settings.statusDate` and every listed activity in one patch list, with `stale: true` and `selectId: null`. Unknown ids fail with `'Activity not found.'`.

- [ ] **Step 1: Write the failing tests**

`src/engine/progress-update.test.ts`:
```ts
// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScheduleDocument } from '@/data/schedule-types';
import { solve } from '@/engine';
import { progressAsPlanned } from '@/engine/progress-update';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';
import { toMinutes } from '@/engine/time';

/** A→B→C, 5 working days each, calculated with status date 2026-01-05 08:00. */
function chain(): ScheduleDocument {
  const doc = makeDocument({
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
  const solved = solve(doc, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...doc, computed: solved.summary };
}

describe('progressAsPlanned (R11)', () => {
  it('completes what finished, starts what is under way, and leaves the rest', () => {
    const result = progressAsPlanned(chain(), 'all', '2026-01-14T08:00');
    expect(result.counts).toEqual({ completed: 2, inProgress: 1, unchanged: 1 });
    expect(result.changes.a).toEqual({ status: 'completed', actualStart: '2026-01-05T08:00', actualFinish: '2026-01-09T17:00', remainingDuration: 0, percent: { duration: 100, physical: 100, type: 'duration' } });
    expect(result.changes.b).toEqual({ status: 'in_progress', actualStart: '2026-01-12T08:00', actualFinish: null, remainingDuration: 1440, percent: { duration: 40, physical: 40, type: 'duration' } });
    expect(result.changes.c).toBeUndefined();
  });
  it('completes a milestone whose date is reached', () => {
    const doc = chain();
    const m = doc.computed!.activities.m!;
    expect(progressAsPlanned(doc, ['m'], '2026-01-14T08:00').changes.m).toMatchObject({ status: 'completed', actualStart: m.earlyStart, actualFinish: m.earlyFinish });
  });
  it('touches only the chosen activities and never completed ones', () => {
    const doc = chain();
    const done = { ...doc, activities: doc.activities.map((a) => (a.id === 'a' ? { ...a, status: 'completed' as const, actualStart: '2026-01-05T08:00', actualFinish: '2026-01-08T17:00', remainingDuration: 0 } : a)) };
    const result = progressAsPlanned(done, ['a', 'c'], '2026-01-14T08:00');
    expect(result.changes).toEqual({});
    expect(result.counts).toEqual({ completed: 0, inProgress: 0, unchanged: 2 });
  });
  it('never sets an actual date after the new status date', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 40 }), (day) => {
        const status = `2026-01-${String(5 + (day % 25)).padStart(2, '0')}T08:00`;
        const result = progressAsPlanned(chain(), 'all', status);
        for (const change of Object.values(result.changes)) {
          for (const date of [change.actualStart, change.actualFinish]) {
            if (date !== null) expect(toMinutes(date)).toBeLessThanOrEqual(toMinutes(status));
          }
        }
      }),
    );
  });
});
```

Add to `src/engine/client.test.ts`: `createEngineClient({ createWorker: () => null }).progressAsPlanned(doc, 'all', '2026-01-14T08:00')` resolves to the same result as calling `progressAsPlanned` directly. Use the chain above, rebuilt inline.

Add to `src/features/schedule/commands.test.ts`:
```ts
it('applyProgressUpdate sets the status date and every change in one undo step', () => {
  const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })] });
  const change = { status: 'in_progress' as const, actualStart: '2026-01-05T08:00', actualFinish: null, remainingDuration: 1200, percent: { duration: 50, physical: 50, type: 'duration' as const } };
  const result = applyCommand(doc, { type: 'applyProgressUpdate', statusDate: '2026-01-07T08:00', changes: { a: change } });
  if (!result.ok) throw new Error(result.error);
  expect(result.document.settings.statusDate).toBe('2026-01-07T08:00');
  expect(result.document.activities[0]).toMatchObject(change);
  expect(result.stale).toBe(true);
  const back = undo(result.document, record(emptyHistory(), { command: { type: 'applyProgressUpdate', statusDate: '2026-01-07T08:00', changes: { a: change } }, forward: result.forward, inverse: result.inverse }));
  expect(back?.document).toEqual(doc);
  expect(applyCommand(doc, { type: 'applyProgressUpdate', statusDate: '2026-01-07T08:00', changes: { x: change } })).toEqual({ ok: false, error: 'Activity not found.' });
});
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/engine/progress-update.test.ts src/engine/client.test.ts src/features/schedule/commands.test.ts`
Expected: FAIL (module, client method and command are missing).

- [ ] **Step 3: Implement**

- `progressAsPlanned` compiles each needed calendar once.
- For an in-progress result: `RD = workingMinutesBetween(cal, toMinutes(statusDate), toMinutes(shownFinish))`, clamped at ≥ 0.
- Activities with a `null` shown start or finish are unchanged.
- An existing `actualStart` is kept.
- The editor clears `movedStatusDate` after `applyProgressUpdate` (Task 3 interface).

- [ ] **Step 4: Run**

Run: `npm run check`
Expected: PASS, with the engine suite green in all four time zones.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): progress activities as planned up to a new status date"
```

---

### Task 6: Engine — compare schedules

**Spec:** §4.5 R15–R18, D8, D9; §5.1.

**Files:**
- Create: `src/engine/compare.ts`, `src/engine/compare.test.ts`
- Modify: `src/engine/protocol.ts`, `in-thread.ts`, `worker.ts`, `client.ts` (request `compare`), `src/hooks/useScheduleEngine.ts` (wrapper `compare`)
- Test: `src/engine/client.test.ts`

**Interfaces:**
- Consumes: `activityDisplayDates` (Task 1), `compileCalendar`, `workingMinutesBetween`.
- Produces:
  - `compareSchedules(current: ScheduleDocument, other: ScheduleDocument): ScheduleComparison`.
  - `interface ActivityComparison { baselineStart: WallClock | null; baselineFinish: WallClock | null; startVariance: number | null; finishVariance: number | null }`.
  - `interface ScheduleComparison { activities: Record<string, ActivityComparison>; added: number; removed: number; duplicateCodes: number; baselineFinish: WallClock | null; forecastFinish: WallClock | null; finishVariance: number | null }`.
  - `activities` is keyed by the **current** activity id and lists matched activities only. Variances are `null` when either date is missing.
  - `duplicateCodes` counts distinct codes that appear more than once on either side.
  - `added` counts current activities without a match.
  - `removed` counts other-side codes without a match.
  - The three interfaces are declared in `src/data/schedule-types.ts`, so features and hooks use them without importing the engine. `compare.ts` imports them.
  - `EngineClient.compare(current, other): Promise<ScheduleComparison>`, and the same on `useScheduleEngine()`.

- [ ] **Step 1: Write the failing tests**

`src/engine/compare.test.ts`:
```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScheduleActivity, ScheduleDocument } from '@/data/schedule-types';
import { solve } from '@/engine';
import { compareSchedules } from '@/engine/compare';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';

function calculated(activities: ScheduleActivity[]): ScheduleDocument {
  const ids = activities.map((a) => a.id);
  const doc = makeDocument({
    activities,
    relationships: ids.slice(1).map((id, i) => makeRelationship({ predecessorId: ids[i]!, successorId: id })),
  });
  const solved = solve(doc, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...doc, computed: solved.summary };
}

const current = () => calculated([
  makeActivity({ id: 'a', code: 'A', originalDuration: 2400 }),
  makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
  makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
]);
const baseline = () => calculated([
  makeActivity({ id: 'x1', code: ' a ', originalDuration: 2400 }),
  makeActivity({ id: 'x2', code: 'b', originalDuration: 1920 }),
  makeActivity({ id: 'x3', code: 'C', originalDuration: 2400 }),
]);

describe('compareSchedules (R15–R18)', () => {
  it('gives zero variances against itself', () => {
    const doc = current();
    const result = compareSchedules(doc, doc);
    expect(Object.values(result.activities).every((a) => a.startVariance === 0 && a.finishVariance === 0)).toBe(true);
    expect(result).toMatchObject({ added: 0, removed: 0, duplicateCodes: 0, finishVariance: 0 });
  });
  it('signs variances as P6 does: negative is later than the baseline (D8)', () => {
    const result = compareSchedules(current(), baseline());
    expect(result.activities.a).toEqual({ baselineStart: '2026-01-05T08:00', baselineFinish: '2026-01-09T17:00', startVariance: 0, finishVariance: 0 });
    expect(result.activities.b).toMatchObject({ baselineFinish: '2026-01-15T17:00', startVariance: 0, finishVariance: -480 });
    expect(result.activities.c).toMatchObject({ baselineStart: '2026-01-16T08:00', startVariance: -480, finishVariance: -480 });
    expect(result).toMatchObject({ baselineFinish: '2026-01-22T17:00', forecastFinish: '2026-01-23T17:00', finishVariance: -480 });
  });
  it('matches codes trimmed and case-insensitive and counts duplicates once', () => {
    const cur = current();
    const withExtra = { ...cur, activities: [...cur.activities, makeActivity({ id: 'd', code: 'D' }), makeActivity({ id: 'a2', code: 'a' })] };
    const other = baseline();
    const withRemoved = { ...other, activities: [...other.activities, makeActivity({ id: 'x9', code: 'Z' })] };
    const result = compareSchedules(withExtra, withRemoved);
    expect(result).toMatchObject({ added: 2, removed: 1, duplicateCodes: 1 });
    expect(result.activities.a2).toBeUndefined();
    expect(result.activities.a).toBeDefined();
  });
});
```
(The duplicate `a2` (code `a`) is the second occurrence of `A` in the current schedule, so R15 compares only `a`. `a2` counts as added. `D` is added too, which gives `added: 2`.)

Add to `src/engine/client.test.ts`: the in-thread client's `compare(current, baseline)` equals `compareSchedules(current, baseline)`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/engine/compare.test.ts src/engine/client.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

- Build a `Map<key, activity>` from the first occurrence on each side, where `key = code.trim().toLowerCase()`.
- Variances use the **current** activity's calendar.
- Project finish variance uses `current.settings.defaultCalendarId`.
- Baseline finish and forecast finish are the latest shown finish on each side, as R18 says.

- [ ] **Step 4: Run**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(engine): compare a schedule with another by activity code"
```

---

### Task 7: Grid views and read-only progress and baseline columns

**Spec:** §4.8 R24, D11; §4.5 R17 (variance display).

**Files:**
- Create: `src/features/schedule/grid-views.ts`, `src/features/schedule/grid-views.test.ts`, `src/hooks/useGridView.ts`, `src/hooks/useGridView.test.tsx`
- Modify: `src/features/schedule/rows.ts` (new `VisibleRow` fields; `buildVisibleRows` gains a 6th param `comparison?: ScheduleComparison | null`)
- Modify: `src/features/schedule/ScheduleGrid.tsx` (prop `view: GridViewId` with default `'planning'`, prop `hasComparison?: boolean`, and the new columns)
- Modify: `src/features/schedule/ScheduleToolbar.tsx` (prop `viewSlot?: ReactNode` at the start of the right group), `src/pages/SchedulePage.tsx` (wire `useGridView`)
- Test: `src/features/schedule/rows.test.ts`, `src/features/schedule/ScheduleGrid.test.tsx`

**Interfaces:**
- Consumes: `ScheduleComparison` (Task 6, from `@/data/schedule-types`).
- Produces:
  - `type GridViewId = 'planning' | 'progress' | 'baseline'`.
  - `type GridColumnId = 'index' | 'code' | 'name' | 'duration' | 'start' | 'finish' | 'totalFloat' | 'percent' | 'predecessors' | 'status' | 'actualStart' | 'actualFinish' | 'remaining' | 'blStart' | 'blFinish' | 'startVariance' | 'finishVariance'`.
  - `GRID_VIEWS: Record<GridViewId, { label: string; columns: readonly GridColumnId[] }>`:
    - `planning` ("Planning"): today's order: index, code, name, duration, start, finish, totalFloat, percent, predecessors.
    - `progress` ("Progress"): index, code, name, status, actualStart, actualFinish, remaining, percent, start, finish, totalFloat.
    - `baseline` ("Baseline"): index, code, name, start, finish, blStart, blFinish, startVariance, finishVariance, totalFloat.
  - `GRID_COLUMN_HEADERS: Record<GridColumnId, string>`. New headers: "Status", "Actual start", "Actual finish", "Remaining", "BL start", "BL finish", "Start var.", "Finish var.". Existing headers are unchanged.
  - `VisibleRow` gains these fields, all `null` on WBS rows:
    - `status: ActivityStatus | null`
    - `actualStart: WallClock | null`
    - `actualFinish: WallClock | null`
    - `remainingMinutes: number | null`
    - `baselineStart: WallClock | null`
    - `baselineFinish: WallClock | null`
    - `startVariance: number | null`
    - `finishVariance: number | null`
  - `useGridView(scheduleId: ID): [GridViewId, (view: GridViewId) => void]`. Storage key `ui.gridView.<scheduleId>`. Unknown stored values read as `'planning'`.
- UI:
  - The toolbar `Select` has `aria-label="Grid view"` and the options "Planning", "Progress", "Baseline".
  - Status cells read "Not started", "In progress", "Completed".
  - Variances use `formatWorkingDays(value, hoursPerDay, { signed: true })`. Dates use `formatScheduleDate`. `null` shows "—".
  - In the Baseline view without a comparison, the "BL start" and "BL finish" headers carry `title="Choose a schedule to compare with."`.
  - Column widths: `status` `w-24`, the two dates and two BL dates `w-24`, `remaining` and both variances `w-20 text-right`.

- [ ] **Step 1: Write the failing tests**

`src/features/schedule/grid-views.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { GRID_COLUMN_HEADERS, GRID_VIEWS } from '@/features/schedule/grid-views';

describe('grid views (R24)', () => {
  it('lists each view’s columns in order', () => {
    expect(GRID_VIEWS.progress.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual(['#', 'Code', 'Name', 'Status', 'Actual start', 'Actual finish', 'Remaining', '% complete', 'Start', 'Finish', 'Total float']);
    expect(GRID_VIEWS.baseline.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual(['#', 'Code', 'Name', 'Start', 'Finish', 'BL start', 'BL finish', 'Start var.', 'Finish var.', 'Total float']);
    expect(GRID_VIEWS.planning.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual(['#', 'Code', 'Name', 'Duration', 'Start', 'Finish', 'Total float', '% complete', 'Predecessors']);
  });
});
```

Add to `src/features/schedule/rows.test.ts`:
```ts
it('carries progress fields and the comparison onto activity rows', () => {
  const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A', status: 'in_progress', actualStart: '2026-01-05T08:00', originalDuration: 2400, remainingDuration: 960 })] });
  const comparison = { activities: { a: { baselineStart: '2026-01-05T08:00', baselineFinish: '2026-01-08T17:00', startVariance: 0, finishVariance: -480 } }, added: 0, removed: 0, duplicateCodes: 0, baselineFinish: null, forecastFinish: null, finishVariance: null };
  const [row] = buildVisibleRows(doc, null, {}, new Set(), null, comparison);
  expect(row).toMatchObject({ status: 'in_progress', actualStart: '2026-01-05T08:00', actualFinish: null, remainingMinutes: 960, baselineFinish: '2026-01-08T17:00', finishVariance: -480 });
});
```

Add to `src/features/schedule/ScheduleGrid.test.tsx`:
```ts
it('shows the Progress and Baseline views’ columns', () => {
  // The imported early start (06.01) differs from the actual start, so only one cell reads 05.01.2026.
  const early = { start: '2026-01-06T08:00', finish: '2026-01-09T17:00' };
  const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A', status: 'in_progress', actualStart: '2026-01-05T08:00', sourceDates: { planned: early, early, late: { start: null, finish: null }, remaining: { start: null, finish: null }, totalFloat: null, freeFloat: null } })] });
  const rows = buildVisibleRows(doc, null, {}, new Set());
  const { rerender } = render(<ScheduleGrid rows={rows} selectedKey={null} onSelectKey={vi.fn()} onToggleWbs={vi.fn()} view="progress" />);
  const grid = screen.getByRole('treegrid', { name: 'Schedule activities' });
  expect(within(grid).getAllByRole('columnheader').map((h) => h.textContent)).toContain('Actual start');
  expect(within(grid).getByText('In progress')).toBeInTheDocument();
  expect(within(grid).getByText('05.01.2026')).toBeInTheDocument();
  rerender(<ScheduleGrid rows={rows} selectedKey={null} onSelectKey={vi.fn()} onToggleWbs={vi.fn()} view="baseline" hasComparison={false} />);
  expect(screen.getByRole('columnheader', { name: 'BL start' })).toHaveAttribute('title', 'Choose a schedule to compare with.');
});
```

`src/hooks/useGridView.test.tsx`: with a memory storage, the first read is `'planning'`. Setting `'progress'` writes `ui.gridView.s1` = `progress`, and a fresh hook reads `'progress'`. A stored `bogus` reads `'planning'`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/grid-views.test.ts src/features/schedule/rows.test.ts src/features/schedule/ScheduleGrid.test.tsx src/hooks/useGridView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

The grid builds its TanStack column list from `GRID_VIEWS[view].columns`, with one column definition per `GridColumnId`, so existing cells are reused. The view never changes row height or the header height (44 px).

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): planning, progress and baseline grid views"
```

---

### Task 8: Inline progress editing in the grid

**Spec:** §4.3 R7–R10, §4.8 R24.

**Files:**
- Modify: `src/features/schedule/InlineCellEditor.tsx`:
  - props `kind?: 'text' | 'date' | 'select'` (default `'text'`) and `options?: ReadonlyArray<{ value: string; label: string }>`;
  - a date editor is `<input type="date">` whose value is `YYYY-MM-DD`, where an empty commit means "clear";
  - a select commits on change.
- Modify: `src/features/schedule/ScheduleGrid.tsx`:
  - `EditableGridColumn` adds `'status' | 'actualStart' | 'actualFinish' | 'remaining'`;
  - `canInlineEdit` and `commitEdit` dispatch Task 4's commands.
- Test: `src/features/schedule/InlineCellEditor.test.tsx`, `src/features/schedule/ScheduleGrid.test.tsx`

**Interfaces:**
- Consumes: the commands `setActivityStatus`, `setActualDate` and `setRemainingDuration` (Task 4). Their errors come back as `{ ok: false, error }` and are shown with `toast.error(error)`, as the existing columns do.
- Pins:
  - **Editable.** Progress columns are editable only on activity rows, in Edit mode.
    - `status`: every activity.
    - `actualStart`: tasks, LOE and start milestones.
    - `actualFinish`: tasks, LOE and finish milestones.
    - `remaining`: only `status === 'in_progress'`, and never on milestones.
  - **aria-labels.** `Edit status for {code}`, `Edit actual start for {code}`, `Edit actual finish for {code}`, `Edit remaining duration for {code}`.
  - **Remaining input.** Parsed with the existing `parseDurationInput(raw, row.hoursPerDay)`.
  - **Unchanged values.** An unchanged value (the same date, status or minutes) dispatches nothing.

- [ ] **Step 1: Write the failing tests**

Add to `src/features/schedule/ScheduleGrid.test.tsx`:
```ts
describe('inline progress editing (R7–R10)', () => {
  function setup(activity: Parameters<typeof makeActivity>[0]) {
    const doc = makeDocument({ activities: [makeActivity(activity)] });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onDispatch = vi.fn().mockReturnValue({ ok: true });
    render(<ScheduleGrid rows={rows} selectedKey={null} onSelectKey={vi.fn()} onToggleWbs={vi.fn()} view="progress" mode="edit" document={doc} onDispatch={onDispatch} />);
    return { onDispatch, grid: screen.getByRole('treegrid', { name: 'Schedule activities' }) };
  }

  it('commits a picked actual start as a date-only value', async () => {
    const { onDispatch, grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[4]!);
    const input = screen.getByLabelText('Edit actual start for A');
    fireEvent.change(input, { target: { value: '2026-01-05' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onDispatch).toHaveBeenCalledWith({ type: 'setActualDate', activityId: 'a', field: 'start', date: '2026-01-05' });
  });

  it('commits the status select on change and skips an unchanged value', async () => {
    const { onDispatch, grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[3]!);
    await userEvent.selectOptions(screen.getByLabelText('Edit status for A'), 'Not started');
    expect(onDispatch).not.toHaveBeenCalled();
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[3]!);
    await userEvent.selectOptions(screen.getByLabelText('Edit status for A'), 'Completed');
    expect(onDispatch).toHaveBeenCalledWith({ type: 'setActivityStatus', activityId: 'a', status: 'completed' });
  });

  it('offers remaining duration only on an activity in progress', async () => {
    const { grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[6]!);
    expect(screen.queryByLabelText('Edit remaining duration for A')).toBeNull();
  });

  it('shows the command’s error as a toast', async () => {
    const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })] });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onDispatch = vi.fn().mockReturnValue({ ok: false, error: "Actual dates can't be after the status date (05.01.2026 08:00)." });
    render(<><Toaster /><ScheduleGrid rows={rows} selectedKey={null} onSelectKey={vi.fn()} onToggleWbs={vi.fn()} view="progress" mode="edit" document={doc} onDispatch={onDispatch} /></>);
    await userEvent.dblClick(within(screen.getByRole('treegrid', { name: 'Schedule activities' })).getAllByRole('gridcell')[4]!);
    const input = screen.getByLabelText('Edit actual start for A');
    fireEvent.change(input, { target: { value: '2026-01-06' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText("Actual dates can't be after the status date (05.01.2026 08:00).")).toBeInTheDocument();
  });
});
```
(Gridcell indices follow the Progress view's column order: 0 #, 1 Code, 2 Name, 3 Status, 4 Actual start, 5 Actual finish, 6 Remaining. `Toaster` is the app's sonner wrapper; import it as the existing toast tests do.)

Add to `src/features/schedule/InlineCellEditor.test.tsx`: a `kind="date"` editor with `initialValue=""` commits `''` on Enter when left empty. A `kind="select"` editor commits the chosen option's `value` on change.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/ScheduleGrid.test.tsx src/features/schedule/InlineCellEditor.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `initialEditorValue`:
  - Dates: the row's actual date's `YYYY-MM-DD` part, or `''`.
  - Status: the row's status.
  - Remaining: `formatWorkingDays(row.remainingMinutes, row.hoursPerDay)`.
- An empty date commit sends `date: null`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): edit progress inline in the grid"
```

---

### Task 9: Multi-select and multi-delete

**Spec:** §4.9 R25.

**Files:**
- Create: `src/features/schedule/selection.ts`, `src/features/schedule/selection.test.ts`
- Modify: `src/features/schedule/useScheduleEditor.ts`:
  - state `selection: RowSelection`;
  - `selectedKey` becomes `selection.anchor`;
  - `selectRow`, `selectAll` and `clearSelection`;
  - `selectKey(key)` = `selectRow(key, 'single')`.
- Modify: `src/features/schedule/ScheduleGrid.tsx`:
  - props `selectedKeys?: ReadonlySet<string>` and `onSelectRow?(key: string, mode: 'single' | 'toggle' | 'range'): void`;
  - Ctrl/Cmd/Shift clicks;
  - Ctrl/Cmd+A;
  - Esc.
- Modify: `src/features/schedule/ScheduleGantt.tsx` (Ctrl/Cmd+click → `onSelectRow(key, 'toggle')`), `src/features/schedule/ScheduleToolbar.tsx` (Delete removes every selected activity), `src/features/schedule/ScheduleDetailsPanel.tsx` (`{n} activities selected` when more than one), `src/pages/SchedulePage.tsx`
- Test: `src/features/schedule/ScheduleGrid.test.tsx`, `src/features/schedule/ScheduleToolbar.test.tsx`, `src/features/schedule/ScheduleDetailsPanel.test.tsx`

**Interfaces:**
- Produces, in `selection.ts`:
  - `interface RowSelection { anchor: string | null; keys: ReadonlySet<string> }`
  - `const EMPTY_SELECTION: RowSelection`
  - `type SelectionAction = { type: 'single'; key: string | null } | { type: 'toggle'; key: string } | { type: 'range'; key: string; orderedKeys: readonly string[] } | { type: 'all'; orderedKeys: readonly string[] } | { type: 'clear' }`
  - `reduceSelection(state: RowSelection, action: SelectionAction): RowSelection`
  - `selectedActivityIds(selection: RowSelection): string[]` (the `act:` keys without the prefix, in insertion order)
- Rules:
  - `toggle`, `range` and `all` consider only `act:` keys. `toggle` or `range` on a `wbs:` key acts as `single`.
  - `range` without an anchor acts as `single`.
  - `range` keeps the anchor and selects every `act:` key between the anchor and `key` in `orderedKeys`, inclusive.
  - `toggle` adding a key makes it the anchor; `toggle` removing the anchor moves the anchor to the last remaining key, or `null`.
- Editor:
  - `selection: RowSelection`
  - `selectRow(key: string, mode: 'single' | 'toggle' | 'range', orderedKeys?: readonly string[]): void`
  - `selectAll(orderedKeys: readonly string[]): void`
  - `clearSelection(): void`
- Copy: `{n} activities selected` (n ≥ 2).

- [ ] **Step 1: Write the failing tests**

`src/features/schedule/selection.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { EMPTY_SELECTION, reduceSelection, selectedActivityIds } from '@/features/schedule/selection';

const order = ['wbs:w', 'act:a', 'act:b', 'act:c', 'act:d'];

describe('reduceSelection (R25)', () => {
  it('selects one row, toggles activities and ignores WBS in multi-select', () => {
    let s = reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:a' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:c' });
    expect(selectedActivityIds(s)).toEqual(['a', 'c']);
    s = reduceSelection(s, { type: 'toggle', key: 'wbs:w' });
    expect([...s.keys]).toEqual(['wbs:w']);
  });
  it('selects a range from the anchor, inclusive', () => {
    const s = reduceSelection(reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:b' }), { type: 'range', key: 'act:d', orderedKeys: order });
    expect(selectedActivityIds(s)).toEqual(['b', 'c', 'd']);
    expect(s.anchor).toBe('act:b');
  });
  it('selects all visible activities and clears', () => {
    const all = reduceSelection(EMPTY_SELECTION, { type: 'all', orderedKeys: order });
    expect(selectedActivityIds(all)).toEqual(['a', 'b', 'c', 'd']);
    expect(reduceSelection(all, { type: 'clear' })).toEqual(EMPTY_SELECTION);
  });
  it('moves the anchor when the anchor is toggled off', () => {
    let s = reduceSelection(EMPTY_SELECTION, { type: 'single', key: 'act:a' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:b' });
    s = reduceSelection(s, { type: 'toggle', key: 'act:a' });
    expect(s.anchor).toBe('act:b');
  });
});
```

Add to `src/features/schedule/ScheduleGrid.test.tsx`: Ctrl+click on a row calls `onSelectRow('act:a2', 'toggle')`. Shift+click calls `onSelectRow(key, 'range')`. Rows whose keys are in `selectedKeys` have `aria-selected="true"`.

Add to `src/features/schedule/ScheduleToolbar.test.tsx`: in Edit mode, with `editor.selection.keys = {act:a, act:b}`, clicking "Delete" dispatches `{ type: 'deleteActivities', activityIds: ['a', 'b'] }`.

Add to `src/features/schedule/ScheduleDetailsPanel.test.tsx`: with a prop `selectedActivityCount={3}`, the panel shows `3 activities selected`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/selection.test.ts src/features/schedule/ScheduleGrid.test.tsx src/features/schedule/ScheduleToolbar.test.tsx src/features/schedule/ScheduleDetailsPanel.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `ScheduleDetailsPanel` gains the prop `selectedActivityCount?: number`.
- The grid passes `rows.map((r) => r.key)` as `orderedKeys`.
- The existing single-select callers keep working through `selectKey`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): select several activities and delete them together"
```

---

### Task 10: Update progress dialog

**Spec:** §4.4 R11–R13, D14; §4.1 R2 (banner button); §4.9 R25 (Details panel button).

**Files:**
- Create: `src/features/schedule/UpdateProgressDialog.tsx`, `src/features/schedule/UpdateProgressDialog.test.tsx`
- Modify: `src/hooks/query-keys.ts` (`progressPreview`)
- Modify:
  - `src/pages/SchedulePage.tsx`: dialog state, plus the "Update progress…" button in the R2 banner.
  - `src/features/schedule/ScheduleToolbar.tsx`: an "Update progress…" button in the Edit-mode group after "Delete" (lucide `CalendarCheck`). This is our call, so that the dialog can be reached without a selection.
  - `src/features/schedule/ScheduleDetailsPanel.tsx`: the "Update progress…" button under `{n} activities selected` in Edit mode.

**Interfaces:**
- Consumes:
  - `useScheduleEngine().progressAsPlanned` (Task 5);
  - the command `applyProgressUpdate` (Task 5);
  - `editor.selection` and `selectedActivityIds` (Task 9);
  - `editor.movedStatusDate` (Task 3).
- Produces:
  - `UpdateProgressDialog` props `{ open: boolean; onOpenChange(open: boolean): void; scheduleId: ID; document: ScheduleDocument; selectedActivityIds: readonly string[]; onApply(statusDate: WallClock, changes: Record<string, ProgressChanges>): void }`.
  - `queryKeys.progressPreview(scheduleId: ID, statusDate: WallClock, scope: 'selected' | 'all', documentStamp: number)`. `documentStamp` is a counter `SchedulePage` raises on every successful dispatch, so a preview never outlives the document it was computed from.
- Copy:
  - Title "Update progress". Description "Progress activities as planned up to the new status date."
  - Field "New status date" (date input).
  - Scope radio "Selected activities ({n})" / "All activities". Only "All activities" shows when nothing is selected; otherwise the selected scope is the default.
  - Preview `{a} will be completed · {b} will be in progress · {c} unchanged`.
  - Hint `Progress follows the dates as last calculated. Calculating first with the new status date leaves nothing to progress.`
  - Errors: empty date "Enter the new status date."; a date earlier than the current one "Choose the current status date or a later one."
  - Buttons "Cancel" and "Apply" / "Applying…".
- Pins:
  - The status date passed to `onApply` is `${date}T${current status time ?? '08:00'}`.
  - The preview runs as a TanStack query on `progressPreview`, and shows `Calculating…` while pending.
  - "Apply" is disabled while there is an error or the preview is pending.

- [ ] **Step 1: Write the failing test**

`src/features/schedule/UpdateProgressDialog.test.tsx`. Mock `@/hooks/useScheduleEngine` so that `progressAsPlanned` (a `vi.fn()` named `progressAsPlannedMock`) resolves to `{ changes: { a: CHANGE }, counts: { completed: 1, inProgress: 0, unchanged: 2 } }`. Render inside the query wrapper from `src/test/render.tsx`.
```ts
it('previews and applies progress for the selected activities at the new status date', async () => {
  const onApply = vi.fn();
  renderWithProviders(<UpdateProgressDialog open onOpenChange={vi.fn()} scheduleId="s1" document={DOC} selectedActivityIds={['a']} onApply={onApply} />);
  expect(screen.getByRole('radio', { name: 'Selected activities (1)' })).toBeChecked();
  const date = screen.getByLabelText('New status date');
  expect(date).toHaveValue('2026-01-05');
  fireEvent.change(date, { target: { value: '2026-01-14' } });
  expect(await screen.findByText('1 will be completed · 0 will be in progress · 2 unchanged')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(onApply).toHaveBeenCalledWith('2026-01-14T08:00', { a: CHANGE });
  expect(progressAsPlannedMock).toHaveBeenLastCalledWith(DOC, ['a'], '2026-01-14T08:00');
});

it('refuses a status date before the current one', async () => {
  renderWithProviders(<UpdateProgressDialog open onOpenChange={vi.fn()} scheduleId="s1" document={DOC} selectedActivityIds={[]} onApply={vi.fn()} />);
  expect(screen.queryByRole('radio', { name: /Selected activities/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('New status date'), { target: { value: '2026-01-02' } });
  expect(await screen.findByText('Choose the current status date or a later one.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
});
```
(`DOC` is `makeDocument` with three activities, `a`, `b` and `c`; its status date is `2026-01-05T08:00`. `CHANGE` is any `ProgressChanges` value.)

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/features/schedule/UpdateProgressDialog.test.tsx`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

- `SchedulePage` opens the dialog from the three buttons.
- `onApply` dispatches `applyProgressUpdate`; auto-calculation follows as for any edit.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): update progress as planned for many activities"
```

---

### Task 11: Compare with

**Spec:** §4.5 R14–R18, D9, D17; §2.2 S5 (seed baseline).

**Files:**
- Create:
  - `src/hooks/useCompareChoice.ts`, `src/hooks/useCompareChoice.test.tsx`
  - `src/hooks/useScheduleComparison.ts`, `src/hooks/useScheduleComparison.test.tsx`
  - `src/features/schedule/CompareWithSelect.tsx`, `src/features/schedule/CompareWithSelect.test.tsx`
- Modify: `src/hooks/query-keys.ts` (`scheduleComparison`)
- Modify: `src/pages/SchedulePage.tsx`:
  - pass the comparison to `buildVisibleRows`, to the grid's `hasComparison`, and to the status-bar notices;
  - render `CompareWithSelect` in the toolbar's `viewSlot`, after the view select.
- Modify: `src/data/mock/seed.ts`:
  - `makeSeedScheduleDocument(statusDate, options?: { variant?: 'update' | 'baseline' })`;
  - BL-01 becomes `seededSnapshot: true`.
- Modify: the store hydration in `src/data/mock/store.ts`. It passes `variant: 'baseline'` for schedules whose `baseline !== 'none'`.
- Test: `src/data/mock/seed.test.ts`, plus any seed-count expectations that change

**Interfaces:**
- Consumes: `useScheduleDocument` (with R4 normalization), `useScheduleEngine().solve` and `.compare` (Task 6), and `ScheduleComparison`.
- Produces:
  - `useCompareChoice(schedule: Schedule, projectSchedules: readonly Schedule[]): [ID | null, (id: ID | null) => void]`.
    - Storage key `ui.compareWith.<scheduleId>`. `'none'` stores the "None" choice.
    - With no stored value, or a stored id that is no longer a non-archived schedule of the project, it gives the project's primary baseline. That is `null` when there is none, or when this schedule is the primary baseline.
  - `queryKeys.scheduleComparison(scheduleId: ID, otherId: ID | null, otherRevision: number | undefined, calculatedAt: string | null)`.
  - `useScheduleComparison(input: { schedule: Schedule; document: ScheduleDocument; other: Schedule | undefined; role: Role }): { status: 'off' | 'loading' | 'ready' | 'error'; comparison: ScheduleComparison | null }`.
    - It loads `other` with `useScheduleDocument`.
    - If the loaded document has `computed === null` and `settings.displayMode === 'calculated'`, it solves it in memory first. Nothing is stored.
    - It then runs `compare(document, otherDocument)` in a query keyed by `scheduleComparison(schedule.id, other.id, other.dataRevision, document.computed?.calculatedAt ?? null)`.
  - `CompareWithSelect` props `{ schedules: readonly Schedule[]; currentId: ID; value: ID | null; onChange(id: ID | null): void }`.
    - It is a `Select` with `aria-label="Compare with"`.
    - Options: "None", then each non-archived schedule other than the current one, labelled `{name} ({code})`, plus tag suffixes, each after ` · `: `Primary baseline`, `Baseline`, `Current`, `Update {n}`.
- Copy:
  - Status-bar notice when `duplicateCodes > 0`: `{n} activity codes appear more than once; the first of each is compared.` (for 1: `1 activity code appears more than once; the first of each is compared.`).
- Seed baseline variant: the same activities, WBS, links and calendar, with every activity `not_started`, no actual dates, `remainingDuration = originalDuration`, `percent: { duration: 0, physical: null, type: 'duration' }`, and `computed: null`.

- [ ] **Step 1: Write the failing tests**

`src/hooks/useCompareChoice.test.tsx` (seed project 003):
- For UP-02, the default is BL-01's id.
- Choosing `null` stores `none`, and a fresh hook reads `null`.
- For BL-01 itself, the default is `null`.
- A stored id of an archived schedule falls back to the default.

`src/hooks/useScheduleComparison.test.tsx` (`createTestDataLayer` + `createQueryWrapper`):
```ts
it('compares UP-02 with the seeded baseline, calculating the baseline in memory', async () => {
  // Load UP-02's document from the repository and calculate it in the test with solve()
  // (statusDate = UP-02's). other = BL-01's Schedule row.
  // Expect: status 'ready'; Object.keys(comparison.activities) has 6 entries; comparison.added === 0;
  // the A1050 entry's finishVariance < 0 (Update 2 is behind its unprogressed baseline).
});
it('is off without another schedule', () => {
  // other undefined → { status: 'off', comparison: null }
});
```
Write the bodies with the file's existing helpers. The assertions are the ones in the comments.

`src/features/schedule/CompareWithSelect.test.tsx`: for a current UP-02, the options read `None`, `Baseline (BL-01) · Primary baseline`, `Update 1 (UP-01) · Update 1`. Choosing "None" calls `onChange(null)`.

Add to `src/data/mock/seed.test.ts`: BL-01 has `hasScheduleData: true` and `activityCount: 6`, and its document's activities are all `not_started`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/hooks/useCompareChoice.test.tsx src/hooks/useScheduleComparison.test.tsx src/features/schedule/CompareWithSelect.test.tsx src/data/mock/seed.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

- Update the seed-dependent expectations that change because BL-01 now has data, for example counts in contract or Library tests. Record each one in the commit body.
- Do not change UP-02's document.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e && npm run test:integration`
Expected: PASS. Integration tests use the local stack's own seed, not the mock seed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): compare with another schedule of the project"
```

---

### Task 12: Gantt baseline bars

**Spec:** §4.10 R26.

**Files:**
- Modify:
  - `src/features/schedule/gantt/renderer.ts`: `GanttRow.baselineStart` and `GanttRow.baselineFinish` (`number | null`), and `GanttScene.show.baseline` (`boolean`).
  - `src/features/schedule/gantt/theme.ts`: `baseline` → `--gantt-baseline`.
  - `src/features/schedule/gantt/hit-test.ts`: `computeZoomToFit` includes the baseline dates.
  - `src/features/schedule/ScheduleGantt.tsx`: prop `comparison?: ScheduleComparison | null`; it fills the baseline minutes and sets `show.baseline` when the prop is not `null`.
  - `src/index.css`: `--gantt-baseline` light `#78716c`, dark `#a8a29e`, and the `@theme inline` alias.
  - `scripts/check-contrast.mjs`: `['--gantt-baseline', ['--card'], NON_TEXT]`.
- Test: `src/features/schedule/gantt/renderer.test.ts`, `src/features/schedule/gantt/hit-test.test.ts`

**Interfaces:**
- Pins:
  - **With `show.baseline` and a row with both baseline minutes:**
    - A task or LOE bar is drawn 12 px high at `y + 5`. The progress fill uses the same box.
    - The baseline bar is drawn 4 px high at `y + 22`, in `theme.baseline`.
    - Milestone diamonds keep their place. A baseline milestone is a hollow diamond, radius 4, centered at `y + 24`, drawn with `polyline` as a closed path in `theme.baseline`.
  - **Without `show.baseline`,** every row draws exactly as today.

- [ ] **Step 1: Write the failing tests**

Add to `src/features/schedule/gantt/renderer.test.ts` (use `createRecordingDraw2D` as the file does):
```ts
it('draws a 4 px baseline bar under a 12 px current bar while comparing (R26)', () => {
  const draw = createRecordingDraw2D(400, 64);
  renderGantt(draw, sceneWith({ rows: [taskRow({ start: DAY, finish: 3 * DAY, baselineStart: DAY, baselineFinish: 2 * DAY })], show: { critical: true, links: false, drivingPath: null, baseline: true } }));
  const rects = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args);
  expect(rects).toContainEqual([expect.any(Number), 5, expect.any(Number), 12, THEME.bar]);
  expect(rects).toContainEqual([expect.any(Number), 22, expect.any(Number), 4, THEME.baseline]);
});
it('draws rows as before when not comparing', () => {
  const draw = createRecordingDraw2D(400, 64);
  renderGantt(draw, sceneWith({ rows: [taskRow({ start: DAY, finish: 3 * DAY, baselineStart: DAY, baselineFinish: 2 * DAY })] }));
  const rects = draw.calls.filter((c) => c.op === 'fillRect').map((c) => c.args);
  expect(rects).toContainEqual([expect.any(Number), 8, expect.any(Number), 16, THEME.bar]);
  expect(rects.some((r) => r[4] === THEME.baseline)).toBe(false);
});
```
(`sceneWith`, `taskRow`, `DAY` and `THEME` are helpers the test file already has, or small ones to add. `THEME` gains `baseline`. `sceneWith`'s default `show` has `baseline: false`.)

Add to `hit-test.test.ts`: `computeZoomToFit` with a row whose baseline finish lies 60 days after its finish picks a zoom that fits the baseline finish.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/gantt`
Expected: FAIL.

- [ ] **Step 3: Implement**

Keep the existing constants. Compute the compressed geometry only when `show.baseline && row.baselineStart !== null && row.baselineFinish !== null`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS, including `check:contrast` with the new pair.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(gantt): draw baseline bars while comparing"
```

---

### Task 13: Filters

**Spec:** §4.7 R23.

**Files:**
- Create:
  - `src/features/schedule/filters.ts`, `src/features/schedule/filters.test.ts`
  - `src/features/schedule/FilterMenu.tsx`, `src/features/schedule/FilterMenu.test.tsx`
  - `src/hooks/useScheduleFilters.ts`, `src/hooks/useScheduleFilters.test.tsx`
- Modify:
  - `src/pages/SchedulePage.tsx`: intersect the filter set with the search filter, then pass the result to `buildVisibleRows` and to the status bar's `shownActivities` / `isFiltered`.
  - `src/features/schedule/ScheduleToolbar.tsx`: prop `filterSlot?: ReactNode`, placed before `searchSlot`.

**Interfaces:**
- Consumes: `activityDisplayDates` (Task 1); `ScheduleComparison` (Task 6); `wallClockToCivilMinutes` (`src/lib/civil-date.ts`).
- Produces:
  - `type FilterId = 'notStarted' | 'inProgress' | 'completed' | 'needsProgress' | 'critical' | 'nearCritical' | 'negativeFloat' | 'behindBaseline'`
  - `FILTER_GROUPS: ReadonlyArray<{ label: string; ids: readonly FilterId[] }>`:
    - "Status": `notStarted`, `inProgress`, `completed`
    - "Progress": `needsProgress`
    - "Float and baseline": `critical`, `nearCritical`, `negativeFloat`, `behindBaseline`
  - `FILTER_LABELS: Record<FilterId, string>`: "Not started", "In progress", "Completed", "Needs progress", "Critical", "Near critical", "Negative float", "Behind baseline".
  - `matchingActivityIds(document: ScheduleDocument, filters: ReadonlySet<FilterId>, comparison: ScheduleComparison | null): ReadonlySet<string> | null`. It returns `null` when `filters` is empty.
    - Within a group, filters combine with OR; across groups, with AND.
    - `critical`, `nearCritical` and `negativeFloat` read `document.computed`, and nothing matches when it is `null`.
    - `behindBaseline` needs `comparison.activities[id].finishVariance < 0`.
    - `needsProgress` = status ≠ completed, shown start ≠ null, status date ≠ null, and shown start < status date.
  - `useScheduleFilters(scheduleId: ID): [ReadonlySet<FilterId>, (next: ReadonlySet<FilterId>) => void]`. Storage key `ui.scheduleFilters.<id>` holds a JSON array. Unknown ids are dropped.
  - `FilterMenu` props `{ value: ReadonlySet<FilterId>; onChange(next: ReadonlySet<FilterId>): void; hasComparison: boolean }`.
    - The button reads "Filter" (lucide `ListFilter`) when empty, otherwise `{n} filters` (for 1: `1 filter`), plus a "Clear" button.
    - The menu is grouped checkbox items.
    - "Behind baseline" is disabled without a comparison and shows the muted hint `Choose a schedule to compare with.`.

- [ ] **Step 1: Write the failing tests**

`src/features/schedule/filters.test.ts`:
```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScheduleDocument, WallClock } from '@/data/schedule-types';
import { solve } from '@/engine';
import { makeActivity, makeDocument, makeRelationship } from '@/engine/testing';
import { matchingActivityIds } from '@/features/schedule/filters';

function doc(statusDate: WallClock | null): ScheduleDocument {
  const base = makeDocument({
    activities: [
      makeActivity({ id: 'a', code: 'A', originalDuration: 2400, status: 'completed', actualStart: '2026-01-05T08:00', actualFinish: '2026-01-09T17:00' }),
      makeActivity({ id: 'b', code: 'B', originalDuration: 2400 }),
      makeActivity({ id: 'c', code: 'C', originalDuration: 2400 }),
    ],
    relationships: [makeRelationship({ predecessorId: 'a', successorId: 'b' }), makeRelationship({ predecessorId: 'b', successorId: 'c' })],
  });
  const withDate = { ...base, settings: { ...base.settings, statusDate } };
  const solved = solve(withDate, { calculatedAt: '2026-01-01T00:00:00.000Z' });
  if (!solved.ok) throw new Error(solved.error.message);
  return { ...withDate, computed: solved.summary };
}

describe('matchingActivityIds (R23)', () => {
  it('is null without filters', () => {
    expect(matchingActivityIds(doc('2026-01-12T08:00'), new Set(), null)).toBeNull();
  });
  it('ORs within a group and ANDs across groups', () => {
    const d = doc('2026-01-12T08:00');
    expect([...matchingActivityIds(d, new Set(['notStarted', 'completed'] as const), null)!].sort()).toEqual(['a', 'b', 'c']);
    const moved = { ...d, settings: { ...d.settings, statusDate: '2026-01-14T08:00' } };
    expect([...matchingActivityIds(moved, new Set(['notStarted', 'needsProgress'] as const), null)!]).toEqual(['b']);
    expect([...matchingActivityIds(moved, new Set(['completed', 'needsProgress'] as const), null)!]).toEqual([]);
  });
  it('needs progress matches nothing without a status date', () => {
    expect([...matchingActivityIds(doc(null), new Set(['needsProgress'] as const), null)!]).toEqual([]);
  });
  it('behind baseline reads the comparison’s finish variance', () => {
    const comparison = { activities: { b: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: -480 }, c: { baselineStart: null, baselineFinish: null, startVariance: 0, finishVariance: 0 } }, added: 0, removed: 0, duplicateCodes: 0, baselineFinish: null, forecastFinish: null, finishVariance: null };
    expect([...matchingActivityIds(doc('2026-01-12T08:00'), new Set(['behindBaseline'] as const), comparison)!]).toEqual(['b']);
  });
});
```
(`moved` keeps the dates calculated with 12 January, where B starts on 12 January, and only moves the status date to 14 January. B is therefore not started and should have started, so it needs progress. That is exactly the state after R2 adopts a new status date.)

`src/features/schedule/FilterMenu.test.tsx`:
- Opening "Filter" shows the three group labels.
- Checking "In progress" calls `onChange` with `{inProgress}`.
- With `value={new Set(['critical','completed'])}`, the button reads `2 filters` and "Clear" calls `onChange(new Set())`.
- "Behind baseline" is disabled when `hasComparison={false}`.

`src/hooks/useScheduleFilters.test.tsx`: storing `['critical','bogus']` reads back `{critical}`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/schedule/filters.test.ts src/features/schedule/FilterMenu.test.tsx src/hooks/useScheduleFilters.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

- Search and filters intersect.
- With only filters, the set is the filter set. With only search in filter mode, it is the search set.
- The status bar's `shownActivities` is the size of the final set.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(schedule): filter activities by status, progress, float and baseline"
```

---

### Task 14: `start_schedule_update` in the database and both adapters

**Spec:** §4.6 R19–R21, D13; §5.2.

**Files:**
- Create: `supabase/migrations/20261203120000_r1_schedule_updates.sql`, `supabase/tests/14_schedule_updates.test.sql`
- Modify:
  - `supabase/tests/02_privileges.test.sql`: list `public.start_schedule_update(uuid, uuid, text, text, date, int, boolean, text, text)` with the others, and raise its plan count.
  - `src/data/supabase/database.types.ts`: regenerate with `npm run db:types`.
- Modify:
  - `src/data/repository.ts`: `StartScheduleUpdateInput` and `startScheduleUpdate`.
  - `src/data/mock/MockRepository.ts`: share copy's core with a private helper.
  - `src/data/supabase/SupabaseRepository.ts`: share copy's storage protocol with a private helper.
  - `src/data/mock/schedule-rules.ts`: new rule helpers if needed.
- Test: `src/test/contract/repository.contract.ts` (new `describe('schedule updates (Release 1)')`)

**Interfaces:**
- Produces:
  - `interface StartScheduleUpdateInput { scheduleId: ID; name: string; code: string; statusDate: ISODate; updateNumber: number; makeCurrent: boolean }`
  - `DataRepository.startScheduleUpdate(input: StartScheduleUpdateInput): Promise<Schedule>`
- SQL: `public.start_schedule_update(p_schedule_id uuid, p_new_schedule_id uuid, p_name text, p_code text, p_status_date date, p_update_number int, p_make_current boolean, p_source_file_path text, p_data_file_path text) returns uuid`, `language plpgsql security definer set search_path = ''`. Checks, in this order:
  1. The source isn't visible: `P0002`, hint `app`, `Schedule not found`.
  2. The caller isn't an editor: `42501`, `Only editors and owners can start an update.`
  3. The source is archived: `23514`, hint `app`, `Restore this schedule before starting an update.`
  4. The trimmed name has more than 80 characters: `23514`, hint `app`, `Use 80 characters or fewer.`
  5. `p_status_date` is null: `23514`, hint `app`, `Enter the status date.`
  6. The source has a status date and `p_status_date <=` it: `23514`, hint `app`, `Choose a status date after the one this update starts from.`
  7. `p_update_number` is null or outside 1–999: `23514`, hint `app`, `Enter an update number from 1 to 999.`

  Then:
  - `v_id := public.copy_schedule(p_schedule_id, p_new_schedule_id, p_name, p_code, null, true, p_source_file_path, p_data_file_path)`. This covers the empty name, the empty code, and a duplicate code (23505).
  - `update public.schedules set status_date = p_status_date, update_number = p_update_number where id = v_id`. A duplicate number gives 23505 on `schedules_project_update_uq`.
  - `if coalesce(p_make_current, true) then perform public.set_current_schedule(v_id); end if; return v_id;`
  - Revoke execute from `public, anon, authenticated`, and grant it to `authenticated`.
- Mock: the same checks, in the same order, with the same copy. A duplicate number raises `conflict` with `This update number is already used in this project.`. Make-current uses `makeCurrent` + `syncProjectStatusDate`. The whole change happens in one `commit`.
- Supabase adapter: extract the storage copy of `copySchedule` (lines 296–318 today) into a private helper that returns the new paths and a cleanup function. Use it for both methods. Call `rpc('start_schedule_update', …)` and clean up the copied files if it fails.

- [ ] **Step 1: Write the failing tests**

Add to `src/test/contract/repository.contract.ts`:
```ts
describe('schedule updates (Release 1)', () => {
  const later = (date: string, days: number) => format(addDays(parseISO(date), days), 'yyyy-MM-dd');

  it('starts the next update from a schedule in one step (R21)', async () => {
    const f = await makeFixture();
    const harbor = f.projectIds['003']!;
    const up2 = (await f.repository.listSchedules(harbor)).find((s) => s.code === 'UP-02')!;
    const statusDate = later(up2.statusDate!, 7);
    const created = await f.repository.startScheduleUpdate({ scheduleId: up2.id, name: 'Update 3', code: 'UP-03', statusDate, updateNumber: 3, makeCurrent: true });
    expect(created).toMatchObject({ copiedFromId: up2.id, name: 'Update 3', code: 'UP-03', statusDate, updateNumber: 3, isCurrent: true, baseline: 'none', hasScheduleData: true, folderId: up2.folderId });
    const after = await f.repository.listSchedules(harbor);
    expect(after.find((s) => s.id === up2.id)!.isCurrent).toBe(false);
    expect((await f.repository.getProject(harbor)).statusDate).toBe(statusDate);
    expect((await f.repository.getScheduleDocument(created.id)).document).toEqual((await f.repository.getScheduleDocument(up2.id)).document);
  });

  it('can keep the current schedule, and refuses clashes and dates that aren’t later', async () => {
    const f = await makeFixture();
    const harbor = f.projectIds['003']!;
    const up2 = (await f.repository.listSchedules(harbor)).find((s) => s.code === 'UP-02')!;
    const base = { scheduleId: up2.id, name: 'Update 3', code: 'UP-03', statusDate: later(up2.statusDate!, 7), updateNumber: 3, makeCurrent: false };
    await expect(f.repository.startScheduleUpdate({ ...base, updateNumber: 2 })).rejects.toMatchObject({ code: 'conflict', message: 'This update number is already used in this project.' });
    await expect(f.repository.startScheduleUpdate({ ...base, code: 'up-02' })).rejects.toMatchObject({ code: 'conflict', message: 'This code is already used in this project.' });
    await expect(f.repository.startScheduleUpdate({ ...base, statusDate: up2.statusDate! })).rejects.toMatchObject({ code: 'validation', message: 'Choose a status date after the one this update starts from.' });
    await expect(f.repository.startScheduleUpdate({ ...base, name: 'x'.repeat(81) })).rejects.toMatchObject({ code: 'validation', message: 'Use 80 characters or fewer.' });
    await expect(f.repository.startScheduleUpdate({ ...base, updateNumber: 1000 })).rejects.toMatchObject({ code: 'validation', message: 'Enter an update number from 1 to 999.' });
    const kept = await f.repository.startScheduleUpdate(base);
    expect(kept.isCurrent).toBe(false);
    expect((await f.repository.listSchedules(harbor)).find((s) => s.id === up2.id)!.isCurrent).toBe(true);
  });

  it('is for editors and owners only', async () => {
    const f = await makeFixture({ teamRole: 'viewer' });
    const tunnel = f.projectIds['T-01']!;
    const la42 = (await f.repository.listSchedules(tunnel)).find((s) => s.code === 'LA-42')!;
    await expect(f.repository.startScheduleUpdate({ scheduleId: la42.id, name: 'Look-ahead W43', code: 'LA-43', statusDate: later(la42.statusDate!, 7), updateNumber: 1, makeCurrent: true })).rejects.toMatchObject({ code: 'forbidden' });
  });
});
```
(Import `addDays`, `format` and `parseISO` from `date-fns` at the top of the file if they are not imported yet. A failed attempt must leave no new schedule: the later successful start with code `UP-03` proves it.)

`supabase/tests/14_schedule_updates.test.sql` (style of `13_p4_fixes.test.sql`; blank schedules with null file paths), `plan(11)`:
1. `has_function('public', 'start_schedule_update', ARRAY['uuid','uuid','text','text','date','integer','boolean','text','text'])`.
2. An editor starts an update (`lives_ok`).
3. Then the new row has the status date and update number.
4. Then it `is_current`.
5. Then the source is no longer current.
6. A viewer is refused: `42501`, `Only editors and owners can start an update.`
7. The same status date is refused: `23514`, `Choose a status date after the one this update starts from.`
8. An archived source is refused: `23514`, `Restore this schedule before starting an update.`
9. An 81-character name is refused: `23514`, `Use 80 characters or fewer.`
10. A duplicate update number is refused: `23505`.
11. With `p_make_current = false`, the source stays current.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/data` and `npm run test:db`
Expected: FAIL (`startScheduleUpdate` is not a function; the function doesn't exist).

- [ ] **Step 3: Implement**

The migration, both adapters, the privileges registry, and `npm run db:types`. Then `npm run db:reset`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:db && npm run test:integration`
Expected: PASS. pgTAP shows 14 files.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(data): start the next schedule update in one step"
```

---

### Task 15: New update dialog and guided start

**Spec:** §4.6 R19–R22, D14; §2.2 S6.

**Files:**
- Create: `src/features/files/NewUpdateDialog.tsx`, `src/features/files/NewUpdateDialog.test.tsx`, `src/features/files/new-update-schema.ts`, `src/features/files/new-update-schema.test.ts`
- Modify:
  - `src/features/dialogs/DialogsProvider.tsx`: kind `'newUpdate'` with options `projectId` and `scheduleId`.
  - `src/features/dialogs/DialogHost.tsx`: the `case`, returning `null` when either id is missing.
- Modify:
  - `src/hooks/useSchedules.ts`: `useStartScheduleUpdate`, invalidating with `refreshAfterScheduleWrite`.
  - `src/features/files/ScheduleMenu.tsx`: a "New update" item after "Duplicate…", for editors on schedules that aren't archived.
  - `src/features/schedule/ScheduleToolbar.tsx`: a "New update" button in the View-mode group for editors (lucide `CopyPlus`), when the schedule isn't archived.
- Modify: `src/pages/SchedulePage.tsx`. It reads `location.state?.startUpdate`, runs the R22 flow once, then clears the state with `navigate(location.pathname + location.search, { replace: true, state: null })`.
- Test: `e2e/update-cycle.spec.ts` (the first test), `e2e-supabase/supabase.spec.ts` (S6)

**Interfaces:**
- Consumes:
  - `repository.startScheduleUpdate` (Task 14);
  - `editor.enterEdit({ applyPendingStatusDate: false })` (Task 3);
  - `useScheduleEngine().progressAsPlanned` and the command `applyProgressUpdate` (Task 5);
  - `suggestUpdateNumber` and `isCodeTaken` (`src/features/files/codes.ts`);
  - the `name`, `code` and `updateNumber` rules of `makeScheduleDetailsSchema` (`details-schema.ts`).
- Produces:
  - `makeNewUpdateSchema(taken: readonly string[], sourceStatusDate: ISODate | null)`, a zod schema for `{ name: string; code: string; statusDate: string; updateNumber: string; makeCurrent: boolean; progressAsPlanned: boolean }`. `name` and `code` follow `makeScheduleDetailsSchema`. `updateNumber` is required. `statusDate` errors:
    - empty: `Enter the status date.`
    - not later than the source: `Choose a date after {DD.MM.YYYY}.`
  - `suggestNewUpdate(schedules: readonly Schedule[], source: Schedule): { name: string; code: string; updateNumber: number }`:
    - `updateNumber` is the project's highest update number + 1, or 1;
    - `name` is `Update {n}`;
    - `code` is `UP-{nn}` (n zero-padded to two digits), and the first free one counting up from n when it is taken.
  - The route state is `interface StartUpdateState { startUpdate: { progressAsPlanned: boolean; updateNumber: number } }`.
- Copy:
  - Title "New update". Description "Copies {schedule name} as the next status update."
  - Fields "Name", "Code", "Status date", "Update number", and the checkboxes "Make it the current schedule" and "Progress activities as planned up to the new status date".
  - Buttons "Cancel" and "Create update" / "Creating…".
  - Toast after the editor opens: `Update {n} created. Review the progress and save.`
- R22 flow in `SchedulePage`, run once when the document is `ready`:
  - **Progress unchecked:** `await editor.enterEdit()`. Task 3 applies the moved date.
  - **Progress checked:**
    1. `await editor.enterEdit({ applyPendingStatusDate: false })`.
    2. `const result = await progressAsPlanned(editor.document, 'all', pendingStatusDate)`, using the stored document as loaded, before any calculation.
    3. `editor.dispatch({ type: 'applyProgressUpdate', statusDate: pendingStatusDate, changes: result.changes })`.
  - Then the toast. If `enterEdit` fails, nothing else runs.

- [ ] **Step 1: Write the failing tests**

`src/features/files/new-update-schema.test.ts`:
```ts
describe('new update defaults and checks (R20)', () => {
  it('suggests the next number, name and a free code', () => {
    const schedules = [sched({ id: 's1', code: 'UP-01', updateNumber: 1 }), sched({ id: 's2', code: 'UP-02', updateNumber: 2 }), sched({ id: 's3', code: 'UP-03', updateNumber: null })];
    expect(suggestNewUpdate(schedules, schedules[1]!)).toEqual({ name: 'Update 3', code: 'UP-04', updateNumber: 3 });
    expect(suggestNewUpdate([sched({ id: 'b', code: 'BL-01', updateNumber: null })], sched({ id: 'b', code: 'BL-01', updateNumber: null }))).toEqual({ name: 'Update 1', code: 'UP-01', updateNumber: 1 });
  });
  it('needs a status date after the source’s', () => {
    const schema = makeNewUpdateSchema([], '2026-01-05');
    const values = { name: 'Update 1', code: 'UP-01', statusDate: '2026-01-05', updateNumber: '1', makeCurrent: true, progressAsPlanned: false };
    expect(schema.safeParse(values).error?.issues[0]?.message).toBe('Choose a date after 05.01.2026.');
    expect(schema.safeParse({ ...values, statusDate: '' }).error?.issues[0]?.message).toBe('Enter the status date.');
    expect(schema.safeParse({ ...values, statusDate: '2026-01-06' }).success).toBe(true);
  });
});
```
(`sched` builds a `Schedule` with defaults. Add it to the test file, or reuse a fixture builder from `src/test/fakes.ts` if one exists.)

`src/features/files/NewUpdateDialog.test.tsx` (`OpenDialog` + `createTestDataLayer`, seed project 003, source UP-02):
- The fields start at "Update 3", "UP-03" and "3", with "Make it the current schedule" checked and "Progress activities as planned up to the new status date" unchecked.
- Submitting with a status date 7 days after UP-02's calls `startScheduleUpdate` with `{ name: 'Update 3', code: 'UP-03', updateNumber: 3, makeCurrent: true }` and that date.
- It navigates to the schedule route with `state.startUpdate.progressAsPlanned === false`. Assert the route through a location probe, as other dialog tests do.

`e2e/update-cycle.spec.ts`, first test (pin the clock as `e2e/schedule.spec.ts` does):
```ts
test('starts the next update from the files page and opens it in Edit mode (R19–R22)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page.getByRole('button', { name: 'Actions for Update 2' }).click();
  await page.getByRole('menuitem', { name: 'New update' }).click();
  const dialog = page.getByRole('dialog', { name: 'New update' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Update 3');
  await dialog.getByLabel('Status date').fill('2026-11-25');
  await dialog.getByRole('button', { name: 'Create update' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Update 3' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(page.getByText('The status date moved to 25.11.2026. Update progress, or calculate.')).toBeVisible();
});
```
(Copy `openProject` from `e2e/schedule.spec.ts`, or move it to a shared `e2e/helpers.ts` and import it in both. Use the row menu's real accessible name; check `ScheduleMenu.tsx` for its trigger label.)

`e2e-supabase/supabase.spec.ts`, S6: as an editor, from a schedule with stored data, run "New update" with a later status date. The editor opens "Update {n}" in Edit mode with the banner. Click "Save", reload, and the status bar shows the new status date.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/files` then `npx playwright test e2e/update-cycle.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

The dialog submits through `useStartScheduleUpdate`, then navigates to `/w/{workspaceId}/p/{projectId}/schedule?scheduleId={id}` with the route state.

- [ ] **Step 4: Run**

Run: `npm run check && npm run test:e2e`, then the Supabase suite on its own: `npm run test:e2e:supabase`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(files): start the next update from a dialog and open it ready to progress"
```

---

### Task 16: PDF drawing surface, font and lazy chunk

**Spec:** §4.11 R32–R33, D5; §5.5.

**Files:**
- Create:
  - `vendor/fonts/Inter-Regular.ttf`, `vendor/fonts/Inter-SemiBold.ttf`
  - `vendor/fonts/OFL.txt`
  - `vendor/fonts/README.md`: the source URL, version, SHA-256 of each file, and the subsetting command used.
- Create: `src/features/report/pdf-fonts.ts`, `src/features/report/pdf-draw2d.ts`, `src/features/report/pdf-draw2d.test.ts`
- Modify:
  - `src/features/schedule/gantt/theme.ts`: export `LIGHT_GANTT_THEME: GanttTheme`, literal hex values equal to `src/index.css` `:root`.
  - `src/features/schedule/gantt/theme.test.ts`: the drift test.
- Modify:
  - `package.json`: `"jspdf": "<exact version>"` in `dependencies`.
  - `eslint.config.js`: `jspdf` restricted to the two report files.
  - `scripts/check-worker-chunks.mjs`: the engine chunk must not contain `jsPDF`, and no `index-*.js` entry chunk may contain `jsPDF`; plus its test.
  - `scripts/third-party-licenses.mjs`: include `vendor/fonts/OFL.txt` if the script collects vendored licences. Check how it treats `vendor/xlsx-*.tgz`, and follow that.

**Interfaces:**
- Produces:
  - `registerPdfFonts(doc: jsPDF): void`. It adds `Inter-Regular.ttf` as family `Inter`, style `normal`, and `Inter-SemiBold.ttf` as `Inter`, style `bold`, from `?inline` imports (base64 data URLs with the prefix stripped).
  - `class PdfDraw2D implements Draw2D`, `constructor(doc: jsPDF, frame: { x: number; y: number; width: number; height: number; scale: number })`.
    - `width` and `height` are in renderer pixels: `frame.width / scale` and `frame.height / scale`.
    - Every coordinate maps to `frame.x + px * scale`, `frame.y + py * scale` (points).
    - A font string `"<weight> <size>px <family…>"` maps to `setFont('Inter', weight >= 600 ? 'bold' : 'normal')` and `setFontSize(size * scale)`.
    - Colours are passed through as hex.
    - `setAlpha` uses `GState({ opacity })`.
    - `save` and `restore` map to `saveGraphicsState` and `restoreGraphicsState`.
    - `clipRect` uses `rect(..., null)`, `clip()` and `discardPath()`.
    - `dash` maps to `setLineDashPattern`.
    - `measureText` is `getTextWidth / scale`.
  - `LIGHT_GANTT_THEME: GanttTheme`.
- Font: Inter 4.1 static TTFs from the official release (`https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip`, `extras/ttf/`). Subset them with fontTools:
  ```bash
  pyftsubset Inter-Regular.ttf --unicodes="U+0020-007E,U+00A0-017F,U+2013-2014,U+2018-201D,U+2022,U+2026,U+20AC,U+2212" --layout-features="kern" --no-hinting --output-file=vendor/fonts/Inter-Regular.ttf
  ```
  Do the same for SemiBold. If fontTools can't be installed, vendor the full files and say so in the commit body.

- [ ] **Step 1: Write the failing tests**

`src/features/report/pdf-draw2d.test.ts`:
```ts
import { jsPDF } from 'jspdf';
import { describe, expect, it, vi } from 'vitest';
import { PdfDraw2D } from '@/features/report/pdf-draw2d';
import { registerPdfFonts } from '@/features/report/pdf-fonts';

function makeDoc() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  registerPdfFonts(doc);
  return doc;
}

describe('PdfDraw2D (R32)', () => {
  it('maps renderer pixels into its frame in points', () => {
    const doc = makeDoc();
    const rect = vi.spyOn(doc, 'rect');
    const draw = new PdfDraw2D(doc, { x: 20, y: 40, width: 200, height: 100, scale: 0.5 });
    expect([draw.width, draw.height]).toEqual([400, 200]);
    draw.fillRect(10, 8, 100, 16, '#4f46e5');
    expect(rect).toHaveBeenLastCalledWith(25, 44, 50, 8, 'F');
  });
  it('draws Turkish text with the embedded font', () => {
    const doc = makeDoc();
    const text = vi.spyOn(doc, 'text');
    const setFont = vi.spyOn(doc, 'setFont');
    const draw = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 1 });
    draw.text(10, 10, 'İş programı ğüşöçı', { color: '#18181b', font: '600 11px Inter Variable, sans-serif' });
    expect(setFont).toHaveBeenLastCalledWith('Inter', 'bold');
    expect(text.mock.calls.at(-1)?.[0]).toBe('İş programı ğüşöçı');
    expect(doc.getFontList().Inter).toEqual(expect.arrayContaining(['normal', 'bold']));
    expect(doc.output().startsWith('%PDF-')).toBe(true);
  });
});
```

Add to `src/features/schedule/gantt/theme.test.ts`:
```ts
it('keeps the PDF light palette equal to the light tokens', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
  const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
  const value = (token: string) => new RegExp(`${token}:\\s*([^;]+);`).exec(root)?.[1]?.trim();
  expect(LIGHT_GANTT_THEME.bar).toBe(value('--gantt-bar'));
  expect(LIGHT_GANTT_THEME.baseline).toBe(value('--gantt-baseline'));
  expect(LIGHT_GANTT_THEME.card).toBe(value('--card'));
  expect(LIGHT_GANTT_THEME.statusLine).toBe(value('--gantt-status-line'));
});
```
(Cover every field the same way. Use a loop over a field-to-token map that mirrors `TOKEN_NAMES`.)

Add to the `check-worker-chunks` script's existing test: an engine chunk containing `jsPDF` fails with `Engine chunk <name> contains parser library marker jspdf.`, and an `index-abc.js` chunk containing `jsPDF` fails with `Entry chunk index-abc.js contains jspdf.`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/report src/features/schedule/gantt/theme.test.ts`
Expected: FAIL (`jspdf` is not installed; the modules are missing).

- [ ] **Step 3: Implement**

- `npm install jspdf@<latest> --save-exact`.
- Vendor and subset the fonts.
- Implement the modules and the script checks.
- Nothing imports `src/features/report/**` yet, apart from the tests.

- [ ] **Step 4: Run**

Run: `npm run check && npm run build && npm run check:workers && npm audit --omit=dev`
Expected: PASS. `check:workers` prints its OK line. `npm audit` shows no advisory for `jspdf`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(report): vector PDF drawing with an embedded font"
```

---

### Task 17: Report model and rendering

**Spec:** §4.11 R28–R31, R33; §4.5 R17–R18.

**Files:**
- Create: `src/features/report/report-model.ts`, `src/features/report/report-model.test.ts`, `src/features/report/render-report.ts`, `src/features/report/render-report.test.ts`
- Modify: `src/features/schedule/gantt/timescale.ts`. `createTimescale(zoom, originMinute, pxPerDay = PX_PER_DAY[zoom])` takes an optional scale, so the report can fit a span to the page.

**Interfaces:**
- Consumes:
  - `buildVisibleRows`, `GRID_VIEWS`, `GRID_COLUMN_HEADERS` (Task 7);
  - `ScheduleComparison` (Task 6);
  - `summary.projectRollup` (Task 1);
  - `renderGantt`, `renderTimescaleHeader`, `GANTT_ROW_HEIGHT`, `LIGHT_GANTT_THEME`, `PdfDraw2D` (Task 16).
- Produces (`report-model.ts`, pure, no `jspdf` import):
  - `type PaperSize = 'a3' | 'a4'`
  - `PAGE_SIZES_PT: Record<PaperSize, { width: number; height: number }>`: landscape A3 `1190.55 × 841.89` and A4 `841.89 × 595.28`.
  - `REPORT_LAYOUT`: `{ margin: 28, headerHeight: 40, footerHeight: 24, tableHeaderHeight: 28, rowHeight: 14 }` (points).
  - `rowsPerPage(paper: PaperSize): number`, which is `floor((height − 2·margin − headerHeight − footerHeight − tableHeaderHeight) / rowHeight)`. A4 gives 31, A3 gives 49.
  - `interface ReportOptions { paper: PaperSize; summaryPage: boolean; tablePages: boolean; rows: 'all' | 'shown' }`
  - `interface ReportSummary { projectStart: WallClock | null; forecastFinish: WallClock | null; baselineFinish: WallClock | null; finishVariance: number | null; durationPercent: number | null; counts: { total: number; completed: number; inProgress: number; notStarted: number }; behindBaseline: number | null; negativeFloat: number; warnings: number; largestSlips: Array<{ code: string; name: string; baselineFinish: WallClock | null; finish: WallClock | null; variance: number }> }`
  - `type ReportPage = { kind: 'summary' } | { kind: 'table'; rowStart: number; rowEnd: number }`
  - `interface ReportModel { summary: ReportSummary; rows: readonly VisibleRow[]; columns: readonly GridColumnId[]; pages: readonly ReportPage[] }`
  - `buildReportModel(input: { document: ScheduleDocument; summary: ComputedScheduleSummary | null; rollups: Record<string, ComputedWbsRollup>; comparison: ScheduleComparison | null; shownRows: readonly VisibleRow[]; view: GridViewId }, options: ReportOptions): ReportModel`
    - `rows: 'all'` builds rows with no filter and no collapsed WBS, plus the comparison. `'shown'` uses `shownRows`.
    - `columns` is the view's columns without `index`.
    - `largestSlips` holds the 10 most negative finish variances, ties broken by code, and `[]` without a comparison.
    - `behindBaseline` is `null` without a comparison.
    - `counts` cover activities, not WBS summaries.
  - `render-report.ts`: `renderReport(doc: jsPDF, model: ReportModel, context: ReportContext, onProgress?: (page: number, total: number) => void): Promise<void>`, with `interface ReportContext { paper: PaperSize; projectCode: string; projectName: string; scheduleName: string; scheduleCode: string; statusDate: WallClock | null; comparedWith: { name: string; code: string } | null; printedAt: WallClock; unsaved: boolean; brandName: string }`.
    - It adds one jsPDF page per `ReportPage`; the first page is the document's own.
    - It awaits `new Promise((r) => setTimeout(r, 0))` between pages (R33).
    - It calls `onProgress(i, n)` after each page.
- Copy:
  - Header lines: `{projectCode} {projectName}`, `{scheduleName} ({scheduleCode})`, `Status date {DD.MM.YYYY}`, and `Compared with {name} ({code})` when comparing.
  - Footer: `Printed {DD.MM.YYYY} {HH:mm}`, `Page {i} of {n}`, `{brandName}`, plus `Includes unsaved changes` when `unsaved`.
  - Summary labels: "Project start", "Forecast finish", "Baseline finish", "Finish variance", "Duration % complete", "Activities", "Behind baseline", "Negative float", "Calculation warnings"; table title "Largest finish slips".
  - Without a comparison, every baseline value reads `No schedule compared`.
  - Legend (last page): "Current", "Progress", "Critical", "Baseline", "WBS summary", "Milestone", "Status date".

- [ ] **Step 1: Write the failing tests**

`src/features/report/report-model.test.ts`:
```ts
describe('report model (R28–R31)', () => {
  it('fits 31 rows on A4 and 49 on A3', () => {
    expect(rowsPerPage('a4')).toBe(31);
    expect(rowsPerPage('a3')).toBe(49);
  });
  it('paginates a summary page and table pages', () => {
    const model = buildReportModel(inputWithActivities(100), { paper: 'a4', summaryPage: true, tablePages: true, rows: 'all' });
    expect(model.pages[0]).toEqual({ kind: 'summary' });
    expect(model.pages.slice(1)).toEqual([
      { kind: 'table', rowStart: 0, rowEnd: 31 },
      { kind: 'table', rowStart: 31, rowEnd: 62 },
      { kind: 'table', rowStart: 62, rowEnd: 93 },
      { kind: 'table', rowStart: 93, rowEnd: 100 },
    ]);
    expect(buildReportModel(inputWithActivities(5000), { paper: 'a3', summaryPage: false, tablePages: true, rows: 'all' }).pages).toHaveLength(103);
  });
  it('drops the index column and keeps the view’s order', () => {
    expect(buildReportModel({ ...inputWithActivities(1), view: 'progress' }, OPTIONS).columns[0]).toBe('code');
  });
  it('summarises counts, slips and the project %', () => {
    const model = buildReportModel(SLIPPING_INPUT, OPTIONS);
    expect(model.summary.counts).toEqual({ total: 3, completed: 1, inProgress: 1, notStarted: 1 });
    expect(model.summary.largestSlips.map((s) => [s.code, s.variance])).toEqual([['C', -960], ['B', -480]]);
    expect(model.summary.behindBaseline).toBe(2);
    expect(model.summary.durationPercent).toBe(SLIPPING_INPUT.summary!.projectRollup!.percentComplete);
  });
  it('reports no baseline figures without a comparison', () => {
    const model = buildReportModel({ ...SLIPPING_INPUT, comparison: null }, OPTIONS);
    expect(model.summary).toMatchObject({ baselineFinish: null, finishVariance: null, behindBaseline: null, largestSlips: [] });
  });
});
```
(`inputWithActivities(n)` builds a calculated document of `n` activities with `generateLargeDocument(n, 0)` from `@/engine/testing` and `solve`. `SLIPPING_INPUT` has three activities: A completed, B in progress, C not started, with a hand-made comparison giving B −480 and C −960. `OPTIONS` is `{ paper: 'a4', summaryPage: true, tablePages: true, rows: 'all' }`.)

`src/features/report/render-report.test.ts`: render a 40-row A4 model with a real `jsPDF` and `registerPdfFonts`.
- `doc.getNumberOfPages()` is 3 (summary + 2 table pages).
- `onProgress` was last called with `(3, 3)`.
- A spy on `doc.text` saw `Page 2 of 3`, `Status date 05.01.2026` and `Includes unsaved changes` when `unsaved: true`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/report`
Expected: FAIL.

- [ ] **Step 3: Implement**

- **Column widths.** In the table, the columns take up to 45 % of the content width: code 60 pt, name flexible (truncated with "…"), every other column 52 pt. The Gantt takes the rest.
- **Gantt per page.**
  - Use `renderTimescaleHeader` and `renderGantt` through a `PdfDraw2D` whose `scale` is `REPORT_LAYOUT.rowHeight / GANTT_ROW_HEIGHT`.
  - Set `scrollTop = rowStart * GANTT_ROW_HEIGHT`, and clip to the page's row band, so the renderer's extra `lastRow` is cut off.
  - The timescale fits the span from the earliest start to the latest finish (baseline included) to the Gantt width: `pxPerDay = ganttWidthPx / spanDays`.
  - Pick the zoom whose `PX_PER_DAY` is closest to that value, for the tier labels.
  - Pass `LIGHT_GANTT_THEME`, `todayMinute: null`, and `show: { critical: true, links: false, drivingPath: null, baseline: comparison !== null }`.

- [ ] **Step 4: Run**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(report): progress report model and PDF rendering"
```

---

### Task 18: Export PDF dialog and the full-cycle e2e test

**Spec:** §4.11 R27–R29, R33, D18; §2.2 S5, S7.

**Files:**
- Create: `src/features/report/export-pdf.ts`, `src/features/report/ExportPdfDialog.tsx`, `src/features/report/ExportPdfDialog.test.tsx`
- Modify: `src/features/schedule/ScheduleToolbar.tsx` (an "Export PDF" button in both modes, for every role, lucide `FileDown`, after "Details"), `src/pages/SchedulePage.tsx`
- Modify: `e2e/update-cycle.spec.ts` (the S5 test)

**Interfaces:**
- Consumes:
  - `buildReportModel`, `renderReport`, `registerPdfFonts` (Tasks 16–17);
  - `editor.calculate()`, `editor.stale`, `editor.dirty`;
  - `useNow()` for `printedAt`.
- Produces:
  - `exportSchedulePdf(input: { model: ReportModel; context: ReportContext }, onProgress?: (page: number, total: number) => void): Promise<Blob>`. It is the only module that loads `jspdf`, `pdf-fonts` and `render-report`, with `await import(...)`.
  - `reportFileName(projectCode: string, scheduleCode: string, statusDate: WallClock | null): string`, which is `{projectCode}_{scheduleCode}_{YYYY-MM-DD | 'nodate'}.pdf`.
  - `ExportPdfDialog` props `{ open: boolean; onOpenChange(open: boolean): void; editor: ScheduleEditorController; schedule: Schedule; project: Pick<Project, 'code' | 'name'>; comparison: ScheduleComparison | null; comparedWith: Pick<Schedule, 'name' | 'code'> | null; shownRows: readonly VisibleRow[]; view: GridViewId }`.
- Pins:
  - **Stale dates.** The dates are stale when `editor.stale`, or when `editor.summary?.statusDate !== undefined && editor.summary.statusDate !== editor.document.settings.statusDate`.
    - The dialog then shows `The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made.` and its button reads "Calculate and export".
    - That button awaits `editor.calculate()`. A result with `ok: false` shows `toast.error(result.error.message)` and stops.
  - **Content.** At least one of the two content boxes must be checked: `Choose at least one part.`
  - **Large schedules.** Over 5,000 rows, the muted line `Large schedules can take a minute.` shows.
  - **While exporting.** The button reads "Preparing PDF…", and a muted line reads `Page {i} of {n}`.
  - **Failure.** It shows `toast.error("The PDF couldn't be created. Try again, or export fewer rows.")`.
  - **Download.** It goes through an anchor with `download = reportFileName(...)` and `URL.createObjectURL`, which is revoked afterwards.
  - **Unsaved.** `context.unsaved` is `editor.dirty`.

- [ ] **Step 1: Write the failing tests**

`src/features/report/ExportPdfDialog.test.tsx`. Mock `@/features/report/export-pdf` so that `exportSchedulePdf` resolves a `Blob`, and stub `URL.createObjectURL`.
```ts
it('calculates before exporting when the dates are stale', async () => {
  const editor = fakeEditor({ stale: true, calculate: vi.fn().mockResolvedValue({ ok: true, summary: SUMMARY }) });
  render(<ExportPdfDialog {...props(editor)} />);
  expect(screen.getByText("The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Calculate and export' }));
  expect(editor.calculate).toHaveBeenCalledOnce();
  expect(exportSchedulePdf).toHaveBeenCalledOnce();
});
it('stops when the calculation fails', async () => {
  const editor = fakeEditor({ stale: true, calculate: vi.fn().mockResolvedValue({ ok: false, error: { code: 'SCHEDULE_CYCLE', cycleIds: [], cycleCodes: [], message: 'The schedule has a loop.' } }) });
  render(<><Toaster /><ExportPdfDialog {...props(editor)} /></>);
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
```
(`fakeEditor` builds a `ScheduleEditorController` from a small calculated document, overriding the given fields. `props(editor)` supplies the rest.)

Add the S5 test to `e2e/update-cycle.spec.ts`:
```ts
test('runs one full update cycle and exports the report (S5)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page.getByRole('link', { name: 'Open current schedule' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Calculate' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Done editing' }).click();
  await page.getByRole('button', { name: 'New update' }).click();
  const dialog = page.getByRole('dialog', { name: 'New update' });
  await dialog.getByLabel('Status date', { exact: true }).fill('2026-11-25');
  await dialog.getByRole('checkbox', { name: 'Progress activities as planned up to the new status date' }).check();
  await dialog.getByRole('button', { name: 'Create update' }).click();
  await expect(page.getByText('Update 3 created. Review the progress and save.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Grid view' }).click();
  await page.getByRole('option', { name: 'Progress' }).click();
  const grid = page.getByRole('treegrid', { name: 'Schedule activities' });
  await grid.getByRole('row', { name: /A1020/ }).getByRole('gridcell').nth(4).dblclick();
  await page.getByLabel('Edit actual start for A1020').fill('2026-11-20');
  await page.getByLabel('Edit actual start for A1020').press('Enter');
  await page.getByRole('combobox', { name: 'Compare with' }).click();
  await page.getByRole('option', { name: /Baseline \(BL-01\)/ }).click();
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Behind baseline' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Schedule status' })).toContainText(' of ');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Export PDF' }).getByRole('button', { name: /^(Export|Calculate and export)$/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('003_UP-03_2026-11-25.pdf');
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect((bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBeGreaterThanOrEqual(2);
});
```
(If a step's accessible name differs from the plan, the plan's copy wins: fix the UI, not the test. The seed's A1020 is not started; after "as planned" with this status date it may already have an actual start. In that case, pick the first not-started activity row instead, and record it in the commit body.)

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/features/report` then `npx playwright test e2e/update-cycle.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

The dialog keeps its own form state (paper, content, rows) with react-hook-form + zod, `noValidate`.

- [ ] **Step 4: Run**

Run: `npm run check && npm run build && npm run check:workers && npm run test:e2e`
Expected: PASS. `check:workers` confirms that `jspdf` is outside the entry chunk and both workers.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(report): export the progress report as a PDF"
```

---

### Task 19: Privacy notice, runbook, user guide and verification notes

**Spec:** §4.12 R34–R36, D12; §2.2 S8, S9; §6 (V1–V4).

**Files:**
- Create:
  - `src/pages/PrivacyPage.tsx`, `src/pages/PrivacyPage.test.tsx`
  - `src/content/privacy-notice.ts`
  - `docs/guides/update-cycle.md`
  - `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md`
- Modify:
  - `src/app/router.tsx`: `{ path: '/privacy', element: <PrivacyPage /> }` with the public routes.
  - `src/pages/SignInPage.tsx`: a "Privacy notice" link after the card's last paragraph.
  - `src/components/layout/UserMenu.tsx`: a "Privacy notice" item after "Documentation", as a `<Link to="/privacy">`.
- Modify: `docs/runbooks/production.md` (R35), `docs/HANDOFF.md` (status and follow-ups), `CLAUDE.md` (status line and the new spec and plan in "Sources of truth")
- Test: `e2e/auth.spec.ts` (S8)

**Interfaces:**
- Produces:
  - `PRIVACY_NOTICE_APPROVED = false`, exported from `src/content/privacy-notice.ts`.
  - `PRIVACY_NOTICE: ReadonlyArray<{ lang: 'en' | 'tr'; title: string; sections: ReadonlyArray<{ heading: string; paragraphs: readonly string[] }> }>`.
- Page:
  - It is a `<main>` with h1 "Privacy notice".
  - While not approved, it shows the banner (`role="status"`) `Draft. This notice hasn't been approved yet.`.
  - It renders the English notice, then the Turkish one under the h2 "Aydınlatma metni".
  - It links back to "/sign-in" with "Back to sign in".
- Notice content: the draft for the owner to verify, marked [VERIFY] in the verification notes, not in the UI. Both languages say:
  - **Who.** The controller is a placeholder, `{controller name and contact}`; the owner fills it in.
  - **What.** Name, email, workspace membership, and the schedule data users upload or enter (activity names, dates, notes), plus original files.
  - **Where.** Supabase in the EU (Frankfurt), and Cloudflare Pages for the app.
  - **Why.** To provide the service the user signed up for; under KVKK article 5(2)(c), the performance of a contract. The owner verifies this basis.
  - **How long.** Until the user or the workspace owner deletes the data.
  - **Transfers.** The cross-border transfer to the EU under KVKK article 9. The owner verifies this.
  - **Rights.** The rights under KVKK article 11 and GDPR articles 15–21.
  - **Contact.** A placeholder, `{contact email}`.
- Runbook (R35):
  - Step 4 lists `20261203120000_r1_schedule_updates.sql` (`start_schedule_update`).
  - A new step 10, "Before inviting people outside the lab", with these checks:
    - The privacy notice is approved by İTÜ's data-protection contact, the placeholders are filled, and `PRIVACY_NOTICE_APPROVED` is `true`.
    - The Google OAuth consent screen is published.
    - The SMTP sender domain is verified (SPF and DKIM).
    - Backups are checked.
- Guide (`docs/guides/update-cycle.md`): the five steps of spec §1.1, in English, with the app's exact labels. It is under 150 lines.
- Verification notes: rows S1–S9 with the commands and results from the final run, V1–V4 left for the owner, the [VERIFY] list for the notice, and the decisions D5–D18 for the owner to check.

- [ ] **Step 1: Write the failing tests**

`src/pages/PrivacyPage.test.tsx`:
```ts
it('shows the draft notice without signing in (R34)', async () => {
  renderApp({ route: '/privacy', signedIn: false });
  expect(await screen.findByRole('heading', { level: 1, name: 'Privacy notice' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent("Draft. This notice hasn't been approved yet.");
  expect(screen.getByRole('heading', { level: 2, name: 'Aydınlatma metni' })).toBeInTheDocument();
});
it('is linked from the sign-in page', async () => {
  renderApp({ route: '/sign-in', signedIn: false });
  expect(await screen.findByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
});
```
(Use `renderApp`'s real option names from `src/test/render.tsx` for the route and the signed-out state.)

Add to the `UserMenu` test: the open menu has a "Privacy notice" item after "Documentation".

Add to `e2e/auth.spec.ts`: a signed-out visit to `/privacy` shows the h1 "Privacy notice" (S8).

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/pages/PrivacyPage.test.tsx src/components/layout`
Expected: FAIL.

- [ ] **Step 3: Implement**

The page, the routes, the links, the content, the runbook, the guide, the verification notes, HANDOFF and CLAUDE.md.

- [ ] **Step 4: Run the full suites**

Run: `npm run check && npm run build && npm run check:workers && npm run check:secrets && npm run test:e2e && npm run test:db && npm run test:integration`, then `npm run test:e2e:supabase` on its own.
Expected: all pass. Copy each suite's counts into the verification notes.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: privacy notice, production checks and the update-cycle guide"
```
