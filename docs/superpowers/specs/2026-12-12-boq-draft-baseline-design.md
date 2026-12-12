# Release 4 — Draft Baseline from a Bill of Quantities — Design Spec

| | |
|---|---|
| **Date** | 2026-12-12 |
| **Status** | Draft for the owner's approval. Builder check done 2026-12-12: five answers are our calls (D16–D20); two questions wait for the owner (§7) |
| **Builds on** | `main` after Release 2 Task 5. Release 3 spec `2026-12-10-ai-connection-mcp-design.md` (MCP; its later stage B carries AI proposals). P3 core spec `2026-11-05-phase3-core-design.md` (Project Files, the table importer §5.7). P4 core spec `2026-11-20-phase4-core-design.md` (engine, grid, Gantt) |
| **Research** | `docs/research/2026-12-11-ai-baseline-research.md` (papers with verified DOIs, products, norms and their licences) |
| **Numbering** | This spec's G, S, R, V and D numbers are its own and start at 1 |
| **Readers** | Implementer and product owner |
| **Language** | UI copy, code and docs in English. BoQ content (poz numbers, descriptions) stays as the user's file has it |

---

## 1. Intent

**Piece 3 of the roadmap: planning support (methods, labour-hours, productivity).** The owner asked for a baseline built from drawings and documents with AI support (2026-12-11). The owner chose the inputs in this order (D1):
1. first the bill of quantities (metraj, Excel) with the specifications and contract (PDF);
2. then the drawings (PDF).

Then the owner chose the approach (D2): templates and rules at the core, with the user's own AI helping where rules can't decide. Their BoQs carry Ministry-style poz numbers.

**What the research says** (research doc, executive summary):
- **Anchor the draft in the BoQ.** An LLM working from text alone leaves out work, sequences it too linearly and gives different logic on every run; the BoQ is what keeps the result stable.
- **Durations should be computed, never guessed:** quantity × labour-hours per unit ÷ crew.
- **No bundled norms.** The Ministry's unit-price analyses carry labour-hours per poz, but their terms forbid using them in software or databases without written permission. Turkish site studies also measure productivity far from those norms. So rates belong to the company and come with a calibration factor.

**What this release builds.** The planner picks a BoQ Excel file in Project Files and, in a five-step dialog, gets a **draft baseline**:
- one activity per location and work type;
- durations computed from the company's rates;
- logic from the company's sequence template;
- dates from our engine.

Every activity shows where it came from: the BoQ rows, the rule, the rate and the arithmetic. Rows no rule maps are listed, never dropped. The planner maps them by hand, or asks their own AI through a copy-and-paste bridge (R16–R18). The AI only suggests, and the planner accepts. The result is a new schedule that the planner keeps editing in the normal editor.

### 1.1 As the user lives it

1. **Library.** Once per workspace, an owner or editor fills the **method library**, by hand or from an Excel file:
   - work types, each with a unit, labour-hours per unit and crew size;
   - poz rules (for example `15.150.*` → "Formwork");
   - a sequence template (for example Formwork → Reinforcement → Concrete in each floor, and floor to floor).
2. **Start.** In Project Files the user opens the menu of `Metraj_BlokA.xlsx` and chooses **Create draft baseline**.
3. **Columns.** Poz no, description, unit, quantity, and the location columns ("Blok", "Kat") are mapped automatically.
4. **Lines.** 412 of 430 rows map to a work type, and 18 are listed as **Unmapped**. The user maps 6 by hand. They click **Copy for AI**, paste the text and the contract PDF into their AI chat, paste the answer back, and accept 10 suggested mappings and 2 milestones. Two lines are left out on purpose (**Exclude**).
5. **Locations and logic.** The locations appear in file order: Block A / Basement, Ground, 1st floor… The user moves Basement to the top and picks the template.
6. **Draft.** A grid and Gantt preview: 96 activities. The forecast finish is 14 May 2027 against a contract finish of 30 Jun 2027, so 33 days to spare. The user raises the crews on Formwork in two floors, and the durations recompute.
7. **Create.** A new schedule, "Draft baseline – Metraj_BlokA", opens in the editor. Its Details panel shows each activity's **Source**.

