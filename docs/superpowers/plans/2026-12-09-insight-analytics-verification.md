# Release 2 — Verification notes

Plan: `docs/superpowers/plans/2026-12-09-insight-analytics.md` · Spec: `docs/superpowers/specs/2026-12-09-insight-analytics-design.md`

The controller created this file with the plan on 2026-12-10. Task 15 completes it. It holds:

- the open questions for the owner, which the tasks raised;
- the results of the final run (S1–S6);
- the manual checks left for the owner (V1–V4);
- the decisions D3–D19 for the owner to check, with D20–D24 from the task reviews;
- the plan's own calls, listed under "Calls this plan makes" in the plan and again below.

The controller notes at the end are kept as the tasks run.

## Open questions for the owner

Questions the tasks raised and left for the owner; the controller notes below give the details and options. Each answer goes into the spec's decisions log as a new D-row.

**Answered 2026-12-16.** The owner took every recommendation ("önerilerin hepsi olsun"). The answers are spec D25–D32, one per question in order; questions 7 and 8 keep what was built, and the others are built in the commits listed under "Owner answers" at the end of the controller notes.

1. **Task 5:** in Calculated mode, a WBS summary's stale imported dates can set the forecast finish (and make the split's note call the app's calculation approximate). Skip WBS summaries, or use their rollups, or accept?
2. **Task 9:** when a schedule's row has a status date but its document has none, the R2 notice reads "{name}'s dates were calculated with the status date —. …". Keep it, or add dedicated copy (a spec change)?
3. **Task 11:** the waterfall outlines only the bar that ends at To; for a wider period, should every bar from From to To be outlined (R31 b)?
4. **Task 11:** "Show in schedule" for an activity that the target schedule's stored filter hides selects it without showing it. Suspend the filters for a linked open, or show a notice?
5. **Task 12:** the "Show in schedule" link's accessible name is "Show {code} in schedule" while its visible text is "Show in schedule" (WCAG 2.5.3). Name it "Show in schedule: {code}", or show the code in the link?
6. **Task 12:** Float erosion rows have no "Show in schedule" link. Add it, as on the Joined, Left and Still critical lists?
7. **Task 13:** "Progress by update" is the progress chart's Table view on screen (the PDF prints it under the chart). Confirm this reading of R22, or also show the table under the chart on screen?
8. **Task 14:** a PDF page with long lists continues on further sheets, so the PDF can have more sheets than pages chosen (the seed prints exactly 4). Keep this, or shrink each page to fit one sheet?

## Success criteria (S1–S6): final run

Task 15's final run, 2026-12-15, on the second computer (Windows 11, Node 24), one command after the other. `npm run check` ran as its five parts so that Vitest could take `--maxWorkers=3` (this machine runs out of memory with the default); the parts are the same commands. The local Supabase stack was reset first (`npm run db:reset`), because its seed was older than Task 1.

| # | Criterion | Command | Result |
|---|---|---|---|
| S1 | Typecheck, lint, unit tests, contrast, engine suite in 4 time zones | `npm run check` | Pass. `tsc -b` clean; lint 0 errors, 13 warnings (the known react-refresh ones); `npx vitest run --maxWorkers=3` 240 files, 1,687 tests passed, with no load failures; `Contrast OK: 69 checks passed`; `Engine TZ check OK: 4 time zones passed` |
| S2 | Engine analysis unit and property tests in the 4 engine time zones | `npm run test:engine:tz` | Pass. In each of `UTC`, `America/Los_Angeles`, `Europe/Istanbul` and `Pacific/Auckland`: 19 files, 186 tests, then the budget file alone, 3 tests |
| S3 | Chart modules draw headless through a recording `Draw2D`; the pure-module lint rule covers them | `npm run check` | Pass, inside S1 (the `src/features/analytics/charts/*.test.ts` files and the lint rule) |
| S4 | Mock e2e on "003 Harbor Logistics Hub": Overview, Delays, Critical path, Progress and a 4-page PDF | `npm run test:e2e` (`e2e/analytics.spec.ts`) | Pass. `npm run test:e2e -- --workers=2`: 43 passed, "analyses Harbor Logistics Hub and exports the analysis PDF (S4)" included |
| S5 | Supabase e2e: a saved new update joins the series | `npm run test:e2e:supabase` | Pass. `11 passed (57.0s)`, S5 included ("a saved new update joins the dashboard series (S5)", 3.2 s), after the controller recreated the local stack (see below). The implementer's run on the old stack gave 10 passed, 1 failed (the invitation test) |
| S6 | `jspdf` stays out of the entry chunk and both workers | `npm run build && npm run check:workers` | Pass. `Worker chunks OK`; then `npm run check:secrets`: `No secrets found in dist/` |

