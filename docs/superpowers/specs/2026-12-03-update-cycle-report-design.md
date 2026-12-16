# Release 1 — Update Cycle and Progress Report — Design Spec

| | |
|---|---|
| **Date** | 2026-12-03 |
| **Status** | Approved to build: on 2026-12-03 the owner asked twice to carry piece 1 through every stage ("tüm aşamaları tamamla"). The calls we made are D5–D18, for the owner to check while reading; a builder check ran on 2026-12-03 and its five questions became D14–D18 |
| **Builds on** | `main` at 527f9d3: P4 core spec `2026-11-20-phase4-core-design.md` (D13 progress helper, §5 engine, §7 editor), P4 later spec `2026-11-23-phase4-later-design.md` (copy, folders, Gantt drag), P3 core spec `2026-11-05-phase3-core-design.md` (R1–R11 schedule tags, XER mapping §5); `docs/runbooks/production.md` |
| **Plan** | `docs/superpowers/plans/2026-12-03-update-cycle-report.md` (to be written after approval) |
| **Numbering** | This spec's G, S, R, V and D numbers are its own and start at 1 |
| **Readers** | Implementer and product owner |
| **Language** | UI copy, code and docs in English |

---

## 1. Intent

**Positioning (owner, 2026-12-03, D1).** The app should be as capable as Primavera P6 and Microsoft Project. Where it must stand out is ease of use and advanced analyses that give the planner insight. Its users are professionals: planners, project managers, project-controls staff and site engineers. There is no student or instructor user type (D2).

**The work is split into four pieces (owner, 2026-12-03, D3), built in this order:**

1. **Update cycle and progress report.** This spec.
2. **Insight analytics:** period-to-period delay (slip) analysis, critical-path change, and S-curve deviation (D4).
3. **Planning support:** suggested methods, labour-hours and productivity rates while a schedule is built.
4. **P6 / MS Project parity:** calculation fidelity, calendars, resources. This runs alongside the others.

**Why this piece comes first.** Updating a schedule every period is the planner's core recurring job. Today the app can import a P6 file and edit one activity at a time, but a real update is slow and partly wrong:

- No progress columns in the grid.
- No bulk progress tool.
- No comparison with a baseline.
- No report to send.
- A status date set on the files page is ignored once the schedule has been opened.
- An imported P6 activity that is in progress shows 0 %.

This release makes one full update cycle quick and correct and produces the report that goes to the client or management. It also stores each update as its own numbered version, and that version series is what piece 2's analyses compare.

### 1.1 The update cycle as the user lives it

1. **Import.** The user imports the P6 XER (exists today). The user marks the first schedule, or a baseline project imported from the same XER, as the primary baseline (exists today: Schedule details → Baseline).
2. **New update.** On the current schedule, the user chooses **New update**, picks the new status date and confirms. The app creates "Update {n}" as a copy, makes it current, sets its status date and update number, and opens it in Edit mode. Optionally it has already progressed every activity "as planned" up to the status date, before anything is recalculated.
3. **Enter progress.** The user switches the grid to the **Progress** view and turns on the **Needs progress** filter, which keeps only the activities that should have started by the status date and aren't complete. The user then enters actual dates, remaining durations or % complete inline. Alternatively, the user selects several rows and runs **Update progress**, which, as in P6, takes the new status date and works from the dates as last calculated.
4. **Calculate and compare.** The schedule recalculates (automatically or with Calculate). **Compare with** (default: the primary baseline) adds baseline bars to the Gantt and baseline dates and variances to the **Baseline** view. The **Behind baseline** filter lists what slipped.
5. **Save and report.** The user saves. **Export PDF** downloads the progress report: a summary page, then the activity table with the Gantt chart.

## 2. Goals, success criteria, non-goals

### 2.1 Goals

| # | Goal |
|---|---|
| G1 | The status date a user sets anywhere is the one the schedule calculates with (R1–R3) |
| G2 | Imported P6 progress shows correctly, and % complete follows the activity's % type as in P6 (R4–R6) |
| G3 | Progress can be entered inline in the grid: status, actual start, actual finish, remaining duration, % complete (R7–R10, R24) |
| G4 | Many activities can be progressed at once, "as planned" up to the status date (R11–R13, R25) |
| G5 | A schedule can be compared with any other schedule of its project, by default the primary baseline: baseline dates, variances, baseline bars (R14–R18, R26) |
| G6 | Starting the next update is one guided step that keeps the version series consistent (R19–R22) |
| G7 | Filters and grid views make an update of a few thousand activities workable (R23–R24) |
| G8 | One click produces a professional PDF progress report that looks the same in every browser (R27–R33) |
| G9 | The app can be put into production for people outside the lab: privacy notice, runbook, a short user guide (R34–R36) |

