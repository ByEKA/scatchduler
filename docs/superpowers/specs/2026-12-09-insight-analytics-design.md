# Release 2 — Insight Analytics — Design Spec

| | |
|---|---|
| **Date** | 2026-12-09 |
| **Status** | Approved by the owner on 2026-12-10 ("devam"). On 2026-12-09 the owner asked us to go ahead without the design questions, so every choice of the how is our call (D3–D19), listed for the owner to check. A builder check ran on 2026-12-09, and its questions became D15–D19 |
| **Builds on** | `main` at 42fe307: Release 1 spec `2026-12-03-update-cycle-report-design.md` (§4.5 comparison, §4.6 new update, §4.11 PDF report), P4 core spec `2026-11-20-phase4-core-design.md` (engine, rollup), P3 core spec `2026-11-05-phase3-core-design.md` (R7 update numbers, schedule tags) |
| **Plan** | `docs/superpowers/plans/2026-12-09-insight-analytics.md` (15 tasks; its "Calls this plan makes" section lists where it makes the rules precise) |
| **Numbering** | This spec's G, S, R, V and D numbers are its own and start at 1. "Release 1 R…" refers to the Release 1 spec |
| **Readers** | Implementer and product owner |
| **Language** | UI copy, code and docs in English |

---

## 1. Intent

**Piece 2 of four (Release 1 D3).** The app should match Primavera P6 and Microsoft Project and stand out through ease of use and analyses that give the planner insight (Release 1 D1). The analyses the owner works with are delay analysis, critical-path change and S-curve deviation (owner, 2026-12-03, D1). Release 1 made each periodic update its own numbered version. This release reads that version series and answers, on one page and in plain sentences, the three questions a project manager has after every update:

1. **How far did the finish move this period, and why?** Was it slower progress, or changes to the plan?
2. **What drives the finish now?** Which activities joined or left the critical path, and where is float being used up?
3. **Are we where the plan said we would be?** Actual progress against the baseline's S-curve, in percentage points and in days.

**Who sees it.** We asked who the owner shows these results to. The owner went ahead without answering (D2). Our assumption is the monthly report to management and the client, so the analysis exports as a PDF as well (R32).

**Why it stands out** [VERIFY]. P6 draws S-curves from resource units and costs and compares a schedule with up to three baselines at a time. Microsoft Project compares with one baseline at a time. Neither shows a finish trend across all updates, or splits a period's slip into progress and plan changes. Planners do that by hand in Excel or buy a separate analytics product.

### 1.1 The analysis as the user lives it

1. **Update.** The user finishes an update as in Release 1 §1.1 and saves it. The project's primary baseline and its numbered updates form the **series** (R1).
2. **Dashboard.** The user opens the project's **Dashboard**. **Overview** shows the key figures for the latest period and five or six sentences such as "The forecast finish moved 9 days later from UP-03 to UP-04, to 12 Jun 2027." It also shows the finish date trend across all updates.
3. **Delays.** This tab shows how the finish moved in each period (a waterfall chart). For the chosen period it splits the movement into progress and plan changes, and lists the activities that moved, each with tags such as "Started late" or "Logic changed".
4. **Critical path.** This tab lists what joined and what left the critical path in the period, and the activities losing the most float.
5. **Progress.** This tab draws the S-curve: the baseline's early and late curves, the actual progress at each update, and the forecast. It shows how far behind the plan the project is, in points and in days, and lists the activities due by the status date that aren't finished.
6. **Report.** **Export PDF** downloads the analysis report for the chosen period.

## 2. Goals, success criteria, non-goals

### 2.1 Goals

| # | Goal |
|---|---|
| G1 | The series of a project's versions is chosen automatically, and the page explains what is in it and what is left out (R1–R4) |
| G2 | Every figure reads the dates the user sees, as Compare and the PDF report do, and never dates that are out of date (R2, R5–R6, R35) |
| G3 | Delay analysis by period: the finish movement per period, its split into progress and plan changes, and the activities that moved, with their changes (R7–R14) |
| G4 | Critical-path change by period: joined, left and still critical, and float erosion (R15–R17) |
| G5 | S-curve deviation: planned early and late curves, actual points, a forecast, the deviation in points and days, and BEI (R18–R22) |
| G6 | One dashboard page that a manager understands without training, with plain-language sentences (R23–R31) |
| G7 | A one-click analysis PDF fit to send (R32–R33) |

### 2.2 Success criteria (all must hold)

| # | Criterion | How |
|---|---|---|
| S1 | `npm run check` passes | `npm run check` |
| S2 | The engine analysis functions pass unit and fast-check property tests in all 4 engine time zones. Properties: (a) a member analysed against itself has zero movement, no change tags and no joined or left activities, when it has no overdue work (D22); (b) the movements of consecutive periods add up exactly to the movement from the first member to the last; (c) the two parts of a split add up to the period's movement; (d) every curve is non-decreasing and stays within 0–100; (e) the forecast at the status date equals the actual % | `npm run test:engine:tz` |
| S3 | The chart modules draw headless through a recording `Draw2D` in unit tests, and the pure-module ESLint rule covers them | `npm run check` |
| S4 | A mock e2e test on the seed project "003 Harbor Logistics Hub": open the Dashboard. Overview shows a sentence starting "The forecast finish moved". Delays lists a row tagged "Logic changed". Critical path lists a row under "Joined". Progress shows "Schedule position". Export PDF downloads a file that starts with `%PDF-` and has 4 pages. The seed's "Update 1" (UP-01) gains a stored document for this (§5.2) | `npm run test:e2e` |
| S5 | A Supabase e2e test: after a new update is saved, the Dashboard's series line counts it | `npm run test:e2e:supabase` |
| S6 | `jspdf` stays out of the entry chunk and both workers | `npm run check:workers` |

