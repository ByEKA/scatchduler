# Insight analytics: the project Dashboard

How to read a project's **Dashboard**: the series of updates it analyses, its four tabs and the analysis PDF. Bold text is the app's own labels, except at the start of a paragraph or bullet, where it is a short heading. Quoted text is copy the app shows, with `{…}` standing for what it fills in.

The Dashboard answers three questions after every update:

1. How far did the finish move this period, and why? (**Delays**)
2. What drives the finish now? (**Critical path**)
3. Is progress where the baseline said it would be? (**Progress**)

**Overview** sums up all three. Open the Dashboard from the sidebar's project section (**Dashboard**). Every role can open it, and it never changes a schedule.

## Three things to know first

- **The split is estimated with this app's calculation.** The split of a period's finish movement into progress and plan changes comes from this app's own scheduling engine, not from P6. The Delays tab says so under the split: "Estimated with this app's calculation."
- **The curves are weighted by original duration.** Each activity counts by its original duration, as the project's "Duration % complete" does. Costs and labour hours are not used yet. The Progress tab says: "Weighted by original duration. Curves weighted by labour hours or cost will follow resource import."
- **Members whose dates are out of date are calculated in memory and not stored.** The Dashboard reads saved schedules only. When a schedule in Calculated mode was saved before its dates were calculated, or was calculated with another status date, the analysis calculates it again in memory and analyses those dates. Nothing is written back. The page notes which schedules this applies to (see "Notices" below).

## 1. The series

The Dashboard analyses a **series** of schedules. The help text under the header reads "Analyses use the primary baseline and every schedule with an update number."

- **The reference** is the project's primary baseline. Without one, the first numbered update is the reference. If the primary baseline can't be analysed, the first schedule that can is the reference, and the **Schedules** list says why the baseline was left out.
- **The updates** are every schedule that isn't archived and has an update number, in update-number order. The update number decides: a schedule without one is left out, even when it is marked as a baseline.
- **Set them up** in each schedule's row menu: **Edit details** opens **Schedule details**, where you set **Baseline** to **Primary baseline**, or fill in **Update number**. **New update** gives each new update the next update number, so the update cycle (`docs/guides/update-cycle.md`) fills the series by itself.
- **At least two** usable schedules are needed. Otherwise the page reads "Nothing to analyse yet" and offers **Open files**.
- **At most 60** schedules are analysed: the reference and the latest 59 updates. The page then notes "Only the reference and the latest 59 updates are analysed."

**The header.** The series line reads "{reference name} and {n} updates · latest {name}, status date {date}". Next to it:

- **Schedules** lists every schedule in the series with its code, status date and tags (**Primary baseline**, **Update {n}**, **Current**), and every schedule left out, with the reason: "{name} ({code}) is left out: {reason}." The reasons are "it has no activities", "it couldn't be read" and "it couldn't be calculated: {engine message}".
- **From** and **To** choose the period (section 2).
- **Export PDF** opens the analysis PDF (section 7).

**Loading.** The first open reads every schedule in the series, two at a time: "Reading schedules {i} of {n}…". Switching tabs or periods afterwards doesn't read them again. If the list of schedules can't be read, the page reads "The schedules couldn't be loaded." with **Retry**.

**Notices.** Above the tabs, the page notes what you should know about the series:

- "{name} was saved before its dates were calculated. The analysis calculates them in memory; open it in Edit mode, calculate and save to keep them."
- "{name}'s dates were calculated with the status date {from}. Open it in Edit mode, calculate and save to analyse it at {to}." When the schedule's dates were calculated without a status date, it reads "{name}'s dates were calculated without a status date. Open it in Edit mode, calculate and save to analyse it at {to}."; when its **Schedule details** have no status date, "{name}'s dates were calculated with the status date {from}; its schedule details have no status date."
- "{name} has no status date, so it has no point on the progress curve." Such a schedule still counts in the finish trend and the periods.
- "Update numbers and status dates disagree: {name} has an earlier status date than {previous name}." The order still follows the update numbers.

A schedule shown **As imported** is read as stored: its dates are the source file's.

**What every figure reads.** The Dashboard reads the dates and floats each schedule shows in the grid, as **Compare with** and the PDF progress report do. A schedule's forecast finish is the latest finish its activities show, WBS summaries left out. Activities are matched across schedules by code, ignoring case and surrounding spaces; when a code repeats, the first activity counts.

**Days and signs.**

- Days are working days. An activity's figures (slip, float) use the activity's own calendar. Project figures (finish movements, the split, the schedule position) use one calendar for the whole series: the latest update's default calendar. That is why the periods' movements add up exactly to the movement since the baseline.
- Signs follow P6: negative means later or behind, as in "-3 d" or "-8.4 pts".
- "—" stands for a figure that doesn't exist, for example a project figure when that calendar has no working time.