**The invitation test (S5 run).** The local stack's containers were created on 2026-11-23, before the brand rename (`6a5085d`), and a restart keeps their settings: the auth container still sends "You're invited to AppName", while `supabase/config.toml` and the test say "You're invited to Scatchduler". The email arrives (checked in the mail catcher), with the old subject, so the test waits in vain. The controller recreated the stack (`npm run db:stop`, then `npm run db:start`, `npm run db:reset` and `npm run db:env`), which loads the current settings, and the suite then passed in full (11 tests). Recreating hit one more snag: since the CLI was linked to the cloud project, `supabase/.temp/rest-version` pins PostgREST `v17.1`, a tag no registry publishes, so `supabase start` could not pull it. Moving that file aside for the local run let the CLI use its default (`v16.4`, already pulled); the file was put back afterwards. Also, the stack's `supabase_edge_runtime_scatchduler` container had stayed exited, so the invitation wasn't sent at all on the first run; `docker start supabase_edge_runtime_scatchduler` brought it back.

## Manual checks for the owner (V1–V4)

Run them on the owner's machine, on the local Supabase stack or the live site once the Dashboard is deployed; the guide `docs/guides/insight-analytics.md` names every label. Fill in the date and the result.

- **V1:** import at least three P6 updates of one real project (XER), mark the primary baseline, give each update its update number in **Schedule details**, and compare each point of **Finish date trend** (or its **Table** view) with that update's finish in P6.
- **V2:** on the **Delays** tab, choose one real period with **From** and **To** and judge "Progress {p} · Plan changes {r}" against what happened on site; note any "This app calculates … so the split is approximate." line.
- **V3:** open the Dashboard of a project with 12 numbered updates of about 2,000 activities each, in a fresh tab, and time it from the click to the Overview's tiles ("Reading schedules {i} of {n}…" shows meanwhile).
- **V4:** **Export PDF** with **A4 landscape** and all four pages; open the file in Acrobat and a browser and judge whether it can go to a client as it is.

| # | Check | Date | Result |
|---|---|---|---|
| V1 | On a real project with at least 3 imported P6 updates, the finish trend matches each update's finish in P6 | | |
| V2 | On one real period, the split into progress and plan changes looks plausible | | |
| V3 | The Dashboard is ready in under 10 s for 12 updates of about 2,000 activities on the owner's machine | | |
| V4 | The A4 analysis PDF is readable and fit to send to a client | | |

## Decisions for the owner to check (D3–D19)

The spec's own calls (§9), made after the owner handed us the how (D2), and D20–D24, which the task reviews added. Each row says where the decision shows in the app. In the Owner column, write "OK" or what to change.

| # | Decision | Where it shows | Owner |
|---|---|---|---|
| D3 | Delay analysis for managers, period by period; claim-grade methods stay a later module | The Delays tab (Task 11) | |
| D4 | Computed in the browser from saved documents; no database change | The analysis hooks (Task 7) | |
| D5 | Curves weighted by original duration | The Progress tab (Tasks 6, 13) | |
| D6 | Our own charts on `Draw2D` | The chart core (Task 8) | |
| D7 | The analyses live on the project Dashboard | `DashboardPage` (Task 9) | |
| D8 | The series is the primary baseline plus the numbered updates | `selectAnalysisSeries` (Task 1) | |
| D9 | Every figure reads shown values, as Compare does | `versionDigest` (Task 3) | |
| D10 | Project-level days use one analysis calendar, the latest member's default | `analyzePeriod`, `finishMovements` (Task 4) | |
| D11 | The split is a half-step estimated with our engine; plan changes are the remainder | `splitPeriod` (Task 5) | |
| D12 | BEI is the only DCMA metric for now | `progressCurves` (Task 6) | |
| D13 | The sentences are fixed templates | `buildInsights` (Task 10) | |
| D14 | The analysis PDF is separate from the progress report | Export PDF on the Dashboard (Task 14) | |
| D15 | Out-of-date calculated dates are never analysed; such a member is calculated in memory, with a notice | `prepareAnalysisMember` (Task 7) | |
| D16 | Saving while the dates need calculating stores a marker | The schedule editor (Task 2) | |
| D17 | The split inserts progress only | `buildHalfStep` (Task 5) | |
| D18 | BEI counts early finishes and can exceed 1.00 | `progressCurves` (Task 6) | |
| D19 | A change-count toggle lists every activity with that tag | The Delays tab (Task 11) | |
| D20 | The update number decides membership: a numbered non-primary baseline stays in the series (from the Task 1 review) | `selectAnalysisSeries` (Task 1) | |
| D21 | The R2 notices say "open it in Edit mode, calculate and save" (from the Task 2 review) | The Dashboard notices (Tasks 7, 9) | |
| D22 | R10 stays as written; S2 (a) holds for members without overdue work (from Task 4) | The S2 (a) property test (Task 4) | |
| D23 | The split's calculated finish counts level of effort and leaves WBS summaries out; H keeps From's status date when To has none (from the Task 5 reviews) | `splitPeriod` (Task 5) | |
| D24 | The curve range also covers late starts and one-date spans; the forecast starts on the actual point and never dips below it; no deviation without To's rollup %; T for A = 0 is the plan's start (from the Task 6 reviews) | `progressCurves` (Task 6) | |

