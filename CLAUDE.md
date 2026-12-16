# CLAUDE.md

Project memory for Claude Code. Read it at the start of every session.

**Status:** Release 1 (update cycle and PDF report) is complete (2026-12-08). Release 2 (insight analytics) is complete (2026-12-15): all 15 tasks of `docs/superpowers/plans/2026-12-09-insight-analytics.md` are done, and the owner's answers to its eight open questions (2026-12-16, spec D25–D32) are built; the owner's checks V1–V4 and the decisions to check are in its verification notes. The Dashboard is not on the live site yet: the owner approves each move of the `production` branch. Release 3 (AI connection over MCP) has an approved spec and a 14-task plan (`docs/superpowers/plans/2026-12-10-ai-connection-mcp.md`); it started on 2026-12-16, and Tasks 1–3 are done (verification notes: `docs/superpowers/plans/2026-12-10-ai-connection-mcp-verification.md`). Release 4 (draft baseline from a poz-numbered BoQ) has a draft spec waiting for two owner answers (`docs/superpowers/specs/2026-12-12-boq-draft-baseline-design.md` §7). A pilot with the owner's friends and lab colleagues runs alongside: Supabase Cloud in Frankfurt and Cloudflare Workers static assets via `wrangler.jsonc` (`*.pages.dev` is blocked in Turkey), deployed from the `production` branch; Google sign-in and SMTP can wait. The app is the owner's personal project, so the owner is the data controller and has the privacy notice reviewed by a lawyer of their choosing; then `PRIVACY_NOTICE_APPROVED = true`.

Resuming on another computer or in a new session: read `docs/HANDOFF.md` first.

## What this is

A construction-scheduling web app (our own product, first used as a lab tool). Phase 1 builds the signed-in app shell and the Home screen on mock data; Phase 2 moves the data layer to Supabase; Phase 3 adds projects, files and schedule imports; Phase 4 core adds the CPM engine, virtualized activity grid, Canvas 2D Gantt and locked schedule editor; Phase 4 later & Phase 3 deferred add Gantt drag-and-drop & link drawing, the `Ctrl+K` command palette, cross-workspace `/library`, Project Files folders/copy/search/bulk/Excel report, and Projects programs & self-contained coordinate map. Release 1 adds the update cycle: progress entry inline and "as planned", Compare with a baseline, filters and grid views, New update, the PDF progress report and the public privacy notice. Release 2 replaces the project Dashboard's placeholder with insight analytics across the primary baseline and the numbered updates: Overview (tiles, plain-language sentences, finish date trend), Delays (finish movement per period, its split into progress and plan changes, the activities that moved), Critical path (joined, left, float erosion), Progress (duration-weighted S-curves, schedule position, BEI) and the analysis PDF.

Sources of truth — read them before writing code. The Release 2 spec comes first, then the Release 1 spec, then the Phase 4 later spec and Phase 4 core spec, then the Phase 3 core spec, then the Phase 2 spec and plan; the Phase 1 spec and plan hold for everything later phases leave unchanged.

- Release 2 (insight analytics) spec: `docs/superpowers/specs/2026-12-09-insight-analytics-design.md`
- Release 2 plan: `docs/superpowers/plans/2026-12-09-insight-analytics.md` (verification notes: `docs/superpowers/plans/2026-12-09-insight-analytics-verification.md`)
- Release 1 (update cycle and PDF report) spec: `docs/superpowers/specs/2026-12-03-update-cycle-report-design.md`
- Release 1 plan: `docs/superpowers/plans/2026-12-03-update-cycle-report.md` (verification notes: `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md`)
- Phase 4 later & Phase 3 deferred spec: `docs/superpowers/specs/2026-11-23-phase4-later-design.md`
- Phase 4 later & Phase 3 deferred plan: `docs/superpowers/plans/2026-11-23-phase4-later.md` (verification: `docs/superpowers/plans/2026-11-23-phase4-later-verification.md`)
- Phase 4 core spec: `docs/superpowers/specs/2026-11-20-phase4-core-design.md`
- Phase 4 core plan: `docs/superpowers/plans/2026-11-20-phase4-core.md` (assumption checks and results: `docs/superpowers/plans/2026-11-20-phase4-core-verification.md`)
- Phase 3 core spec: `docs/superpowers/specs/2026-11-05-phase3-core-design.md` (the full Phase 3 spec `2026-11-03-phase3-projects-files-library-design.md` is the reference for the deferred parts only)
- Phase 3 core plan: `docs/superpowers/plans/2026-11-05-phase3-core.md` (assumption checks and results: `docs/superpowers/plans/2026-11-05-phase3-core-verification.md`)
- Phase 2 spec: `docs/superpowers/specs/2026-10-14-phase2-supabase-design.md`
- Phase 2 plan: `docs/superpowers/plans/2026-10-15-phase2-supabase.md` (assumption checks and results: `docs/superpowers/plans/2026-10-15-phase2-verification.md`)
- Phase 1 spec: `docs/superpowers/specs/2026-10-14-home-shell-design.md`
- Phase 1 plan: `docs/superpowers/plans/2026-10-14-home-shell-phase1.md`