## 2. Goals, success criteria, non-goals

### 2.1 Goals

| # | Goal |
|---|---|
| G1 | A workspace method library: work types with rates, poz rules and sequence templates, editable in the app and round-tripped through Excel (R5–R10) |
| G2 | Read a poz-numbered BoQ from Excel or CSV, with optional location columns, and account for every row: mapped, unmapped, excluded or skipped with a reason (R1–R4, R11–R13) |
| G3 | A deterministic draft: the same inputs always give the same activities, codes, durations, logic and dates (R19–R24) |
| G4 | Every draft activity is traceable to its BoQ rows, rule, rate and formula, in the draft and after creation (R25) |
| G5 | Bring-your-own-AI help without an AI integration: a copy-and-paste bridge for line mappings and contract milestones, suggestions only (R16–R18) |
| G6 | A draft the planner can adjust and create as a normal schedule in one dialog (R26–R30) |

### 2.2 Success criteria (all must hold)

| # | Criterion | How |
|---|---|---|
| S1 | `npm run check` passes | `npm run check` |
| S2 | The planning module passes unit and fast-check property tests. (a) **Quantity is conserved:** for every work type, the activity quantities sum to the converted quantities of the mapped rows. (b) **Every row lands once:** each mapped row is in exactly one activity's origin, and no other row is in any. (c) **Same input, same output:** a document equals itself regenerated. (d) **Sound logic:** the logic is acyclic, and every activity reaches Start and Finish. (e) **Durations:** each duration equals the R21 formula and is at least the minimum | `npm run check` |
| S3 | Mock e2e on the seed project "003 Harbor Logistics Hub":<br>1. click **Draft from BoQ** and choose the e2e fixture `example-boq.xlsx` (the seed holds the example library, not the file);<br>2. see "3 lines unmapped";<br>3. map one by hand;<br>4. paste the canned AI answer and **Accept all suggested**;<br>5. create the schedule;<br>6. the editor opens, and the first activity's Details shows "Source" | `npm run test:e2e` |
| S4 | The library's RLS and version conflict hold: a viewer can't save, and a stale save is refused | `npm run test:db`, `npm run test:integration` |
| S5 | A library survives its Excel round trip unchanged | `npm run check` |
| S6 | The planning module imports no React, adapters or parser libraries (ESLint, as rule 9 does for the engine) | `npm run check` |

### 2.3 Non-goals (later releases)