### 2.2 Success criteria (all must hold)

| # | Criterion | How |
|---|---|---|
| S1 | `npm run check` passes (typecheck, lint, unit tests, contrast, engine suite in 4 time zones) | `npm run check` |
| S2 | `progressAsPlanned` and `compareSchedules` pass their unit and property tests in all 4 engine time zones | `npm run test:engine:tz` |
| S3 | `startScheduleUpdate` passes the repository contract on both adapters; pgTAP covers the new RPC's rules and grants | `npm test`, `npm run test:integration`, `npm run test:db` |
| S4 | XER import golden fixtures carry the derived duration % (R4); `npm run goldens` output reviewed in the task | `npm test` |
| S5 | A mock e2e test runs the whole cycle of §1.1 on the seed project "003 Harbor Logistics Hub": New update → progress as planned → one inline actual date → Compare with the primary baseline → Behind baseline filter → Save → Export PDF. The downloaded file starts with `%PDF-` and has at least 2 pages. Today the seed's "Baseline" (BL-01) has no stored document. The seed therefore gains one for it: `makeSeedScheduleDocument` with a baseline variant whose activities finish earlier than Update 2's, so that Behind baseline lists something | `npm run test:e2e` |
| S6 | A Supabase e2e test creates a new update through the RPC and reopens it with the new status date | `npm run test:e2e:supabase` |
| S7 | `jspdf` and the PDF font are in their own lazy chunk: not in the entry chunk and not in either worker | `npm run check:workers` (extended) |
| S8 | `/privacy` opens without signing in; the sign-in page and the account menu link to it | `npm run test:e2e` |
| S9 | The production runbook lists the new migration and the "before inviting people outside the lab" checks | review |

### 2.3 Non-goals (later pieces or later releases)

- Delay analysis, critical-path change, S-curves (piece 2). Claim-grade delay analysis (AACE 29R-03 methods, time impact analysis) is a possible later module (D4).
- Methods, labour-hours and productivity suggestions (piece 3).
- Raising CPM date-match with P6 (piece 4). On 2026-12-02 our early starts matched P6 on 75 % of activities in the 73 sample XERs.
- Resources, costs and units % (the XER reader still skips `RSRC` / `TASKRSRC`).
- XER, MSPDI or Excel export of schedules; a calendar editor; a free column chooser; saved layouts shared between users.
- Two people editing one schedule at once (the one-editor lock stays); per-project permissions.
- Printing through the browser's print dialog, and server-side PDF rendering.

## 3. Approaches considered

### 3.1 PDF report

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Build the PDF in the browser with `jspdf`, drawing the Gantt through a `Draw2D` implementation on top of it (rule 9 of `CLAUDE.md` already keeps the Gantt drawing code headless for this) | One click gives a .pdf file. Exact page size, repeated headers and "Page x of y" work in every browser, and the output is vector. Costs a new lazy-loaded dependency and an embedded font for Turkish characters |
| B | A print route with print CSS; the user picks "Save as PDF" in the browser's print dialog | About half the work and no new dependency. But the output changes by browser, the user must set landscape and background graphics, and page numbers don't work everywhere |
| C | Headless Chromium on a server (`docs/product/roadmap.md` §3 "Export") | Highest fidelity, but needs a paid rendering service next to Supabase and Cloudflare Pages |

The owner's ease-of-use priority decides it: no print-dialog settings and the same report everywhere. A replaces C for this release; C stays an option for batch printing (D5).

### 3.2 Which status date wins

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | The schedule row's `statusDate` is the truth. A document whose stored status date differs takes the row's date when it loads, and its calculated dates count as stale until it is calculated again | Every place that sets the date works: the files page, the import, the new-update step and the Settings popover. Needs one rule in the document loader |
| B | The stored document wins and the files-page field becomes read-only for opened schedules | Simple, but the new-update step would then have to rewrite a stored snapshot without the editor |
| C | The files-page dialog also rewrites the stored snapshot | Needs the edit lock and a download/upload round trip from a page that has no editor |

A is chosen (D6).

### 3.3 Where the calendar arithmetic runs

Two things need working-time arithmetic on activity calendars: "as planned" progress and variances in working days. That code lives in `src/engine/calendar.ts`, which only hooks may reach, through the engine client (rule 9). Both new computations are therefore pure engine functions behind new worker requests (§5.1). The other option, copying calendar logic into feature code, was rejected: it would put a second implementation of the calendar rules in the code.

### 3.4 Creating the next update

One new database function copies the schedule and sets its status date, its update number and the current flag in a single transaction (R21). The alternative chains the existing `copySchedule`, `updateScheduleDetails` and `setCurrentSchedule` calls. It was rejected because a failure halfway would leave a stray copy that isn't the current schedule and has no update number (D13).

