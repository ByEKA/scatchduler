# Research: AI-assisted draft baselines from drawings and documents (2026-12-11)

Research for the AI baseline feature (owner request 2026-12-11; inputs decided as A, BoQ/metraj plus specifications and contract, then B, PDF drawings).

**How this was produced.** A research agent, with two sub-agents, used Scite literature search plus web search and fetch. DOIs were verified with Scite's DOI verification and the publisher or arXiv pages. Several closed-access papers were read from their abstracts only. Vendor and government pages were opened directly; the nPlan Schedule Studio page and the Ministry (YFK) consent wording were re-checked. No project, company or person name from this repository was used in any search. Items marked [VERIFY] are unconfirmed. Nothing here is legal advice.

## Executive summary

1. **Realistic now:** a first-pass WBS, activity list and finish-to-start logic from *structured* inputs: an IFC model with storeys and element classes, or a BoQ/metraj in Excel. Templates and rules do the work, and an LLM maps BoQ lines and elements to activities. The best published logic agreement, F1 0.964 against an expert P6 schedule (Donia et al. 2026), comes from one repetitive RC building, so it says nothing about other kinds of building.
2. **LLM-only generation from text is plausible but not reliable.** It leaves tasks out, sequences too linearly, and gives different results on the same input.
   - In Prieto et al. (2023), the door frame was missing in all 6 schedules.
   - In Mihić & Vilibić (2026), repeated runs on the same input shared only 31–35% of their logic edges.
3. **Durations should be computed:** quantity × labour-hours per unit ÷ crew, not produced by the LLM.
   - Turkey's ÇŞB unit-price analyses give labour hours per poz. Their terms forbid using them in software or databases without written permission.
   - Turkish site studies often measure productivity that differs by more than 100% from those norms.
4. **Quantities:**
   - **IFC:** reliable. Use web-ifc in TypeScript. Qto sets exist only if the authoring tool exported them; otherwise quantities must be computed from the geometry.
   - **Vector PDFs:** partly usable. Text and line work can be extracted, but scale and meaning are hard to get.
   - **Vision models reading drawings:** not reliable. On DrawingVQA the best model scores 41.7 on quantity-takeoff questions; on a takeoff benchmark, frontier models score 35–61 (composite).
5. **Vision models downscale large sheets.** A PDF page image is capped at about 1,568 visual tokens, which is roughly 47 dpi on an A1 sheet. Drawings need tiling plus locally extracted vector text.
6. **The market already moved.** AI takeoff from PDF is shipping and priced. Document-to-draft scheduling appeared in 2025–26: nPlan Schedule Studio, ConstructMind and Planera Manny.
   - They export XER/XML, and some offer MCP connectors.
   - None publishes accuracy.
7. **Hard problems:**
   - reasoning across sheets;
   - implicit constraints (curing, access, crane- and resource-driven logic);
   - method-specific sequencing;
   - durations calibrated to Turkish conditions;
   - evaluation: there is no public benchmark of real baselines with their source documents.
8. **A human in the loop that works.** Every activity carries its provenance (document, page, BoQ line or element GUID). Drafts live in a sandbox, deterministic CPM checks run on them, and the planner approves a diff.
9. **Confidentiality.** With bring-your-own-AI, the terms of the user's own AI account govern their documents. Contracts can hold personal data, which brings in KVKK Art. 9 on transfers abroad (a lawyer's question).
10. **Recommendation:** start BoQ/IFC-first and deterministic, with the AI working through MCP for mapping, critique and draft proposals. Treat drawings-to-schedule as assistive only.

## Key papers (DOIs verified)