- **AI inside the app**, or calls to an AI API from our servers (option B in the research; later, once an evaluation set exists).
- **MCP write tools.** Release 5 (Release 3's stage B) will carry the same suggestion format (R17) over MCP.
- **Reading drawings** (Release 6; there they only help, through sheet lists and floors or zones from vector text, never quantities). **IFC / BIM.**
- **Bundled productivity norms** from the Ministry or İller Bankası (D4).
- Costs, unit prices, resources and levelling. Learning templates from past XER schedules automatically. Turkish UI.

### 2.4 Anti-goals (failures even if it works)

- A duration or quantity that no BoQ row and rate account for.
- A row that silently disappears.
- An AI suggestion applied without the planner's click.
- A draft that looks finished but can't be traced.

## 3. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **C+A (chosen, D2)** | Rules and templates generate the draft deterministically. The user's own AI helps only where rules can't decide, and only as suggestions. In this release that happens by copy and paste; in Release 5 it happens over MCP | Explainable and repeatable, with no AI cost or data-processor role for us. Templates and rates take the company some effort to set up, and the AI's quality depends on the user's model |
| B | Our server sends the documents to an LLM and builds the draft | Controllable and measurable, but brings API costs and the KVKK processor role. It needs an evaluation set first (past projects with approved baselines) |
| C alone | Rules and templates with no AI at all | The simplest, but unmapped rows and contract milestones fall entirely on the planner |

**Split into releases (D3).** The work divides into three independent releases, built in this order:
1. **This release:** the BoQ, the library, the draft, and the copy-and-paste AI bridge.
2. **Release 5:** AI proposals over MCP. This is Release 3's stage B: mappings, milestones and later edits to any schedule, all landing as drafts.
3. **Release 6:** drawings, as an aid only.

## 4. Requirements

### 4.1 The BoQ file (R1–R4)

| # | Requirement |
|---|---|
| R1 | **Entry.** Project Files gets a header button **Draft from BoQ**, beside "Import schedule" and "+ New schedule", shown to owners and editors only. It opens the dialog "Create draft baseline". Its File step takes one `.xlsx` or `.csv` file by drag and drop or **Choose file**, up to the importer's 50 MB limit. An `.xls` file is refused with the importer's copy: "Older Excel workbooks (.xls) can't be imported. In Excel, save the file as .xlsx and import that." (D16). Project Files lists schedules only, so the file comes from the user's computer, as an import's does (D19) |
| R2 | **Sheet and header.** The file is read by the import worker's table reader (P3 core §5.7), up to 5,000 data rows. An `.xlsx` with several sheets offers a "Sheet" choice. The header row is detected as the importer does, and the user can change it |
| R3 | **Columns.** The fields are:<br>- **Poz no**, **Description**, **Unit** and **Quantity** (all required);<br>- **Location 1**, **Location 2** and **Location 3** (optional);<br>- **Row no** (optional).<br><br>Auto-mapping uses aliases (D15), for example:<br>- Poz no: "poz no", "poz", "poz numarası", "item code";<br>- Description: "tanım", "tanımı", "imalatın cinsi", "açıklama", "description";<br>- Unit: "birim", "birimi", "unit";<br>- Quantity: "miktar", "miktarı", "quantity", "qty";<br>- Location: "blok", "kat", "mahal", "bölge", "zone", "block", "floor", "level", "area";<br>- Row no: "sıra no", "s.no", "no".<br><br>Quantities parse with the importer's number rules (Turkish "1.234,56" and English "1,234.56") |
| R4 | **Rows.** A row is skipped, with its reason shown, when:<br>- it has no quantity, or its quantity is zero ("No quantity"); this covers headings and subtotals;<br>- it has no poz and no unit ("Heading row").<br><br>A row with a negative quantity is shown with the issue "Negative quantity" and is excluded until the user includes it. Each row keeps its file row number and its original texts. Poz numbers match after trimming, removing spaces and upper-casing (`15.150.1005`) |

### 4.2 The method library (R5–R10)

| # | Requirement |
|---|---|
| R5 | **One library per workspace**, stored as one versioned document (D10).<br>- All members read it; owners and editors save it.<br>- A save carries the version it started from; a stale save fails with "Someone else changed the library. Reload it to see their changes."<br>- A new workspace starts with an empty library |
| R6 | **Work types.** Each work type has:<br>- name (unique, required) and unit (required, free text, matched case-insensitively against the BoQ unit after trimming; `m2` and `m²` are the same unit, and so are `m3` and `m³`);<br>- **labour-hours per unit** (> 0, required) and **crew size** in workers (≥ 1, default 4);<br>- **calibration factor** (> 0, default 1.00) and **minimum duration** in days (≥ 0.5, default 0.5);<br>- **source**: free text, for example "Company study 2025";<br>- notes.<br><br>Copy: "Labour-hours per unit", "Crew size", "Calibration factor", "Minimum duration (days)", "Source" |
| R7 | **Poz rules.** Each rule has a **pattern**, a **work type**, an optional **from unit** and a **unit factor**: a number > 0 that converts the from unit to the work type's unit (default 1; for example from unit kg, factor 0.001, work type unit t). A factor other than 1 needs a from unit (R12). A pattern is either an exact poz (`15.150.1005`) or a prefix ending in `*` (`15.150.*`), normalised as in R4.<br><br>**Matching:** an exact pattern beats any prefix, and a longer prefix beats a shorter one. Between equal patterns, the earlier rule in the list wins, and the library editor warns "Two rules have the same pattern" |
| R8 | **Sequence templates.** Each template has a name and a list of steps. A step is a work type, with relationships to earlier steps in the same location, each of type FS, SS or FF with a lag in working days (≥ 0). Each step also has a **flow** rule: the step in the next location starts after this location's (FS with a lag, or SS with a lag), or "none". The step order is the order within a location. One template is marked as the default |
| R9 | **Library editor.** It is a workspace settings page, "Method library", with three tabs: **Work types**, **Rules** and **Templates**. The tabs are editable tables with add, delete and reorder, and validation follows R6–R8. Deleting a work type that rules or templates use asks first: "{n} rules and {m} template steps use this work type. Delete them too?" |
| R10 | **Excel round trip.**<br>- **Export library** writes an `.xlsx` with the sheets "Work types", "Rules", "Template steps" and "Template links".<br>- **Import library** reads the same layout and replaces the library after a summary ("12 work types, 40 rules, 2 templates. Replace the current library?").<br>- Rows with errors are listed with their sheet and row, and nothing is replaced while any remain |

### 4.3 Mapping the lines (R11–R18)

| # | Requirement |
|---|---|
| R11 | **The Lines step** lists every row with its row no, poz, description, unit and quantity, and a status:<br>- **Mapped** (with the work type and rule);<br>- **Suggested** (R18);<br>- **Unmapped**;<br>- **Excluded**;<br>- **Skipped** (R4, read-only).<br><br>Filters: All, Unmapped, Suggested, Excluded, Issues. A summary line reads "{a} mapped · {b} unmapped · {c} suggested · {d} excluded · {e} skipped" |
| R12 | **Unit check.** A rule maps a row only in one of two cases (D20):<br>- the row's unit is the work type's unit, and the rule's unit factor is 1;<br>- the rule names a **from unit** (R7), the row's unit is that unit, and the rule's factor converts it, for example m² × 0.20 → m³ for a 20 cm slab, or kg × 0.001 → t.<br><br>Units compare after the R6 normalisation plus these aliases: `ad`, `ad.`, `adet`; `t`, `ton`; `mt`, `m`. When neither case holds, the row stays Unmapped with the issue "Unit {u} doesn't match {work type} ({v})". An AI suggestion (R18) passes the same check, with its `unitFactor` taken as a conversion from the row's own unit |
| R13 | **By hand.** The user picks a work type for one or more selected rows, with a unit factor (default 1), or chooses **Exclude** or **Include**. A hand mapping can be saved to the library as an exact-poz rule with **Save as rule**, by owners and editors. A hand mapping overrides the rule match for that row in this draft only |
| R14 | **Draft settings**, in the Locations step:<br>- **start date** (required; default the project's planned start, else today);<br>- **contract finish** (optional; becomes the document's `mustFinishBy`, so total float is measured against the contract);<br>- the **calendar** (D17): "Standard (Mon–Fri, 8 h)" by default; a copy of any calendar in the project's schedules, listed as "{calendar} (from {schedule code})"; or **Custom work week**, with working weekdays and hours per day and no holidays. The chosen calendar is copied into the draft document;<br>- the **template** (the library default);<br>- the **WBS order**: "Location, then work type" (default) or "Work type, then location" |
| R15 | **Locations.** A row's location is its Location 1–3 values joined with " / ". Rows without location values belong to "Whole project". Locations appear in the order of their first row in the file. The user can reorder them with up and down buttons, and the order drives flow logic (R23) and codes (R22) |
| R16 | **Copy for AI** (in the Lines step) copies a plain-text prompt to the clipboard. The prompt contains:<br>- the task: map each unmapped row to one work type or answer "none", and list the contract's milestones if the user attaches the contract;<br>- the work types (id, name, unit);<br>- the Unmapped rows (row no, poz, description, unit, quantity), at most 500, with a note when more are left out;<br>- the exact JSON answer format (R17), with an instruction to answer with JSON only.<br><br>A note under the button reads "You choose what to send to your AI. Your AI provider's terms apply to what you paste." No AI service is called by the app |
| R17 | **The suggestion format** (versioned, `"format": "scatchduler.suggestions/1"`): `{ format, mappings: [{ row, workTypeId, unitFactor?, reason }], milestones: [{ name, date?, kind: "start_on" \| "finish_on_or_before" \| "milestone", source }] }`. `reason` and `source` are free text of up to 500 characters. Release 5's MCP tools use the same format |
| R18 | **Paste AI answer** opens a text box. The app parses the first JSON object in the text, checks it against R17, and reports "{n} mappings and {m} milestones read. {k} ignored", with the reasons listed (unknown row, unknown work type, unit mismatch after the factor, row not Unmapped, bad date). Valid mappings set their rows to **Suggested**, showing a lucide `Sparkles` icon and the reason. **Accept**, **Reject**, **Accept all suggested** and **Reject all suggested** decide them; nothing is accepted without a click. Valid milestones appear in the Locations step under "Milestones" as suggested rows with the same accept and reject controls. Accepted milestones become milestone activities: `start_on` gives a start milestone with a `start_on` constraint, `finish_on_or_before` a finish milestone with that constraint, and `milestone` an unconstrained finish milestone. A milestone without a date gets no constraint. They link only through R23 (c) until the planner adds logic in the editor |

### 4.4 Generating the draft (R19–R25)

| # | Requirement |
|---|---|
| R19 | **Pure and deterministic.** Generation is a pure function in `src/planning/` from the lines, mappings, library snapshot, settings and overrides to a `ScheduleDocument`. Its input is plain JSON. Ids, codes and order depend only on that input; it uses no clock and no randomness |
| R20 | **Activities.** There is one task activity per pair of location and work type that has at least one mapped row. Its **quantity** is the sum of its rows' quantities times their unit factors, in the work type's unit. Its **name** is "{work type} – {location}", or just the work type name in "Whole project" |
| R21 | **Duration.** Working days = max(minimum duration, ⌈(quantity × labour-hours per unit × calibration factor) ÷ (crews × crew size × hours per day) × 2⌉ ÷ 2), so it rounds **up** to half days. **Crews** defaults to 1, and the user can change it per activity in the Draft step. **Hours per day** is the chosen calendar's working hours on its first working weekday. The duration in minutes is days × hours per day × 60 |
| R22 | **WBS and codes.** The WBS follows the R14 order: a level for Location 1, then 2, then 3, then work types; or the reverse. Codes are `A1000`, `A1010`, … in steps of 10 in WBS order. WBS codes are numeric paths (`1`, `1.2`) |
| R23 | **Logic.** (a) **Within a location:** the template's relationships between steps whose work types both exist there. When a step's work type is missing, its predecessors connect to its successors with the same type and the larger lag, so the chain doesn't break (D8). (b) **Between locations:** for each step with a flow rule, the activity in a location follows the same work type's activity in the nearest earlier location that has it. (c) **Ends:** a "Start" start milestone precedes every activity without a predecessor, and every activity without a successor precedes a "Finish" finish milestone. (d) **Missing from the template:** a work type that isn't in the template gets no template links, only the Start and Finish links, and the Draft step warns "{n} activities have no template logic" |
| R24 | **Dates.** The draft is calculated by the engine in the worker, with the start date as `projectStart`, the contract finish as `mustFinishBy`, and the project's status date, which the created schedule also gets (D18). When that date is after the start date, the Draft step reads "The project's status date {date} is after the start date, so no work starts before it." The Draft step shows:<br>- "Forecast finish {date}";<br>- "Contract finish {date} · {n} days to spare", or "· {n} days late" in `text-destructive`;<br>- the count of critical activities;<br>- the engine's warnings |
| R25 | **Origin.** Every generated activity carries an `origin`, a new optional field on `ScheduleActivity` (D9) that is `null` elsewhere. It holds:<br>- `{ kind: 'boq', file name, rows: [{ row, poz, description, unit, quantity, unitFactor }]`;<br>- the work type and its rate fields;<br>- the rule id, or `'hand'`, or `'ai'` for an accepted suggestion;<br>- crews;<br>- the formula text, for example "120 m³ × 2.5 lh/m³ × 1.10 ÷ (1 × 4 × 8 h) = 10.3 → 10.5 d" }.<br><br>Milestones from the AI bridge carry `{ kind: 'contract', source }`. The Details panel gets a **Source** section that shows the origin. Copy and New update keep it, and the editor clears it on activities the user creates |