### 2.3 Non-goals (later pieces or later releases)

- **Claim-grade delay analysis.** No time impact analysis with fragnets, no collapsed as-built, no split of responsibility between owner and contractor, no concurrency, no narrative for a claim. These stay a possible later module (Release 1 D4, D3 here).
- **Cost- or labour-hour-weighted curves and earned value.** They need resources and costs. The XER reader still skips `RSRC` and `TASKRSRC` (roadmap D2; piece 3).
- **Schedule quality checks** (the full DCMA 14-point assessment and a quality tab). Only BEI is included (D12).
- **Storing analysis results** in the database, and analytics across projects (roadmap D4).
- **The owner's S-curve idea** of dragging the curve to redistribute total float (2026-12-01). It gets its own design later.
- **Unsaved edits.** The Dashboard reads saved schedules only.
- Monte Carlo risk analysis (roadmap D1).

## 3. Approaches considered

### 3.1 Where the analysis is computed

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | In the browser, in the engine worker, from the saved documents, cached per schedule revision | No migration and no new server code, and it reads exactly what Compare reads. The cost is that the first open reads every version: mitigated by loading two at a time, caching, and keeping only a small digest per version (R25, §5.3) |
| B | Per-version metrics computed at save and stored in a new table | Opens fastest. But it needs a migration, a backfill of existing versions, recomputation when a rule changes, and imports never opened would have no metrics |
| C | A server function | Puts a second copy of the engine on the server, with compute costs |

A is chosen (D4). B stays possible if V3 fails on real projects.

### 3.2 Delay analysis method

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Period by period on the dates each update shows, with change tags per activity and a "half-step" split of each period's movement into progress and plan changes, estimated with our engine | Answers "how much" and "why" in manager terms with no extra input. The split depends on our engine. A note shows when our engine's finish differs from imported dates (R13) |
| B | Movement and the slipped activities only | Cheaper, but leaves the "why" to the user |
| C | Claim-grade: time impact analysis with fragnets, AACE documentation | Needs delay events, responsibility and a narrative. It is a different product for a different user moment |

A is chosen (D3, D11). The method follows a contemporaneous period analysis with a split ("bifurcated" or "half-step"; AACE RP 29R-03, MIP 3.4 [VERIFY]). The app doesn't claim compliance with it.

### 3.3 S-curve weighting

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Original duration, the weight the project rollup already uses (Release 1 R30) | Works on every schedule today. Each update's actual point equals the "Duration % complete" of its progress report |
| B | Activity count | Simple, but a 1-day task weighs as much as a 60-day one |
| C | Labour hours or cost | The right curve for payments and earned value, but it needs resource import (piece 3) |

A is chosen (D5). The page says what the curve is weighted by.

### 3.4 Charts

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Our own small chart modules drawing through `Draw2D`: a canvas on screen and `PdfDraw2D` in the PDF | One drawing for screen and vector PDF, no new dependency, testable headless (rule 9). We write axes, ticks, legends and tooltips ourselves, for five simple chart kinds |
| B | A chart library on screen, plus a separate SVG-to-PDF path | Quicker on screen. But two renderings must be kept the same, and it adds dependencies |

A is chosen (D6).

### 3.5 Where it lives

The project's **Dashboard** route exists as a placeholder (`docs/product/app-map.md`) and the analyses span versions, so it is the home (D7). A panel in the schedule editor was rejected: it is tied to one open schedule, and the editor is already dense.

## 4. Rules

### 4.1 Version series (R1–R4)

| # | Rule |
|---|---|
| R1 | A project's **series** is its primary baseline as the **reference**, followed by every schedule that isn't archived and has an update number, in update-number order. A schedule that is both the primary baseline and numbered appears once, as the reference. Without a primary baseline, the first numbered update is the reference. Archived schedules and schedules without an update number are left out. The update number decides, so a baseline other than the primary one is in the series only when it has an update number (D20). Help text: "Analyses use the primary baseline and every schedule with an update number." |
| R2 | Each **member** loads read-only through the same loader as Compare (Release 1 R14, R16): viewer mode, nothing stored, and a document never calculated in Calculated mode is calculated in memory. A member that can't be used is left out, and the page says why: "{name} ({code}) is left out: {reason}." The reasons are "it has no activities", "it couldn't be read" and "it couldn't be calculated: {engine message}". **Out-of-date dates are never analysed (D15).** A member in Calculated mode is calculated in memory before it is analysed when its stored calculation was made with another status date than its document's (`computed.statusDate` ≠ `settings.statusDate`), or when it carries the saved-before-calculating marker (R35). The page then notes "{name} was saved before its dates were calculated. The analysis calculates them in memory; open it in Edit mode, calculate and save to keep them." Nothing is stored. A member shown as imported is read as stored: its dates are the source file's. **A member's status date** is its document's `settings.statusDate`. A member whose row status date differs from its document's (Release 1 R1) is analysed at the document's, with the notice "{name}'s dates were calculated with the status date {from}. Open it in Edit mode, calculate and save to analyse it at {to}." When one side has no status date, the notice has its own copy (D26). A member without any status date stays in the finish trend and the periods, but has no point on the progress curve: "{name} has no status date, so it has no point on the progress curve." |
| R3 | The analysis needs at least two usable members; otherwise the empty state of R26 shows. At most 60 members are analysed: the reference and the 59 latest updates, with the notice "Only the reference and the latest 59 updates are analysed." |
| R4 | When a member's status date is earlier than the previous member's, the page notes "Update numbers and status dates disagree: {name} has an earlier status date than {previous name}." The order still follows update numbers |

