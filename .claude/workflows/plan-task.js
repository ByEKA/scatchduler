export const meta = {
  name: 'plan-task',
  description: 'Run one plan task: TDD implementer, then spec and quality review with fix loops',
  whenToUse: 'Executing one task of a docs/superpowers/plans plan. args: task, title, lines, commit, notes, root, trailer; also plan, spec, headLines, rulesLines, tableLines; optional startAt, resumeCommit, skipStrength (see docs/HANDOFF.md)',
  phases: [
    { title: 'Implement', detail: 'fresh implementer: failing test, code, checks, commit' },
    { title: 'Spec review', detail: 'independent check against the plan task and the spec' },
    { title: 'Quality review', detail: 'bugs, project rules, review focus' },
    { title: 'Test strength', detail: 'targeted mutations of the task rules must fail its tests' },
  ],
}

const t = args
// Phase 1 defaults; Phase 2 passes its own plan, spec and the line ranges of the plan's shared sections.
const PLAN = t.plan ?? 'docs/superpowers/plans/2026-10-14-home-shell-phase1.md'
const SPEC = t.spec ?? 'docs/superpowers/specs/2026-10-14-home-shell-design.md'
const HEAD_LINES = t.headLines ?? '13-74'
const RULES_LINES = t.rulesLines ?? '13-49'
const TABLE_LINES = t.tableLines ?? '51-74'
// The repo folder differs per computer; pass it as `root` (a Windows path). The default is the first computer's.
const ROOT = t.root ?? 'C:\\scatchdule\\scheduler-app'
const BASH_ROOT = ROOT.replace(/^([A-Za-z]):[\\/]?/, (_, drive) => `/${drive.toLowerCase()}/`).replace(/\\/g, '/')
// The commit trailer names the model that runs the session; pass `trailer` when it changes.
const TRAILER = t.trailer ?? 'Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>'

const CONTEXT = `Project root: ${ROOT} (Git Bash path: ${BASH_ROOT}). Windows 11. Use the Bash tool (Git Bash) for the plan's shell commands; they are written for bash. Node 24, npm 11. Give the Bash tool a long timeout (600000 ms) for npm install, npx shadcn, playwright install and e2e runs.
Sources of truth: CLAUDE.md (project rules), the spec ${SPEC} and the plan ${PLAN}. The plan's Global Constraints, Review Focus and "Files beyond the spec's folder tree" (plan lines ${RULES_LINES}) apply to every task; the task table (plan lines ${TABLE_LINES}) shows which later task delivers what. If code and spec disagree, the spec wins; names, labels and copy strings pinned in the plan's tests count as spec.
Never start \`npm run dev\` or any server in the foreground, and leave no server running when you finish.
Git: the repo has a local user.name/user.email; don't change git config. Commit messages: the plan's exact subject line; a plain-text body (no Markdown) only when there is something to record; the last line is exactly "${TRAILER}" after a blank line. Write multi-line messages with a bash heredoc or \`git commit -F <file>\`. System-level core.autocrlf=true makes git print "LF will be replaced by CRLF" warnings; they are harmless.${t.notes ? `\n\nController notes for this task (apply to implementers and reviewers):\n${t.notes}` : ''}`

const implPrompt = () => `You are the implementer for Task ${t.task} ("${t.title}") of the plan, and only that task. Earlier tasks are already committed (\`git log --oneline\`).

${CONTEXT}

Steps:
1. Read CLAUDE.md, plan lines ${HEAD_LINES}, the full text of Task ${t.task} (plan lines ${t.lines}) and every spec section the task lists under "Spec:". Read the existing code the task consumes or modifies.
2. Follow the task's steps literally and in order, test first:
   - Write each test file exactly as the plan shows. Reformatting by Prettier is fine; no changes to imports, test names, queries, assertions or strings. Write only the plan's tests (the Expected test counts depend on it); if you think a behavior lacks a test, say so under concerns.
   - Run the step's command and confirm the test FAILS for the reason the plan expects (e.g. module not found). Keep the decisive failure line for your report.
   - Implement per the task's Interfaces and Pins and the spec sections it names (spec values are requirements even when the plan doesn't repeat them).
   - Run every command the task shows and compare the output with its Expected line (test counts, printed strings, warnings).
3. Once the repo has a format script, run \`npm run format\` so files follow the repo's Prettier config, then \`npm run check\`. The task is done only when \`npm run check\` passes along with any extra command the task lists (build, e2e).
4. If a step can't be done as written (renamed CLI flag, new prompt, a library's current major behaves differently, a Windows difference), use the closest non-interactive equivalent that keeps the task's tests and the spec's behavior, and record it in the commit body: what the plan said, what you did, why.
5. STOP without committing, leave the working tree as it is, and return status NEEDS_OWNER with a precise question when the spec seems wrong or contradicts itself, or when a plan test can't pass without changing the spec or changing what the test asserts. A mechanical edit to a plan test that leaves its assertions intact (a type-only fix for strict tsc, a lint-disable line the plan anticipates) is allowed; record it as a deviation.
6. Before committing, review your own diff against the task's Files list, Interfaces and Pins.
7. Commit: \`git add -A\`, then commit with the subject exactly:
${t.commit}
   Then confirm \`git status --short\` is empty and \`git log --oneline -5\` shows the new commit.

Return the structured result. In evidence, quote the decisive output lines: the failing run before implementation, and the final passing runs (test counts, contrast line, build, e2e as applicable).`