## The plan's own calls (for the owner to check)

The plan's "Calls this plan makes" section, in short. Each makes a rule of the spec precise where it was open.

| # | Call | Owner |
|---|---|---|
| 1 | When the primary baseline can't be used (R2), the first usable member is the reference | |
| 2 | Schedule position at the edges: at or ahead of the plan, T is the first time at or after the status date when the plan reaches the actual %, so a plan flat at that value reads 0, not behind; behind it, the first time the plan reaches it; with 0 % actual, the plan's start | |
| 3 | The curves' date range runs from the earliest start or status date to the latest late finish, forecast finish or status date, and covers every planned span (widened by D24) | |
| 4 | Singular forms: "1 duration change", "1 logic change", "1 is finished", "1 day" | |
| 5 | `--chart-grid` is decorative and left out of `check:contrast`; the other seven chart tokens are checked at 3:1 against the card | |
| 6 | The digest also keeps each activity's id, its elapsed flag and its calendar's hours per day, and the resolved default calendar | |
| 7 | A fifth engine request, `finishMovements`, gives the working time between forecast finishes (waterfall and "{n} vs baseline") | |
| 8 | New copy: "Showing 200 of {n}.", "Choose at least one page.", "The PDF couldn't be created. Try again, or export fewer pages.", "No planned curve: the baseline has no activities with a duration.", "{name} has no status date, so there is no deviation to show.", "Estimating the split…", "No activities match.", "Milestones ({n})", and table captions equal to their titles | |
| 9 | Critical-path lists are ordered by "Finish now", then code; rows without a finish come last | |
| 10 | "Show in schedule" goes to `/w/{workspaceId}/p/{projectId}/schedule?scheduleId={id}&activity={activityId}` | |
| 11 | The split can also fail with "The analysis calendar has no working time." or "A schedule in this period has no finish date." | |
| 12 | A left-out reason drops the engine message's own final full stop, so a sentence never ends in ".." | |

## Controller notes (decisions and follow-ups by task)

- Plan (2026-12-10): the plan makes 12 calls of its own; they are listed under "Calls this plan makes" and apply to every task.
- Task 1 (e5d5066):
  - **Tests moved off UP-01.** UP-01 now stores the `'update1'` document. `LibraryPage.test.tsx` and `ScheduleDetailsDialog.test.tsx` now use Riverside's empty MS-01 instead of UP-01.
  - **D20.** Both reviewers flagged R1's contradiction for a numbered non-primary baseline. The update number decides; this is recorded as spec D20 and pinned by a test.
  - **Extra tests.** The controller added tests for:
    - the cap at exactly 60;
    - R4's nearest-earlier comparison and equal dates;
    - `activityLateDates` in Calculated mode;
    - Update 1's A1010 values;
    - the Library's link before Hide empty.
  - **Mutation check.** Seven deliberate mutations of the new rules were each caught.
  - **Follow-up for hand checks (goes into HANDOFF in Task 15).** A browser that stored the mock database before this commit keeps UP-01 without data, because the mock database version wasn't raised (Release 1 didn't raise it for BL-01 either). Run `window.__resetMockDb()` in the browser console before checking the Dashboard by hand. A local Supabase stack seeded earlier needs `npm run db:reset`.
- Task 2 (28df88f):
  - **Recovery.** A usage limit stopped the first run before it committed. The rerun kept the uncommitted work and finished it.
  - **Test-strength stage.** Its first run found five surviving mutations; the tests it added catch them. Its second round found two more in the editor's internal state after Discard, and after a save that Discard overtook. The controller added two tests for those, and all twelve mutations are now caught.
  - **D21.** The review noted that Calculate in View mode doesn't make the schedule unsaved, so the R2 notices now say "open it in Edit mode, calculate and save". This is recorded as spec D21; the plan's copy is updated.
  - **Untested branch.** A Discard that overtakes a stale save restores the state from the stored marker. A test now covers it.
