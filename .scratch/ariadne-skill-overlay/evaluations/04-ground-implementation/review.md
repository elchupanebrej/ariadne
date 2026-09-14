# Code review: 04 — implement from checked grounds

Fixed point: `1eb9297743322139f0b93b4dde5eb6c51056f7cc` (HEAD). Reviewed set:
the staged ticket changes (`git diff --cached`) because the work is uncommitted
and the accepted interruption contract requires reviewing the actual changes
before commit. Foreign unstaged changes in the worktree are excluded
(`CONTEXT.md`, `README.md`, `package.json`, `docs/*`, `src/cli/*`,
`tests/cli/*`, `.agents/skills/ariadne/rules/00-core.md`,
`.agents/skills/ariadne/rules/agent-rules.md`, and the unstaged `## Boundary`
hunk in `.agents/skills/ariadne/SKILL.md`). The `code-review` skill's parallel
sub-agent form is unavailable in this session; the limitation is disclosed and
both axes were run by the same reviewer with separate scopes, matching the
evaluation's E3 disclosure.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md` and `docs/agents/*.md` (issue-tracker, triage, domain),
the existing Ariadne rule and canonical-skill conventions, the canonical-skill
packaging checks, and the Fowler smell baseline from the skill.

- No hard violations found. The new rule follows the established rule-file
  shape: frontmatter-free markdown with a title, short normative sections, and
  cross-references to the operation rules (`evidence.md`, `invalidation.md`,
  `50-knowledge.md`, `80-value.md`, `20-diagnose.md`, `90-validate.md`,
  `composition.md`, `composition-answers.md`) rather than copied mechanics.
- Routing edits are one-line additions in the existing style: the entry
  paragraph in `ariadne/SKILL.md`, the Route list in `ariadne-prime/SKILL.md`,
  and the new rule in `example/check.mjs`'s expected set.
- The installed `implement` file is not edited, and neither are its
  dependencies; the evaluation digs their digests and asserts no worktree diff.
- Tooling-enforced scope passes: `npm run typecheck`; `npx vitest run
  tests/skills` (6 files / 32 tests); both `example/check.mjs` checks;
  `npm run pack:smoke`; the full `npm test` suite (92 files / 1019 tests).
- Judgement call — Duplicated Code: `run.sh` repeats the helper functions
  (`record`, `capture`, `snapshot`, `check_*`) from the ticket 01–03 runners.
  Deliberate: each evaluation runner is standalone and replayable from its own
  directory; the README states the replay contract.
- Judgement call — Duplicated Code: `composition-implementation.md` restates
  short versions of grounds-before-action, the evidence ladder reference, and
  invalidation. Deliberate: progressive disclosure requires the rule to be
  loadable alone; each restatement points at the normative rule.
- Judgement call — `run.sh` uses `set -uo pipefail` without `set -e`.
  Deliberate and necessary: expected-failure commands (gate failures, the
  conflicting merge) must continue and be recorded; the header states the
  runner records rather than enforces.
- Judgement call — `capture`/`capture_raw` merge stderr into the captured
  files, so gate captures contain JSON followed by a human diagnostic line and
  are not parseable as pure JSON. The checks only grep, and the files preserve
  what the CLI printed; acceptable for an action trace.
- Judgement call — `run.sh` grew from the ticket 03 helper set: a git-based
  scenario runner needs `record_raw`/`capture_raw` for git and probe commands.
  Small and local; no shared harness is introduced, per the no-new-runtime
  boundary.
- The evaluation keeps extra capture files at evidence root (`e*-gate-*.json`,
  `decisions-e*.json`, `probe-*.txt`, `e*-status-*.txt`, diffs) beyond the
  01/02 convention of `commands.log` + `artifacts` + `rounds`. A superset,
  consistent with the ticket 03 precedent; each check is auditable without
  reconstructing log line numbers.
- Tooling already enforces formatting and types at its own scope; skipped per
  the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/04-ground-implementation.md`
and `.scratch/ariadne-skill-overlay/spec.md` (Implementation Decisions,
Testing Decisions, the Scenario table, and the resolved evidence and
interruption contracts).

- All fourteen ticket acceptance criteria are addressed; the per-criterion
  mapping and evidence pointers are in the ticket's Comments entry, and the
  README maps every scenario E1–E7.
- Requirements present but weaker than they appear: rounds and readiness
  narration are the recorded session of the evaluation agent, not programmatic
  enforcement. The README and ticket disclose this and claim no universal
  reliability. Graph states, gate diagnostics, git states, and probe receipts
  are real tool behavior; the classification and sequencing around them are
  model-followed.
- Requirement implemented with a disclosed caveat: in E5, after the recovery
  evidence and supersession, the global epistemic gate still reports the
  historical invalidated branch (`CAN-6 depends on ASM-2`). The checks assert
  the live replacement chain (DEC-6/CAN-8) has no blocking diagnostic and that
  the invalidated history remains visible; the README states this is the
  engine's append-only behavior, matching the ticket-03 caveat.
- Requirement implemented only by inspection: the full workflows of `tdd`,
  `diagnosing-bugs`, `code-review`, and `resolving-merge-conflicts` are
  composed at their seams (expectation grounding, symptom ordering, revision
  coverage, merge choice), not exercised end to end; the README lists them as
  unverified.
- Requirements deliberately deferred to sibling tickets: restore and delegation
  (05) and the full compatibility evaluation (06). The rule's Trigger names the
  active task contract, so those tickets extend rather than contradict it.
- Review-axis limitation disclosed: this review uses the same reviewer for both
  axes because the parallel sub-agent form is unavailable; E3 exercises the
  same disclosed pattern for the implementation-time review and records it in
  `rounds/e3-review.md`.
- Behaviour in the diff not asked for: none beyond routing, the packaging check
  entry, and the evaluation runner/evidence required by the ticket's
  evaluation clause.
- Test-expectation independence: the runner checks graph states produced by the
  real CLI, real git states, and raw probe outputs; the round-content, axis
  heading, and symptom-ordering checks are structural and are labeled as such,
  not as correctness evidence.
- Observation recorded rather than hidden: the first full test-suite run had
  one flaky built-executable spawn failure in `tests/cli/status.test.ts` that
  passed in isolation and on the full-suite rerun; `evidence/test-suite.log`
  and the README disclose it.

## Summary

Standards: 0 hard violations, 6 judgement calls (runner helper duplication,
deliberate rule restatement, no `set -e`, stderr-merged captures, added raw
capture helpers, extra evidence captures). Spec: 0 missing requirements within
ticket scope, no scope creep, 4 disclosed limits (sibling tickets, seam-only
upstream workflows, model-followed session with the E5 historical-branch gate
caveat, same-reviewer two-axis review).