const specPrompt = (round, previous) => `You are the spec-compliance reviewer for Task ${t.task} ("${t.title}") of the plan. Verify independently; don't trust any implementer report. Do not edit, create or delete project files and do not commit.

${CONTEXT}

Read CLAUDE.md, plan lines ${HEAD_LINES}, the full Task ${t.task} text (plan lines ${t.lines}) and every spec section it lists. Then inspect the task's work: \`git log --oneline -8\` shows the task's commit (subject "${t.commit}") and any "fixup! ${t.commit}" commits from earlier fix rounds above it, which the controller squashes into the task's commit after the reviews. Review them together: \`git diff --stat <task commit>^ HEAD\`, \`git diff <task commit>^ HEAD\`, the commit messages, and the resulting files in full where needed.

Check item by item:
- Files: every file in the task's Files list was created or modified as listed; no unrelated changes. One commit for this task (plus fixup! commits) with the subject exactly "${t.commit}" and a message ending with the line "${TRAILER}".
- Tests: each test file matches the plan's code block apart from formatting: same imports, test names, queries, assertions and strings. Any semantic difference is a finding unless the commit body records it as a mechanical change that leaves the assertions intact.
- Interfaces and Pins: every exported name, signature, return shape and pinned behavior is implemented as written.
- Copy and identifiers: labels, aria-labels, ids, storage keys, query keys and strings pinned by the plan or spec are verbatim.
- Spec values from the sections the task names (sizes, tokens, states, behavior) are implemented. Things the plan assigns to a later task (see the task table) are not findings.
- Deviations recorded in the commit body are real necessities and keep the tests and the spec's behavior.
- Run \`npm run check\` and the task's other commands; compare with the plan's Expected lines.
${round > 1 ? `\nThis is re-review round ${round}. Earlier findings and the fixer's report:\n${previous}\nConfirm each was fixed (or rightly rejected) and that nothing regressed.\n` : ''}
Report real, specific findings only, with file and line and the plan or spec text each one violates. Severity must_fix: violates the plan or spec, or a check fails. Severity note: worth knowing, no change needed. Set ownerDecision true only when the plan or spec itself seems wrong or contradictory and only the owner can decide. approved = no must_fix findings.`

const qualityPrompt = (round, previous) => `You are the code-quality reviewer for Task ${t.task} ("${t.title}") of the plan. Spec compliance was already checked. Do not edit, create or delete project files and do not commit.

${CONTEXT}

Read CLAUDE.md, plan lines ${RULES_LINES} and the Task ${t.task} text (plan lines ${t.lines}). Review the task's commit together with any "fixup! ${t.commit}" commits above it (\`git log --oneline -8\`, then \`git diff <task commit>^ HEAD\`) and the code it touches for:
- correctness bugs, each with a concrete scenario (inputs or state -> wrong result or crash);
- CLAUDE.md rules: layering and import restrictions, query keys only from src/hooks/query-keys.ts, localStorage only through src/lib/storage.ts, no hard-coded colors (token utilities; the banner's white overlays are allowed), TypeScript rules (import type; no enum, namespace, parameter properties or any), React rules (no setState in effects, no Date/Math.random during render, no autoFocus, forms noValidate), accessibility (aria-label on icon-only controls, labels bound to inputs, visible focus, keyboard operation);
- the plan's Review Focus items that apply to this task;
- tests that would pass even if the behavior broke.
Don't report style preferences or alternatives that conflict with the plan's explicit instructions; the plan wins over taste. Things the plan assigns to a later task are not findings.
${round > 1 ? `\nThis is re-review round ${round}. Earlier findings and the fixer's report:\n${previous}\nConfirm each was fixed (or rightly rejected) and that nothing regressed.\n` : ''}
Severity critical: broken behavior or a CLAUDE.md rule violation. important: a likely bug or spec drift that should be fixed now. minor: optional improvement. Set ownerDecision true only when the plan or spec itself seems wrong. approved = no critical or important findings.`

const fixPrompt = (findings, kind) => `You are fixing ${kind} review findings for Task ${t.task} ("${t.title}") of the plan.

${CONTEXT}

Read CLAUDE.md, plan lines ${RULES_LINES} and the Task ${t.task} text (plan lines ${t.lines}), plus the spec sections it lists as needed. Fix each finding below. Keep the plan's tests as the plan shows them. If a finding is wrong (it conflicts with the plan or the spec, or describes something that isn't so), don't apply it; explain why under rejected.