### 3.5 Grid columns

Three fixed **views** (Planning, Progress, Baseline) are chosen over a free column chooser. They cover the update job with one click, and a column chooser can come later without undoing them (D11).

## 4. Rules

### 4.1 Status date (R1–R3)

| # | Rule |
|---|---|
| R1 | For a schedule with stored data, the document loader compares the row's `statusDate` (a date) with the date part of `document.settings.statusDate`. When they differ, it reports `statusDateChanged: { from, to }`. `from` is the stored value. `to` is the row's date at the stored time of day, or at `08:00` when the stored value was `null`; it is `null` when the row has `null`. The loader returns the stored document unchanged, so the editor's saved state stays what is stored; R2 applies the change |
| R2 | **In View mode**, a schedule with `statusDateChanged` shows its stored calculated dates and the status-bar notice "Dates were calculated with the status date {from}. Edit and calculate to use {to}." **In Edit mode** the change is the editor's first edit (an `updateScheduleSettings` command): it marks the schedule dirty and stale and can be undone. It never starts auto-calculation, because the dates as last calculated are what "as planned" progress works from (R11). Instead a banner reads "The status date moved to {to}. Update progress, or calculate." with the buttons "Update progress…" and "Calculate". Saving writes the document, and with it the row (existing) |
| R3 | The Schedule details dialog keeps its editable "Status date". For a schedule with data, its hint reads "The schedule is recalculated with this date the next time it's edited." The Settings popover is unchanged |

### 4.2 Percent complete (R4–R6)

| # | Rule |
|---|---|
| R4 | The XER reader derives the duration % for each activity as P6 defines it. Not started: 0. Completed: 100. In progress: `round1(clamp((OD − RD) / OD × 100, 0, 100))`, or 0 when OD is 0. OD and RD are `target_drtn_hr_cnt` and `remain_drtn_hr_cnt`. Physical % and the % type are read as today. MSPDI and table imports are unchanged. **Schedules already stored:** when any document loads, an activity whose duration % is `null` gets the same derived value. This is a load-time normalization, not an edit: it doesn't make the schedule dirty, and it is stored with the next save. Files imported before this release, and their copies, are therefore corrected without a re-import (D15) |
| R5 | A % complete edit follows the activity's % type (D7, changes P4 core D13 for physical %). Status and actual dates follow D13 for every type: 0 → not started with the actual dates cleared; 100 → completed with the actual dates filled; otherwise in progress. **Duration type:** sets the duration %; remaining duration = `round(OD × (1 − pct/100))`; physical % unchanged. **Physical and units types:** sets the physical %; remaining duration and duration % unchanged, except that 0 sets RD = OD and duration % = 0, and 100 sets RD = 0 and duration % = 100. Units % is treated as physical until resources exist |
| R6 | A remaining-duration edit is allowed only on an in-progress activity, with RD ≥ 0. Duration % becomes `round1(clamp((OD − RD) / OD × 100, 0, 100))` and physical % stays. RD greater than OD is allowed, as in P6, and gives 0 %. Not-started activities change their Duration instead; a completed activity's RD is 0 |

### 4.3 Actual dates and status (R7–R10)

| # | Rule |
|---|---|
| R7 | Entering an actual date needs a status date. Without one, the cell shows "Set the status date in Settings before entering actual dates." The cell is a date input. The time of day is the first working period's start (for a start) or the last working period's finish (for a finish) of the activity's calendar on that weekday; on a non-working day it is 08:00 and 17:00. Actual start and actual finish are compared with the status date **by exact time**, as the engine does (D16). The status date is the start of its day (08:00), so work on that day hasn't happened yet: an actual finish on the status date's own day is refused. The error copy shows the time: "Actual dates can't be after the status date ({date} {time})." Actual finish must be on or after actual start: "Actual finish can't be before actual start." The Details panel's actual-date fields use the same rule and the same time-of-day rule; today they hard-code `T08:00` and `T17:00` |
| R8 | An actual start on a not-started activity makes it in progress; RD and the % values stay. An actual finish makes the activity completed, with RD 0 and both % values 100. When the activity has no actual start, the shown start is filled in, capped at the actual finish |
| R9 | Clearing the actual start makes the activity not started: the actual finish is cleared, RD = OD, both % values 0. Clearing the actual finish makes it in progress with RD = OD and duration % 0; the physical % stays |
| R10 | The **Status** cell is a select: "Not started", "In progress", "Completed". Not started acts as R9's clear. In progress fills an empty actual start from the shown start (capped at the status date) and clears an actual finish as in R9. Completed acts as a 100 % edit (D13) |