Product context for later phases (read when designing them):

- `docs/product/app-map.md` — every module of the full product, the domain model, the scheduling-engine rules and how modules depend on each other
- `docs/product/roadmap.md` — phases P2–P7 and the improvement options
- `docs/product/ops-study.md` — what we learned from Open Planner Studio (LGPL-3.0): a rules reference only; never copy its code (P3 core spec D58)

User guides (they quote the app's labels; update them when that copy changes):

- `docs/guides/update-cycle.md` — one periodic update, from the P6 import to the PDF progress report and the dashboard (Release 1 R36, Release 2 R34)
- `docs/guides/insight-analytics.md` — the project Dashboard: the series, the four tabs and the analysis PDF (Release 2 R34)

If code and spec disagree, the spec wins. The plan's exact names, labels and copy strings (as pinned in its tests) count as part of the spec. If the spec looks wrong, or a task's tests can't pass without changing it, stop and ask the owner; never change the spec silently.

## Stack

React 19 · Vite · TypeScript (strict) · Tailwind CSS v4 (CSS-first; tokens in `src/index.css`) · shadcn/ui (Radix) · lucide-react · React Router ≥ 7 (declarative) · TanStack Query v5 · react-hook-form + zod · date-fns · sonner · fast-xml-parser · papaparse · SheetJS CE (vendor/) · fflate · TanStack Table · TanStack Virtual · Vitest + Testing Library + fast-check · Playwright · npm

## Commands

| Command | Use |
|---|---|
| `npm run dev` | dev server on http://localhost:5173 |
| `npm run build` / `npm run preview` | production build / serve it |
| `npm run typecheck` · `npm run lint` · `npm run format` | static checks / formatting |
| `npm run test` · `npm run test:watch` | unit and component tests (Vitest) |
| `npm run test:engine:tz` | run the CPM engine suite across 4 time zones (`UTC`, `America/Los_Angeles`, `Europe/Istanbul`, `Pacific/Auckland`) |
| `npm run test:e2e` | Playwright end-to-end tests + screenshots |
| `npm run check:contrast` | WCAG contrast check over the design tokens |
| `npm run check:workers` | verify `src/engine/worker.ts` and `src/import/worker.ts` build as separate chunks without parser libraries in the engine worker |
| `npm run check` | typecheck + lint + tests + contrast + engine multi-timezone suite |
| `npm run db:start` · `npm run db:stop` | start / stop the local Supabase stack (Docker must be running) |
| `npm run db:reset` | rebuild the local database from the migrations (`scripts/seed-local.ts`) |
| `npm run db:env` | write `.env.supabase.local` (local API URL and publishable key) from `supabase status` |
| `npm run db:types` | regenerate `src/data/supabase/database.types.ts` |
| `npm run dev:supabase` | dev server on the local stack, Vite mode `supabase` |
| `npm run test:db` | pgTAP database tests |
| `npm run test:integration` | integration tests against the local stack (`integration/**/*.itest.ts`) |
| `npm run test:e2e:supabase` | Playwright end-to-end tests on the local stack |
| `npm run check:secrets` | fails if `dist/` contains a secret key |

A task is done only when `npm run check` passes; `npm run test:e2e` must pass too for changes to UI flows, and database/data-layer changes also run `test:db` / `test:integration` where the plan's Global Constraints ask for them. Never leave `npm run dev` running in the foreground of an agent session; visual checks are for the owner.

## Architecture rules

1. Components → hooks (`src/hooks`) → `DataRepository` / `AuthService` (`src/data`). Components never call a repository or an adapter directly.
2. Only `src/data/index.ts` (and `src/test/**`) may import `src/data/mock/**` or `src/data/supabase/**`. ESLint enforces this.
3. `src/data/types.ts` is the contract for every adapter; changing it is a design change.
4. Query keys come only from `src/hooks/query-keys.ts`.
5. Creation dialogs open through `useDialogs().openDialog(kind, options)`; `DialogHost` renders them.
6. `localStorage` is accessed only through `src/lib/storage.ts`.
7. No hard-coded colors: use token utilities (`bg-card`, `text-muted-foreground`, `text-link`, `ring-edge`, …). The brand color changes by editing the six `--brand-*` values only.
8. `src/import/**` is pure TypeScript: no React, hooks, UI or adapters. Only hooks import `src/import/client.ts`; `xlsx`, `papaparse`, `fast-xml-parser` and `fflate` are imported statically only inside `src/import/**` (ESLint).
9. `src/engine/**` is pure TypeScript: no React, hooks, UI, adapters, DOM/Canvas globals or parser libraries (only `src/engine/materialize.ts` may `import type` from `@/import/model`). Only hooks import `src/engine/client.ts`. Pure Gantt modules (`src/features/schedule/gantt/{draw2d,timescale,renderer,links,hit-test}.ts`) import no React, hooks, adapters or runtime engine code so `Draw2D` runs headless and in future vector PDF export (ESLint).

## TypeScript

- `import type` for type-only imports (`verbatimModuleSyntax`).
- No `enum`, `namespace` or constructor parameter properties (`erasableSyntaxOnly`); use union types and `as const`.
- No `any`; use `unknown` and narrow it.
- Path alias `@/` → `src/`.
- Date-only values (`'YYYY-MM-DD'`) are parsed with `parseISO`, never `new Date(value)`. Timestamp offsets use exact milliseconds, not `addDays` / `subDays`.

## React (the react-hooks lint rules are errors)

- No `setState` inside an effect: derive the value, or subscribe with `useSyncExternalStore`.
- No `new Date()`, `Date.now()` or `Math.random()` during render: time-dependent UI reads `useNow()`.
- No `autoFocus` attributes: dialogs focus their first field on open; use RHF `setFocus` to select a default value.
- Forms use `noValidate`; zod schemas own validation and error copy.

## UI

- shadcn components live in `src/components/ui`; wrap them instead of changing their API.
- Copy is English, sentence case, verbatim from the spec; no exclamation marks.
- Every icon-only control has an `aria-label`; focus stays visible; everything works with the keyboard.
- Base text is 13 px (`text-sm`); the full type scale is in spec §6.2.
- IP: no third-party logos, illustrations, screenshots, images or copy. Icons come from lucide only. Brand placeholders live in `src/config/brand.ts` and the `--brand-*` tokens.
  - Exception: The Google mark is loaded only from the owner's file (`src/assets/third-party/google-g.svg`); never draw or embed it.

## Tests

- TDD: write the failing test first, exactly as the plan's steps show.
- Tests sit next to the code (`*.test.ts` / `*.test.tsx`). Helpers: `renderWithProviders`, `renderApp`, `OpenDialog` (`src/test/render.tsx`), `createTestDataLayer`, `makeNewProjectInput` (`src/test/fakes.ts`), `mockViewport` (`src/test/viewport.ts`).
- Unit tests run in the `America/Los_Angeles` time zone on purpose; it exposes date-only bugs.
- Query by role, label or text. Test ids are only for skeletons and the location / dialog probes.

## Mock data

`VITE_DATA_SOURCE=mock` (the default; `supabase` uses the Supabase adapters), `VITE_MOCK_SCENARIO=default|empty`, `VITE_MOCK_TEAM_ROLE=owner|editor|viewer` (the demo user's role in Site Operations; changing it reseeds), `VITE_MOCK_LATENCY_MS` (default `400`), `VITE_MOCK_FAIL_RATE` (`0`–`1`). Put local overrides in `.env.local` (git-ignored). In development, `window.__resetMockDb()` reseeds the store.

## Supabase (Phase 2)

- Never put the Supabase secret key in a `VITE_*` variable, a committed file or a test fixture. Local tooling reads the keys at runtime from `supabase status` (`integration/local-stack.ts`); `.env.supabase.local` holds only the URL and the publishable key.
- SQL: follow the Phase 2 plan's Global Constraints.

## Git

- One commit per plan task, Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- Never commit `.env.local` or secrets.
- Real exports live only in the main checkout's git-ignored `real-exports/`; Task 24 reads them there by path; they are never copied or committed, not even anonymized.