### 4.2 Shown values and units (R5–R6)

| # | Rule |
|---|---|
| R5 | Every figure reads each member's **shown values**, as the editor and Compare do. **Dates:** `activityDisplayDates`. **Total float, critical and near critical:** the grid's rule, `activityFloat` (the calculated results in Calculated mode; otherwise the imported total float against the schedule's own thresholds, and completed activities are never critical). A P6 schedule shown as imported is therefore critical by total float even when P6 used longest path, because the XER's longest-path flag isn't imported. **Late dates:** the calculated late dates in Calculated mode, otherwise the imported late dates. **% complete:** as the project rollup reads it (`rollup.ts`). **Forecast finish:** a member's latest shown finish (Release 1 R18). Activities match across members by code, trimmed and case-insensitive, first occurrence (Release 1 R15) |
| R6 | **Activity figures** (slip, float) are working time on the later member's activity calendar, as in Release 1 R17. **Project figures** (finish movements, the split, the schedule position) are working time on one **analysis calendar**: the latest member's default calendar, resolved as the solve resolves it. Using one calendar makes the period movements add up exactly to the total. Both are shown in days with the calendar's hours per day (`formatWorkingDays`) and signed as in P6: negative means later or behind. When the analysis calendar has no working time, project figures show "—". Sentences (R29) use words ("later", "earlier") rather than signs |

### 4.3 Periods and the finish trend (R7–R9)

| # | Rule |
|---|---|
| R7 | A **period** is a pair of members, **From** before **To** in the series. The page header has one period picker ("From", "To"). It lists members as "{name} ({code}) · {status date}" and applies to every tab. The default is the last two members. Choosing a From at or after To moves To to the member after From. The period is kept in the URL (`?from={scheduleId}&to={scheduleId}`); an unknown id falls back to the default |
| R8 | A period's **finish movement** is the working time from To's forecast finish to From's forecast finish, on the analysis calendar (negative = later). The **movement since the reference** is the same with From = the reference |
| R9 | **Finish date trend** (Overview). The x axis is the series in order, one evenly spaced category per member, labelled with its code and status date. The y axis is dates. It shows three things. **Forecast finish:** one point per member, joined by a line. **Baseline finish:** the reference's forecast finish, as a dashed horizontal line. **Milestones**, if chosen: one line each, through the milestone's shown date in each member (start for a start milestone, finish for a finish milestone); a member without it breaks the line. The "Milestones" picker lists the latest member's milestones as "{code} {name}", up to 8. The choice is kept per user and per project in local storage. The default is all milestones when the latest member has 6 or fewer, otherwise none |

### 4.4 Delay drivers (R10–R12)

| # | Rule |
|---|---|
| R10 | **Change tags.** For a period, each activity of To (WBS summaries left out) gets the tags that apply, compared with its match in From. Times compare exactly, as Release 1 D16 does. **"Added":** no match in From. **"Started late":** From's shown start is before To's status date, and in To the activity hasn't started or its actual start is later than From's shown start. **"Finished late":** From's shown finish is before To's status date, and in To the activity isn't completed or its actual finish is later than From's shown finish. **"Duration changed":** the original duration differs. **"Logic changed":** its predecessors differ: a predecessor (by code) added or removed, or a relationship's type or lag changed. **"Constraint changed":** the primary or secondary constraint's type or date differs. **"Calendar changed":** its calendar's name differs. From's activities without a match in To are **removed** |
| R11 | **Change counts** above the table: "{a} added · {r} removed · {d} duration changes · {l} logic changes · {c} constraint changes · {k} calendar changes · {s} started late · {f} finished late". Each count except removed is a toggle. With one or more toggles on, the table lists every To activity (WBS summaries left out) that has any chosen tag, instead of R12's default rows, and "Critical activities only" switches off; the user can switch it back on (D19). "{r} removed" opens a list of the removed activities (code, name) |
| R12 | **Drivers table** ("Activities that moved"). The rows are To's activities (WBS summaries left out) that are critical in To, or whose finish slipped (slip < 0), or that are Added. **Columns:** "Code", "Name", "Finish before" (From's shown finish), "Finish now" (To's), "Slip" (working time from To's finish to From's, on To's activity calendar; "—" for Added), "Critical" ("Yes" or empty), "Changes" (the tags). **Sort:** critical first, then slip ascending, then code. **Filter:** a "Critical activities only" switch, on by default. **Size:** at most 500 rows, then "Showing 500 of {n}." **Row action:** "Show in schedule" (R28) |

### 4.5 Progress and plan changes (R13–R14)

| # | Rule |
|---|---|
| R13 | **Split** of the chosen period's movement. (1) **A\*** is From calculated by the engine with From's settings. (2) **H** is From with To's progress inserted, and nothing of To's plan (D17). For every activity matched in To: **in progress or completed in To** → To's status, actual start, actual finish, remaining duration and both % values; **not started in To** → not started, no actual dates, remaining duration = From's original duration, both % values 0. H also takes To's status date, or keeps From's when To has none (D23). From's activities without a match keep their own progress, and To's activities without a match aren't added. (3) **H\*** is H calculated with From's settings. (4) **Progress** = working time from H\*'s finish to A\*'s finish, on the analysis calendar. A calculated finish is the latest early finish over the activities the engine calculated, level of effort included; WBS summaries are left out (D23). **Plan changes** = the period's finish movement (R8) − Progress, so the two always add up to the movement. **Shown as** "Progress {p} · Plan changes {r}" with a stacked bar, and the muted line "Estimated with this app's calculation." **Notes.** When A\*'s project finish differs from From's forecast finish by more than one day of the analysis calendar (typically a member shown as imported), a note reads "This app calculates {From name}'s finish {n} days {earlier\|later} than the dates it shows, so the split is approximate." When A\* or H\* fails, the split reads "The split isn't available: {engine message}." Nothing is stored |
| R14 | The split is computed only for the chosen period, on demand, and cached by both members' revisions |

