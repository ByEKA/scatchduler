# Release 1 — Verification notes

Plan: `docs/superpowers/plans/2026-12-03-update-cycle-report.md` · Spec: `docs/superpowers/specs/2026-12-03-update-cycle-report-design.md`

Task 19 completed this file on 2026-12-08. It holds:

- the results of the final run (S1–S9);
- the manual checks left for the owner (V1–V4);
- the privacy notice's [VERIFY] list, for the owner and their lawyer (the owner is the data controller);
- the decisions D5–D18 for the owner to check.

The controller notes at the end were kept as the tasks ran.

## Success criteria (S1–S9): final run

Run on 2026-12-08 on the Task 19 changes, just before their commit, on the Windows 11 computer (Node 24, npm 11, the local Supabase stack in Docker). Every suite passed on its first run, and `npm run db:reset` wasn't needed. The notice's two "What we store" paragraphs were reworded while the full Vitest run was in progress; afterwards `tsc -b`, ESLint on the changed files and the three affected test files (`PrivacyPage`, `UserMenu`, `SignInPage`: 14 tests) were run again and passed. `npm run check` ran as its parts because the whole run can pass the 600 s tool limit on this busy machine; the mock e2e ran with `--workers=2`, and `npm run test:e2e:supabase` ran alone after it (both use port 4174).

| # | Criterion | Command | Result |
|---|---|---|---|
| S1 | Typecheck, lint, unit tests, contrast, engine suite in 4 time zones | `npm run check` (run as its parts: `npm run typecheck`, `npm run lint`, `npx vitest run --maxWorkers=3`, `npm run check:contrast`, `npm run test:engine:tz`) | Pass. `tsc -b` 0 errors; ESLint 0 errors, 13 warnings (react-refresh, as before); Vitest 209 files, 1392 tests passed; `Contrast OK: 53 checks passed`; `Engine TZ check OK: 4 time zones passed` |
| S2 | `progressAsPlanned` and `compareSchedules` unit and property tests in the 4 engine time zones | `npm run test:engine:tz` | Pass. In each of `UTC`, `America/Los_Angeles`, `Europe/Istanbul` and `Pacific/Auckland`: 15 files, 112 tests (including `progress-update.test.ts` and `compare.test.ts`), plus the budget test run alone (1 file, 2 tests) |
| S3 | `startScheduleUpdate` on both adapters (repository contract); pgTAP for the new RPC's rules and grants | `npm test`, `npm run test:integration`, `npm run test:db` | Pass. The repository contract runs in the Vitest run above; `npm run test:integration` 11 files, 115 tests passed; `npm run test:db` `Files=14, Tests=408`, `Result: PASS` |
| S4 | XER golden fixtures carry the derived duration % | `npm test` (goldens reviewed in Task 2, `757a52f`) | Pass (in the Vitest run above) |
| S5 | Mock e2e of the whole cycle on "003 Harbor Logistics Hub", ending in a PDF of 2 pages or more | `npm run test:e2e` (`e2e/update-cycle.spec.ts`, "runs one full update cycle and exports the report (S5)") | Pass. `42 passed (1.3m)`, S5 included |
| S6 | Supabase e2e: a new update through the RPC, reopened with the new status date | `npm run test:e2e:supabase` ("an editor starts a new update through the RPC and reopens it with the new status date (S6)") | Pass. `10 passed (54.6s)`, S6 included |
| S7 | `jspdf` and the PDF font only in their own lazy chunk | `npm run build && npm run check:workers` | Pass. `npm run build` succeeds (the usual chunk-size warning); `Worker chunks OK: in-thread-B2aWQKaq.js, worker-DjRsOXeA.js`. `jspdf.es.min`, `pdf-fonts` and `render-report` are separate lazy chunks |
| S8 | `/privacy` opens without signing in; the sign-in page and the account menu link to it | `npm run test:e2e` (`e2e/auth.spec.ts`, "the privacy notice opens without signing in (S8)"); unit tests in `src/pages/PrivacyPage.test.tsx` and `src/components/layout/UserMenu.test.tsx` | Pass. The e2e test is in the 42 above; the unit tests are in the Vitest run |
| S9 | The production runbook lists the new migration and the "before inviting people outside the lab" checks | Review of `docs/runbooks/production.md` | Step 4 lists `r1_schedule_updates` (`20261203120000_r1_schedule_updates.sql`, `start_schedule_update`). The new step 10, "Before inviting people outside the lab", lists: the privacy notice approved by İTÜ's data-protection contact, its placeholders filled and `PRIVACY_NOTICE_APPROVED` set to `true`; the Google OAuth consent screen published; the SMTP sender domain verified (SPF and DKIM); backups checked. |

