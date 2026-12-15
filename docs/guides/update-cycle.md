# The update cycle

How to run one periodic schedule update, from the P6 import to the PDF progress report and the project Dashboard. Bold text is the app's own labels, except at the start of a paragraph or bullet, where it is a short heading. Editors and owners can do every step; viewers can open schedules, compare them, export the PDF and review the Dashboard.

The six steps:

1. Import the schedule and mark the baseline.
2. Start the new update.
3. Enter progress.
4. Calculate and compare.
5. Save and send the report.
6. Review the dashboard.

## 1. Import the schedule and mark the baseline

Once per project.

- On the project's files page, choose **Import schedule** and pick the P6 `.xer` export. In-progress activities keep P6's duration % complete.
- Mark the baseline. In the schedule's row menu choose **Edit details**. In **Schedule details**, set **Baseline** to **Primary baseline**, then **Save**. This can be the first schedule, or a baseline project imported from the same XER.

The primary baseline is what every later update compares with by default.

## 2. Start the new update

- On the current schedule, choose **New update**. It is in the files page's row menu, and in the schedule toolbar while the schedule is in View mode.
- The dialog:
  - **Name**: "Update {n}" by default.
  - **Code**: "UP-{nn}" by default, or the next free code.
  - **Status date**: required, and later than the source schedule's status date when it has one.
  - **Update number**: the project's highest update number + 1.
  - **Make it the current schedule**: checked by default.
  - **Progress activities as planned up to the new status date**: unchecked by default.
- Choose **Create update**. The app copies the schedule, makes it current when asked, and opens the copy in Edit mode with the new status date. A toast reads "Update {n} created. Review the progress and save."

Nothing is stored until you save (step 5).

**With "Progress activities as planned…" checked**, every activity is already progressed as planned up to the new status date (the rules are under "Update progress" below). Go to step 3 to correct what didn't go to plan.

**With it unchecked**, a banner reads "The status date moved to {date}. Update progress, or calculate." It has two buttons, **Update progress…** and **Calculate**.

- Choose **Update progress…** when most of the work went as planned.
- Choose **Calculate** when you'll enter the actuals by hand.

Progress first, then calculate. Calculating first moves every unfinished activity past the new status date, which leaves nothing to progress as planned.

## 3. Enter progress

**Show the right columns.** In the toolbar's view select (named **Grid view**; it reads **Planning** at first), choose **Progress**. The grid shows:

- **Status**, **Actual start**, **Actual finish**, **Remaining** and **% complete**;
- **Start**, **Finish** and **Total float**.

**Show only what needs progress.** Open **Filter** and check **Needs progress**. It keeps the activities that aren't completed and whose start is before the status date. The status bar reads "{shown} of {total} activities".

**Edit inline (Edit mode).** Double-click a cell to edit it.

- **Status**: **Not started**, **In progress** or **Completed**.
  - **Not started** clears the actual dates.
  - **In progress** fills an empty actual start from the shown start and clears an actual finish.
  - **Completed** fills both actual dates.
  - A status that fills an actual date needs a status date; without one, set it first in **Settings**.
- **Actual start** and **Actual finish**: pick a day. The time is taken from the activity's calendar: the start of its first working period for a start, the end of its last for a finish.
  - Actual dates can't be after the status date. The status date is the start of its day, so an actual finish on the status date's own day is refused.
  - An actual finish completes the activity.
  - An actual finish can't be before the actual start.
  - Without a status date, set one first in **Settings**.
- **Remaining**: in-progress activities only. Duration % follows from it.
- **% complete**: follows the activity's % type, as in P6.
  - Duration %: the remaining duration follows the percentage.
  - Physical %: the remaining duration stays as it is.
  - 0 % makes the activity not started; 100 % makes it completed.

The Details panel's fields follow the same rules.

**Progress many activities at once: Update progress.**

1. Select the rows.
   - Ctrl/Cmd+click adds or removes one row.
   - Shift+click selects a range.
   - Ctrl/Cmd+A selects every visible activity while the grid has focus.
   - Esc clears the selection.