| # | Citation | What it shows | Limits |
|---|---|---|---|
| 1 | Amer, Koh, Golparvar-Fard (2021). Automated methods and systems for construction planning and scheduling: critical review of three decades of research. *JCEM* 147(7). https://doi.org/10.1061/(ASCE)CO.1943-7862.0002093 | Most projects are still planned by hand. The gaps: rigid templates, manual template maintenance, weak learning from historical records | Review (abstract read) |
| 2 | Wang, Rezazadeh Azar (2019). BIM-based draft schedule generation in reinforced concrete-framed buildings. *Construction Innovation* 19(2), 280–294. https://doi.org/10.1108/CI-11-2018-0094 | BIM data + rules + case-based reasoning + production rates give a draft "which the schedulers can modify" | No accuracy metric in the abstract; RC frames only |
| 3 | Wu, Ma (2022). Automatic generation of BIM-based construction schedule: combining an ontology constraint rule and a genetic algorithm. *ECAM* 30(10), 5253–5279. https://doi.org/10.1108/ECAM-12-2021-1105 | Ontology rules + GA; satisfies its constraints on a prototype | Prototype only |
| 4 | Donia, Elbeltagi, Elhakeem, Wefki (2026). An integrated BIM–NLP framework for design-informed automated construction schedule generation. *Designs* 10(2), 43. https://doi.org/10.3390/designs10020043 | BoQ from Revit, multilingual SBERT matching. Against an expert P6 schedule: P 0.96, F1 0.964 (56 activities). About 20 min vs about 28 h by hand | One repetitive RC building; threshold tuned on its own test pairs |
| 5 | Amer, Golparvar-Fard (2021). Modeling dynamic construction work template from existing scheduling records via sequential machine learning. *AEI* 47, 101198. https://doi.org/10.1016/j.aei.2020.101198 | LSTM trained on 32 real schedules for sequencing | Figures from the abstract only |
| 6 | Hong, Xie, Agapaki (2023). Graph-based automated construction scheduling without the use of BIM. *JCEM* 149(2). https://doi.org/10.1061/JCEMD4.COENG-12687 | Reassembles sequences from past schedules; on average 6.70% closer to the actual schedule than the planned one was | Two case studies |
| 7 | Amer, Jung, Golparvar-Fard (2023). Construction schedule augmentation with implicit dependency constraints and automated generation of lookahead plan revisions. *AutoCon* 152, 104896. https://doi.org/10.1016/j.autcon.2023.104896 | A Transformer flags missing or implicit dependencies (F1 0.91 [VERIFY]) | Checks logic; doesn't generate it |
| 8 | Prieto, Mengiste, García de Soto (2023). Investigating the use of ChatGPT for the scheduling of construction projects. *Buildings* 13(4), 857. https://doi.org/10.3390/buildings13040857 | GPT-3.5 on a small partition-wall scope: tasks missing, logic linear, drying times ignored | n = 6, tiny scope |
| 9 | Zhang, Yang (2025). CONSTRUCTA: automating commercial construction schedules in fabrication facilities with LLMs. *NAACL 2025 Industry*, 156–172. https://doi.org/10.18653/v1/2025.naacl-industry.14 | RAG + DPO-tuned small model on 4,340 fab activities | Its "dependency" metric predicts attributes, not precedence links |
| 10 | Mihić, Vilibić (2026). Generating construction process maps with a large language model: on the road to practical use. *Buildings* 16(22), 4570. https://doi.org/10.3390/buildings16224570 | The **BoQ determines the map**: 0.71 overlap between BoQ-only and BoQ+documentation, 0.39 for documentation only. Edge overlap between repeated runs only 0.31–0.35 | Structural measures only; one client |
| 11 | Kalervo et al. (2019). CubiCasa5K. arXiv:1904.01920. https://doi.org/10.48550/arXiv.1904.01920 (**preprint**) | 5,000 raster floor plans | Segmentation, not takeoff |
| 12 | Fan et al. (2021). FloorPlanCAD. arXiv:2105.07147. https://doi.org/10.48550/arXiv.2105.07147 (**preprint**) | More than 10,000 vector CAD floor plans; symbol spotting | No quantities or scale |
| 13 | Jung, Fu, Golparvar-Fard (2026). DrawingVQA. arXiv:2607.15418 (**preprint**) | Best model 77.2; professionals 94.9; **quantity takeoff, best model: 41.7** | Small benchmark |
| 14 | Li et al. (2026). LED-BENCH. arXiv:2610.19571 (**preprint**) | Best multimodal LLM 52.65% on large-format drawings | Abstract only |
| 15 | Chicelli et al. (2026). Handoff-H1. arXiv:2608.15032 (**preprint**, industry authors) | Frontier models alone: composite 35–61. Their CV + agent system: 81.6, close to estimators' 77.6 | Their own benchmark, judged by an LLM |

## Commercial products (vendor claims, not independently verified)

- **nPlan Schedule Studio.** Scope documents (PDF, Word, Excel, images) plus reference XER/XML in; a logic-linked draft with WBS, durations and labour hours out, exported as XER, XML or PDF. "You always make the final calls". A MCP connector was announced 2026-10. Access is by request.
- **ConstructMind.** Drawings, BoQ, specifications, contract and past XER in; WBS, quantity × productivity durations, logic and a Basis of Schedule out, with per-activity sources and DCMA and Monte Carlo checks. No launch status stated.
- **Planera Manny.** An assistant that creates schedules from plain English or a photo. "Nothing changes until you say so". Read-only MCP. Launched 2026-04.
- **ALICE Technologies.** Simulation-based generative scheduling from BIM plus recipes. Its LLM agent follows Request → Plan → Review → Apply.
- **AI takeoff** (Togal.AI, Kreo, Trimble, Autodesk Takeoff). Shipping and priced; the user corrects false positives.
- **Big-vendor assistants** (Autodesk, Procore, Oracle). Mostly read-only or help-only.

None publishes accuracy. Differentiation is still open on transparency: provenance, deterministic durations, and Turkish norms and BoQ conventions.

## Technical building blocks