## 2. The period

**From** and **To** in the header choose the period every tab shows. Each lists schedules as "{name} ({code}) · {status date}". The default is the last two schedules of the series.

- **From** offers every schedule but the last; **To** the schedules after From. Choosing a From at or after To moves To to the schedule after From.
- The period is kept in the page's address, so a copied link opens the same period.

## 3. Overview

**Tiles**, each with a value and a line under it:

| Tile | Value | Line under it |
|---|---|---|
| **Forecast finish** | To's forecast finish | "{n} vs baseline" |
| **Period** | the period's finish movement | "{from code} → {to code}" |
| **Progress** | "{A} %", To's actual progress | "Plan {P} %" |
| **Schedule position** | how far ahead or behind the baseline plan progress is, in days | "vs baseline plan" |
| **BEI** | the baseline execution index (section 6) | "{finished} finished · {due} due" |
| **Critical activities** | the number of critical activities in To | "{j} joined · {l} left" |

**What changed** puts the period into sentences. Each shows only when its figures exist:

- "The forecast finish moved {n} days later from {from code} to {to code}, to {date}." (or "earlier", or "The forecast finish didn't move…")
- "Progress moved it {n} days later and plan changes {m} days earlier." Either part can read "didn't move it".
- "It is {n} days later than the baseline finish ({date})." (or "earlier than", or "It matches the baseline finish ({date}).")
- "{j} activities joined the critical path, among them {code} {name}."
- "Progress ({A} %) is {x} points behind the baseline plan, where the plan was on {date}." (or "ahead of", or "…is on the baseline plan.")
- "By the status date {due} activities were due and {finished} are finished (BEI {x})."

The sentences are fixed templates filled with the figures. Nothing is generated, and nothing leaves the browser.

**Finish date trend.** One point per schedule of the series, from the reference to the latest update:

- **Forecast finish**: each schedule's forecast finish, joined by a line.
- **Baseline finish**: the reference's forecast finish, as a dashed line.
- **Milestones ({n})** adds up to 8 milestones of the latest update, one line each. A schedule without the milestone breaks its line. When the latest update has 6 milestones or fewer, all are shown at first. The choice is kept for each project in this browser.

**Every chart** has a **Table** toggle that shows the same figures as a table, for screen readers and for copying. Hover over a chart, or focus it and use the arrow keys, to see a point's values.

## 4. Delays

**Finish movement by update.** A waterfall over the series. Each bar is one period's finish movement, stacked from the reference's finish, so the last bar ends at the movement since the baseline. **Later** and **Earlier** bars have their own colours and run in opposite directions, and each bar is labelled with its step in days, such as "-5 d". The bars of the chosen period, from the one after From through To, are outlined.

**Progress and plan changes.** The chosen period's movement, split in two: "Progress {p} · Plan changes {r}", with the **Progress split** bar.

- **How it is estimated.** This app recalculates From as it stands. Then it takes From again, puts in To's progress (status, actual dates, remaining duration and % complete) and nothing of To's plan, and recalculates that. Activities not started in To keep From's planned duration. **Progress** is how far that moved the finish. **Plan changes** are the rest of the period's movement, so the two parts always add up to it.
- The muted line under it reads "Estimated with this app's calculation."
- When this app's finish for From differs from the dates From shows by more than a day (typically a schedule shown as imported from P6), a note reads "This app calculates {From name}'s finish {n} days later than the dates it shows, so the split is approximate."
- While it works, it reads "Estimating the split…". If a calculation fails: "The split isn't available: {engine message}."
- Only the chosen period is split.

**Change counts** above the table: "{a} added · {r} removed · {d} duration changes · {l} logic changes · {c} constraint changes · {k} calendar changes · {s} started late · {f} finished late". Each count except removed is a toggle: with one or more on, the table lists every activity with any chosen tag. "{r} removed" opens **Removed activities** (code and name).

**Activities that moved.** To's activities (WBS summaries left out) that are critical in To, whose finish slipped, or that were added.