### 4.5 Review and create (R26–R30)

| # | Requirement |
|---|---|
| R26 | **The dialog's steps:** File → Columns → Lines → Locations → Draft. It is a full-screen dialog, and Back keeps the user's work. Closing with changes asks "Discard this draft?" Nothing is stored until Create |
| R27 | **The Draft step** shows a read-only grid with the columns code, name, location, work type, quantity, unit, crews (editable), duration (days), start, finish and total float. Beside it is a Gantt preview built from the P4 components in read-only mode. Selecting an activity shows its origin. Changing crews regenerates the draft and recalculates it within 1 s for 2,000 activities |
| R28 | **Create** stores, in one write that leaves nothing behind when it fails, a new schedule in the project with the generated document, the project's status date (R24) and the BoQ file as the schedule's stored original, as an import does (D19):<br>- name "Draft baseline – {file name without extension}";<br>- code `DB-{nn}`, the next free number;<br>- no baseline tag (D12);<br>- the current schedule when the project has none yet, as for any first schedule.<br><br>The plan decides whether this reuses `importSchedule` or adds a sibling repository method. The editor then opens it, and a toast reads "Draft baseline created. Review it, then set it as the baseline." |
| R29 | **Limits.** Up to 5,000 rows and 2,000 generated activities. Above the second limit the Draft step reads "The draft has {n} activities; the limit is 2,000. Merge locations or work types, then try again." and Create is off |
| R30 | **Access.** Viewers don't see the entry points; the library page is read-only for them. Creating a schedule needs the same rights as New schedule |