Findings:
${JSON.stringify(findings, null, 2)}

Then run \`npm run format\` (if the script exists) and \`npm run check\` (plus the task's other commands, e.g. build) until they pass, and commit the changes as a new commit (\`git add -A && git commit -F <file>\`) with the subject "fixup! ${t.commit}". Its plain-text body says what was fixed, then, under a line "Task commit body:", the lines to add to or change in the task commit's body (deviations from the plan only; write "none" if there are none), and ends with "${TRAILER}" after a blank line. Don't amend, rebase, reset or squash: the controller squashes the fixup commits into the task's commit after the reviews. Confirm \`git status --short\` is empty. If a finding can only be resolved by changing the spec, don't change anything for it; put the question in needsOwner.`

const mutationPrompt = (round, previous) => `You are the test-strength checker for Task ${t.task} ("${t.title}") of the plan. Your job: show whether the task's tests would catch plausible bugs in the code the task wrote. You change files only temporarily and restore every one.

${CONTEXT}

Read CLAUDE.md, plan lines ${RULES_LINES} and the Task ${t.task} text (plan lines ${t.lines}), plus the spec sections it lists. Find the task's commit (subject "${t.commit}") and any "fixup! ${t.commit}" commits above it (\`git log --oneline -8\`), and list the implementation files they changed: \`git diff --name-only <task commit>^ HEAD\`, test files excluded.

Then, one mutation at a time:
1. Pick 6 to 10 mutations, each a plausible bug against a distinct rule that the task's Interfaces, Pins or named spec rules fix. Kinds: a comparison flipped (< versus <=), a boundary or cap moved by one, a sign or unit wrong, a sort order or tie-break changed, a filter condition dropped, a fallback branch ignored, a field read from the wrong source, and pinned copy changed (only where a test pins it). Don't pick mutations that leave behaviour unchanged.
2. Apply it with a minimal edit to one implementation file, never a test file. Confirm \`git diff --stat\` shows the change.
3. Run the narrowest vitest command that covers the rule (\`npx vitest run <test files> --maxWorkers=3\`). Don't run Playwright; it is too slow for this. Record "killed" if a test fails and "survived" if all pass. If the edit doesn't compile into a runnable test, record "not_applied".
4. Restore at once with \`git checkout -- <file>\` and confirm \`git diff --quiet\` before the next mutation.

Never commit, stash, reset or rebase. At the end \`git status --short\` must be empty; set restored to true only if it is. For each survivor, write under suggestedTest a test that would kill it: its name and assertions, in the style of the plan's tests.${round > 1 ? `\n\nThis is round ${round}. Tests were added for these survivors:\n${previous}\nApply each of those mutations again and confirm it is now killed. Add up to 4 new mutations of other rules.` : ''}

Return the structured result. In evidence, give the final \`git status --short\` output and, for each mutation, the decisive test-run line.`

const strengthFixPrompt = (survivors) => `You are adding tests for Task ${t.task} ("${t.title}") of the plan. The mutations below changed the task's code and every test still passed, so the tests don't pin these rules.

${CONTEXT}

Read CLAUDE.md, plan lines ${RULES_LINES} and the Task ${t.task} text (plan lines ${t.lines}), plus the spec sections it lists. For each survivor, add the narrowest test that fails under the mutation and passes on the current code. Put it in the task's own test files, named for the rule it pins. Don't change the plan's existing tests. Before you commit, apply each mutation once yourself, see the new test fail, and restore the file with \`git checkout -- <file>\`.

Don't change implementation code, with one exception: a survivor shows the code breaks a rule of the plan or spec. Then fix the code, and record it under fixed as "bug: ...". If a survivor's mutation doesn't actually break any rule of the plan or spec (it is equivalent, or the behaviour is unspecified), don't test it; explain under rejected.

Survivors:
${JSON.stringify(survivors, null, 2)}

Then run \`npm run format\` and \`npm run check\` until they pass, and commit as a new commit (\`git add -A && git commit -F <file>\`) with the subject "fixup! ${t.commit}". Its plain-text body says which rules the new tests pin, then, under a line "Task commit body:", the lines to add to the task commit's body ("none" if there are none), and ends with "${TRAILER}" after a blank line. Don't amend, rebase, reset or squash. Confirm \`git status --short\` is empty.`

