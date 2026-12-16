# Handoff: continuing on another computer

Written 2026-10-18 and updated on 2026-11-05 on the second computer. Phase 1 is done and tagged `v0.1.0`. Phase 2 (Supabase) is done (all 19 plan tasks; the `v0.2.0` tag waits for the owner's checklist review). **Phase 3 core is in progress: spec `docs/superpowers/specs/2026-11-05-phase3-core-design.md` (owner decision 2026-11-05: usability first, no one-to-one copy of the reference product); one plan of about 24 tasks, then a Phase 4 core.**

## Where things stand

- **2026-12-16:** Release 3, the AI connection over MCP, has started (spec `docs/superpowers/specs/2026-12-10-ai-connection-mcp-design.md`, plan `docs/superpowers/plans/2026-12-10-ai-connection-mcp.md`, 14 tasks). Task 1 is `809d5e8`: the local OAuth server, the signing key and the Auth probes. Its results and the controller notes are in `docs/superpowers/plans/2026-12-10-ai-connection-mcp-verification.md`. The owner accepted that Supabase Auth sends no RFC 9207 `iss` (spec D35). On a clone that isn't linked to the cloud project, pin Auth once before the first `npm run db:start`: `mkdir -p supabase/.temp && echo v2.199.0 > supabase/.temp/gotrue-version` (README). Without the pin, CLI 2.121.0 starts Auth v2.197.0, which accepts AI tokens, and the Auth probes fail. The `rest-version` note under "Left on the second computer" still applies. Task 2 is `0356c0b`: the boundary migration, which refuses AI tokens in PostgREST (403) and in the database (restrictive policies, the role helpers and the definer RPCs). The owner kept the Phase 2 share policies (spec D36); their insert loop is in "Follow-ups from Release 3". Task 3 is `5268eee`: `invitations` now verifies the caller's JWT itself (`supabase/functions/_shared/jwt.ts`, `jose` 6.2.19) and refuses AI tokens. That was the prerequisite for the OAuth server beyond the local stack; it still stays off in production until the owner's check V5 (D24). Before redeploying `invitations` to the hosted project, see "Follow-ups from Release 3" (signing keys). Next: Task 4, the AI tables and the `ai` schema.
- **2026-12-15:** Release 2, insight analytics, is complete on `main` (spec `docs/superpowers/specs/2026-12-09-insight-analytics-design.md`, plan `docs/superpowers/plans/2026-12-09-insight-analytics.md`). All 15 tasks are done, one commit each: Tasks 1–5 `e5d5066`, `28df88f`, `319c394`, `cdbe546`, `a700793`; Tasks 6–10 `4f91e5f`, `abcc20a`, `53132dd`, `950106e`, `485e6cb`; Tasks 11–14 `5680f10`, `cb304c4`, `cb318be`, `e17b2aa`; Task 15 is `docs: insight analytics guide, the Supabase check and the verification notes`. Around them: docs commits for the spec decisions D20–D24 and the controller notes, the brand commits (`6a5085d`, `71c13bd`, `238b693`, `65c722e`) and the move to Cloudflare Workers static assets (`77b95de`, `9cd1346`). The project Dashboard (`/w/:workspaceId/p/:projectId/dashboard/:tab?`) now has Overview, Delays, Critical path and Progress, and Export PDF downloads the analysis report; the user guide is `docs/guides/insight-analytics.md`. Results (S1–S6), the owner's checks V1–V4, the decisions D3–D24 and the plan's calls to check, and the **open questions for the owner** (eight, from Tasks 5, 9, 11, 12, 13 and 14) are in `docs/superpowers/plans/2026-12-09-insight-analytics-verification.md`. **Not on the live site yet:** the site is built from the `production` branch, and the owner approves each move of it. Open follow-ups: "Follow-ups from Release 2" below. Next: "Owner tasks", then Release 3 (`docs/superpowers/plans/2026-12-10-ai-connection-mcp.md`).
- **2026-12-08:** Release 1, the update cycle and PDF progress report, is complete on `main` (spec `docs/superpowers/specs/2026-12-03-update-cycle-report-design.md`, plan `docs/superpowers/plans/2026-12-03-update-cycle-report.md`). All 19 tasks are done, one commit each: Tasks 1–6 `8dc11c2`, `757a52f`, `b57a1d5`, `4f72f9e`, `8408109`, `20e8dc1`; Tasks 7–12 `9cbeee7`, `a00e1fe`, `4bb7c98`, `b4112f1`, `6248a13`, `32bc859`; Tasks 13–18 `31e8838`, `b15d34a`, `82e1d9e`, `3eace74`, `6a33686`, `e3c8f8a`; Task 19 is `feat: privacy notice, production checks and the update-cycle guide`. Around them: the plan fixes `be10053`, `4c5bef2` and `723f746`, the verification-notes commits `bba04d0` and `cf2e7ef`, and the dependency bump `b12ce4b` (react-router, fast-xml-parser). Results (S1–S9), the owner's checks V1–V4, the privacy notice's [VERIFY] list and the decisions D5–D18 to check: `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md`. Open follow-ups: "Follow-ups from Release 1" below. Next: "Owner tasks". The bullets below are the earlier history.
- **2026-12-02:** Phase 3 core, Phase 4 core, Phase 4 later and Phase 3 deferred are merged on `main`. The review of PRs #1–#6 (2026-11-24) confirmed 16 bugs; all are fixed by `docs/superpowers/plans/2026-11-26-p4-review-fixes.md` (F1–F10, last commit `47c73e3`), with the owner's decisions P4 core D11–D17, P4 later D5 and P3 core D70. Results: P4 core verification notes, "Review fixes". Open follow-ups are below. Next: a pilot-readiness plan (export, PDF print, calendar editor, filters, production rollout) and the Phase 5 spec (including the owner's S-curve / float-distribution idea of 2026-12-01). The paragraphs below are the earlier history.
- Branch: `main` everywhere. On 2026-11-05 the owner made `main` GitHub's default branch and deleted `master` (P2 spec D20). On another computer whose clone still has `master`: `git branch -m master main`, `git fetch origin --prune`, `git branch -u origin/main main`, `git remote set-head origin -a`.
- The branch holds Phase 1: 20 plan tasks, one commit each, plus fix and docs commits. `v0.1.0` is the commit `docs: record the phase 1 browser checks`.
- Checks at that commit: `npm run check` passes (257 unit tests, `Contrast OK: 37 checks passed`, lint 0 errors and 13 react-refresh warnings), `npm run test:e2e` gives `12 passed`, and `npm run build` succeeds.
- The owner's decisions made during Phase 1 are rows D9–D15 of the spec's decisions log (`docs/superpowers/specs/2026-10-14-home-shell-design.md`, §10). One more, on 2026-10-17: e2e builds into `dist-e2e` and serves it on port 4174, and never reuses a running server (`playwright.config.ts`).
- The browser checklist and 25 open items are in `docs/superpowers/plans/2026-10-14-phase1-verification.md`.
- Phase 2 continues on the second computer (Windows 11, Docker Desktop 29 with the WSL 2 engine, the repo at `C:\Users\EkA\Desktop\scatchduler`). Each finished plan task is one commit, so `git log` shows how far it got. Task 1's assumption checks all passed (`docs/superpowers/plans/2026-10-15-phase2-verification.md`).
- Phase 2 is done: one commit per task (`git log`), plus the D23 test commit and the docs commits for the decision rows. Results after Task 19 (`docs/superpowers/plans/2026-10-15-phase2-verification.md` has the full list): `npm run check` = 70 test files / 410 tests, lint 0 errors / 13 warnings, `Contrast OK: 37 checks passed`; `npm run test:e2e` = `15 passed`; `npm run test:e2e:supabase` = `4 passed`; `npm run test:db` = 7 files / 106; `npm run test:integration` = 6 files / 45; `npm run check:secrets` is clean for both build modes. The two e2e suites share port 4174 (D28), so run them one after the other.
- The owner's Phase 2 decisions are rows D17–D28 of the P2 spec's decisions log (§13). D25–D28 were taken after Tasks 14–18 (the secrets-check wording, the mock/Supabase differences on unknown workspaces, the offline sign-out and storage open items, and the shared e2e port).
- Phase 3 core (`docs/superpowers/plans/2026-11-05-phase3-core.md`, 24 tasks) is in progress: Tasks 1–13 are done as of 2026-11-15, one commit per task (`git log`), plus docs commits for the owner's decisions D49–D65 (P3 core spec §11). Task 24 reads the owner's real exports from the git-ignored `real-exports/` folder of the main checkout; the owner has prepared them. Review findings left open are under "Open items from Phase 3 core reviews" below.
- Tasks 4–8 need no Docker; Tasks 9–17 do. On a computer without Docker, stop before Task 9.
- On the first computer, omit `root` from the workflow args (its default is `C:\scatchdule\scheduler-app`).

## Setting up the new computer

1. Get the repo: `git clone <remote URL>`, or `git clone scheduler-app.bundle scheduler-app` from a bundle file. Git stashes and ignored folders (`node_modules`, `dist`, `test-results`) don't travel; nothing in them is needed.
2. Install Node.js 22 LTS or newer, Git and Claude Code.
3. In `scheduler-app/`: `npm ci`, then `npx playwright install chromium`.
4. Check the copy: `npm run check` and `npm run test:e2e` should give the numbers above.
5. Set the repo's git identity if the machine has another default: `git config user.name "efe.asik"` and `git config user.email "asike20@itu.edu.tr"`.
6. For Phase 2, install Docker (on Windows: `wsl --install` in an admin PowerShell, reboot, then Docker Desktop with the WSL 2 engine; a company machine may need a paid Docker Desktop licence). Confirm with `docker --version` and `docker run hello-world`.

## How the work was run

These are the owner's working rules from Phase 1; keep them for Phase 2.

- Chat in Turkish; code, commits, docs and UI copy in English.
- Plan tasks in order, test first: failing test, the plan's commands compared with its Expected lines, then one commit per task. A step that can't run as written uses the closest equivalent and says so in the commit body.
- Never change the spec silently. When the spec looks wrong, or a test can't pass without changing it, stop and ask. Each answer goes into the spec's decisions log as a new D-row and into the plan's pins.
- Per task: implementer, then spec review, then quality review, one after the other; fixers commit their fixes as `fixup! <task subject>` commits (auto mode refused their `git commit --amend`), and the controller squashes them into the task's one commit after the reviews, folding each fixup's "Task commit body:" lines into its message. To rerun only the reviews on a committed task, pass `startAt: 'spec'` (or `'quality'`) and `resumeCommit`.
- Never leave a half-finished task: HEAD is always a completed task. If a usage limit cuts a task off, set the partial work aside (`git stash`) and run the task again.
- When the owner asks to stop after a task, finish that task and wait for an explicit go-ahead.

The per-task runner is `.claude/workflows/plan-task.js` (Claude Code Workflow tool). For a Phase 2 task, ask Claude to run it with these args (Task 1 shown):

```json
{
  "task": 1,
  "title": "Local stack, auth settings and assumption checks",
  "lines": "85-337",
  "commit": "chore: add the local Supabase stack, auth settings and assumption checks",
  "plan": "docs/superpowers/plans/2026-10-15-phase2-supabase.md",
  "spec": "docs/superpowers/specs/2026-10-14-phase2-supabase-design.md",
  "headLines": "13-84",
  "rulesLines": "13-58",
  "tableLines": "59-81",
  "root": "C:\\Users\\EkA\\Desktop\\scatchduler",
  "notes": "Context for this task: what earlier commits changed, the expected test counts, owner decisions that affect it."
}
```

`root` is the repo folder on the computer running the workflow; without it the script uses the first computer's `C:\scatchdule\scheduler-app`. `tableLines` points at the plan's task table (Phase 1's default is 51–74).

`startAt: "spec"` or `"quality"` with `resumeCommit` reruns only the reviews of a task that is already committed.

| Task | Plan lines | Task | Plan lines |
|---|---|---|---|
| 1 | 85–337 | 11 | 2136–2346 |
| 2 | 338–524 | 12 | 2347–2448 |
| 3 | 525–811 | 13 | 2449–2707 |
| 4 | 812–1128 | 14 | 2708–2937 |
| 5 | 1129–1380 | 15 | 2938–3023 |
| 6 | 1381–1593 | 16 | 3024–3179 |
| 7 | 1594–1681 | 17 | 3180–3275 |
| 8 | 1682–1816 | 18 | 3276–3426 |
| 9 | 1817–2015 | 19 | 3427–3478 |
| 10 | 2016–2135 | | |

The commit subject of each task is in its last step (`git commit -m "…"`).

## Kickoff prompt for Phase 2

```text
Read CLAUDE.md, docs/HANDOFF.md, the Phase 2 spec (docs/superpowers/specs/2026-10-14-phase2-supabase-design.md) and the Phase 2 plan (docs/superpowers/plans/2026-10-15-phase2-supabase.md).
Docker is running. Execute the plan task by task, in order, with the .claude/workflows/plan-task.js workflow as docs/HANDOFF.md describes.
For every task: write the failing test first, run the commands shown and compare with the expected output, then commit.
Stop and ask me if a Supabase assumption check fails, the spec seems wrong, or a test can't pass without changing the spec.
```

## Open items by Phase 2 task

From the verification notes, checked against the code on 2026-10-17. Numbers are the open-item numbers there.

| When | Item | What to do |
|---|---|---|
| Before Task 1 | 25 | Done: Docker Desktop runs on the second computer. |
| Task 2 | — | Names sort in Turkish alphabetical order (P2 spec D21); Phase 1's English-collation test in `MockRepository.test.ts` changes with it. |
| Task 3 | — | Stronger ordering tests from Task 2's review (P2 spec D22), pinned in Task 3. |
| Task 3 | 7 | Done in Task 3 (project `createdAt` clamped to its workspace's); D23 adds the test. |
| Before Task 4 | — | The D23 test commit (P2 spec §13). |
| Task 15 | — | From Task 3's review: the mock's `createProject` on an unknown workspace rejects `not_found`, while Supabase under RLS will likely answer `forbidden`; and the mock's project and share lists don't filter by membership. Neither is in the contract; check them when the Supabase contract runs. |
| Task 4 | 3, 4 | Task 4 rewrites `SignInPage`; P2 spec §5.4 already returns to `state.from` or `/home`. Check that the new button reads "Signing in…" while pending. |
| Task 6 | 9, 22 | Give the Role selects the ring-outline highlight (as in `AttributesStep.tsx`). The owner confirmed the WorkspacesPanel error reading (P2 spec D17). |
| Task 8 | 2 | Task 8's cover shrinking (long edge 1600 px, JPEG 0.85) should bring mock covers under the `localStorage` quota; check it. |
| Task 14 | 6 | Requests time out after 60 s (P2 spec D18, pinned in Task 14). |
| Task 17 | 26 | Give `playwright.supabase.config.ts` its own port and build folder and `reuseExistingServer: false`, as Phase 1's e2e config has. |
| Task 18 | 1, 27 | `"license": "UNLICENSED"` and `"private": true` (P2 spec D19). `master` becomes `main` (D20); the owner renames it on GitHub before CI is pushed. |
| Task 18 | 8, 15 | Make `check-contrast.mjs`'s main-module guard compare real paths and reuse it in `check-secrets.mjs`; add a favicon the owner approves. |
| Later | 11–14, 18–21, 23, 24 | Cosmetic or later-phase items; the verification notes list each one. |

The Phase 2 plan was written before the Phase 1 decisions D9–D15. Each task's notes should tell the implementer which of them it touches (for example D11–D13 for the dialogs, D14 for the shared table, D15 for To do), so plan assertions that predate them follow the spec.

## Open items from Phase 3 core reviews

Minor findings the task reviews left open, for the batched cleanup after the plan. None breaks data consistency.

| From | Item | What to do |
|---|---|---|
| Task 3 | Deadlock between `delete_schedules` and `delete_project` | Two owners deleting a schedule and its whole project in the same instant can hit 40P01 (generic error toast; data stays consistent). Fix: `delete_schedules` locks the project row before its delete, the order `delete_project` uses; map 40P01 in `errors.ts`. |
| Task 4 | Empty file on the interim Supabase import path | A 0-byte `.xer` passes the P2 dialog's schema, then fails the `source_file_size` check with the generic validation toast. Task 23's `FILE_EMPTY` replaces this path; check it there. |
| Task 4 | No test for the adapter's "Use a .xer, .xml or .csv file." refusal | Interim path only; Task 23 removes it. Check it is gone. |
| Task 4 | `schedule_imports_delete` and service-role inserts | The policy's NOT EXISTS check runs under the editor's RLS; a service-role insert (seed) naming another workspace's object would be invisible to it. Keep seeded objects inside their own workspace folder. |
| Task 4 | The storage path rule accepts lower-case UUIDs only | Both producers emit lower case; keep it so for any new writer. |
| Task 5 | Mock and Supabase differ on coordinates past six decimals or out of numeric range | The mock checks the range before rounding (binary `toFixed`); Postgres casts to `numeric(8,6)`/`numeric(9,6)` first, and an overflow (22003) maps to `unknown`. The wizard (Task 16) range-checks input. Fix: round before the range check in the mock; mapping 22003 to `validation` is the owner's call (outside spec §4.11). |
| Task 5 | Untested paths | `updateProject`'s value checks on the mock; Supabase removing a new cover after a failed update; cover `'remove'` deleting the old object; `useUpdateProject` shrinking a File cover. |
| Tasks 5, 7 | Stale mock data in development browsers | `MOCK_DB_VERSION` stays 3 (plan pin), so a browser that saved mock data during Tasks 3–6 lacks the new project attributes and schedule fields (`archivedAt`, `isCurrent`, baseline, notes); its projects show 0 schedules. Run `window.__resetMockDb()` before visual checks. |
| Task 6 | Mock project deletion not checked in the store | No test reads the mock store after `deleteProject` (schedules, shares, `task.projectId = null`); `listSharedWithMe` hides orphans anyway. Add a `MockRepository.test.ts` case. |
| Task 6 | `useDeleteProject` cache effects only partly tested | The hook test checks only the projects list; add assertions for removing `project(ws, id)` and the `allSchedules`/`sharedWithMe`/`workspaces` invalidations. |
| Task 6 | Storage bulk delete caps at 1000 objects | `deleteProject` (and Task 8's `deleteSchedules`) send one `remove(paths)` per bucket (plan pin); over 1000 objects the request is refused and every object is orphaned. Far off; owner's call: accept, or chunk by 1000. |
| Task 6 | Two owners deleting the same project at once | The second call waits at the row lock, deletes 0 rows and raises 42501, so the user sees "You don't have permission to do that." instead of "Project not found". Fix in a new migration: raise P0002 when the delete affects 0 rows after the lock. |
| Task 7 | Interim import: the adapters refuse unsupported files differently | The mock accepts `.xlsx` and refuses others after the role check with the generic copy; Supabase refuses anything but `.xer`/`.xml`/`.csv` first with "Use a .xer, .xml or .csv file.". The UI can't reach it; Task 23 removes the path. |
| Task 7 | Schedule hooks' cache refresh untested | No test for `useUpdateScheduleDetails`, nor for `useCreateSchedule`/`useImportSchedule` refreshing `allSchedules()` and `sharedWithMe()`. |
| Task 7 | Seed R6 not pinned | No test checks that each seeded project's status date equals its current schedule's, nor the spec §4.5 notes and update numbers; Supabase's sync trigger would hide a drift the mock shows. |
| Task 7 | Update number 1.5 | The mock gives validation; Supabase's int parameter fails with 22P02 → unknown. The Task 21 form checks whole numbers. |
| Task 8 | Mock archive rules not pinned | No mock test for re-archiving keeping the first `archivedAt`, nor for a restore moving `updatedAt` (R11); pgTAP 09 pins both on the database. |
| Task 8 | Distinct ids and the archive hook untested | `deleteSchedules([id, id])` works on both adapters but no test pins it; `useSetSchedulesArchived` has no hook test. |
| Task 9 | `MM/DD/YYYY` accepts only `/` | `03-15-2026` fails under every format, even when chosen by hand. One line in the `dates.ts` format table adds `-`; check the guess order so day-first files aren't guessed month-first. |
| Task 9 | `detect.ts` root-attribute regex is quadratic | Bounded by the 64 KB head (3.5 s worst case, under the 30 s watchdog). Make it linear if it ever shows. |
| Task 9 | UTF-8 with a byte-order mark can get `ENCODING_INVALID_BYTES` | Its copy says "choose another encoding", but a byte-order mark can't be overridden (§5.4). Tasks 22–23 decide where the override is offered. |
| Task 10 | Plan test name now misleading | "stops on a calendar it needs but cannot read, or whose base is missing" keeps its plan name, but after D51 a missing base no longer stops the import. Rename it; the plan's `__proto__: 'x'` literal should read `['__proto__']: 'x'` for later readers. |
| Task 10 | XER paths without a dedicated test | A file without `%E` being unreadable, `FILE_UNREADABLE` with no usable calendar, `CONSTRAINT_UNSUPPORTED` for an unknown `cstr_type`, `LINK_SELF` and `LINK_UNKNOWN_ACTIVITY` in XER, `TEXT_TRUNCATED`. A fuzz run showed none of them throw. |
| Task 10 | Stray `)` before a second Exceptions container | Refused (`CALENDAR_UNREADABLE`), not repaired, when a file has both D53 damages at once. Fails safe; a refinement could try each `)` before an Exceptions container. |
| Task 11 | Calendar expansion work has no total bound | Every Exception record expands fully even when its dates repeat; a crafted 20 MB file takes about 26 s. The browser worker's 30 s watchdog covers it; Phase 4's Node path needs a per-calendar step budget. |
| Task 11 | MSPDI paths without a dedicated test | Links of null or inactive tasks dropped uncounted; a missing link Type read as FS; a working day or exception with no WorkingTimes makes the calendar unreadable; duplicate or UID-less Calendar elements give `CALENDAR_UNUSED_SKIPPED`; with no date at all recurrences expand over 1984-01-01..2149-12-31. |
| Task 11 | `calendars.ts` duplicates `dates.ts` day arithmetic | Export the day-number helpers from `dates.ts` and reuse them. |
| Task 11 | Nesting limit boundary | `maxNestedTags` 100 refuses from 102 levels (root not counted); no test pins it. Decide whether the root is level 1 and pin it. |
| Task 11 | Reader stricter than detection | Whitespace before `<?xml` passes `detectFormat` as MSPDI but `readMspdi` gives `FILE_UNREADABLE` (XMLValidator). Malformed XML, so within §5.2; check in V9. |
| Task 11 | Tasks but no Calendar element | `FILE_UNREADABLE` at the first non-elapsed task (consistent with §5.5); pin it in a damaged-file case. |
| Task 11 | Task without a UID | Read with an empty code and location "Task UID " (UID is required by the schema; damaged files only). Skipping it or coding it from its ID needs new §5.12 copy; decide with V9. |
| Task 12 (fix before V9) | Merged title banner fools the header-row guess | `headerRowGuess` runs after `fillMerges`, so a title merged across A1:G1 counts as seven text cells: row 1 is guessed and no column is mapped. Common in hand-made Turkish Excel schedules. Count cells a horizontal merge filled once (or require two distinct texts); refines the plan pin, record it. |
| Task 12 (fix before V9) | Decimal guess ignores predecessor lags | Guessed only from Duration and % complete; whole-number durations with `T1SS+1,5 g` guess `.`, so the cell splits on `,` (a 1-day lag, and `5 g` gives `TABLE_BAD_LINK`). Add the lag amounts to the vote. |
| Task 12 | Untested pinned table behaviours | `fillMerges`, `{sheet}!{cell}` locations, `columnLetter` past Z, WBS paths on `/` or `>`, `DUPLICATE_CODE` after the 40-character cut; `TABLE_BAD_DATE`, `TABLE_UNKNOWN_TYPE`, `TABLE_MISSING_NAME`, `LINK_UNKNOWN_ACTIVITY`, `TABLE_BAD_LINK`, `ELAPSED_LAG` in tables. |
| Task 12 | `LINK_UNKNOWN_ACTIVITY` names a fragment | An unknown `CON-9999` is reported as `CON`; use the whole token as the original. |
| Task 12 | Deflate slack is quadratic | A tiny deflate stream followed by MBs of slack takes about 17 s per `checkZip` on 20 MB, and `xlsxSource` runs it on every preview change. Refuse an entry whose output stops while many compressed bytes remain, or cache the guard result per file. |
| Task 12 | Date-only times with long days | `TABLE_ASSUMPTIONS` keeps date-only starts at 08:00 and finishes at 17:00 even when D61 moves a day over 15 hours to start earlier. Revisit if long days are used. |
| Task 13 | xlsx without a correct dimension | D65 detects rows past the 100,000-row window from `!fullref`, which SheetJS takes from the sheet's `<dimension>`. A sheet without one, or understating it, loses rows past 100,000 silently. Excel always writes it; closing the gap needs a scan of the sheet XML for its last row. |
| Task 13 (fix before V9) | A crafted xlsx can exhaust worker memory | `xlsxSource` builds each dense row out to its last cell (up to 16,384 columns); about 117 KB of heap per row with a value in column XFD, so a 3 MB workbook with `x` in XFD1..XFD100000 needs about 12 GB and can crash the tab before the 30 s watchdog. Keep only the first 201 columns when building the grid and flag a row that reaches past them, so `FILE_TOO_MANY_COLUMNS` still fires. |
| Task 13 → Task 23 | Review step's status date | Any status date passed to `analyze` gives `statusDate.source: 'user'` and drops `STATUS_TIME_KEPT`. While the Review field still holds the file's own date, pass null. |
| Task 13a | Lag votes lost after a `,` followed by a digit | In a `.`-decimal table whose Predecessors list numeric Task IDs with `,` (`3FS+1.5 days,5`), `lagAmounts` ends a token only at a `,` no digit follows, so that lag gives no vote. The guess defaults to `.`, so it flips only in mixed hand-written cells. End a token also at a `,` after a complete lag with a unit or `%`, and add `3FS+1.5 days,5` → `['1.5']` to the test. |
| Task 13b | Two crafted-file timings measured at 20 MB | The Task 11 calendar-expansion case (about 26 s) and the Task 12 deflate-slack case (about 17 s, quadratic) were measured at the old 20 MB limit; at 50 MB (D67) both grow, the deflate case about 6x. The 30 s worker watchdog still protects the browser; Phase 4's Node path needs the bounds those rows name. |
| Task 13b | The interim dialog's hint has no test | `FILE_HINT` in `ImportScheduleDialog.tsx` reads "· up to 50 MB" but nothing pins it; Task 23 replaces the dialog, so check its replacement's hint test instead. |
| Task 14 → Task 22 (fix there) | A worker that can't start looks like a slow file | `client.ts` handles neither the worker's `error` nor `messageerror`, and a throwing `new Worker(...)` escapes as a plain `Error`. After a deploy, a tab left open loads a missing `worker-<hash>.js`: the user waits 30 s and reads "This file took too long to read". Give `WorkerLike` an optional `onerror` that rejects open requests with code `failed`, and wrap `createWorker()` so its throw becomes `ImportClientError('failed')`. |
| Task 14 → Task 22 | A new file waits behind the old one | Requests share one worker; Task 22 should call `parser.cancel()` before inspecting another file (Review Focus 4), so a slow file A doesn't delay, or time out, file B. |
| Task 14 → Task 23 | V6 still open | The app build emits no worker chunk until the dialog imports `useImportParser` (checked with a two-entry build). Rerun `npm run build && ls dist/assets \| grep -i worker` in Task 22/23. The worker builds as IIFE (Vite's default, V6's fallback): record it with V6; an `import()` inside the worker would not build. |
| Task 14 | Client paths without a test | Answers arriving out of order (the pinned test answers in order), `worker.ts` routing and transfers, `ok:false` → `no_file`/`failed`, the xlsx Blob type, `dispose()`, the watchdog timing a queued request from when it became the oldest. |
| Task 15 → Task 23 | A report without a stored copy differs by adapter | Supabase takes the stored-import path only with both `stored` and `report`; the mock keys on `report` alone. No caller sends a report without `stored`, and Task 23 makes every field required; check the two agree then. |
| Task 15 | `saveFile` has no test of its own | Every hook test mocks it; Task 23's e2e CSV download covers it. A `download.test.ts` would pin the `download` attribute and the URL revoke. |
| Task 15 | Fallback download name keeps `.gz` | When `source_file_name` is null, `getScheduleSourceFile` names the gunzipped file after its stored path (`{uuid}.xer.gz`). Both adapters always set the name, so only hand-made rows; strip a trailing `.gz`. |
| Task 16 | Coordinate behaviours without a test | (a) After a failed submit, clearing Latitude clears "Enter both latitude and longitude" under Longitude (the `deps` option); (b) a pasted pair re-checks both fields after a submit; (c) a paste is ignored while saving; (d) the "both" error sits on the *empty* field (the schema test compares messages, not paths); (e) Latitude and Longitude are described by the coordinate hint (`aria-describedby`). The code is right today; one wizard test and two assertions would pin it. |
| Task 16 | Status has no required marker | Spec §6.5 calls Status required (default Active), but the pinned `SelectField` has no `required` prop, so there is no `*` or `aria-required`. Status can't be empty; add the marker when `SelectField` gains the prop. |
| Task 17 | "A workspace that isn't mine" test doesn't reach its branch | The mock `getProject` ignores the workspace, so the case ends on the "elsewhere" branch; the `workspaces.isSuccess && workspace === undefined` clause in `EditProjectDialog.tsx` is never the deciding condition. Make the case load a project of a workspace missing from my list (e.g. after removal). |
| Task 17 | Skeleton then wizard replays the open animation | When reads take over 300 ms the skeleton `DialogShell` is replaced by the wizard's `FormDialog` (a separate Radix dialog), so the overlay animates twice; visible with the mock's 400 ms latency. Owner's visual check; a fix needs `FormDialog`/`DialogShell` to share one dialog. |
| Task 18 | Toolbar behaviours without a test | The search draft under a router that applies URL changes in a transition (`createMemoryRouter` + `RouterProvider`; unit tests use `MemoryRouter`, which doesn't); choosing "Any" removes the filter; every URL change replaces the history entry; a click on the pressed layout item does nothing. All work today (checked with throwaway tests). |
| Task 18 | Owner's visual check | The status badge on Home cards over cover photos and generated covers, both themes; the layout toggle (icons only below 640 px) and its pressed outline; the generated `toggle.tsx` keeps a 50 % focus ring, overridden where it is used, so a later Toggle user must repeat the override (or fix it in a wrapper, as 1f3d241 did for inputs). |
| Task 19 (owner's visual check) | Long project names in the List don't truncate | The List table uses the auto layout and every cell is `whitespace-nowrap`, so a long name widens the table: the panel scrolls sideways (at 375 px 508 in 336; at 1100 px 943 in 877) and on phones the Actions column sits off-screen inside it. The page itself no longer scrolls. Owner's choice: accept scrolling in the panel, or cap the Project column / use a fixed layout so names truncate (as `SharedSchedulesTable` does). |
| Task 19 → Task 20/21 | Focus lost when an edit moves a project out of the filter | On the Projects page with `?status=active`, editing a project to On hold removes its card; the dialog's opener is gone and focus falls to `<body>`. `DialogShell`'s close autofocus could fall back to `h1[tabindex="-1"]` as `DeleteProjectDialog` now does. |
| Task 19 | `VIEWER_HINT` copied in three places | `ProjectsPage` and `WelcomeBanner` hold the same viewer hint, and Task 20 needs it again; one shared constant (e.g. in `roles.ts`). |
| Task 20 | Files page and New schedule paths without a test | A click on the viewer's aria-disabled New schedule / Import schedule opens nothing; "Open current schedule" is hidden without a current schedule; Code stops following the suggestion once edited, and once a submit has started; the Not found test never renders an unknown project id; Retry on a failed project or workspace read; the cover photo's fallback. |
| Task 20 | Shared pieces copied | The viewer-hint button (ProjectsPage's NewProjectButton, WelcomeBanner's action, the files page's HintedButton; Task 21 needs it again), `orDash` (ProjectsPage, SchedulesTable) and the outline-on-page classes `border-input bg-card dark:bg-card` (three places): move to `components/common` and `lib/format.ts`. "The schedule editor isn't available yet." is a local constant Task 21's menu also needs. |
| Task 20 | "Imported" without a file name | An imported schedule whose `sourceFileName` is null shows "Imported", not spec copy; the database fills the name on every import, so only hand-made rows. |
| Task 8 | Over 500 ids with several non-UUIDs | The mock says "Select 500 schedules or fewer."; Supabase collapses non-UUIDs to one id and says "Some schedules are no longer available.". The UI passes one id (D13). |

## Open items from the review of PRs #1–#6 (2026-11-24)

Minor findings of the review of the merged PRs #1–#6 that the fix plan (`docs/superpowers/plans/2026-11-26-p4-review-fixes.md`) does not cover. None loses saved data; the privacy and robustness rows come first.

| From | Item | What to do |
|---|---|---|
| Fix plan F7 | Snapshot decoding still runs on the main thread | F7 caps the input at 20 MiB and the gzip trailer at 256 MiB, which bounds memory but not CPU: a gzip bomb whose trailer understates its size still inflates fully before failing as corrupt, and a pathological 256 MiB JSON can still exhaust the tab. Fix: decode in a worker with a streaming cap. |
| Fix plan F7 | Two concurrent folder deletes under one parent | Both can rename a child to the same free name and one fails with 23505 (generic error). Rare; fix: lock the parent's children before numbering. |
| PR #4 | Old snapshots are never deleted | Editors may delete only objects they uploaded, so B can't remove A's superseded snapshot (`removeQuietly` hides the refusal); the delete RPCs return only the current path, so orphans (up to 20 MB each) survive schedule and project deletion. Fix: the delete RPCs return every object under the schedule's folder; editors may delete unreferenced objects older than about 1 h. |
| PR #4 | A status-date change on an unlocked schedule can be lost | `update_schedule_details` changes `status_date` without bumping `data_revision`; a later lock holder whose document was loaded earlier saves revision N and reverts it. Fix: bump `data_revision` on that change for materialized schedules. |
| PR #4 | Locks are per user, not per tab | Two tabs of one user both hold the lock and a release in one drops the other's. The revision check prevents data loss. Fix: a lock token from acquire, required by renew, save and release. |
| PR #4 | Mock and Supabase differ | An outsider gets `forbidden` (mock) vs `not_found` (Supabase); a missing snapshot gives `{document: null}` (mock) vs an error (Supabase); the mock never runs the codec's checks. |
| PR #4 | pgTAP gaps (`11_schedule_data.test.sql`) | 42501 for viewers and share recipients on save, renew, release and force-release; a non-holder saving during a lock or after taking over an expired one; negative storage INSERT/DELETE cases; the on-delete-set-null lock trigger. |
| PR #6 | Library loads cap at 1000 rows | `getLibraryData` runs unpaginated selects while `supabase/config.toml` sets `max_rows = 1000`; large or heavily shared accounts get a silently cut-off Library. Fix: paginate, or filter on the server by member workspace. |
| PR #6 | `copy_schedule` limits differ from the table | The RPC allows names up to 120 characters but `schedules.name` is 1–80, and it doesn't check the code format; either raises a raw 23514 (generic error), while the mock accepts 81–120. Fix: 80 characters and the code regex in the RPC with app hints. |
| PR #6 | Spec drift: `copy_schedule` copies the original file | The RPC takes `p_source_file_path` and copies the file, while spec §4.4 / R6 say the copy shares the path (the unique index makes sharing impossible). V2 counts 46 assertions; the file declares `plan(43)`. Owner: amend the spec with a D-row. |
| PR #6 | Gantt drag robustness | `ScheduleGantt.tsx` dispatches whenever `onDispatch` exists, not only in edit mode, and `useScheduleEditor.dispatch` has no mode guard; a `{ok:false}` result (duplicate link) shows nothing; without pointer capture, leaving the canvas cancels the drag. |
| PR #6 | Command palette differs from spec §6 | Missing Undo, Redo, Done editing and Zoom: Day/Week/Month/Quarter; the TopBar label reads "Search…" instead of "Search or run a command…"; `Ctrl+K` also fires while typing in inputs and over other dialogs. |
| PR #6 | CLAUDE.md rule 5 | `FolderDialog` (FolderSidebar) and `ProgramDialog` (ProjectsPage) are creation dialogs held in local state, not opened through `useDialogs` / `DialogHost`. |
| PR #6 | Assigning a program sends the whole project | ProjectMenu calls `updateProject` with the cached summary row: it can overwrite a concurrent edit and bumps `updated_at` (reorders Recent projects). Fix: a program-only update. |
| PR #6 | Smaller items | No indexes on `schedules.folder_id`, `projects.program_id`, `folders.parent_id`; the Library isn't refreshed after a save or lock change (up to 30 s stale); the map can't be panned with the keyboard and its legend leaves out "cancelled"; pgTAP 12 lacks negative cases (cross-project folder moves, copy into another project's folder, outsiders on programs, share-recipient writes, storage during a copy); ScheduleGantt.test asserts the duration as `expect.any(Number)` and never checks that view mode doesn't dispatch. |
| PR #5 | Engine rules never read | `ssLagFromInProgress` and `completedPredLag` are pinned rules the solver ignores, so overriding them does nothing; the self-link and duplicate-link warnings of spec §5.3 are never produced (`graph.ts`). |
| PR #5 | Engine details | An in-progress LOE's start is replaced by an earlier predecessor date (bar starts before its actual start); a start milestone FS → finish milestone puts the finish milestone before its predecessor (check P6). |
| PR #5 | UI details | WBS-summary rows never get calculated dates (Calculated mode falls back to imported dates); in As imported mode `rows.ts` and `rollup.ts` disagree on an in-progress start; driving-path tracing follows the worker's last solved document (after F5 then Discard, the discarded edits); `ScheduleGantt.tsx` calls `new Date()` during render (CLAUDE.md `useNow` rule; "today" doesn't move after midnight); the grid has no `aria-activedescendant` or cell navigation. |
| PR #5 | Tests that can't fail | `properties.test.ts` uses one calendar and no progress, constraints, LOE, ALAP, elapsed lags or mixed calendars, and its TF check recomputes the implementation's formula; add properties: every link satisfied by the early dates, 0 ≤ FF ≤ TF. The oracle ratchet pins 50–75 % mismatches on 4–6-activity hand-made fixtures and doesn't compare the driving path (S5); forward goldens lack `project_default` / `elapsed_24h` lag calendars. |
| PR #3 | Spec details | `calculation_mode` default `'calculated'` mislabels P3 imports until materialized (D3: "As imported"); P4 needs codes unique ignoring case but P3 checks exact case, and unresolved links are dropped without a warning; MSPDI `ScheduleFromStart = 0` isn't handled; the `oracle-ratchet.json` key `project.xml` names a missing model file; the frame budget is 10k rows in S6 but 50k in §7.2; `app-map.md` §3.1 still states the old lag calendar; P6 `finishMilestoneOnPredFinish = false` needs a [VERIFY]; MSP lag calendar = successor (D4) is unverified. |
| PR #1 | Import dialog details | The status-date hand-off passes the field even when it equals the file's date (source `'user'`, `STATUS_TIME_KEPT` dropped, hint still "From the file"); `pickDefaultProjectId` can still pick a baseline project when every other row has errors (D56); `clientErrorMessage` shows raw messages ("no_file" after a worker timeout, worker "Uncaught …", a failed worker load blamed on the file); a UTF-8 file with a BOM gets "choose another encoding" though the UI shows a read-only line (owner decision); the Name default uses `sourceProject.name` for every format (spec §6.4: XER only; MSPDI writes the file name); the Review "Detected:" line shows the current encoding and disappears after an XER encoding change. |
| PR #1 | Import test gaps | No test that a new file calls `parser.cancel()` (fake clients have no `cancel`); none for the baseline default, "· Baseline of {code}", or `onmessageerror`; "refuses a file by its name, its size or its content" never checks size; V8 is still "pending — Task 23" with the old 20 MB / 4 MB wording. |
| PR #2 | V9 deferred checks | The source tools' totals were never compared, so V9 is partly verified (real MSPDI, Turkish workbook and totals: owner checklist item 5). |
| Fix plan F2, F3 | Backward-pass fidelity | Three cases give late dates P6 wouldn't: (1) a started activity with an SS + lag successor takes its late finish from that link (A started Mon, 3 d left at the Wed status date, B SS + 3 d → A TF −1 d, though A's start can't move; probe 2026-11-26); (2) elapsed lags on FF/SF links aren't mirrored by `reverseLinkFinishBound` (a two-activity chain gets TF −420 and a false `NEGATIVE_FLOAT`); (3) P6 ALAP with elapsed lags or mixed calendars keeps logic but can move a successor later (98 of 8,031 generated schedules). Check each against P6, then fix the backward pass. |
| Oracle 2026-11-26 | Low P6 match on some sample files | Before the fixes 12 of 73 sample XER files matched P6's early start on fewer than half of their activities (overall es 75.3 %, tf 81.5 %). Several match total float fully while dates don't, which suggests file dates computed at another data date. After the fix plan, diagnose them with anonymous per-cause counts (stale file dates, calendars, constraints, progress). |
| Oracle 2026-11-26 | SS lag rule (`sched_lag_early_start_flag`) | Every sample file says `Y`. On 56 SS links from an in-progress predecessor, P6's stored successor start equals the engine's rule (lag from the actual start, floored at the status date) in 23 cases, "status date + full lag" in 2, and neither in 30. `ssLagFromInProgress` stays unread until the 30 are explained. |
| Fix plan F6 | Downloaded unsaved changes can't be loaded back | D16's "Download your changes" saves plain JSON; add a restore path (open a downloaded document as a new revision after a check) when there is demand. |

## Follow-ups from the fix plan (2026-11-26 – 12-02)

Minor findings of the task reviews that the plan left open. None loses saved data.

| From | Item | What to do |
|---|---|---|
| F2 | LOE-to-LOE chains | The LOE post-pass can read a later LOE's placeholder dates (non-LOE dates are unaffected). Place LOEs in dependency order among themselves. |
| F2 | Engine budget test covers no ALAP or LOE | `budget.test.ts` never takes the ALAP re-run path (probe: 50k with 5k ALAP ≈ 350 ms). Add ALAP and LOE activities to its generator. The 10k budget (300 ms) also failed once at 341 ms under parallel load: wall-clock budgets are flaky on a busy machine. |
| F2 | Drivers after ALAP; LOE leads | An ALAP-delayed task keeps its early driver in the UI; a lead from an LOE no longer raises `TRUNCATED_LEAD` (untested). |
| F3 | Relationship free float in days | The Relationships tab formats relationship free float (on the predecessor's calendar) with the selected activity's hours per day; wrong in days when the calendars differ. |
| F3 | Rollups of old saves | The editor seeds WBS rollups from the stored summary, so a schedule saved before F3 can show a WBS critical flag from completed work until the first rollup returns. |
| F3 | Small engine items | The `forwardLinkBound` comment is wrong for in-progress successors without a status date (their driver link shows not driving); no test pins "links into completed successors never drive". |
| F10 | As imported criticality | As imported mode decides criticality by total float even for files whose critical path type is longest path (the ImportModel has no imported longest-path flag). |
| F4 | Details % draft | Ctrl+S or F5 while a % complete draft is being typed saves or calculates without it (the draft commits on blur); the Gantt drop's "keeps the % type" is tested only at helper level. |
| F5 | Dragging in-progress and fractional bars | Drag and resize use the original duration for in-progress bars (commit original = remaining); the resize preview keeps the finish's time of day, so fractional-day bars or uneven calendars can differ from Calculate; an activity flagged elapsed on an 8 h calendar shows its grid duration in 8 h days. |
| F7 | Codec and R11 tests | Codec tests don't pin "the Blob is measured before it is read" or a subarray input; pgTAP 13 doesn't pin that restoring an archived schedule stays allowed under another user's lock. |
| F6 | Inline query key | `useScheduleDocument`'s prepare query uses an inline key, against CLAUDE.md rule 4 (since `048dd02`). |
| F8 | Card of a hidden pin | A selected project's card stays open when resizing filters out its pin. |
| F9 | Cleared date on a file-dated row | After a failed import re-check, a row whose file has a date but whose field the user cleared (so the project date applies) gets the project date back as an edited value: the checks match, but the schedule would store that date instead of null. |
| Oracle | Low P6 match on some sample files | 12 of 73 sample XER files match P6's early start on fewer than half of their activities; diagnose with anonymous per-cause counts. |

## Follow-ups from Release 1 (2026-12-03 plan)

Minor findings of the Release 1 task reviews that the plan left open (controller notes in the verification notes). None loses saved data.

| From | Item | What to do |
|---|---|---|
| Task 4 | 24:00 actual finishes show the next day | An actual finish at the end of a day that works until 24:00 is shown on the following date. Show it on the day it ends. |
| Task 5 | Undo of an Apply hides the moved-date banner | After Update progress is applied from the R2 banner, undoing it doesn't bring the banner ("The status date moved to {to}. Update progress, or calculate.") back. Show it again whenever the editor returns to the moved status date. |
| Task 9 | The Gantt highlights only the anchor row | With several activities selected, the grid highlights them all but the Gantt only the anchor row. Highlight every selected row in the Gantt. |
| Task 9 | Hidden selected activities can be deleted | Activities that stay selected after their WBS is collapsed are deleted with the visible ones (the spec is silent). Owner's call: drop hidden rows from the selection, or keep this and say so. |
| Task 10 | Focus after Apply from the R2 banner | The banner that opened Update progress unmounts on Apply, so focus falls to `<body>`. Return focus to the grid. |
| Task 10 | Window shortcuts while a dialog is open | F5 (Calculate) and Ctrl+Z (Undo) still act while a dialog is open. Ignore the window shortcuts while a modal dialog is open. |
| Task 10 | One engine worker per Update progress dialog | Each opening of the dialog starts its own engine worker. Share the page's engine worker. |
| Task 12 | Compared bars: links, ports and LOE | While comparing, the bars move to the top of the row (R26), but links and ports stay at the row centre; LOE bars, 6 px otherwise, take the compared bars' 12 px. Attach links and ports to the compared bar; the LOE height is the owner's call. |
| Task 15 | Editable while the as-planned progress runs | In the New update flow with "Progress activities as planned…" checked, the editor accepts edits while the worker computes; such an edit can be overwritten by the progress edit. Block edits until the progress is applied. |
| Task 15 | S6 adds an "Update N" each run | Each `npm run test:e2e:supabase` run adds one update to the shared local database; `npm run db:reset` clears them. Let S6 clean up after itself. |
| Task 17 | No non-working-day bands or links in the PDF | The report's Gantt draws bars, progress, critical, baseline and WBS bars and the status-date line, but not the non-working-day bands or the relationship lines. Add them if the owner wants them. |
| Task 17 | A4 Progress view leaves a narrow Gantt | On A4 the Progress view's columns leave about 214 pt for the Gantt. The owner checks it in V2; if it is too narrow, shrink the columns or the font on A4. |

## Follow-ups from Release 2 (2026-12-09 plan)

Minor findings of the Release 2 task reviews that the plan left open (controller notes in the verification notes). None loses saved data. The owner answered the eight open questions on 2026-12-16 (spec D25–D32); the stale WBS-summary dates of Task 5 are fixed by D25.

| From | Item | What to do |
|---|---|---|
| Task 1 | Hand checks on old local data | A browser that stored the mock database before Task 1 keeps UP-01 without a document, because the mock database version wasn't raised (Release 1 didn't raise it for BL-01 either). Run `window.__resetMockDb()` in the browser console before checking the Dashboard by hand. A local Supabase stack seeded before Task 1 needs `npm run db:reset`. |
| Task 9 | `ProjectPlaceholderPage` clean-up | It is no longer routed; its tests exercise DashboardPage's project loading through the `/dashboard` URL. Move those two tests into `DashboardPage.test.tsx` and delete the component. |
| Task 9 | `EmptyState` heading level | `NothingToAnalyse` copies `EmptyState`'s markup because `EmptyState` renders its title as a `<p>`. Give `EmptyState` an optional heading level and use it there. |
| Task 11 | `ChartCanvas` heading level | ChartCanvas titles its chart with an sr-only `<h3>`. Inside the "Progress and plan changes" section, itself an `<h3>`, the "Progress split" heading sits at its section's level. A heading-level prop on ChartCanvas keeps the outline nested. |
| Task 13 | A heading for the curve card's loading state | While the curves load, or after they failed, the Progress tab's curve card shows a skeleton or "—" without a heading, because the chart's heading lives inside `ChartCanvas`. Render the chart's heading in every state (together with the row above). |
| Tasks 3, 9, 11, 12 | Tests that time out under full-suite load | The SchedulePage R22 tests, ImportScheduleDialog, NewProjectWizard, LibraryPage, DashboardPage's Schedules popover test and `src/engine/budget.test.ts` (300 ms limit) can time out in a full run on a busy machine and pass alone. Run full suites with `npx vitest run --maxWorkers=3`; give the slow files more headroom. |
| Owner answers | A second scroll for a linked activity isn't tested | When D28 turns the filters off after the comparison loads, the grid scrolls again to the linked row's place among all rows. The seed's Harbor update is too small to test it (its only on-time activity sits in row 1); a test needs a larger schedule. |
| Owner answers | The schedule page's own status-date notice | Release 1's View-mode notice still reads "Dates were calculated with the status date —. …" when the document has no status date, the wording D26 replaced on the Dashboard. Give it the same two variants. |
| Task 15 | S5 adds an "Update N" each run | Like S6, each `npm run test:e2e:supabase` run adds a new update to Harbor Logistics Hub in the local database; `npm run db:reset` clears them. Let S5 and S6 clean up after themselves. |

## Follow-ups from Release 3 (2026-12-10 plan)

Findings of the Release 3 tasks that the plan leaves open (controller notes in `docs/superpowers/plans/2026-12-10-ai-connection-mcp-verification.md`).

| From | Item | What to do |
|---|---|---|
| Task 2 (D36) | Signed-in users can't add schedule shares | Phase 2's `shares_insert` (`supabase/migrations/20261025221812_rls.sql`) checks `schedules`, and `schedules_select` reads `schedule_shares`, so every insert into `schedule_shares` by a signed-in role stops with 42P17 (infinite recursion). The Phase 2 spec lets the sharer add one when they are an editor or owner of the schedule's workspace. Nothing breaks today: the app has no sharing UI and shares are made only with the service role. Before building one, break the loop in a new migration (for example, a definer helper that answers "may I share this schedule" without the policies) and add a first-party share-insert test to `04_rls`. Task 2's row "AI claims share nothing" accepts 42501 or 42P17, so it passes either way. |
| Task 3 | Don't redeploy `invitations` before the signing-key migration | Since Task 3 it accepts only ES256 or RS256 tokens from the project's JWKS. On a project that still signs with the legacy HS256 secret, every invite and revoke answers "Please sign in again." Check the dashboard's JWT signing keys page before `npx supabase functions deploy invitations`; Task 13 adds the migration to the runbooks. Moving `production` doesn't deploy functions. |
| Task 3 | `invitations` trusts the claims until they expire | It no longer asks Auth about the session (R6 layer 3), so after a sign-out an unexpired access token (up to 1 h) can still invite and revoke as owner, as with PostgREST. Mention it in Task 13's runbook next to `--no-verify-jwt`. |

## Owner tasks

- **Now (Release 2, 2026-12-15):**
  1. The manual checks V1–V4 in `docs/superpowers/plans/2026-12-09-insight-analytics-verification.md` (the finish trend against P6 on a real project with 3 or more updates, the split on one real period, the Dashboard's load time for 12 updates of about 2,000 activities, the A4 analysis PDF), and a look at the decisions D3–D24 and the plan's calls listed there.
  2. The open questions at the top of that file, one line each.
  3. Approve moving the `production` branch, so the Dashboard reaches the live site.
- **From Release 1 (2026-12-08):**
  1. The manual checks V1–V4 in `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md` (a real P6 XER with progress, the A3 and A4 PDFs in Acrobat and a browser, a 2,000-activity export under 10 s, one full cycle against P6), and a look at the decisions D5–D18 listed there.
  2. The production setup (`docs/runbooks/production.md`): Supabase Cloud in Frankfurt, Cloudflare Workers static assets, the Google OAuth consent screen published, SMTP with a sender domain verified by SPF and DKIM. Owner decision 2026-12-12: `*.pages.dev` is blocked in Turkey, so the app moved from Cloudflare Pages (P2 spec D9, §10) to the Worker `scatchduler` set up by `wrangler.jsonc`, served on `workers.dev` until a custom domain is added. Non-production branch builds stay off, so there are no mock-mode previews for now. The privacy notice still says the app is served by Cloudflare Pages; that copy is the owner's call before the lawyer's review.
  3. The privacy notice (`/privacy`, `src/content/privacy-notice.ts`): have it reviewed by a lawyer of the owner's choosing (the owner is the data controller; it is a personal project, not İTÜ's or the lab's) (the [VERIFY] list in the verification notes), fill in `{controller name and contact}` and `{contact email}`, then set `PRIVACY_NOTICE_APPROVED = true` (runbook step 10).
  4. A small pilot with people outside the lab.
  5. Then the next design work: piece 2, insight analytics (delay analysis, critical-path change, S-curve deviation; spec D3, D4). Done: Release 2 (2026-12-15).
- Before Phase 2: install Docker (done on the second computer).
- During Phase 2: the decisions are taken (P2 spec D17–D28). Still to do: rename `master` to `main` on GitHub (Settings → General → Default branch) before CI (`.github/workflows/ci.yml`, Task 18) is pushed.
- From Phase 2: optionally bump `package.json` `version` to `0.2.0`, approve or supply a favicon (Phase 1 item 15), then tag `v0.2.0` and push once the checklist is reviewed. The checklist (in the Phase 2 verification notes): the Google "G" mark file, the production runbook end to end, Google sign-in for invited and uninvited accounts, the Cloudflare Worker's deep links and headers, an invite accepted from a university inbox, the KVKK cross-border transfer check and privacy notice, and the Supabase plan limits.
- Billing stays a placeholder (`/settings/billing`); the owner chose to leave it for now.

## Left on the first computer

Nothing here is needed on the new computer.

- Two git stashes from cut-off sessions (`task 14 quality fix`, `task 10 partial work`); both tasks were redone and committed.
- `C:\scatchdule\.playwright-mcp`: browser logs from the Playwright MCP server, outside the repo.
- Claude Code's session history and memory for this project stay in that machine's `~/.claude` folder; this file replaces them.

## Left on the second computer

- A stale stash (`task 2 partial work`); Task 2 was redone and committed.
- The local Supabase stack in Docker (`npm run db:stop` stops it). Its `supabase_vector` container restart-loops on Windows; that is harmless (only Studio's log views stay empty).
- On 2026-12-15 the local stack was recreated (`npm run db:stop`, `npm run db:start`, `npm run db:reset`, `npm run db:env`) so its auth container sends the current "You're invited to Scatchduler" subject; until then it sent "You're invited to AppName" (containers from 2026-11-23, before the brand rename `6a5085d`) and the invitation e2e test failed. Recreate the stack the same way whenever `supabase/config.toml` changes. Since the CLI was linked to the cloud project, `supabase/.temp/rest-version` pins PostgREST `v17.1`, which no registry publishes, so a fresh `supabase start` fails to pull it: move that file aside for the local start (the CLI then uses its default PostgREST) and put it back afterwards. On 2026-12-15 the `supabase_edge_runtime_scatchduler` container had also stayed exited after the stack started, so no invitation was sent ("Something went wrong. Please try again."); `docker start supabase_edge_runtime_scatchduler` brought it back. Check `docker ps` when that test fails.