Every rule in §4.2–§4.3 lives in one pure module (`src/features/schedule/progress.ts`), so the grid, the Details panel and the Gantt progress drag give the same result. The calendar time-of-day lookup in R7 reads `ScheduleCalendar.week` directly. It is a lookup, not working-time arithmetic.

### 4.4 Update progress (R11–R13)

| # | Rule |
|---|---|
| R11 | **Update progress** works like P6's: it takes the **new status date** S and progresses the chosen activities (the selection, or all activities) against their dates **as last calculated**, that is, their shown dates (`activityDisplayDates`). It skips WBS summaries and level-of-effort activities, which the engine derives, and leaves completed activities alone. For each other activity: **shown finish ≤ S** → completed (actual start = existing or shown start; actual finish = shown finish; RD 0; both % 100). **Shown start < S < shown finish** → in progress (actual start = existing or shown start; RD = working time from S to the shown finish on the activity's calendar; both % values = `round1((OD − RD) / OD × 100)` clamped, or 0 when OD is 0). **Otherwise** unchanged. Milestones are completed when their shown date is ≤ S |
| R12 | The dialog is available in Edit mode. Its fields are "New status date" (default: the current status date; it may not be earlier: "Choose the current status date or a later one."), the scope ("Selected activities ({n})", or "All activities" when nothing is selected), and a preview line "{a} will be completed · {b} will be in progress · {c} unchanged". A muted hint reads "Progress follows the dates as last calculated. Calculating first with the new status date leaves nothing to progress." **Apply** sets the status date and the activity changes in **one** undoable edit (the new command `applyProgressUpdate`), then auto-calculation runs when it is on |
| R13 | The computation is `progressAsPlanned` in the engine (§5.1), reached through the engine client; the editor dispatches its result as one `applyProgressUpdate` command |

Setting both % values in R11 is our call (D10): "as planned" is an assumption about the work done, so it applies whatever the % type. Taking the new status date in the dialog is our call too (D14). If the status date were moved and the schedule calculated first, every activity would already start on or after the new status date, and nothing would be left to progress.

### 4.5 Comparison (R14–R18)

| # | Rule |
|---|---|
| R14 | **Compare with** lists the project's other schedules that aren't archived, labelled "{name} ({code})" with their tags; "None" turns comparison off. The default is the project's primary baseline, or None when there is none or this schedule is the primary baseline. The choice is kept per user and per schedule in local storage (`src/lib/storage.ts`). Every workspace role (owner, editor, viewer) can compare. Share recipients who aren't workspace members can't open schedules today, and this release leaves that alone (D17). The compared schedule is loaded read-only through the same loader as the open schedule, R1 and R4 included |
| R15 | Activities are matched by code: trimmed and case-insensitive. When a code appears more than once on either side, its first occurrence in activity order is used, and the status bar says "{n} activity codes appear more than once; the first of each is compared." |
| R16 | An activity's baseline start and finish are the compared schedule's shown dates for the matching activity (`activityDisplayDates` on the compared document). A compared document that has never been calculated (`computed` is `null` while in Calculated mode) is calculated in memory first; nothing is stored |
| R17 | **Start variance** = working time from the current start to the baseline start; **finish variance** likewise for the finish. Both are on the current activity's calendar and signed as in P6: negative means later than baseline. They are shown like durations, in days. An activity with no match has "—" and counts as added. Compared activities missing from this schedule count as removed |
| R18 | Project figures: baseline finish = the compared schedule's latest shown finish; forecast finish = this schedule's latest shown finish; project finish variance on the project's default calendar, signed as R17. The latest shown finish leaves WBS summaries out (Release 2 D25, 2026-12-16) |

### 4.6 New update (R19–R22)