### 4.6 Data and architecture

- **Migration:**
  - a new table `method_libraries` (`workspace_id` primary key referencing `workspaces`, `document jsonb not null`, `version int not null`, `updated_at`, `updated_by`);
  - RLS: members select, owners and editors insert and update;
  - a check that `octet_length(document::text) ≤ 1 MB`;
  - an RPC `save_method_library(workspace_id, document, expected_version)` that raises `PT409` on a stale version.
- **Data layer:**
  - Create's single write (R28, D19);
  - repository `getMethodLibrary(workspaceId)` and `saveMethodLibrary({ workspaceId, document, expectedVersion })`, in the mock and Supabase adapters;
  - hooks `useMethodLibrary` and `useSaveMethodLibrary`, with query keys in `query-keys.ts`.
- **Validation:** a zod `methodLibrarySchema` with `schemaVersion: 1`, used on read and on save.
- **Pure modules:**
  - `src/planning/` contains `boq.ts` (raw table rows → lines), `units.ts`, `match.ts` (rules), `draft.ts` (generation), `suggestions.ts` (R16–R18 prompt and parsing) and `library.ts` (validation helpers);
  - an ESLint rule like rule 9 covers it.
- **Parsing:** reading spreadsheets stays in `src/import/` (rule 8). The import worker gets a "table rows" request for the BoQ, plus library read and write in its Excel layout.
- **UI:** `src/features/baseline-draft/` holds the dialog, and `src/features/method-library/` the library page.
- **`ScheduleActivity.origin`:** add the optional field to `schedule-types.ts`. Documents without it read as `null`. Compare, digest and the analyses ignore it.