### 4.6 Critical-path change (R15–R17)

| # | Rule |
|---|---|
| R15 | For a period, compare the critical sets (R5) of From and To. **"Joined":** critical in To but not critical in From, or Added; the reason reads "Added" or "Now critical". **"Left":** critical in From but not in To; the reason reads "Completed" (completed in To), "Removed" (no match in To) or "No longer critical". **"Still critical":** critical in both |
| R16 | A segmented control switches between "Joined ({n})", "Left ({n})" and "Still critical ({n})". Each list has the columns "Code", "Name", "Float before", "Float now", "Finish now" and "Reason"; "Still critical" has no Reason column. "—" stands for a value that doesn't exist (a float before for an added activity, anything now for a removed one). A summary line reads "Critical activities: {before} → {now} · {j} joined · {l} left". Rows offer "Show in schedule" |
| R17 | **Float erosion:** the 20 activities matched in both members and not completed in To whose total float fell the most (now − before < 0), most negative first. The columns are "Code", "Name", "Float before", "Float now", "Change" and "Critical", and each row has "Show in schedule" on To (D30). The chart "Critical activities by update" shows stacked bars per member: critical, and near critical, counting activities that aren't completed |

### 4.7 Progress curves and deviation (R18–R22)

| # | Rule |
|---|---|
| R18 | **Weight.** An activity's weight is its original duration in minutes, as in the project rollup. WBS summaries are left out, and activities with no original duration weigh nothing. The curve's unit is duration-weighted % complete. The Progress tab says "Weighted by original duration. Curves weighted by labour hours or cost will follow resource import." |
| R19 | **Planned curves**, from the reference. **Early:** P(t) = Σ wᵢ fᵢ(t) / Σ wᵢ, where fᵢ(t) is the share of working time on the activity's calendar between its shown start and shown finish that has passed at t. It is 0 before the start and 1 from the finish; an activity whose start equals its finish steps from 0 to 1 at the finish. **Late:** the same with the shown late dates; an activity without late dates uses its shown dates. When no activity of the reference has late dates, the late curve is hidden, with the note "The baseline has no late dates. Calculate it to see the late curve." **Sampling:** at 00:00 of each day, from the earliest shown start of the reference and the members to the latest of the reference's late finish and To's forecast finish; the range also takes in the reference's late starts and the start and end of every planned span, so both planned curves run from 0 to 100 inside it (D24). Spans longer than 4,000 days are sampled weekly. Values at status dates are computed exactly, not read off the samples |
| R20 | **Actual points:** for each member with a status date, its project % complete (the rollup's `percentComplete`) at its status date, joined in series order. These are exactly the "Duration % complete" figures of each update's progress report |
| R21 | **Forecast**, from To: from To's status date S onwards, F(t) = Σ wᵢ (pᵢ + (1 − pᵢ) gᵢ(t)) / Σ wᵢ over To's activities. Here pᵢ is the activity's % complete / 100 as the rollup reads it, and gᵢ(t) is the share of working time between max(S, shown start) and the shown finish that has passed at t. It is drawn dashed, from S to To's forecast finish. It starts at To's rollup % complete plus the forecast's movement at S, so it starts on the actual point, and no sample after S is lower (D24) |
| R22 | **Deviation at S.** The figures are "Planned (early)" P(S), "Planned (late)", "Actual" (A), "Difference" (A − P(S), in points to one decimal, signed: "−8.4 pts") and "Schedule position". **Schedule position:** T is the earliest time at which P(T) ≥ A; the position is the working time from S to T on the analysis calendar, so it is negative when behind and positive when ahead. **BEI** (baseline execution index, the DCMA check [VERIFY]): it counts tasks and milestones (not level of effort or WBS summaries) matched between the reference and To. Due = those with a reference shown finish at or before S. Finished = those completed in To, whatever their reference finish, so an activity finished early counts and BEI can exceed 1.00 (D18). BEI = finished / due, to two decimals, with "{finished} finished · {due} due" (hidden when due is 0). The table "Due but not finished" lists the due activities that aren't completed in To: "Code", "Name", "Baseline finish", "Finish now", "Status", at most 200 rows. A per-member table under the chart (also the chart's table view) has the columns "Schedule", "Status date", "Planned (early)", "Planned (late)", "Actual", "Difference" and "Schedule position" |

### 4.8 Dashboard page (R23–R28)