| # | Rule |
|---|---|
| R19 | **New update** is offered to editors and owners on a schedule that isn't archived: in the files page row menu, and in the editor toolbar in View mode. The source must be a schedule `copySchedule` accepts (same rules as **Duplicate…**) |
| R20 | The dialog has these fields. "Name" (default "Update {n}"; 1–80 characters, the `schedules.name` column limit). "Code" (default "UP-{nn}": n zero-padded to 2 digits, the next free code when taken). "Status date" (required; when the source has one, it must be later: "Choose a date after {date}."). "Update number" (default: the project's highest update number + 1, or 1). "Make it the current schedule" (checked). "Progress activities as planned up to the new status date" (unchecked). The name, code and update number checks match Schedule details (P3 core R7, R8) |
| R21 | One RPC, `start_schedule_update`, does the copy as `copy_schedule` does (same storage-copy protocol) and, in the same transaction, sets the status date, the update number, baseline `none`, the folder of the source, and the current flag when asked. Its errors reuse P3 core's copy (R7, R8, "Another change was saved at the same time. Refresh and try again.") |
| R22 | On success the app opens the new schedule in Edit mode. Its stored dates are still the ones calculated with the source's status date, and the row already holds the new one (R21). **With "Progress activities…" unchecked**, R2 applies: the new status date is the first edit, nothing is calculated, and the banner offers Update progress. **With it checked**, the editor first runs `progressAsPlanned` for all activities against the stored dates, with the new status date. It then dispatches the status date and the progress as one `applyProgressUpdate` edit, and auto-calculation runs when it is on. No calculation may run before that edit. Nothing is stored until the user saves. Toast: "Update {n} created. Review the progress and save." |

### 4.7 Filters (R23)

The toolbar gets a **Filter** menu of checkboxes in three groups:

- **Status:** "Not started", "In progress", "Completed".
- **Progress:** "Needs progress": not completed, with a shown start before the status date.
- **Float and baseline:** "Critical", "Near critical", "Negative float", "Behind baseline". Behind baseline means finish variance < 0, and it is disabled with the hint "Choose a schedule to compare with." when comparison is off.

Checked items in the same group combine with OR, groups with AND, and the search box with AND. The WBS ancestors of matching activities stay visible, and collapsing still works. With any filter on, the toolbar shows "{n} filters" and "Clear". The status bar reads "{shown} of {total} activities". The filters are kept per user and per schedule in local storage. Filtering is a pure function in `src/features/schedule/filters.ts` over the rows of `rows.ts`.

### 4.8 Grid views (R24)

A **View** select in the toolbar. Each view's columns:

| View | Columns |
|---|---|
| Planning | today's columns |
| Progress | "#", "Code", "Name", "Status", "Actual start", "Actual finish", "Remaining", "% complete", "Start", "Finish", "Total float" |
| Baseline | "#", "Code", "Name", "Start", "Finish", "BL start", "BL finish", "Start var.", "Finish var.", "Total float" |

- **Editing.** In Edit mode, Status, Actual start, Actual finish, Remaining and % complete are inline-editable, following R5–R10. The Planning view's editable columns stay as today.
- **Without a comparison.** The Baseline view's BL columns show "—", and its header row carries the hint "Choose a schedule to compare with."
- **Storage.** The view is kept per user and per schedule in local storage.
- **Row height.** Every view keeps the fixed 32 px row and the Gantt scroll sync.

### 4.9 Selection (R25)

The grid gains multi-select of activities. Ctrl/Cmd+click toggles one activity, Shift+click selects a range from the anchor, Ctrl/Cmd+A selects every visible activity while the grid has focus, and Esc clears the selection. A plain click, or clicking a WBS row, selects only that row, as today. In the Gantt, Ctrl/Cmd+click toggles too.

With more than one activity selected:
- The Details panel shows "{n} activities selected" with **Update progress…** (Edit mode).
- **Delete** removes all the selected activities as one undoable edit, using the existing `deleteActivities` command, which already takes many ids. As today, there is no confirmation: Undo restores them.

Selection is a pure reducer in `src/features/schedule/selection.ts`.

### 4.10 Gantt (R26)

- **Bars while comparing.** Each matched activity draws its current bar 12 px high at the top of the 32 px row (y + 5) and the baseline bar 4 px high under it (y + 22), in a new token `--gantt-baseline` (light and dark values, checked by `check:contrast` as non-text). A milestone draws its baseline as a hollow diamond.
- **Without a comparison.** Bars stay as today.
- **Status-date line.** The existing line is kept.
- **Zoom to fit.** It includes the baseline bars.

### 4.11 PDF progress report (R27–R33)

| # | Rule |
|---|---|
| R27 | **Export PDF** (lucide `FileDown`) sits in the editor toolbar in both modes and for every workspace role. It exports the open document, unsaved edits included; each page's footer then adds "Includes unsaved changes". **A report never shows stale dates.** The dates are stale when the schedule needs recalculating, or when `summary.statusDate` (§5.1) differs from the status date. In that case the dialog shows "The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made." and its button reads "Calculate and export". The calculation runs as Calculate does (in View mode it changes only what's on screen). A calculation error (a loop, or a calendar without working time) stops the export and shows that error (D18) |
| R28 | The **Export PDF** dialog has these fields. "Paper": "A3 landscape" (default) or "A4 landscape". "Content": "Summary page" and "Activity table and Gantt chart", both checked, at least one required. "Rows": "All activities" (default), or "Rows shown now" (filters and collapsed WBS as on screen). Columns follow the current grid view without "#". The buttons are "Cancel" and "Export" / "Preparing PDF…". Over 5,000 rows, a muted line reads "Large schedules can take a minute." The file is named `{project code}_{schedule code}_{status date}.pdf`, with `nodate` when there is no status date |
| R29 | **Every page** has a header and a footer. The header shows "{project code} {project name}", "{schedule name} ({schedule code})", "Status date {date}" and, while comparing, "Compared with {name} ({code})". The footer shows "Printed {date} {time}", "Page {i} of {n}" and the brand name from `src/config/brand.ts` |
| R30 | **Summary page.** A key-figures table: "Project start", "Forecast finish", "Baseline finish", "Finish variance", "Duration % complete", "Activities" ("{total} · {completed} completed · {in progress} in progress · {not started} not started"), "Behind baseline", "Negative float", "Calculation warnings". After it, the table "Largest finish slips": the 10 matched activities with the most negative finish variance, with columns code, name, BL finish, finish and variance. Without a comparison, the baseline lines read "No schedule compared". Duration % complete uses the WBS rollup's formula from `src/engine/rollup.ts`, applied to all activities. Today that file computes only per-WBS values; a new `projectRollup` adds the project total, and the summary carries it |
| R31 | **Table and Gantt pages.** The left part holds the view's columns; the right part holds the Gantt, with a two-row timescale that fits the span from the earliest start to the latest finish (baseline included) to the page width. Bars, progress fill, critical colour, baseline bars, WBS summary bars and the status-date line follow the screen rules. The column header and timescale repeat on every page. A legend on the last page explains the bar kinds. Colours come from the light theme's tokens, whatever theme is on screen |
| R32 | The PDF is vector. The Gantt is drawn by the existing renderer code through `PdfDraw2D`, a `Draw2D` over `jspdf`. Text uses an embedded sans font under the SIL Open Font License that covers Turkish (ğ, ş, ı, İ, ç, ö, ü), vendored under `vendor/fonts/` with its licence file |
| R33 | `jspdf`, `PdfDraw2D`, the layout code and the font load only when the user exports (a dynamic import). Exporting shows progress in the dialog and never freezes the page for more than about 100 ms at a time (pages are built in chunks). A failure shows "The PDF couldn't be created. Try again, or export fewer rows." |