- Task 3 (319c394):
  - **Implementer's calls**, recorded in the commit body:
    - WBS summaries are dropped before the first occurrence of each code is taken, so a summary never hides a task with the same code (Compare doesn't do this; noted by the spec reviewer);
    - elapsed activities, and schedules without calendars, get calendarId and calendarName null with hoursPerDay 24;
    - `importedDocumentArbitrary` ids are `act:{index}`.
  - **Test-strength stage.** It found six surviving mutations, and its test writer hit the usage limit. The controller added four tests, covering:
    - the imported float of a calculated document shown as imported;
    - no constraint key without constraints;
    - sorted predecessor keys;
    - the default calendar by id;
    - the 24-hour calendar fields;
    - % complete as the rollup reads it.

    All eight mutations, the six survivors and two from the quality review, are now caught.
  - **A test timing out under load.** One SchedulePage test (R22) timed out on its 1 s findByText under full load; it passes alone and at `--maxWorkers=3`. This is a follow-up.
- Task 4 (cdbe546):
  - **D22.** The implementer stopped on a contradiction between R10 and S2 (a): a member with overdue work tags its own activities "Started late" when compared with itself. R10 stays; the S2 (a) property now runs on members without overdue work (`noOverdueWork`). This is recorded as spec D22.
  - **Test-strength stage.** It found eight surviving mutations. Its test writer hit the usage limit after writing its tests; the controller checked that those tests catch all eight and pass in the four time zones.
- Task 5:
  - **D23.** The first quality review found that the engine finish of A\* and H\* could include imported WBS-summary dates, and that H lost its status date when To had none. The controller's fix used the solve's `projectFinish`. The second review found that this leaves level of effort out, while the forecast finish counts it, so a level of effort ending last made a spurious plan change. The finish is now the latest calculated early finish (level of effort in, WBS summaries out). Recorded as spec D23 and pinned by tests that fail on `projectFinish`.
  - **Test-strength stage.** It found three surviving mutations: first-occurrence matching in To, cleared actual dates, and the worker reply path. Its test writer hit the usage limit; the controller added the tests, and all ten mutations are now caught.
  - **Follow-up for the owner (pre-existing, not changed here).** In Calculated mode a WBS-summary activity has no calculated result, so the shown dates fall back to its imported dates (Release 1 §5.1 rule). When those stale dates are later than the calculated finish, the forecast finish (R8, and Compare's project figures) shows them, and the split's note would call the app's own calculation approximate. Either the forecast finish should skip WBS-summary activities in Calculated mode (or use their rollups), or this is accepted. A decision for after Release 2.
- Task 6:
  - **D24.** The implementer widened the sampling range so both planned curves reach 100 when the baseline has negative float. The quality review found that the S2 (e) property compared the rollup with itself and that the forecast could dip just after S; the fix starts the forecast at the rollup % plus its movement at S, floors later samples at that value, and adds the start and end of one-date spans to the range. It also moved `firstByCode` and `compareCodes` to `src/engine/compare.ts`, shared by curves, split and period. Recorded as spec D24.
  - **Test-strength stage.** Ten mutations in the first round and three survivors after the test writer's round: WBS summaries in the planned weights, the 4,000-day boundary, and a zero-span step exactly at its finish. The controller added three tests; all three mutations are now caught.
- Task 7:
  - **Review fixes.** Closing the Dashboard while members loaded started engine workers that were never disposed; the queries now check their abort signal after each load and before each engine call. Member notices now use the schedule's current name, and every `useMilestoneChoice` of a project shares one value.
  - **For Tasks 9, 11 and 13.** `useAnalysisDocument` can fail with an unpinned message ("{name} can no longer be analysed."). Hook-level errors must show only pinned copy, never `error.message`. A member can carry `status_date_moved` with `from: null` (the row has a status date and the document none) together with `no_status_date`; Task 9's R2 copy must not print an empty date for it.
  - **Period fallback.** An unknown id falls back per side (`?from=BL-01&to=nope` gives BL-01 to the last member), and a From at the last member falls back to the default pair. The plan's wording allows either reading; this one is pinned by tests.
  - **Test-strength stage.** Ten mutations in the first round and four survivors after the test writer's round: the last-member From, a summary without a status date, the row's status date in `memberStamp`, and the normalised stored document. The controller added four tests; all four are now caught.
- Task 8:
  - **New chart copy for the owner to check** (not in the spec; spec §8 leaves chart details to the builder): the waterfall legend "Later" and "Earlier"; waterfall tooltips "{step}" and "{total} since {reference code}"; stacked-bar tooltips "{series}: {count}"; a line point without tooltip lines shows its x label and value. Rules ("Baseline finish", "Status date") are named in the legend, not on the plot.
  - **Review fixes.** Split-bar parts after the first are outlined, so Progress and Plan changes never differ by colour alone (R30). An x label at the plot's right edge stays inside the chart box (it spilled past the PDF frame). A tooltip is dropped when the chart's data changes, instead of pointing at old coordinates while members load.
  - **Known noise.** In jsdom every ChartCanvas paint prints "Not implemented: HTMLCanvasElement's getContext() method"; it is expected (the pin uses the recording Draw2D without a 2D context) and fails nothing.
  - **Test-strength stage.** Ten mutations in the first round and four survivors after the test writer's round: the outlined alpha, the highlighted bar, the nearest point under the pointer, and ArrowLeft. The controller added the tests; all four are now caught.
- Task 9:
  - **Copy for the owner to check.** When a schedule's row has a status date but its document has none, the R2 notice reads "{name}'s dates were calculated with the status date —. Open it in Edit mode, calculate and save to analyse it at {date}.", next to the `no_status_date` notice. It never prints an empty date (Task 7 note), but the sentence reads awkwardly; dedicated copy would be a spec change.
  - **Deviations.** The plan names an existing shadcn Progress component; there was none, so `src/components/ui/progress.tsx` was added (the generator's stray `cn` package removed; the component now passes `value` and `max` to Radix, so it has `aria-valuenow`). `useCurrentContext` now matches the project section as `:section/*`, so switching projects on a Dashboard tab URL opens the new project's Dashboard (tested).
  - **Builder calls.** `/dashboard/overview` also opens Overview; a skeleton shows until the schedule list loads; with fewer than two usable members the empty state also lists the schedules left out.
  - **Review fix.** The Schedules popover scrolls as a whole (at most 30rem or the available height): Radix focuses the popover on open and nothing inside is focusable, so an inner scrolling list could not be reached with the keyboard.
  - **Follow-ups.** `ProjectPlaceholderPage` is no longer routed; its tests now exercise DashboardPage's project loading through the `/dashboard` URL. Move those two tests into `DashboardPage.test.tsx` and delete the component in a later clean-up. `NothingToAnalyse` copies `EmptyState`'s markup because `EmptyState` renders its title as a `<p>`; an optional heading level on `EmptyState` would remove the copy.
  - **Load noise.** Under the two unrelated CPU-heavy processes, the engine budget test (10,000 activities, 300 ms local limit) failed once at 833 ms in the full suite and once at 397 ms under Pacific/Auckland; it passes alone. LibraryPage joined the SchedulePage R22 tests as a file that can time out under full-suite load and passes alone.
  - **Test-strength stage.** Ten mutations in the first round, five survivors after it and four after the test writer's round: From offering the last member, the "Update {n}" tag, a single left-out schedule in the popover, and the order of the notices region. The controller added the tests, and one for the tab-URL project switch; all five are now caught.
- Task 10:
  - **Copy for the owner to check** (builder calls; the plan pins the six sentence forms and the tile labels only):
    - Sentence 2 is left out when both parts of the split round to 0 days while sentence 1 moved ("didn't move it" twice would contradict sentence 1).
    - Tile sub-lines: BEI's shows only when activities were due; Critical activities' only when the period analysis exists; the others keep their words with "—" (for example "Plan —").
    - Finish date trend: x title "Update", y title "Finish date", the baseline rule dashed [6, 4]; a point's tooltip reads "{name} ({code}) · {status date}" and the date; the table's columns are "Schedule", "Status date", "Forecast finish" and one per chosen milestone ("{code} {name}").
    - Chosen milestones are drawn in the latest member's order, at most 8; the "Milestones ({n})" button is disabled when the latest member has no milestones.
  - **Loading and errors.** A tile whose analysis loads shows a skeleton; "What changed" shows skeleton lines until the period analysis, the split and the curves have all loaded, so no sentence appears between two others. An analysis that fails at the hook level shows "—" and leaves its sentences out, with no error copy and never `error.message`.
  - **Deviations.** `labels.ts` now exports `codeText`, so a schedule without a code reads "—" on the Overview as elsewhere. `ChartCanvas` (Task 8) gains an optional `controls` slot after the chart's sr-only heading and before the Table toggle; the milestone picker sits there so it belongs to the chart's heading section (review fix). Tasks 11 and 13 can reuse the slot.
  - **Review fixes.** The milestone picker had no tests (the 8-limit, toggling, the stored choice, the disabled button); the R9 line-break test never broke a line, because every seed member has A1050; the Dashboard-data-to-figures mapping was checked only by a regex. All three are now tested, with the seed's six tiles and six sentences asserted verbatim.
  - **Test-strength stage.** Ten mutations in the first round and four survivors after the test writer's round: a failed split printing "NaN days", plan changes that round to 0 days, sentence 3's "matches" form, and the joined and left counts swapped. The controller added the tests, and one for the both-zero call above; all four are now caught. The full suite passed at `--maxWorkers=3` (231 files, 1,605 tests) with no load failures this time.
- Task 11:
  - **Questions for the owner.**
    - **The waterfall's outline (R31 b vs the plan).** The plan pins `highlight = toIndex`, so only the bar that ends at To is outlined. R31 (b) says "the chosen period is outlined". The two agree for the default pair (To's predecessor → To); for a wider period (for example BL-01 → UP-02) only the last bar is outlined, while the period's movement covers several bars. Outlining every bar from From+1 to To would follow R31 (b) more closely.
    - **A linked activity hidden by the schedule's filter (R28).** Grid filters are stored per schedule. If the target schedule has a filter that hides the linked activity (for example "Critical" on, and the user follows "Show A1030 in schedule" for a non-critical activity), the activity is selected but its row isn't shown, and nothing says so. Options: suspend the filters for a linked open, or show a notice.
  - **Copy for the owner to check** (builder calls): the waterfall's x title "Update" and y title "Days since baseline"; its table's columns "Schedule", "Status date", "Finish movement" ("—" for the reference) and "Since baseline"; the split bar's title "Progress split" with the table columns "Part" and "Finish movement". "{r} removed" is disabled when nothing was removed; the other count toggles stay enabled at 0 and show "No activities match.". A split or period analysis that failed at the hook level shows "—" with no explanation.
  - **Deviations.** `src/components/ui/switch.tsx` is new (shadcn's generator again installed a stray `cn` package; removed). `labels.ts` exports `compareCodes` (moved from `insights.ts`) and `withoutFinalStop`. The plan's SchedulePage query `/A1020/` also matched A1040's row in the Planning view (its Predecessors cell), so the test opens UP-02 in the Progress view. SchedulePage selects the linked activity while rendering (React's adjust-state-on-change pattern), and an effect only scrolls the grid.
  - **Follow-up (accessibility nit).** ChartCanvas titles its chart with an sr-only `<h3>`; inside the "Progress and plan changes" section, itself an `<h3>`, the "Progress split" heading sits at its section's level. A heading-level prop on ChartCanvas would keep the outline nested.
  - **Load noise.** DashboardPage's "lists the members in the Schedules popover (R24)" timed out once in a full run and passed on re-run; it joins the list of files that can time out under full-suite load.
  - **Test-strength stage.** Ten mutations in the first round, six survivors after it and four after the test writer's round: the split bar's colours swapped, each row's slip on the analysis calendar instead of the activity's, the waterfall table's step sign, and To's name in From's split note. The controller added the tests, and ones for the split's loading and unavailable states; all four are now caught. The full suite passed at `--maxWorkers=3` except one SchedulePage R22 test under load, which passed with its file alone (19 tests).
- Task 12:
  - **Questions for the owner.**
    - **"Show in schedule" and its accessible name (WCAG 2.5.3).** The plan pins the link's name "Show {code} in schedule" (Delays and Critical path), but its visible text is "Show in schedule", so speech-input users who say the visible words may not reach it. Options: name it "Show in schedule: {code}" (the visible text first), or show the code in the link.
    - **Float erosion rows have no "Show in schedule" link.** R17 and the pins name its six columns only; the owner may want the link there as on the lists.
  - **Copy for the owner to check** (builder calls): the tab's order (chart, then "Critical path change", then "Float erosion"); the section headings "Critical path change" and "Float erosion"; an empty list or erosion table shows "No activities match." (plan call 8's copy); the chart's axis titles "Update" and "Activities"; its table's columns "Schedule", "Status date", "Critical" and "Near critical". Near-critical counts leave out critical activities. The section heading and the pinned radio group's label are both "Critical path change", so a screen reader announces the name twice; only the heading could change.
  - **For Task 14.** An empty list shows a sentence, not a captioned table; the PDF must handle empty lists itself.
  - **Deviations.** `src/features/analytics/tab-parts.tsx` is new and holds the parts Delays and Critical path share (card and heading classes, the "—" stand-in, `AnalysisTable`, `ShowInScheduleLink`); DelaysTab now imports them and renders the same markup. The segmented control is the shadcn ToggleGroup (single), as the Projects layout switch; Radix moves focus with the arrow keys without selecting, as there.
  - **Test-strength stage.** Ten mutations in the first round and seven survivors after it, two after the test writer's round: the chart's Critical series counting near-critical activities, and the chart table's two counts swapped. The controller added a test with distinct critical and near-critical counts (completed activities left out); both are now caught. The full suite passed at `--maxWorkers=3` (235 files, 1,635 tests). The implementer's first full run spanned a machine sleep and showed five timeouts (SchedulePage, ImportScheduleDialog, NewProjectWizard); those files passed alone and a second full run passed.
- Task 13:
  - **Question for the owner.**
    - **"Progress by update" under the chart (R22 vs the plan's test).** R22 puts the per-member table under the chart ("also the chart's table view"). A second table would repeat the "Schedule position" column header, and the plan's pinned test `getByText('Schedule position')` allows that label once (the figure tile already uses it). Today the table is the chart's Table view only, captioned "Progress by update"; the PDF (Task 14) prints it under the chart. Options: confirm this reading of R22, or let the test use a scoped query so the table also sits under the chart on screen.
  - **Copy for the owner to check** (builder calls): the tab's order (figure tiles, To's no-status-date note, the curve card with its notes, then "Due but not finished"); BEI's "{finished} finished · {due} due" only when something was due; a series with nothing to draw is left out of the curve and its legend; Actual points' tooltips "{name} ({code}) · {status date}" and the %; the status-date rule is solid and named "Status date" in the legend; the per-member table lists every member, "—" for one without a point; an empty "Due but not finished" shows "No activities match.", and "—" when To has no status date (there is no BEI, so nothing can be due).
  - **Deviations.** `ChartCanvas` gains an optional `table.caption` (the chart's title by default). `FigureTiles` in `tab-parts.tsx` is now the tile grid of both Overview and Progress; `labels.ts` exports `MISSING` and `beiText`, shared by `overview.ts` and `progress.ts`. The Forecast ends at the first sample at or after To's forecast finish, as R21 says ("from S to To's forecast finish"); the plan's pin said "through the samples whose forecast isn't null", and the engine fills those to the end of the sampling range, so the dashed line ran on flat at 100 % past To's forecast finish whenever To finishes before the baseline.
  - **Review fixes.** The no-late-dates note was hidden for a baseline without weight (R19 pins it whenever the baseline has no late dates). "Due but not finished" said "No activities match." when To has no status date. A reference without weight drew a lone Forecast dot, and with nothing to draw the axis read 01.01.1970. The tables, the curve's axes, band, points and rule, and the tab's loading, error and no-status-date states had no tests; they now do. The first quality round stopped on the owner question above after the fixer had applied the rest; the controller resumed at the quality review with the question deferred, and the second round approved with three minor findings (two missing tests, added by the controller, and the follow-up below).
  - **Follow-up (accessibility nit).** While the curves load or after they failed, the curve card shows a skeleton or "—" without a heading, because the chart's sr-only heading lives inside `ChartCanvas`. Together with the heading-level follow-up from Task 11, a `ChartCanvas` heading rendered for every state would fix both.
  - **Test-strength stage.** Ten mutations in the first round with one survivor (the weighting note hidden while the curves load or failed), and its test; in the second round that one was caught and four new ones survived: the no-late-dates note shown for every baseline, "No planned curve" shown while the curves load or failed, the no-status-date note read from the deviation instead of To's status date, and the schedule position at a fixed 8 h/day. The controller added tests for these four and for the two review gaps (the Actual tooltips; a single moment on the date axis); all six are now caught. The full suite passed at `--maxWorkers=3` (237 files, 1,659 tests).
- Task 14:
  - **Question for the owner.**
    - **A page longer than one sheet (R32).** R32 reads as one sheet per chosen page. With long lists (for example 25 drivers plus the waterfall and the split on A4), a page continues on the next sheet under its title again, and a table split across sheets repeats its caption and column header, so the PDF can have more sheets than pages chosen. The seed prints exactly 4. Options: keep this, or shrink each page to fit one sheet (smaller charts and fewer rows).
  - **Copy for the owner to check** (builder calls; spec §8 leaves the PDF layout to the builder): the sheet titles "Overview", "Delays", "Critical path" and "Progress"; "Showing 25 of {n}." under a cut list; the muted line "Critical activities only" above the drivers table; "No activities match." under an empty Joined, Left or Float erosion; "—" for an analysis that failed. On the Overview sheet the six tiles print as a label and value table beside "What changed", with the finish trend under them. The charts print at 80 % of their screen size in the light chart theme.
  - **Deviations.** The embedded Inter fonts were subset again from the same Inter 4.1 zip with U+2192 added, so the header prints "UP-01 → UP-02"; `vendor/fonts/README.md` records the command and the new hashes. Each table's column kinds now sit next to its labels in `delays.ts`, `critical.ts` and `progress.ts` (`AnalysisColumn` moved to `labels.ts`), so the tabs and the PDF read one list. Export also waits while the period analysis loads, since the PDF prints it. `page-frame.ts` holds the Release 1 frame; the progress report's output is unchanged.
  - **Review fixes.** Nothing tested that the split and the curves run while the dialog is open (a PDF exported from the Critical path tab would have printed "—" for the split and the curve), nor the 25-row caps, the cut and empty list wording, the A3 choice, the failure toast or the jspdf import boundary for the new modules. All are now tested.
  - **Usage limit.** The first implementer hit the 5-hour usage limit before committing; a second one resumed from its uncommitted work and finished the task.
  - **Test-strength stage.** Ten mutations in the first round and five survivors (the chosen milestones in the finish trend, the no-status-date note's condition, the "Showing" line under a list that fits, "Includes unsaved changes" in the footer, From's code in the header). The test writer's round caught those and found four more: the waterfall outlining From's bar, the split's note naming To, later sheets in portrait, and the dialog ignoring the chosen milestones. The controller added tests; all four are now caught. The full suite passed at `--maxWorkers=3` (240 files, 1,687 tests) and the e2e suite at `--workers=2` (43 tests, S4 included).
- Owner answers (2026-12-16):
  - **The answers.** The owner took every recommendation: spec D25–D32 (Release 1 R18 notes D25). D31 and D32 keep what Tasks 13 and 14 built. The controller built the other six in `19adc87` (D25), `9ab3f1d` (D26, D27, D29, D30), `ad61e10` (D28) and `ad5dbbf` (review fixes), each with its tests first.
  - **Copy for the owner to check** (our wording, recorded in D26 and D28): "{name}'s dates were calculated without a status date. Open it in Edit mode, calculate and save to analyse it at {to}."; "{name}'s dates were calculated with the status date {from}; its schedule details have no status date."; "Filters are off to show {code}." ("the linked activity" for a blank code) with the button "Turn filters back on".
  - **Review fixes.** An independent review found two gaps. The progress report's summary page computed its forecast finish in its own loop, which still counted WBS summaries (D25); it now leaves them out. D28 judged the filters on every render, before the comparison had loaded: the notice could flash, the filters could come back on without the user, and the scroll ran against the first, filtered rows. The choice is now made once per link, and with Behind baseline stored only after the comparison stops loading; the grid scrolls again when the filters go off. The notice sits in a live region with no status role (the page's toasts are its status messages, and two e2e tests query that role), focus moves to the grid after "Turn filters back on", and the tests now cover a filter change back to a hiding filter, Behind baseline with the comparison loading, the focus and the PDF's "Rows shown now".
  - **Test strength.** Six deliberate mutations (no wait for the comparison, a filter change keeping the filters off, the PDF using the stored filters, no focus move, filters never off, the report counting summaries) are each caught.
  - **Not tested.** The second scroll when the filters go off: the seed's Harbor update is too small (its only on-time activity sits in row 1). The screen's waterfall outline is tested through its spec and the PDF model, not on the canvas. Both are in HANDOFF's follow-ups with the schedule page's own status-date notice, which keeps Release 1's "…the status date —." wording.
  - **Checks.** `tsc -b` clean; lint 0 errors, 13 warnings (the known ones); `npx vitest run --maxWorkers=3` 240 files, 1,700 tests passed before the live-region change, and `SchedulePage.test.tsx` (24 tests) after it; `Contrast OK: 69 checks passed`; `Engine TZ check OK: 4 time zones passed`; build and `Worker chunks OK`; `npx playwright test --workers=2` 43 passed. The first e2e run after the review fixes failed twice in `e2e/schedule.spec.ts` (`getByRole('status')` found the notice's region next to the "Schedule saved" toast); the fix above made the run pass.