const MUTATION = {
  type: 'object',
  properties: {
    mutations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          change: { type: 'string' },
          rule: { type: 'string' },
          testsRun: { type: 'string' },
          outcome: { type: 'string', enum: ['killed', 'survived', 'not_applied'] },
          suggestedTest: { type: 'string' },
        },
        required: ['file', 'change', 'rule', 'outcome'],
      },
    },
    restored: { type: 'boolean' },
    evidence: { type: 'string' },
  },
  required: ['mutations', 'restored', 'evidence'],
}

const IMPL = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['DONE', 'DONE_WITH_CONCERNS', 'NEEDS_OWNER', 'BLOCKED'] },
    commitSha: { type: 'string' },
    summary: { type: 'string' },
    evidence: { type: 'string' },
    deviations: { type: 'array', items: { type: 'string' } },
    concerns: { type: 'array', items: { type: 'string' } },
    ownerQuestion: { type: 'string' },
  },
  required: ['status', 'summary', 'evidence', 'deviations', 'concerns'],
}
const FINDING = {
  type: 'object',
  properties: {
    severity: { type: 'string', enum: ['must_fix', 'note', 'critical', 'important', 'minor'] },
    file: { type: 'string' },
    line: { type: 'string' },
    issue: { type: 'string' },
    requirement: { type: 'string' },
    ownerDecision: { type: 'boolean' },
  },
  required: ['severity', 'issue'],
}
const REVIEW = {
  type: 'object',
  properties: {
    approved: { type: 'boolean' },
    checksRun: { type: 'string' },
    findings: { type: 'array', items: FINDING },
  },
  required: ['approved', 'checksRun', 'findings'],
}
const FIX = {
  type: 'object',
  properties: {
    commitSha: { type: 'string' },
    fixed: { type: 'array', items: { type: 'string' } },
    rejected: {
      type: 'array',
      items: { type: 'object', properties: { finding: { type: 'string' }, reason: { type: 'string' } }, required: ['finding', 'reason'] },
    },
    evidence: { type: 'string' },
    needsOwner: { type: 'string' },
  },
  required: ['fixed', 'rejected', 'evidence'],
}

const fixes = []

async function reviewLoop(kind, phaseTitle, promptFn, blocking) {
  const rounds = []
  let previous = ''
  for (let round = 1; round <= 3; round += 1) {
    const review = await agent(promptFn(round, previous), { label: `${kind} review ${round} (task ${t.task})`, phase: phaseTitle, schema: REVIEW })
    if (!review) return { ok: false, reason: `${kind} reviewer failed`, rounds }
    rounds.push(review)
    const owner = review.findings.filter((f) => f.ownerDecision && blocking.includes(f.severity))
    if (owner.length) return { ok: false, reason: 'owner decision needed', owner, rounds }
    const toFix = review.findings.filter((f) => blocking.includes(f.severity))
    if (!toFix.length) return { ok: true, rounds }
    if (round === 3) return { ok: false, reason: 'unresolved after 3 rounds', toFix, rounds }
    const minor = review.findings.filter((f) => f.severity === 'minor')
    const batch = [...toFix, ...minor]
    log(`Task ${t.task}: ${toFix.length} blocking ${kind} finding(s), fixing`)
    const fix = await agent(fixPrompt(batch, kind), { label: `fix ${kind} ${round} (task ${t.task})`, phase: phaseTitle, schema: FIX })
    fixes.push(fix)
    if (!fix) return { ok: false, reason: 'fixer failed', rounds }
    if (fix.needsOwner) return { ok: false, reason: 'owner decision needed', owner: [fix.needsOwner], rounds }
    previous = JSON.stringify({ findings: batch, fixer: fix }, null, 2)
  }
  return { ok: false, reason: 'loop exhausted', rounds }
}