- **IFC: web-ifc (ThatOpen, MPL-2.0).** WASM, works in the browser and Node.
  - Property sets, spatial structure (site, building, storey) and materials.
  - Base quantities only if the authoring tool exported them; otherwise compute from meshes.
- **IfcOpenShell (LGPL).** Has richer geometry utilities but is heavy WASM or Python; it would run as a sidecar. Its licence is a separate question from the owner's rule of not copying LGPL code.
- **PDF.js.**
  - `getTextContent()` gives text with positions.
  - `getOperatorList()` gives vector paths.
  - Together these are enough for dimension strings, title-block scale, room and poz labels in vector CAD PDFs.
  - Scanned PDFs need OCR or CV.
- **Structured LLM output** guarantees schema compliance, not correctness. Some schema constraints aren't enforced, and Citations may not combine with structured output [VERIFY], so two passes may be needed.
- **Vision failure modes:** small text, symbols, counting, and cross-sheet shortcuts. Never let the model infer scale.
- **Retrieval over specifications:** contextual retrieval reduces failures (vendor figures). Turkish text needs multilingual embeddings.

## Productivity and labour-hour norms

- **Turkey: ÇŞB Yüksek Fen Kurulu, birim fiyatları and analizleri (2026, PDF only).**
  - Each poz has labour hours per unit by trade. Example: 15.220.1011, a perforated brick wall per m²: duvarcı ustası 0.6 h, düz işçi 1.2 h.
  - No crew size or daily output is given.
  - **Terms:** the content may only be viewed on screen. Use "in computer programs, digital platforms or databases" is forbidden even with attribution, and FSEK 5846 all rights are reserved.
  - İller Bankası uses the same wording.
  - Whether FSEK Art. 31 (free reuse of official texts) applies is a lawyer's question.
- **Turkish site studies:**
  - Alboğa & Tantekin Çelik (2020), https://doi.org/10.17482/uumfd.649299: most items differ from ÇŞB by more than 100%.
  - Çevikbaş (2022), https://doi.org/10.24012/dumf.1074842: site productivity was higher than ÇŞB.
  - Together, these mean the norms need a per-company calibration factor.
- **International** (RSMeans, BCIS, Spon's and others): all commercial. Embedding them in a SaaS needs an OEM agreement.
- **Consequence:** don't bundle ÇŞB or İlbank data without written permission. Make the app **norm-agnostic**:
  - a productivity library that users or companies fill in themselves;
  - company calibration factors.

## Risks and the human in the loop

- **Hallucinated scope or logic.** Generate from the BoQ or IFC, not prose. Pin the model and prompts, and run several times keeping only consensus edges. Record provenance and confidence. Gate every draft through the CPM engine and DCMA-style checks.
- **Hallucinated quantities.** Quantities come only from IFC, the user's BoQ, or vector extraction with an explicit scale. The AI proposes mappings, never numbers without a source.
- **Accountability.** Drafts are clearly marked. Approval is recorded per change, and the audit log keeps the tool calls and model identity. MCP guidance: a human should always be able to deny tool calls.
- **Confidentiality.** Under bring-your-own-AI, the user's account terms govern their documents. Prefer sending derived data (quantities, excerpts) over whole drawing sets, and let the user switch AI off per project.
- **Prompt injection.** Tender documents are untrusted. Write tools only create drafts, and the server validates everything.

## Architecture options

| Option | How | Pros | Cons |
|---|---|---|---|
| A. Deterministic core + bring-your-own-AI via MCP | The app parses the BoQ and IFC and holds templates, a norm library and CPM. MCP read tools give the AI access; one write tool, `propose_draft`, lands in a sandbox. The app recomputes durations and validates; the planner approves the diff | No LLM cost or processor role; numbers stay deterministic | Quality depends on the user's model; can't run a controlled evaluation |
| B. Server-side AI pipeline | The app calls an LLM API to ingest, extract with citations, retrieve, generate a template-constrained draft and validate | Controllable and measurable | Cost; KVKK processor role; needs an evaluation set |
| C. Templates and historical cases first, AI only for mapping | WBS and logic come from the company library or past XER files. Poz and IFC classes map to activities; an LLM or embeddings handle only ambiguous cases | Most explainable; works offline; reuses the XER import | Templates need curating |

**Suggested path:** C+A now, then B once an evaluation set exists: past projects with their documents and approved baselines.

## Open questions

1. BoQ conventions: poz numbers or free items?
2. Ministry norms: ask YFK for written permission, use a licensed partner, or support only user- and company-entered rates? (Legal review: the owner or a lawyer.)
3. Data roles for personal data in contracts under bring-your-own-AI vs server-side AI.
4. Target level of detail, and the WBS convention (location × trade × poz?).
5. May the AI propose durations, or only crews and assumptions while the app computes durations?
6. Can 10–20 past projects with their documents and approved XER baselines be gathered for evaluation?
7. How well do current models read Turkish specifications and poz descriptions? Untested.
8. Positioning against nPlan, Planera and ConstructMind.
