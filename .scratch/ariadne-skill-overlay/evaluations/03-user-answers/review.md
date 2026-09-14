# Code review: 03 — evaluate user answers

Fixed point: `7ff899c843d067564361f07b7eafd61ebc6a57d1` (HEAD). Reviewed set:
the staged ticket changes (`git diff --cached`) because the work is uncommitted
and the accepted interruption contract requires reviewing the actual changes
before commit. Foreign unstaged changes in the worktree are excluded
(`package.json`, `CONTEXT.md`, `README.md`, `docs/*`, `src/cli/*`,
`tests/cli/*`, `.agents/skills/ariadne/rules/00-core.md`,
`.agents/skills/ariadne/rules/agent-rules.md`, and the unstaged `## Boundary`
hunk in `.agents/skills/ariadne/SKILL.md`). The `code-review` skill's parallel
sub-agent form is unavailable in this session; the limitation is disclosed and
both axes were run by the same reviewer with separate scopes.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md` and `docs/agents/*.md` (issue-tracker, triage, domain),
the existing Ariadne rule and canonical-skill conventions, the canonical-skill
packaging checks, and the Fowler smell baseline from the skill.

- No hard violations found. The new rule follows the established rule-file
  shape: frontmatter-free markdown with a title, short normative sections,
  cross-references to the operation rules (`00-core.md`, `50-knowledge.md`,
  `80-value.md`, `invalidation.md`, `composition.md`,
  `composition-grilling.md`) rather than copied mechanics.
- Routing edits are one-line additions in the existing style: the entry
  paragraph in `ariadne/SKILL.md`, the Route list in `ariadne-prime/SKILL.md`,
  a short delegating section in `composition-grilling.md`, and the new rule in
  `example/check.mjs`'s expected set.
- Tooling-enforced scope passes: `npm run typecheck`; `npx vitest run
  tests/skills` (6 files / 32 tests); both `example/check.mjs` checks;
  `npm run pack:smoke`; the full `npm test` suite.
- Judgement call — Duplicated Code: `run.sh` repeats the helper functions
  (`record`, `capture`, `snapshot`, `check_*`) from the ticket 01/02 runners.
  Deliberate: each evaluation runner is standalone and replayable from its own
  directory; the README documents the copy.
- Judgement call — Duplicated Code: `composition-answers.md` restates short
  versions of grounds-before-action (`composition.md`), the non-compensatory
  filter (`80-value.md`), and invalidation (`invalidation.md`). Deliberate:
  progressive disclosure requires the rule to be loadable alone; each
  restatement points at the normative rule.
- Judgement call — `run.sh` omits `set -e` while most repo scripts use
  `-euo pipefail`. Deliberate: expected-failure scenarios (rejected assumption
  waiver, failing epistemic gates) must continue and be recorded; the header
  states the runner records rather than enforces.
- Judgement call — a `capture_raw` helper was added beyond the ticket 02
  helper set to preserve raw probe outputs as files (`evidence/probe-*.txt`);
  it duplicates `capture` except for the command prefix. Small and local to the
  runner.
- Judgement call — the evaluation preserves extra capture files at evidence
  root (`decisions-*.json`, `gate-*.json`, `edges-e4.json`, `probe-*.txt`)
  beyond the 01/02 convention of only `commands.log` + `artifacts` + `rounds`.
  A superset; it makes each check auditable without reconstructing log
  line numbers.
- Tooling already enforces formatting and types at its own scope; skipped per
  the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/03-evaluate-user-answers.md`
and `.scratch/ariadne-skill-overlay/spec.md` (Implementation Decisions,
Testing Decisions, the Scenario table, and the resolved interruption and
evidence contracts).

- All ten ticket acceptance criteria are addressed; the per-criterion mapping
  and evidence pointers are in the ticket's Comments entry.
- Requirements present but weaker than they appear: rounds and clarification
  branches are the recorded session of the evaluation agent, not programmatic
  enforcement. The README and ticket disclose this and claim no universal
  reliability. Graph states, gate outputs, and probe receipts are real CLI
  behavior; the classification, branching, and selection choices around them
  are model-followed.
- Requirement implemented with a disclosed caveat: in E5, after the recovery
  evidence and supersession, the global epistemic gate still reports the
  historical invalidated branch (`CAN-10 depends on ASM-1`). The check asserts
  the new decision chain (DEC-2/CAN-11) has no blocking diagnostic and that the
  invalidated history remains visible; the README states this is the engine's
  append-only behavior rather than a clean global pass.
- Requirements deliberately deferred to sibling tickets: implementation
  composition (04), restore and delegation (05), and the full compatibility
  evaluation (06). The new rule's Trigger names the active task contract, so
  those tickets extend rather than contradict it.
- Requirement implemented only by inspection: `to-spec`, `triage`, and
  `grill-with-docs` answer handoffs are preserved by not editing those skills
  and by the Workflow-preservation section; they were not exercised end to end
  in this ticket.
- Behaviour in the diff not asked for: none beyond routing, the packaging
  check entry, and the evaluation runner/evidence required by the ticket's
  evaluation clause.
- Test-expectation independence: the runner checks graph states produced by the
  real CLI (statuses, edge types, gate diagnostics, raw probe outputs); the
  round-content and routing checks are structural and are labeled as such, not
  as correctness evidence.

## Summary

Standards: 0 hard violations, 5 judgement calls (runner helper duplication,
deliberate rule restatement, no `set -e`, `capture_raw` duplication, extra
evidence captures). Spec: 0 missing requirements within ticket scope, no scope
creep, 3 disclosed limits (sibling tickets, inspection-only answer handoffs,
model-followed session and the E5 historical-branch gate caveat).