- **Columns:** **Code**, **Name**, **Finish before** (From's finish), **Finish now** (To's), **Slip** (working days on the activity's calendar; "—" for an added activity), **Critical** and **Changes**.
- **Order:** critical first, then the largest slip, then code.
- **Critical activities only** is on by default. Turning on a count toggle turns it off; you can turn it back on.
- At most 500 rows: "Showing 500 of {n}."

**The change tags**, comparing each activity in To with its match in From:

| Tag | When |
|---|---|
| **Added** | It has no match in From |
| **Started late** | From planned it to start before To's status date, and in To it hasn't started, or started later than From planned |
| **Finished late** | From planned it to finish before To's status date, and in To it isn't completed, or finished later than From planned |
| **Duration changed** | Its original duration differs |
| **Logic changed** | A predecessor was added or removed, or a relationship's type or lag changed |
| **Constraint changed** | The type or date of its primary or secondary constraint differs |
| **Calendar changed** | Its calendar's name differs |

**Show in schedule** on a row opens that schedule in the editor, in View mode, with the activity selected and scrolled into view. If the schedule's own filters would hide the activity, they are off while the link is open, and a notice above the grid reads "Filters are off to show {code}.". Choose **Turn filters back on**, or change the filters, to apply them again; your filter choice is kept. The lists on the Critical path and Progress tabs, Float erosion included, have the same link.

## 5. Critical path

**Critical activities by update.** Stacked bars per schedule: **Critical** and **Near critical**, counting activities that aren't completed.

**Critical path change** compares the critical activities of From and To. The summary line reads "Critical activities: {before} → {now} · {j} joined · {l} left". Choose a list:

- **Joined ({n})**: critical in To but not in From, or added. Reason **Added** or **Now critical**.
- **Left ({n})**: critical in From but not in To. Reason **Completed**, **Removed** or **No longer critical**. A removed activity opens in From.
- **Still critical ({n})**: critical in both.

The lists' columns are **Code**, **Name**, **Float before**, **Float now**, **Finish now** and **Reason** (not for Still critical).

**Float erosion.** Up to 20 activities, in both schedules and not completed in To, whose total float fell the most, most first. Columns: **Code**, **Name**, **Float before**, **Float now**, **Change** and **Critical**, and each row has **Show in schedule** on To.

**What counts as critical** is the grid's rule. In Calculated mode it is the calculated total float. Otherwise it is the imported total float against the schedule's own thresholds. Completed activities are never critical. A P6 schedule shown as imported is therefore critical by total float even when P6 used the longest path, because the longest-path flag isn't imported.

## 6. Progress

**The figures** at To's status date:

- **Planned (early)** and **Planned (late)**: where the baseline's early and late curves are.
- **Actual**: To's project % complete. It equals the "Duration % complete" of To's PDF progress report.
- **Difference**: Actual minus Planned (early), in points, such as "-8.4 pts".
- **Schedule position**: how many working days ago, or ahead, the baseline plan was where progress is now. Negative means behind.
- **BEI**: of the baseline's tasks and milestones due by the status date, how many are finished in To, with "{finished} finished · {due} due". An activity finished early counts too, so BEI can be above 1.00.

**Progress curve.** The baseline's **Planned (early)** and **Planned (late)** curves with the band between them, the **Actual** point of each schedule, the **Forecast** from To's status date to its forecast finish (dashed), and the **Status date** line.

- The curves count each activity by its original duration. WBS summaries and activities without an original duration don't count. "Weighted by original duration. Curves weighted by labour hours or cost will follow resource import."
- "The baseline has no late dates. Calculate it to see the late curve." shows when the baseline has no late dates.
- "No planned curve: the baseline has no activities with a duration." shows when nothing in the baseline has a duration.
- "{name} has no status date, so there is no deviation to show." shows when To has no status date.
- The chart's **Table** view is **Progress by update**: **Schedule**, **Status date**, **Planned (early)**, **Planned (late)**, **Actual**, **Difference** and **Schedule position** for each schedule.

**Due but not finished.** The baseline's activities due by To's status date that aren't completed in To: **Code**, **Name**, **Baseline finish**, **Finish now** and **Status**. At most 200 rows: "Showing 200 of {n}."

## 7. The analysis PDF

**Export PDF** in the header opens a dialog:

- **Paper**: **A4 landscape** (default) or **A3 landscape**.
- **Pages**: **Overview**, **Delays**, **Critical path** and **Progress**, all checked. At least one is needed: "Choose at least one page."
- **Export** reads "Preparing PDF…" while it works, with "Page {i} of {n}". If it fails: "The PDF couldn't be created. Try again, or export fewer pages."

**What each page holds**, for the period chosen on the page:

- **Overview**: the tiles as a table, What changed and the finish date trend.
- **Delays**: the waterfall, the split with "Estimated with this app's calculation." and any note, the change counts, and the first 25 rows of Activities that moved with **Critical activities only** on.
- **Critical path**: the summary line, up to 25 Joined and 25 Left, and the float erosion table.
- **Progress**: the progress curve, the figures and Progress by update.

A page with long lists continues on the next sheet. The header's second line reads "Analysis of {n} schedules · {from code} → {to code}", with To's status date. The file is named `{project code}_analysis_{To status date}.pdf` (`nodate` when To has none).

## What the Dashboard doesn't do

- It reads saved schedules only; unsaved edits in an open editor aren't included.
- It doesn't store any result: each open recalculates from the saved schedules.
- The delay analysis is period by period for managers. It isn't a claim-grade method (no time impact analysis, no responsibility split).
- The curves aren't weighted by cost or labour hours, and there is no earned value yet.