| # | Rule |
|---|---|
| R23 | The project **Dashboard** (`/w/:workspaceId/p/:projectId/dashboard/:tab?`) replaces its placeholder. The tabs are "Overview" (`overview`, the default), "Delays" (`delays`), "Critical path" (`critical-path`) and "Progress" (`progress`). Every workspace role can open it; it never writes. The heading stays "{project name} · Dashboard" |
| R24 | **Header.** The series line reads "{reference name} and {n} updates · latest {name}, status date {date}". The "Schedules" button opens a popover listing every member (name, code, status date, tags) and every schedule left out with its reason (R2). The header also holds the period picker (R7) and "Export PDF" (R32) |
| R25 | **Loading.** "Reading schedules {i} of {n}…" with a progress bar. Members load at most 2 at a time. Each member's digest (§5.1) is cached by its id, revision and status date, so switching tabs or periods doesn't reload. Only the schedule list failing fails the page: "The schedules couldn't be loaded." with "Retry" |
| R26 | **Empty state** (fewer than two usable members). The heading reads "Nothing to analyse yet" and the text "Analyses compare a project's baseline with its updates. Mark the primary baseline and give each update an update number in Schedule details, or start the next update with New update." The button "Open files" goes to the project's files page |
| R27 | **Overview.** **Tiles**, each a label, a value and a sub-line: "Forecast finish" ({date}; "{n} vs baseline"); "Period" (the finish movement; "{from code} → {to code}"); "Progress" ("{A} %"; "Plan {P} %"); "Schedule position" ({n}; "vs baseline plan"); "BEI" ({x}; "{finished} finished · {due} due"); "Critical activities" ({n}; "{j} joined · {l} left"). **Then** "What changed" (the R29 sentences) and the "Finish date trend" chart with the Milestones picker |
| R28 | **"Show in schedule"** opens that member in the schedule editor in View mode, with the activity selected and scrolled into view. The link is named "Show in schedule: {code}" (D29). Stored filters that would hide the activity are off while the link is open, with a notice (D28) |

### 4.9 Plain-language sentences (R29)

"What changed" shows these sentences in this order. Each sentence shows only when its data exists. Days are whole working days on the analysis calendar, written "1 day" / "{n} days". Dates use the app's date format.

| # | Sentence |
|---|---|
| 1 | "The forecast finish moved {n} days later from {from code} to {to code}, to {date}." · "…moved {n} days earlier…" · "The forecast finish didn't move from {from code} to {to code} ({date})." |
| 2 | (split available, movement not 0) "Progress moved it {n} days later and plan changes {m} days earlier." Each part reads "{n} days later", "{n} days earlier" or "didn't move it" ("Progress didn't move it and plan changes moved it 3 days later.") |
| 3 | "It is {n} days later than the baseline finish ({date})." · "…earlier than…" · "It matches the baseline finish ({date})." |
| 4 | (j ≥ 1) "{j} activities joined the critical path, among them {code} {name}." The named activity is the joined one with the most negative slip, then the lowest code. With j = 1: "1 activity joined the critical path: {code} {name}." |
| 5 | "Progress ({A} %) is {x} points behind the baseline plan, where the plan was on {T date}." · "…ahead of the baseline plan…" · "Progress ({A} %) is on the baseline plan." (on plan: \|difference\| < 0.05 points) |
| 6 | (due ≥ 1) "By the status date {due} activities were due and {finished} are finished (BEI {x})." With due = 1: "By the status date 1 activity was due and {finished} are finished (BEI {x})." |

The sentences are fixed templates filled with computed numbers. No generated text, and nothing leaves the browser (D13).

### 4.10 Charts (R30–R31)

| # | Rule |
|---|---|
| R30 | Charts are pure modules that draw through `Draw2D`: on a canvas on screen, through `PdfDraw2D` in the PDF. **Each chart has** a title, axis labels with units, a legend, and a "Table" toggle that shows the same data as an HTML table, for screen readers and copying. Pointer hover and keyboard focus (arrow keys move between points) show a tooltip with the nearest point's values. **New tokens** (light and dark values): `--chart-plan`, `--chart-plan-late`, `--chart-actual`, `--chart-forecast`, `--chart-reference`, `--chart-later`, `--chart-earlier`, `--chart-grid`. `check:contrast` checks them as non-text (3:1 against the card background). **Series never differ by colour alone:** line style (solid or dashed) and point markers differ too. The PDF uses the light values |
| R31 | **The charts.** (a) **Finish date trend** (R9). (b) **Finish movement by update** (Delays): a waterfall over the series. Each period's bar runs from the cumulative movement before it to the cumulative movement after it, relative to the reference's finish. Later is `--chart-later` and earlier `--chart-earlier`, with value labels such as "−5 d". The chosen period is outlined: every bar from the member after From through To (D27). (c) **Progress split** (Delays): one stacked horizontal bar (R13). (d) **Critical activities by update** (R17). (e) **Progress curve** (Progress): early and late lines with the band between them filled at 15 % alpha, actual as a line with point markers, forecast dashed, and a vertical status-date line in `--gantt-status-line` |

### 4.11 Analysis PDF (R32–R33)

| # | Rule |
|---|---|
| R32 | **Export PDF** on the Dashboard opens a dialog. "Paper" is "A4 landscape" (default) or "A3 landscape". "Pages" are checkboxes, all checked, at least one required: "Overview", "Delays", "Critical path", "Progress". **Pages:** Overview has the tiles as a table, the sentences and the finish trend. Delays has the waterfall, the split with its "Estimated with this app's calculation." line and any R13 note, the change counts and the first 25 rows of the drivers table with "Critical activities only" on. Critical path has the summary line, up to 25 Joined and 25 Left, and the float erosion table. Progress has the curve, the deviation figures and the per-member table. All pages use the period chosen on the page. **Header and footer** as Release 1 R29, but the header's second line reads "Analysis of {n} schedules · {from code} → {to code}" and the status date is To's. **File name:** `{project code}_analysis_{To status date}.pdf` (`nodate` without one). The buttons, the progress display and the failure copy follow Release 1 R28 and R33 |
| R33 | The analysis report loads with the existing lazy report chunk (Release 1 R33). `jspdf` stays out of the entry chunk and the workers |

### 4.12 Documentation (R34)

| # | Rule |
|---|---|
| R34 | **New guide:** `docs/guides/insight-analytics.md` explains the series, each tab and the PDF, using the app's labels, and says plainly what the split and the curves are based on. **Existing guide:** `docs/guides/update-cycle.md` gains a last step, "Review the dashboard". **Also updated:** `CLAUDE.md` (status and sources of truth) and `docs/HANDOFF.md` |