2. Choose **Update progress…**. It is in the toolbar in Edit mode, and in the Details panel, which reads "{n} activities selected".
3. Set **New status date**. It can't be earlier than the current one.
4. Check the scope. It is "Selected activities ({n})", or **All activities** when nothing is selected.
5. Read the preview: "{a} will be completed · {b} will be in progress · {c} unchanged".
6. Choose **Apply**. The status date and all the progress change in one step; **Undo** reverses it.

As in P6, Update progress works from the dates as last calculated:

| The activity's shown dates | Result |
|---|---|
| Finish on or before the new status date | Completed: actual start and finish from the shown dates |
| Start before the new status date, finish after it | In progress: remaining = working time from the status date to the shown finish |
| Anything else | Unchanged |

WBS summaries, level-of-effort activities and completed activities are left alone. A milestone is completed when its date is on or before the status date.

## 4. Calculate and compare

- **Calculate.** Choose **Calculate**, or turn on **Auto-calculate after edits** in **Settings**.
- **Compare with.** Choose the baseline in the **Compare with** select, which shows the compared schedule or **None**. It defaults to the project's primary baseline, and **None** turns comparison off. Your choice is kept for each schedule. While comparing, the Gantt draws a thin baseline bar under the bar of each matched activity.
- **Baseline view.** In the view select, choose **Baseline**. It shows **BL start**, **BL finish**, **Start var.** and **Finish var.**.
  - Variances are in working days on the activity's calendar.
  - They are signed as in P6: negative means later than the baseline.
  - Activities are matched by code, ignoring case and surrounding spaces. An activity without a match shows "—".
- **What slipped.** Under **Filter**, check **Behind baseline** (finish variance below zero). Without a comparison it is disabled: "Choose a schedule to compare with."
  - **Critical**, **Near critical** and **Negative float** are in the same group.
  - Filters in one group add up (any of them). Filters in different groups narrow down (all of them).
  - **Clear** removes every filter.

## 5. Save and send the report

- **Save.** Choose **Save** (Ctrl+S), then **Done editing** to release the schedule for others.
- **Export the report.** Choose **Export PDF**. It works in View and Edit mode, for every role. The dialog:
  - **Paper**: **A3 landscape** (default) or **A4 landscape**.
  - **Content**: **Summary page** and **Activity table and Gantt chart**; at least one is needed.
  - **Rows**: **All activities**, or **Rows shown now** (with the filters and collapsed WBS as on screen).
  - The table's columns follow the current grid view, so choose **Progress** or **Baseline** first.
- **Stale dates.** When the dates aren't calculated with the latest changes, the button reads **Calculate and export**. The report then calculates first, so it never prints stale dates.
- **Unsaved edits.** They are exported too, and every page's footer then says "Includes unsaved changes".
- **The file.** It is named `{project code}_{schedule code}_{status date}.pdf`.
- **What the report holds.**
  - The summary page lists the key figures: project start, forecast and baseline finish, finish variance, duration % complete, activity counts, behind baseline, negative float and calculation warnings.
  - It also has the ten largest finish slips.
  - The activity table and Gantt pages repeat the header, the column titles and the timescale on every page.

## 6. Review the dashboard

Once the update is saved, open the project's **Dashboard** (in the sidebar's project section). It reads the primary baseline and every schedule with an update number, so the update you just saved joins the series: the header reads "{reference name} and {n} updates · latest {name}, status date {date}".

- **From** and **To** default to the previous update and this one.
- **Overview** says in sentences how far the forecast finish moved and why, and shows the **Finish date trend**.
- **Delays**, **Critical path** and **Progress** show the period's finish movement and the activities that moved, the critical-path change, and progress against the baseline's curve.
- **Export PDF** downloads the analysis report for the period, to send with the progress report.

Save first: the Dashboard reads saved schedules only. The guide `docs/guides/insight-analytics.md` explains each tab.

The next period starts again at step 2, from the update you just saved.