Also run: `npm run check:secrets` (`No secrets found in dist/`).

## Manual checks for the owner (V1–V4)

| # | Check | Date | Result |
|---|---|---|---|
| V1 | A real P6 XER with progress: in-progress activities show the same % as in P6 | | |
| V2 | The exported A3 and A4 PDFs open in Acrobat and a browser viewer; Turkish names render; nothing overlaps. On A4 the Progress view leaves about 214 pt for the Gantt (Task 17 note): check that it is still readable | | |
| V3 | A PDF of a schedule with about 2,000 activities takes under 10 s on the owner's machine | | |
| V4 | One full update cycle from spec §1.1 on a real file feels quicker than the same in P6 (owner's judgement); `docs/guides/update-cycle.md` walks through it | | |

## Privacy notice: [VERIFY] list

The notice at `/privacy` (`src/content/privacy-notice.ts`) is our draft, in English and Turkish (spec R34, D12). Every legal statement in it is listed here for the owner and their lawyer. The page itself carries no [VERIFY] tags, only the banner "Draft. This notice hasn't been approved yet.". This list is not legal advice.

1. **Controller.** The notice names the data controller as the placeholder `{controller name and contact}`. [VERIFY] Who the controller is (for example İTÜ, the lab or the owner) and its contact details. Then replace the placeholder in both languages. **Answered 2026-12-10:** the owner personally is the controller; it is a personal project, not İTÜ's or the lab's. The owner chooses the name and contact to show.
2. **Contact.** The contact is the placeholder `{contact email}`. [VERIFY] The address for questions and data-subject requests. Then replace the placeholder in both languages.
3. **Data stored.** Name, email, workspace memberships, the schedule data users upload or enter (activity names, dates, notes) and the original files. [VERIFY] That the list is complete. The runbook's data-protection note says that imported original files can hold third parties' personal data (resource names and rates, the exporting user, email addresses); the notice doesn't mention this.
4. **Where.** Supabase in the EU (Frankfurt, Germany); the app is served by Cloudflare Pages. [VERIFY] Whether Cloudflare, which serves the app from its global network, must also be named as a processor or a transfer.
5. **Legal basis.** KVKK article 5(2)(c): the processing is necessary for the performance of a contract. [VERIFY] That this basis fits, also for people a workspace owner invites, who may have no contract with the controller.
6. **Retention.** Until the user or the workspace owner deletes the data. [VERIFY] That this rule is acceptable under KVKK article 7 (deletion once the reasons for processing end), and whether the notice must say that deleted data can remain in database backups until they expire.
7. **Cross-border transfer.** The notice says that storing the data in the EU is a transfer abroad, made under KVKK article 9. Article 9 was amended in 2024 by Law No. 7499. [VERIFY] Which transfer basis applies to Supabase in Frankfurt (for example a standard contract and its notification to the Authority), and whether the notice should name it.
8. **Rights.** The rights under KVKK article 11 and GDPR articles 15–21, with the examples "learn whether we process your data" and "have it corrected or deleted". [VERIFY] The wording, and whether the notice should cite the GDPR at all.
9. **Required content.** [VERIFY] Whether the notice says everything KVKK article 10 requires of a notice (for example how the data is collected and to whom it may be transferred), in the form the contact expects.
10. **Turkish text.** [VERIFY] That "Aydınlatma metni" says the same as the English text, including the names "6698 sayılı Kişisel Verilerin Korunması Kanunu" and "Avrupa Birliği Genel Veri Koruma Tüzüğü".

After approval: fill in both placeholders in both languages, set `PRIVACY_NOTICE_APPROVED = true` in `src/content/privacy-notice.ts` (the Draft banner then goes away), and tick step 10 of `docs/runbooks/production.md`.

## Decisions for the owner to check (D5–D18)

The spec's own calls (§9), made after the owner handed us the how. Each row says where the decision shows in the app.

| # | Decision | Where it shows | Owner |
|---|---|---|---|
| D5 | The PDF is built in the browser with `jspdf` (§3.1 A); headless Chromium is set aside for this release | Export PDF (Tasks 16–18); `jspdf` 4.2.1 pinned, in its own lazy chunk (S7) | |
| D6 | The schedule row's status date wins (R1–R3) | The document loader, the moved-status-date banner and the View-mode notice (Task 3) | |
| D7 | % complete edits follow the % type as in P6; physical % no longer drives remaining duration (changes P4 core D13 for physical % only) | `progress.ts`, used by the grid, the Details panel and the Gantt drag (Tasks 4, 8) | |
| D8 | Variances use P6's sign (negative = later than baseline), in working days on the activity's calendar | Baseline view, Behind baseline filter, the PDF summary and slips (Tasks 6, 11, 13, 17) | |
| D9 | Comparison matches activities by code, trimmed and case-insensitive | `compareSchedules` (Task 6); the status bar counts duplicate codes | |
| D10 | "As planned" progress uses the shown dates and sets both % values | `progressAsPlanned` (Task 5); Update progress and New update (Tasks 10, 15) | |
| D11 | Three fixed grid views (Planning, Progress, Baseline) instead of a column chooser | The Grid view select (Task 7) | |
| D12 | The privacy notice is a bilingual draft behind a "Draft" banner until approved | `/privacy` (Task 19); the [VERIFY] list above | |
| D13 | A single RPC creates the next update | `start_schedule_update` (Task 14) | |
| D14 | Update progress takes the new status date and works from the dates as last calculated; an adopted status date (R2) never auto-calculates; the New update flow progresses before any calculation | Tasks 3, 10, 15 | |
| D15 | A `null` duration % is derived when a document loads, not only at import | The document loader (Task 2) | |
| D16 | Actual dates are compared with the status date by exact time, and the error shows the time | The inline editors and the Details panel (Tasks 4, 8) | |
| D17 | Opening shared schedules for non-members stays out of this release | Compare with and Export PDF need workspace membership, as opening a schedule does | |
| D18 | Export PDF calculates first when the dates are stale and never prints stale dates | "Calculate and export" (Task 18) | |

The smaller calls made while building (for example the status-bar notice "Choose a schedule to compare with." in Task 11, or the A4 column widths in Task 17) are in the controller notes below. The open follow-ups are also in `docs/HANDOFF.md`, "Follow-ups from Release 1 (2026-12-03 plan)".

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
- Task 12 (32bc859): while comparing, links and ports stay at the row centre and LOE bars stay 12 px (HANDOFF follow-ups); the drag ghost and progress handle use the 12 px compared bar; controller test pins the comparison reaching the canvas.
- Task 13 (31e8838): the search toggle is named "Filter matches" (visible text "Filter"); status bar "{shown} of {total} activities"; Critical/Near critical/Negative float follow activityFloat (rows.ts); Behind baseline is set aside while no comparison is ready (effectiveFilters). Plan fix 4c5bef2: S5 Filter locator exact.
- Task 14 (b15d34a): start_schedule_update locks the project's schedules first, in set_current_schedule's order (no deadlock between two starts or a start and a make-current); 40P01 maps to the SAVED_MEANWHILE conflict. test:db 408, integration 115.
- Task 15 (82e1d9e): the New update dialog's checkboxes are named by their own text (Radix checkbox wraps box and text), so Playwright's substring getByLabel('Status date') stays unique; plan fix: Task 18's S5 uses getByLabel('Status date', { exact: true }) and getByRole('checkbox', { name: 'Progress activities as planned up to the new status date' }). Route state is cleared as the R22 flow starts (before the first edit) so the dirty-leave guard never blocks it; a ref keyed on the schedule id runs the flow once under StrictMode. S6 signs in as the editor Mert Demir, starts from Look-ahead W42 with "Make it the current schedule" unchecked and releases the edit lock (Done editing) before reload. Controller (quality review): if progressAsPlanned or the applyProgressUpdate dispatch fails, the editor applies the new status date the R2 way (banner + Update progress), so a later Save can't write the source's status date back. Known follow-ups: the editor is editable while the as-planned worker runs (an edit in that window can be overwritten by the progress edit); each New update run adds one "Update N" to the shared local database; on the checked path a null new status date (unreachable: the dialog and the RPC require one) skips progress without applying a date.
- Task 16 (3eace74; deps b12ce4b): LIGHT_GANTT_THEME lives in gantt/light-theme.ts (theme.ts must hold no hex literals, P4 S10) and theme.ts re-exports it; runtime jspdf only in pdf-draw2d.ts and render-report.ts, and the report modules load only through export-pdf.ts's dynamic import (ESLint, 25 boundary rows); check:workers fails on jspdf or the inlined font in any worker chunk and in the entry chunk (quoted jsPDF literal, so a destructured dynamic import passes). Controller (OFL): /third-party-licenses.txt appends the Inter subset with vendor/fonts/OFL.txt (the subset keeps only name IDs 0-6). Controller (security): fast-xml-parser 5.12.1 and react-router 8.5.3 bumped for GHSA-7cfw-w2rf-f3jc, GHSA-2rq8-3rm6-2w8f and GHSA-qhgm-jj2j-75wj (production audit 0). The MSPDI reader calls XMLValidator.validate, so a crafted XML upload could stall the import worker before the bump; the react-router advisories concern SSR and its turbo-stream deserializer, which the declarative SPA doesn't use.
- Follow-up (HANDOFF): the full npm audit (dev tools only, not shipped) reports cross-spawn 7.0.0-7.1.0 (critical), undici 8.0.0-8.12.1 (high) and minimatch 7.0.0-11.0.7 (moderate); run npm audit fix with the full checks before the pilot.
- Task 17 (6a33686): on A4 the plan's fixed column widths can't fit its 45 % table share, so the name column keeps a 96 pt minimum and the table grows (A4 Progress leaves a ~214 pt Gantt; owner checks in V2); the timescale header is drawn at 28/44 scale (7 pt labels), with the rows' points per day; ReportSummary/slips carry hoursPerDay so variances print in working days; the model test fixture drops generateLargeDocument's WBS nodes to keep the plan's page counts. Controller decisions (review): bottom-tier timescale labels are skipped when they don't fit their cell, and the report labels edge cells by their visible part (opt-in; screen unchanged); the fitted span also covers the status date so its line is always printed; Behind baseline and Negative float on the summary page count what the R23 filters list. Follow-up: non-working-day bands and links aren't drawn in the PDF.
- Task 18 (e3c8f8a): S5 edits A1040 (after "as planned" to 25.11.2026, A1020 is in progress and A1050 is a finish milestone whose actual start the grid doesn't edit). Every export with a comparison re-compares the printed dates through useScheduleComparison's compareDocument; Export is disabled while the compared schedule loads. "Rows shown now" re-applies the page's filters, search and collapsed WBS to the dates the report prints (buildShownRows; the grid's filtering moved to filters.ts). The download uses saveFile (object URL revoked 10 s later). jspdf and the font sit only in lazy chunks (check:workers, first real build).