### 4.12 Production readiness (R34–R36)

| # | Rule |
|---|---|
| R34 | A public page `/privacy` ("Privacy notice") opens without signing in, as a route next to `/sign-in` in `src/app/router.tsx`. It is linked from the sign-in page, as a "Privacy notice" link after the card's closing paragraph (`AuthCard` has no footer slot), and from the account menu (`UserMenu`, after "Documentation"). Its text is a draft written by us in English and Turkish (KVKK notices must be understandable to Turkish data subjects), covering the data we store, where (EU, Frankfurt), why, for how long, the rights under KVKK article 11 and GDPR, and a contact placeholder. While the constant `PRIVACY_NOTICE_APPROVED` is `false`, the page shows the banner "Draft. This notice hasn't been approved yet." The owner must have the text checked by İTÜ's data-protection contact [VERIFY] (D12) |
| R35 | `docs/runbooks/production.md` gains the new migration under step 4 and a new step "Before inviting people outside the lab": privacy notice approved and `PRIVACY_NOTICE_APPROVED` set; Google OAuth consent screen published; SMTP sender verified; backups checked |
| R36 | `docs/guides/update-cycle.md`: a short guide in English that walks through §1.1 using the app's own labels, for new users |

## 5. Architecture

### 5.1 Engine (`src/engine/`, pure TypeScript)

- `progress-update.ts`: `progressAsPlanned(document: ScheduleDocument, activityIds: readonly string[] | 'all', statusDate: WallClock): ProgressAsPlannedResult`, where `ProgressAsPlannedResult = { changes: Record<string, ProgressChanges>; counts: { completed: number; inProgress: number; unchanged: number } }` (R11). It reads the shown dates of `document` as given; it never calculates.
- `ComputedScheduleSummary` gains `statusDate?: WallClock | null`, the status date the solve used (`solve` sets it). An older stored summary without it counts as matching. R2's notice and R27's staleness check read it. The document's `schemaVersion` stays 1 because the field is optional.
- `src/features/schedule/commands.ts` gains `{ type: 'applyProgressUpdate'; statusDate: WallClock; changes: Record<string, ProgressChanges> }`. It sets `settings.statusDate` and every activity's changes as one undo step, and it is stale. Undo history has no grouping, so a batch has to be a single command.
- `compare.ts`: `compareSchedules(current: ScheduleDocument, other: ScheduleDocument): ScheduleComparison`, where `ScheduleComparison = { activities: Record<string, ActivityComparison>; added: number; removed: number; duplicateCodes: number; baselineFinish: WallClock | null; forecastFinish: WallClock | null; finishVariance: number | null }` and `ActivityComparison = { baselineStart: WallClock | null; baselineFinish: WallClock | null; startVariance: number | null; finishVariance: number | null }`. Variances are in working minutes (R15–R18).
- Both use `calendar.ts` (`workingMinutesBetween`, made signed if needed) and the same shown-date rule as `activityDisplayDates`. That rule moves to a pure module both sides may import (`src/data/schedule-dates.ts`), so the engine never imports from `src/features`.
- `ProgressChanges` moves to `src/data/schedule-types.ts` for the same reason.
- `protocol.ts`, `worker.ts`, `in-thread.ts` and `client.ts` gain the two requests, `progressAsPlanned` and `compare`.