### 4.13 Saved before calculating (R35)

| # | Rule |
|---|---|
| R35 | Today the editor's "needs calculating" state is lost on save. New imports start with Auto-calculate off, so a saved update can hold progress next to dates calculated before it. **From this release:** saving while the editor's dates need calculating writes the stored summary with the marker `savedStale: true`; a solve never sets it. When a schedule with the marker opens in the editor, the editor starts in its existing "needs calculating" state without calculating (as Release 1 R2 does for a status-date change). Calculating clears it, and so does saving after a calculation. R2 uses the marker |

## 5. Architecture

### 5.1 Engine (`src/engine/analysis/`, pure TypeScript)

- **`digest.ts`:** `versionDigest(document: ScheduleDocument): VersionDigest`. It holds everything the period and trend figures need, so the full document can be dropped once the digest exists:
  - `statusDate`, `forecastFinish`, `percentComplete` (the project rollup's), `calendars`, `defaultCalendarId`.
  - One `DigestActivity` per code key (first occurrence): `key`, `code`, `name`, `type`, `status`, `calendarId`, `calendarName`, `originalDuration`, `remainingDuration`, `percent` (as the rollup reads it), `actualStart`, `actualFinish`, `start`, `finish`, `lateStart`, `lateFinish`, `totalFloat`, `isCritical`, `isNearCritical`, `constraintKey` (`string | null`, both constraints) and `predecessorKeys` (sorted strings of predecessor code key, type and lag minutes).
- **`period.ts`:** `analyzePeriod(from: VersionDigest, to: VersionDigest, analysisCalendar: ScheduleCalendar): PeriodAnalysis`. It returns the movement (R8), the activities with their tags, slips and floats (R10, R12), the removed activities, the counts (R11), the critical change (R15) and the float erosion (R17).
- **`split.ts`:** `splitPeriod(from: ScheduleDocument, to: ScheduleDocument, analysisCalendar: ScheduleCalendar, calculatedAt: ISODateTime): PeriodSplit`, where `PeriodSplit = { ok: true; progress: number; planChanges: number; engineFinishGap: number | null } | { ok: false; message: string }` (R13). It calls the engine's own solve.
- **`curves.ts`:** `progressCurves(input: { reference: ScheduleDocument; to: ScheduleDocument; points: ReadonlyArray<{ scheduleId: string; statusDate: WallClock; percentComplete: number }>; analysisCalendar: ScheduleCalendar }): ProgressCurves`. It returns the samples (`t`, `early`, `late | null`, `forecast | null`), `hasLateDates`, the deviation (R22), BEI and the due-but-not-finished list.
- **Worker:** `protocol.ts`, `worker.ts`, `in-thread.ts` and `client.ts` gain four requests: `versionDigest`, `analyzePeriod`, `splitPeriod`, `progressCurves`.
- **Moved to `src/data/schedule-dates.ts`:** `activityFloat`, from `src/features/schedule/rows.ts`, and a new `activityLateDates`, so the engine never imports from `src/features`. `rows.ts` and `filters.ts` then import `activityFloat` from there.

### 5.2 Data

- **No migration** and no change to `DataRepository`.
- **`ComputedScheduleSummary`** gains `savedStale?: true` (R35). The field is optional, so `schemaVersion` stays 1, as with Release 1's `statusDate`. `useScheduleEditor`'s save writes it, and its load reads it.
- **Seed:** `makeSeedScheduleDocument` gains an `update1` variant. The seed's "Update 1" (UP-01) stores it, so the series is Baseline → UP-01 → UP-02. Between UP-01 and UP-02 the seed must give S4 what it checks: the forecast finish moves later; at least one activity is tagged "Logic changed", one "Duration changed" and one "Started late"; at least one activity joins the critical path; and at least one finish milestone exists.

### 5.3 Hooks (`src/hooks/`)

- **`useAnalysisSeries(projectId)`** returns `{ status, members, leftOut, notices, progress: { done, total } }`. It picks the series (R1), loads members two at a time through the schedule loader, and asks the engine for each digest. The plan factors a non-hook `loadScheduleDocument` out of `useScheduleDocument` for this. Documents read only for a digest aren't kept in the query cache.
- **The tab hooks:** `usePeriodAnalysis(from, to)`, `usePeriodSplit(from, to)` and `useProgressCurves(reference, to, points)`. The last two keep the full documents they need: From, To and the reference.
- **`useMilestoneChoice(projectId)`** (local storage through `storage.ts`) and **`useAnalysisPeriod()`** (URL search params).
- **Query keys** live in `query-keys.ts` and pin schedule ids, revisions and status dates.

### 5.4 Features

- **`src/features/analytics/charts/`**, pure: `scale.ts` (linear and date scales, tick selection), `axes.ts`, `line-chart.ts`, `bar-chart.ts` (waterfall, stacked and horizontal) and `chart-theme.ts` (tokens, with a light theme for the PDF). ESLint treats them like the pure Gantt modules (rule 9).
- **Screen components:**
  - `ChartCanvas.tsx`: canvas, resize, tooltip, keyboard focus, Table toggle.
  - `insights.ts`: pure; builds the R29 sentences.
  - `DashboardHeader.tsx`, `PeriodPicker.tsx`, `MilestonePicker.tsx`.
  - `OverviewTab.tsx`, `DelaysTab.tsx`, `CriticalPathTab.tsx`, `ProgressTab.tsx`.
  - `ExportAnalysisDialog.tsx`.
- **The page:** `src/pages/DashboardPage.tsx` replaces the placeholder route, with the optional `:tab` segment.
- **The PDF:** `src/features/report/render-analysis-report.ts` reuses the Release 1 page frame (header, footer, pagination) and `PdfDraw2D`, and loads through `export-pdf.ts`. The ESLint rule that limits `jspdf` imports is extended only if this module needs `jspdf` directly.

### 5.5 Dependencies

None.

## 6. Testing and verification

- **Engine:**
  - Table tests for every rule in §4.2–§4.7.
  - The fast-check properties of S2, run in all 4 time zones.
  - Split tests on hand-built pairs: slower progress alone moves the finish (plan changes 0); a logic change alone does (progress 0); a longer original duration on a not-started activity alone does (progress 0, D17).
- **Editor:** R35, saving while the dates need calculating stores the marker, and reopening starts in "needs calculating" without calculating.
- **Charts:** a recording `Draw2D` checks the axes, series, markers, labels and the waterfall's cumulative bars.
- **Components:** each tab with fixtures, including the empty state, the left-out notices, the period picker, the milestone picker, the Table toggles and the PDF dialog.
- **End to end:** S4 (mock) and S5 (Supabase).
- **Manual checks for the owner:**

| # | Check |
|---|---|
| V1 | On a real project with at least 3 imported P6 updates, the finish trend matches each update's finish in P6 |
| V2 | On one real period, the split into progress and plan changes looks plausible to the owner |
| V3 | The Dashboard is ready in under 10 s for 12 updates of about 2,000 activities on the owner's machine |
| V4 | The A4 analysis PDF is readable and fit to send to a client |

## 7. Delivery outline (detailed in the plan)

About 15 test-first tasks, one commit each:

1. `activityFloat` and `activityLateDates` moved to `schedule-dates.ts`; the series selection (R1, R3, R4) as a pure module; the seed's `update1` document.
2. The saved-before-calculating marker (R35) in the editor's save and load.
3. Engine `versionDigest` and its worker request.
4. Engine `analyzePeriod` (R8, R10–R12, R15–R17) and its request.
5. Engine `splitPeriod` (R13) and its request.
6. Engine `progressCurves`, deviation and BEI (R18–R22) and its request.
7. Hooks: series loading with digests (R2's in-memory calculation included), the period, the split, the curves, the milestone choice; query keys.
8. Chart core: scales, axes, line and bar charts, theme and tokens, `check:contrast`, `ChartCanvas` with tooltip, keyboard and Table toggle.
9. Dashboard shell: the route and tabs, the header, the Schedules popover, the loading, empty and left-out states, the period picker.
10. The sentences (R29) and the Overview tab with the finish trend and the milestone picker.
11. The Delays tab: the waterfall, the split, the change counts, the drivers table, "Show in schedule".
12. The Critical path tab.
13. The Progress tab.
14. The analysis PDF (R32–R33) and the S4 e2e test.
15. The S5 Supabase e2e test, the guides, `CLAUDE.md`, `HANDOFF.md` and the verification notes.

## 8. Left to the builder

- Chart sizes, padding, tick selection details and the tooltip layout.
- The PDF layout: margins, font sizes, column widths. It must still fit R32.
- How "Show in schedule" passes the activity to the editor (route state, as New update does, or a search parameter).
- Test fixture shapes, and the seed document's details beyond what §5.2 requires.
- Whether the drivers table needs virtualization within its 500-row cap.

## 9. Decisions log

| # | Decision | Why |
|---|---|---|
| D1 | **Owner, 2026-12-03:** the analyses wanted are delay analysis, critical-path change and S-curve deviation (Release 1 D4) | The scope of piece 2 |
| D2 | **Owner, 2026-12-09:** asked us to continue without the design questions. The question of who sees the results stayed open; we assume the monthly report to management and the client | Recorded so the calls below can be checked |
| D3 | Our call: delay analysis for managers, period by period; claim-grade methods stay a later module (§3.2) | Fits the update cycle and needs no extra input |
| D4 | Our call: computed in the browser from saved documents; no database change (§3.1 A) | No migration; reads exactly what Compare reads |
| D5 | Our call: curves weighted by original duration (§3.3 A) | Works today; matches the report's "Duration % complete" |
| D6 | Our call: our own charts on `Draw2D` (§3.4 A) | One drawing for screen and vector PDF; no dependency |
| D7 | Our call: the analyses live on the project Dashboard (§3.5) | The route exists, and the analyses span versions |
| D8 | Our call: the series is the primary baseline plus the numbered updates, in update-number order (R1) | Uses the tags Release 1 already sets, with nothing new to maintain |
| D9 | Our call: every figure reads shown values, as Compare does (R5) | The dashboard agrees with the grid, the Gantt and the PDF report |
| D10 | Our call: project-level days use one analysis calendar, the latest member's default calendar (R6) | The period movements then add up exactly to the total |
| D11 | Our call: the split is a half-step estimated with our engine, and plan changes are the remainder (R13) | The parts always add up to the shown movement; the note shows when our engine disagrees with imported dates |
| D12 | Our call: BEI is the only DCMA metric for now (R22) | It answers "are we finishing what we planned to"; the full quality check is a later tab |
| D13 | Our call: the sentences are fixed templates, not generated text (R29) | Reproducible and testable, and project data never leaves the browser |
| D14 | Our call: the analysis PDF is separate from the progress report (R32) | The progress report prints the open document, unsaved edits included; the analysis reads saved versions |
| D15 | Our call (builder check 2026-12-09): out-of-date calculated dates are never analysed. Such a member is calculated in memory, with a notice; a member's status date is its document's (R2) | Same principle as Release 1 D18: what goes to clients never shows stale dates. Up-to-date stored dates are still read as stored, so the history doesn't shift when the engine improves |
| D16 | Our call (builder check): saving while the dates need calculating stores a marker, and the editor reopens such a schedule as needing calculation (R35) | The state was lost on save, so neither the analysis nor the editor could tell |
| D17 | Our call (builder check): the split inserts progress only. Activities not started in To keep From's planned duration (R13) | Otherwise every duration change on future work would count as progress. This matches the half-step practice |
| D18 | Our call (builder check): BEI counts every finished activity matched to the baseline, early finishes included, as the DCMA check does [VERIFY]; it can exceed 1.00 (R22) | Follows the published metric; "Due but not finished" lists what is missing |
| D19 | Our call (builder check): a change-count toggle lists every activity with that tag (R11) | Otherwise "3 duration changes" could show an empty table |
| D20 | Our call (Task 1 review, 2026-12-10): the update number decides membership. A numbered schedule that is also a non-primary baseline stays in the series as an update (R1) | R1 contradicted itself for this case, which happens when the primary baseline moves to another schedule. Leaving such an update out would merge two periods into one. R1's help text and D8 already say "every schedule with an update number" |
| D21 | Our call (Task 2 review, 2026-12-10): the R2 notices say "open it in Edit mode, calculate and save" | Calculating in View mode doesn't make the schedule unsaved, so Save stays off. In Edit mode, Calculate makes it unsaved and Save stores the new dates without the marker |
| D22 | Our call (Task 4, 2026-12-10): R10 stays as written. S2 (a) holds for members with no overdue work, that is no not-started activity whose shown start, and no unfinished activity whose shown finish, is before the member's own status date | An overdue activity is late even when a member is compared with itself, and that is the rule users see. Calculated and P6 schedules never show unstarted work before the status date, so the narrowing only touches imported schedules with stale dates |
| D23 | Our call (Task 5 reviews, 2026-12-11): (a) the finish of A\* and H\* is the latest calculated early finish over the activities the engine calculated, level of effort included as the forecast finish counts it, WBS summaries left out. It is not the solve's project finish, which leaves level of effort out. (b) H keeps From's status date when To has none | (a) Imported WBS-summary dates could otherwise cap A\* and hide real progress, and leaving level of effort out made a spurious plan change whenever a level of effort ends last. (b) Without a status date, H's unstarted work would lose its floor and show progress that didn't happen |
| D24 | Our call (Task 6 reviews, 2026-12-12): (a) the sampling range also takes in the reference's late starts and the start and end of every planned span, an activity with one date counting it as both, so the planned curves reach 0 and 100 inside the range when the baseline has negative float or one-date activities; with both dates and non-negative float it is the range R19 names. (b) The forecast starts at To's rollup % (rounded as the rollup rounds it) plus the forecast's movement at S, and no sample after S is lower, so the dashed line starts on the actual point without a rounding dip. (c) The deviation is `null` when To's rollup has no % complete. (d) For A = 0 < P(S), T is the plan's start, the first moment the early curve moves | The reviews found curves that never reached 100 and a dashed line that dipped just after S. The pinned range assumed late finishes after early finishes and both dates on every activity |
| D25 | **Owner, 2026-12-16** (Task 5's question): the forecast finish, the latest shown finish of R8, R13's note, Compare's project figures (Release 1 R18) and the progress report, leaves WBS summaries out, in both display modes | In Calculated mode a summary has no calculated result, so it shows its stale imported dates, which could set the forecast finish and make R13's note call this app's calculation approximate. A summary in a P6 export never ends after its activities, so Imported mode doesn't change |
| D26 | **Owner, 2026-12-16** (Task 9's question): R2's status-date notice has its own copy when one side has no status date. Without one in the document: "{name}'s dates were calculated without a status date. Open it in Edit mode, calculate and save to analyse it at {to}." Without one in the schedule's details: "{name}'s dates were calculated with the status date {from}; its schedule details have no status date." (our wording) | "…with the status date —." read awkwardly |
| D27 | **Owner, 2026-12-16** (Task 11's question): the waterfall outlines every bar of the chosen period, from the member after From through To (R31 b), on screen and in the PDF | A wider period's movement spans several bars; outlining only To's hid that |
| D28 | **Owner, 2026-12-16** (Task 11's question): when "Show in schedule" opens a schedule whose stored filters hide the linked activity, the filters are off while the link is open, and a notice above the grid reads "Filters are off to show {code}." with the button "Turn filters back on" (our wording). The stored choice is kept, and the Filter menu still shows it; the filters apply again when the user chooses that button or changes them in the Filter menu. "Rows shown now" in the PDF prints what the grid shows | Without this the activity is selected but not shown, and nothing says why |
| D29 | **Owner, 2026-12-16** (Task 12's question): a "Show in schedule" link is named "Show in schedule: {code}" | The accessible name starts with the visible text, so speech input reaches it (WCAG 2.5.3) |
| D30 | **Owner, 2026-12-16** (Task 12's question): each Float erosion row has "Show in schedule" on To, as the critical-path lists do (R17, R28) | The lists of the tab behave alike |
| D31 | **Owner, 2026-12-16** (Task 13's question): R22's per-member table "Progress by update" is the chart's Table view on screen and prints under the chart in the PDF; the screen doesn't show it twice | Confirms the reading Task 13 built |
| D32 | **Owner, 2026-12-16** (Task 14's question): a PDF page whose lists don't fit continues on further sheets under its title, and a table split across sheets repeats its caption and header (R32) | Lists are capped at 25 rows; fitting each page on one sheet would shrink the charts |
