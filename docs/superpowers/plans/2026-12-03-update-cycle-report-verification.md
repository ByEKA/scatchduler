# Release 1 — Verification notes

Plan: `docs/superpowers/plans/2026-12-03-update-cycle-report.md` · Spec: `docs/superpowers/specs/2026-12-03-update-cycle-report-design.md`

Task 19 completes this file (S1–S9 results, V1–V4 for the owner). The controller notes below are kept as the tasks run.

## Controller notes (decisions and follow-ups by task)

- Task 1 (8dc11c2): controller fixups merged. '@/data/schedule-dates' allowed in src/engine and src/import, with purity lint block; shared shown-date rule ends with actual dates; rollupAll computes the project total in the WBS pass (10k budget had slipped to 300–335 ms with a second pass).
- Task 2 (757a52f): the fixer kept XER import checks on stated values (derived duration % not read by checks.ts for XER).
- Task 3 (b57a1d5): the squashed commit body lacks the controller note (a Python /tmp path mismatch). Controller changes inside it: movedStatusDate is derived as null while the document no longer holds the moved date (Undo hides the banner); tests pin enterEdit({ applyPendingStatusDate: false }) and the skip when the date is already held. Reviewer notes, not changed: the View-mode notice reads "... to use —." when the row's date is cleared; a long notice truncates in the 28 px status bar, with the full text in a title attribute.
- Task 4: 24:00 actual finishes show the next day (known limitation, put in HANDOFF); the Status select needs a status date to fill dates, while % edits keep D13.
- Task 5: undoing an Apply doesn't bring back the moved-status-date banner (HANDOFF). Budget test runs alone per zone in test-engine-timezones.mjs.
- Task 7: the BL header hint is title-only; Task 11 adds the status-bar notice 'Choose a schedule to compare with.' while the Baseline view has no comparison (controller decision for keyboard and touch users).
- Task 9: the Gantt highlights only the anchor row; hidden (collapsed) selected activities are still deleted (spec silent).
- Task 10: after Apply from the R2 banner, focus falls to body (opener unmounted); window shortcuts (F5, Ctrl+Z) still act while the dialog is open; each dialog opening starts its own engine worker.
- Task 11 (6248a13): a failed comparison shows "Couldn't compare with {name} ({code})."; R16's in-memory solve uses the compared document's stored status date; the local-stack seed loader stores the BL-01 baseline variant too.