async function strengthLoop() {
  const runs = []
  let previous = ''
  for (let round = 1; round <= 2; round += 1) {
    const result = await agent(mutationPrompt(round, previous), { label: `mutation check ${round} (task ${t.task})`, phase: 'Test strength', schema: MUTATION })
    if (!result) return { ok: false, reason: 'mutation checker failed', runs }
    runs.push(result)
    if (!result.restored) return { ok: false, reason: 'working tree not restored after the mutations', runs }
    const survivors = result.mutations.filter((m) => m.outcome === 'survived')
    if (!survivors.length) return { ok: true, runs }
    if (round === 2) return { ok: false, reason: 'mutations still survive after one round of new tests', survivors, runs }
    log(`Task ${t.task}: ${survivors.length} surviving mutation(s), adding tests`)
    const fix = await agent(strengthFixPrompt(survivors), { label: `add tests (task ${t.task})`, phase: 'Test strength', schema: FIX })
    fixes.push(fix)
    if (!fix) return { ok: false, reason: 'test writer failed', runs }
    if (fix.needsOwner) return { ok: false, reason: 'owner decision needed', owner: [fix.needsOwner], runs }
    previous = JSON.stringify({ survivors, writer: fix }, null, 2)
  }
  return { ok: false, reason: 'loop exhausted', runs }
}

const summarizeStrength = (loop) => loop && {
  ok: loop.ok,
  reason: loop.reason,
  rounds: loop.runs ? loop.runs.length : 0,
  owner: loop.owner,
  mutationsByRound: (loop.runs || []).map((r) => r.mutations.map((m) => `[${m.outcome}] ${m.file}: ${m.change} (rule: ${m.rule})`)),
}

const brief = (f) => `[${f.severity}${f.ownerDecision ? ', owner' : ''}] ${f.file || ''}${f.line ? ':' + f.line : ''} ${f.issue}${f.requirement ? ' | req: ' + f.requirement : ''}`
const summarize = (loop) => loop && {
  ok: loop.ok,
  reason: loop.reason,
  rounds: loop.rounds ? loop.rounds.length : 0,
  owner: loop.owner,
  findingsByRound: (loop.rounds || []).map((r) => r.findings.map(brief)),
}
const report = (outcome, spec, quality, strength) => ({
  task: t.task,
  outcome,
  commit: impl && impl.commitSha,
  implStatus: impl && impl.status,
  ownerQuestion: impl && impl.ownerQuestion,
  deviations: impl && impl.deviations,
  concerns: impl && impl.concerns,
  evidence: impl && impl.evidence,
  spec: summarize(spec),
  quality: summarize(quality),
  strength: summarizeStrength(strength),
  fixes: fixes.map((f) => f && { commitSha: f.commitSha, fixed: f.fixed, rejected: f.rejected, needsOwner: f.needsOwner }),
})

// t.startAt: 'spec' skips the implementer (the task is already committed as t.resumeCommit);
// 'quality' also skips the spec review.
let impl
if (t.startAt === 'spec' || t.startAt === 'quality') {
  impl = { status: 'RESUMED', commitSha: t.resumeCommit }
  log(`Task ${t.task}: starting at the ${t.startAt} review on commit ${t.resumeCommit || 'HEAD'}`)
} else {
  phase('Implement')
  impl = await agent(implPrompt(), { label: `implement task ${t.task}`, phase: 'Implement', schema: IMPL })
  if (!impl) return { task: t.task, outcome: 'implementer-failed' }
  if (impl.status === 'NEEDS_OWNER' || impl.status === 'BLOCKED') return report('needs-owner', null, null)
  log(`Task ${t.task} implemented (${impl.status}), commit ${impl.commitSha || '?'}`)
}

let spec = { ok: true, rounds: [], reason: 'skipped (startAt quality)' }
if (t.startAt !== 'quality') {
  phase('Spec review')
  spec = await reviewLoop('spec', 'Spec review', specPrompt, ['must_fix'])
  if (!spec.ok) return report('spec-review-stopped', spec, null)
}

phase('Quality review')
const quality = await reviewLoop('quality', 'Quality review', qualityPrompt, ['critical', 'important'])
if (!quality.ok) return report('quality-review-stopped', spec, quality, null)

// t.skipStrength: true skips the mutation check (for docs-only tasks).
if (t.skipStrength) return report('complete', spec, quality, null)
phase('Test strength')
const strength = await strengthLoop()
return report(strength.ok ? 'complete' : 'complete-with-weak-tests', spec, quality, strength)