### 5.2 Data (`src/data/`, `supabase/`)

- `DataRepository.startScheduleUpdate(input: StartScheduleUpdateInput): Promise<Schedule>`, where `StartScheduleUpdateInput = { scheduleId: ID; name: string; code: string; statusDate: ISODate; updateNumber: number; makeCurrent: boolean }`. Implemented in the mock (`MockRepository`, `schedule-rules.ts`) and the Supabase adapter; covered by `runRepositoryContract`.
- Migration `supabase/migrations/<ts>_r1_schedule_updates.sql`: `public.start_schedule_update(...)`, security definer like `copy_schedule`, with explicit grants. pgTAP `supabase/tests/14_schedule_updates.test.sql`. `npm run db:types` in the same commit.
- `useScheduleDocument` applies R1 and returns `statusDateChanged`.

### 5.3 Hooks (`src/hooks/`)

- `useScheduleComparison(schedule, document, compareWithId)` loads the compared document read-only and runs `compare` in the worker; its query keys come from `query-keys.ts`.
- `useCompareChoice`, `useGridView` and `useScheduleFilters` read and write local storage through `storage.ts`.
- `useStartScheduleUpdate()` is the mutation for R21.
- `useScheduleEngine().progressAsPlanned` calls the engine client (plan Task 5; no separate hook).

### 5.4 Features

- `src/features/schedule/`: `grid-views.ts`, `filters.ts`, `selection.ts`, `progress.ts` (extended per §4.2–§4.3), `UpdateProgressDialog.tsx`, `CompareWithSelect.tsx`, `FilterMenu.tsx`, and inline editors in `InlineCellEditor.tsx` for a date and a select.
- `src/features/files/NewUpdateDialog.tsx` opens through `useDialogs().openDialog('newUpdate', { scheduleId })` (rule 5).
- `src/features/report/`:
  - `report-model.ts`: pure; computes the summary figures and splits rows and columns into pages for a paper size.
  - `pdf-draw2d.ts`: `PdfDraw2D implements Draw2D`.
  - `render-report.ts`: draws the pages, using the Gantt renderer.
  - `export-pdf.ts`: the dynamic-import entry.
  - `ExportPdfDialog.tsx`.
- ESLint: `jspdf` may be imported only in `src/features/report/pdf-draw2d.ts` and `render-report.ts`, and these modules only through the dynamic import in `export-pdf.ts`.
- The Gantt theme gains `baseline`.
- `src/pages/PrivacyPage.tsx` is a public route.

### 5.5 Dependencies

- `jspdf` at the latest release when the task starts (4.2.1 on 2026-12-03), pinned exactly, with `npm audit` clean for it.
- One OFL font, vendored with its licence.
- Nothing else.

## 6. Testing and verification

- **Unit and property tests**
  - The engine functions run in all 4 time zones, with fast-check properties:
    - `progressAsPlanned` never sets an actual date after the status date and never changes completed activities.
    - Comparing a schedule with itself gives zero variances.
    - Variance signs follow R17.
  - The pure modules have table tests: R5–R10 in `progress.ts`, filters, views, selection and report pagination.
- **Component tests**
  - The new dialogs, the grid's progress editors (including every error string in R7), the Filter menu, Compare with and Export PDF.
- **Contract, database and integration**
  - `startScheduleUpdate` in `runRepositoryContract`, pgTAP for the RPC, and an integration test on the local stack.
- **End to end**
  - S5 (mock), S6 (Supabase) and S8.
- **Manual checks for the owner**