## 5. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Owner, 2026-12-11:** inputs in this order: the BoQ with the specifications and contract (A), then drawings (B). IFC not now | Owner's answer |
| D2 | **Owner, 2026-12-12:** approach C+A; the BoQs are poz-numbered | Owner's answer ("poz numaralı, devam et") to my recommendation |
| D3 | Our call: three releases. This one (rules, library, draft, copy-and-paste bridge), then Release 5 (MCP proposals, Release 3's stage B), then Release 6 (drawings) | Each works on its own. MCP writes depend on Release 3, and drawings are the least reliable input |
| D4 | Our call: no bundled norms. The library starts empty, and the mock seed's example library uses made-up `EX.` poz codes | The Ministry and İller Bankası terms forbid use in software without written permission [VERIFY: the owner or their lawyer decides whether to ask YFK]. Company rates also differ from the norms |
| D5 | Our call: a rate is labour-hours per unit with a crew size and a calibration factor, and durations round up to half days | It matches how Turkish analyses state rates and how planners think in adam-saat. Half days avoid false precision |
| D6 | Our call: rules match by poz pattern only, exact or prefix, and the most specific wins | The owner's BoQs are poz-numbered. Matching by description is the AI's job (R16) |
| D7 | Our call: one activity per location and work type | Matches common Turkish practice and the research's location × trade structure. Finer splits are edits after creation |
| D8 | Our call: a missing template step is bridged | Otherwise a floor without, say, screed would leave its finishes unlinked |
| D9 | Our call: the origin lives in the schedule document | No migration. It travels with copies and is readable by later MCP tools |
| D10 | Our call: one library document per workspace, with a version check | Small data, edited as a whole, and simple to round-trip and to expose over MCP later |
| D11 | Our call: the AI bridge is copy and paste with a versioned JSON answer, suggestions only | Works today with any assistant and any contract PDF the user attaches. No processor role for us; the same format moves to MCP in Release 5 |
| D12 | Our call: the result is a new, untagged schedule | A draft isn't a baseline until the planner approves it with the existing tag flow |
| D13 | Our call: locations come from up to three optional columns, else "Whole project" | Covers both detailed metraj cetveli and summary keşif files |
| D14 | Our call: contract milestones enter only through the AI bridge or by hand in the editor; the app doesn't read PDFs | PDF and contract reading is the user's AI's job here, and the AI's or Release 5's later |
| D15 | Our call: the alias lists in R3 are our own | No standard header names exist; the user can change any mapping |
| D16 | Our call (builder check): `.xls` stays refused, with the importer's copy | Reading it turns on a second SheetJS parser that the zip guard doesn't cover. Saving as .xlsx takes one step in Excel |
| D17 | Our call (builder check): the calendar is Standard, a copy from one of the project's schedules, or a custom work week without holidays | Workspaces have no calendars and the app has no calendar editor yet. Turkish sites often work 6 days or 9–10 hours; holidays wait for a calendar editor |
| D18 | Our call (builder check): the preview uses the project's status date | The created schedule gets that date and the editor applies it on open (Release 1 R1), so the preview and the editor agree. No contract change |
| D19 | Our call (builder check): the BoQ comes from the user's computer in the dialog, and Create is one atomic write that keeps the file as the original | Project Files lists schedules only. A separate save after `createSchedule` could leave an empty schedule that editors can't delete. Keeping the file supports the origin (G4) |
| D20 | Our call (builder check): a unit conversion needs an explicit from unit | Without it, a prefix rule with a factor would convert any unit it meets. Conversions across kinds (m² → m³ through a thickness) stay possible because the rule author states them |

## 6. Manual checks for the owner (V1–V3)

| # | Check |
|---|---|
| V1 | Run the dialog on one of your own metraj files and judge the draft: the activity count, the durations against your experience, and the logic |
| V2 | Use **Copy for AI** with your AI and a real contract PDF, paste the answer back, and judge the suggestions and milestones |
| V3 | Enter part of your company's rates and rules in the library, export it, edit the Excel file, and import it back |

## 7. Open items

- **Owner (builder check, asked 2026-12-12): the layout of real metraj files.** R3, R4 and R15 assume one row per poz and location, with optional location columns. A classic metraj cetveli has a poz heading row, measurement rows without a poz and a "Toplam" row, and some files have one sheet per block or floor. The answer decides whether the plan carries the poz down to measurement rows, detects total rows and reads several sheets.
- **Owner (builder check, asked 2026-12-12): flow between blocks.** R23 (b) chains every location in one list, so one crew per trade works through every block in turn. The proposal is flow within each Location 1 value, with blocks in parallel by default and a Draft setting to chain them.
- [VERIFY] The terms on the Ministry and İller Bankası analyses (research doc, "Productivity and labour-hour norms"). Whether to ask YFK for permission is the owner's call, with their lawyer.
- The evaluation set for option B (10–20 past projects with their BoQs and approved baselines) can start with V1 files the owner chooses to keep. It is not part of this release.
