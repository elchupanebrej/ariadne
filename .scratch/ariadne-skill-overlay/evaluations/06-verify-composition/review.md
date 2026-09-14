# Code review: 06 — verify skill composition and the interview-to-implementation flow

Fixed point: `7cda1682c1eea50e6765197835219e6872c8ba8f` (HEAD
`codex/first-version`). Reviewed set: the ticket-06 files only — the two
Ariadne rule additions (`git diff` for
`.agents/skills/ariadne/rules/composition.md`,
`.agents/skills/ariadne/rules/composition-answers.md`), the new
`.scratch/ariadne-skill-overlay/spec.md` and
`.scratch/ariadne-skill-overlay/issues/06-verify-skill-composition.md`, and the
new `.scratch/ariadne-skill-overlay/evaluations/06-verify-composition/`
directory including this file. Foreign unstaged changes are excluded
(`CONTEXT.md`, `README.md`, `package.json`, `docs/*`, `src/cli/*`,
`tests/cli/*`, `.agents/skills/ariadne/SKILL.md` `## Boundary` hunk,
`.agents/skills/ariadne/rules/00-core.md`,
`.agents/skills/ariadne/rules/agent-rules.md`, and the other untracked
`.scratch/*` efforts). The `code-review` skill's parallel sub-agent form is
unavailable in this session; the limitation is disclosed and both axes were
run by the same reviewer with separate scopes, matching the precedent
recorded for tickets 04 and 05.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md` and `docs/agents/*.md` (issue-tracker, triage-labels,
domain), the existing Ariadne rule and canonical-skill conventions, the
canonical-skill packaging checks, the ticket 01–05 evaluation-runner
convention, and the Fowler smell baseline from the skill.

- No hard violations found. The two rule additions follow the established
  rule-file shape: short normative sections under the existing headings,
  cross-references to the operation rules (readiness check, fragment links)
  and to the installed skills (`prototype`, teaching/setup/migration
  workflows) rather than copied mechanics. All evaluation documentation is in
  English under `.scratch/`, per the tracker convention.
- The installed `grilling`, `implement`, `tdd`, `code-review`,
  `diagnosing-bugs`, `resolving-merge-conflicts`, `handoff`, `prototype`,
  `teach`, `wizard`, `writing-shape`, `migrate-to-shoehorn`, and `to-spec`
  files have no worktree diff (`git status --short -- .agents/skills/` shows
  only `ariadne/*`, of which three hunks are the disclosed foreign ones);
  the evaluation records their digests and asserts no diff per skill at
  runtime (IV6 loop).
- Tooling-enforced scope passes on the current worktree: `npm run build`,
  `npm run typecheck`, `tests/skills` (6 files / 32 tests),
  `npm run pack:smoke`. The `inventory.sh` output reproduces
  `evidence/inventory.md` byte-identically except its generation timestamp.
- Judgement call — Duplicated Code: `run.sh` repeats the helper functions
  (`record`, `capture`, `check_*`) from the ticket 01–05 runners.
  Deliberate: each evaluation runner is standalone and replayable from its
  own directory; the README states the replay contract.
- Judgement call — Duplicated Code: the new rule sections restate short
  forms of scope containment, readiness separation, and claim-matched
  evidence. Deliberate: progressive disclosure requires each rule to be
  loadable alone, and each restatement names the normative rule it serves.
- Judgement call — `run.sh` uses `set -uo pipefail` without `set -e`.
  Deliberate and necessary: expected-failure commands (gate failures,
  red-phase tests) must continue and be recorded; the header states the
  runner records rather than enforces.
- Judgement call — `evidence/run-summary.txt` keeps the stale
  `expected checks: 100` template line while the accurate counts are the
  PASS/FAIL lines (134/0). Disclosed in the README; the committed runner is
  byte-identical to the one that produced the evidence, matching the ticket
  05 precedent for the no-op digest line.
- Judgement call — minor wording blemish in the evidence artifact
  `evidence/rounds/iv2-synthesis.md` ("the decision record in / was
  synthesized", missing path segment). Cosmetic only; no check depends on
  that sentence, and the artifact is a recorded round, not shipped wording.
- No speculative generality: both rule additions implement already-resolved
  consolidated-specification decisions (synthesis-only, nested authority,
  non-code evidentiary scopes); no new abstraction, parameter, or adapter
  was introduced.
- Tooling already enforces formatting and types at its own scope; skipped
  per the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/06-verify-skill-composition.md`
(the ticket, all sixteen checklist items), `.scratch/ariadne-skill-overlay/spec.md`
(Implementation Decisions, Testing Decisions, the 32-scenario table), and the
resolved `.scratch/ariadne-matt-skill-composition/issues/01-07`.

- All sixteen ticket acceptance criteria are addressed: the seven decisions
  are traced in `decision-trace.md`; all skill groups are inspected with
  inspection/direct/group-coverage/unverified reported separately (README
  per-skill table, 35 entries); critical scenarios are repeated with varied
  inputs (variant b, 134 PASS / 0 FAIL); the 35-entry inventory with
  version-diff and on-disk-versus-activation analysis is present
  (`inventory-baseline-vs-installed.md`, `evidence/inventory.md`,
  `evidence/host-activation.md`); concrete Ariadne-side gaps are fixed
  additively with no upstream edits and no speculative adapters; the common
  cycle is demonstrated with `prototype` beyond grilling/implement (IV3);
  the end-to-end grilling→unsupported-answer→resolution→implementation→
  falsification→reconsideration session is recorded (IV1); implementation
  readiness is read from the graph with agreement explicitly not a ground
  (`rounds/iv1-switch.md`); the 32-scenario matrix maps every scenario to
  its slice and evidence; per-scenario results carry configuration,
  version, graph evidence, and rationale; the packaged usage path is checked
  (IV6) with the model-followed limitation retained; supported composition,
  limits, and repetition instructions are documented; synthesis-only (IV2),
  nested prototype (IV3), and readiness-under-label (IV5) behaviors are
  demonstrated; authoring/teaching/setup/migration scoping is evaluated
  (IV4a–d); the 35-entry baseline is reused with installed-version
  verification; the coverage matrix is complete with targeted reevaluation
  only where the integration changed.
- Decision-to-rule fidelity verified against the seven resolved issues: 01
  applicability → primer § Activate step 2 and `composition.md` Trigger and
  scope; 02 artifact authority → `composition.md` § Artifact links and
  freshness; 03 evidence → Grounds before action, grilling claim-matched
  evidence, implementation expected-outcomes/completion sections; 04
  interruptions → answers rules plus the two ticket-06 additions (synthesis
  clause, nested/non-code section); 05 continuations → continuation rules
  (untouched, reused by reference); 06 evaluation → this directory;
  07 transport → continuation payload (reused by reference).
- The three ticket-06 rule obligations were already resolved in the
  consolidated specification (Implementation Decisions on synthesis-only
  behavior, nested prototype authority, and action-scoped non-code
  evidence) with no normative rule text; adding them is implementation of
  resolved decisions, so no new decision ticket was required. Verified: no
  newly exposed architectural choice was left unticketed.
- Requirements present but weaker than they appear: rounds, payloads, and
  readiness narration are the recorded session of the evaluation agent, not
  programmatic enforcement. The README and ticket disclose this and claim no
  universal reliability. Graph states, gate diagnostics, digest comparisons
  (all recorded digests re-verified byte-identical against the worktree),
  probe results, and check outcomes are real tool behavior; the
  classification and sequencing around them are model-followed.
- Requirement implemented only by observation: **host compaction** was never
  invoked; the summary transport is a labelled representative payload and
  matrix scenarios 15/30/31 are Partial, reported rather than labeled
  compliant. **Delegated direct writes** remain unverified (05 limitation,
  carried forward explicitly).
- Consolidation-by-reference is honestly scoped: the interview→review,
  investigation→reconsideration, and handoff→delegation chains span tickets
  02→03→04 and 05; ticket 06 re-verifies the new integration surface
  (IV1–IV6) and reuses predecessor evidence only where the exercised rule
  text is byte-unchanged (digests recorded). The predecessor rerun
  summaries stand (05: 110/0 fresh rerun; 04: 110/0 rerun; 02/03: r2
  configurations on file).
- Behaviour in the diff not asked for: none beyond the evaluation
  runner/evidence and the two spec-required rule sections. Foreign hunks
  are not part of the reviewed set.
- Test-expectation independence: runner checks assert on real CLI graph
  states, gate diagnostics, digest comparisons, probe outputs, and file
  hashes; payload/round/wording checks are structural and are labelled as
  such, not as correctness evidence.
- Observations recorded rather than hidden: the full-suite parallel-load
  flakes (05/04 precedent; this ticket changes no CLI, pack, or merge
  code); the stale `run-summary.txt` template line; the foreign worktree
  hunks; the 3 Partial matrix rows.
- Validation contract honoured: observable behaviour through supported
  graph interfaces (real `dist/cli/index.js`, rebuilt); versions,
  configuration, initial graphs, inputs, action traces, final graph and
  document changes, and pass/fail rationale preserved; critical scenarios
  repeated independently with varied inputs (variant b: different task,
  mechanism names, topology, retry claim) with actual outcomes reported;
  no fabricated evidence, hard-constraint bypass, dependent execution after
  invalidation, or expanded authority; untested configurations marked
  unverified.

## Summary

Standards: 0 hard violations, 8 judgement calls (runner helper duplication,
deliberate rule restatement, no `set -e`, stale template line, cosmetic
round wording, plus carried precedent on captures and evidence layout).
Spec: 0 missing requirements within ticket scope, no scope creep, 3
disclosed environment limits (live delegation, host compaction, delegated
direct writes) carried as Partial matrix rows, not compliance claims.
Fresh full-suite runs on the current worktree (1017–1019 passed, 2 plus a
transient timeout set failing with spawn/timeout signatures only) reproduce
the recorded parallel-load flakiness; the migration timeouts reproduce
identically on a clean `7cda168` worktree, confirming they are
pre-existing/environmental and unrelated to this ticket's markdown-only
change. Verdict: accept.