| # | Check |
|---|---|
| V1 | A real P6 XER with progress: in-progress activities show the same % as in P6 |
| V2 | The exported A3 and A4 PDFs open in Acrobat and a browser viewer; Turkish names render; nothing overlaps |
| V3 | A PDF of a schedule with about 2,000 activities takes under 10 s on the owner's machine |
| V4 | One full update cycle from §1.1 on a real file feels quicker than doing the same in P6 (owner's judgement) |

## 7. Delivery outline (detailed in the plan)

About 18 test-first tasks, one commit each:

1. Status date: the R1–R3 rules in the loader, the editor and Schedule details.
2. The XER duration % (R4) and the goldens.
3. Progress rules R5–R10 in `progress.ts`, wired into the Details panel and the Gantt drag.
4. `src/data/schedule-dates.ts`, plus moving `ProgressChanges`.
5. Engine `progressAsPlanned` and its worker request.
6. Engine `compareSchedules` and its worker request.
7. Grid views and the progress columns (read-only).
8. Inline progress editors (R7–R10).
9. Multi-select (R25) and multi-delete.
10. The Update progress dialog (R11–R13).
11. Compare with, comparison loading, and the baseline columns (R14–R18).
12. Gantt baseline bars (R26) and the `--gantt-baseline` token.
13. The Filter menu (R23).
14. The `start_schedule_update` migration, both adapters and the contract.
15. The New update dialog and the open-in-Edit flow (R19–R22).
16. `PdfDraw2D`, the font, the lazy chunk and the `check:workers` extension.
17. The report model, rendering and the Export PDF dialog (R27–R33), plus the S5 e2e test.
18. The privacy page, the runbook and the user guide (R34–R36), and the verification notes.

## 8. Left to the builder

- The exact layout of the PDF: margins, font sizes and column widths. It must still fit R29–R31.
- How the editor receives the open-in-Edit request after R22: route state or a search parameter.
- Icon choices from lucide.
- How the Gantt renderer is split so a page viewport can reuse it.
- Test fixture shapes.

## 9. Decisions log

| # | Decision | Why |
|---|---|---|
| D1 | **Owner, 2026-12-03:** P6/MSP-level capability; stand out through ease of use and analyses that give insight | Product positioning |
| D2 | **Owner, 2026-12-03:** no student or instructor user type; the users are construction professionals | Corrects the earlier "lab students" framing |
| D3 | **Owner, 2026-12-03:** four pieces, built in the order 1 → 2 → 3, with parity alongside; this spec is piece 1 | Analyses need the update series; planning support needs a data-source decision first |
| D4 | **Owner, 2026-12-03:** the analyses wanted are delay analysis, critical-path change and S-curve deviation. Our default for piece 2 is period-to-period slip analysis for managers; claim-grade methods may become a later module. The owner hasn't ruled on that default | Recorded so piece 2 starts from it |
| D5 | Our call (the owner handed us the how, with ease of use first): the PDF is built in the browser with `jspdf` (§3.1 A). The roadmap's headless Chromium is set aside for this release | One click, same output everywhere |
| D6 | Our call: the schedule row's status date wins (§3.2 A, R1–R3) | Fixes the files-page bug and lets R21 set the date in the database |
| D7 | Our call: % edits follow the % type as in P6. Physical % no longer drives remaining duration (R5). This changes P4 core D13 for physical % only | P6 users expect it; D13's status and actual-date rules stay |
| D8 | Our call: variances use P6's sign (negative = later than baseline), in working days on the activity's calendar (R17) | Professionals read P6 reports this way |
| D9 | Our call: comparison matches activities by code, trimmed and case-insensitive (R15) | Codes survive both in-app copies and re-imports from P6 |
| D10 | Our call: "as planned" progress uses the shown dates and sets both % values (R11) | Matches P6's Update Progress in effect, whatever the % type |
| D11 | Our call: three fixed grid views instead of a column chooser (R24) | Covers the update job in one click |
| D12 | Our call, to be verified by the owner: the privacy notice is a bilingual draft behind a "Draft" banner until approved (R34) | KVKK notices must be understandable to Turkish users; legal text needs the university's review |
| D13 | Our call: a single RPC creates the next update (R21) | No half-made updates |
| D14 | Our call (builder check 2026-12-03): Update progress takes the new status date and works from the dates as last calculated, as P6's Update Progress does. A status-date change that the loader adopts (R2) never auto-calculates, and the new-update flow progresses before any calculation (R11, R12, R22) | Otherwise a schedule calculated with the new status date has nothing before that date left to progress |
| D15 | Our call (builder check): a `null` duration % is derived when a document loads, not only at import (R4) | Schedules imported before this release, and their copies, are corrected without a re-import |
| D16 | Our call (builder check): actual dates are compared with the status date by exact time, and the error shows the time (R7) | Same rule as the engine and the existing D13 helper; the status date is the start of its day |
| D17 | Our call (builder check): opening shared schedules for non-members stays out of this release (R14, R27) | Today they can't open the schedule at all; comparing would also widen access to unshared schedules |
| D18 | Our call (builder check): Export PDF calculates first when the dates are stale and never prints stale dates (R27) | The report goes to clients and management |
