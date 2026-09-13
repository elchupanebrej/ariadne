# Code review: 02 — ground grilling recommendations

Fixed point: `99b79bb3dab756494f598a80beb78b12de0ca0fa` (HEAD). Reviewed set:
the staged ticket changes (`git diff --cached`) because the work is uncommitted
and the accepted interruption contract requires reviewing the actual changes
before commit. Foreign unstaged changes in the worktree are excluded. The
`code-review` skill's parallel sub-agent form is unavailable in this session;
the limitation is disclosed and both axes were run by the same reviewer with
separate scopes.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md` and `docs/agents/*.md` (issue-tracker, triage, domain),
the existing Ariadne rule and canonical-skill conventions, the canonical-skill
packaging checks, and the Fowler smell baseline from the skill.

- No hard violations found. The new rule follows the established rule-file
  shape: frontmatter-free markdown with a title, short normative sections,
  MUST/MAY vocabulary, and cross-references to the operation rules rather than
  copied mechanics. Routing edits are one-line additions in the existing style.
- No hard violations in tooling-enforced scope: `npm run typecheck`,
  `npm test` (92 files / 1019 tests), the ariadne and ariadne-prime
  `example/check.mjs` checks, `tests/skills`, and `npm run pack:smoke` all pass
  with the new rule included.
- Judgement call — Duplicated Code: `run.sh` repeats the helper functions
  (`record`, `snapshot`, `check_*`) from ticket 01's runner. Deliberate: each
  evaluation runner is standalone and replayable from its own directory; the
  README documents the copy.
- Judgement call — Duplicated Code: the grilling rule restates short versions
  of the non-compensatory filter (`80-value.md`), grounds-before-action
  (`composition.md`), evidence scoping (`evidence.md`), and invalidation
  (`invalidation.md`). Deliberate: progressive disclosure requires the rule to
  be loadable alone; each restatement points at the normative rule and does
  not copy its procedure.
- Judgement call — the `capture` helper omits `[exit N]` for expected-failing
  gate reads, unlike `record`. The gate payload itself carries
  `"passed": false` and the diagnostic, and the README maps the outcome, so
  the trace is still auditable; a stricter runner would record the exit code.
- Judgement call — `run.sh` omits `set -e` while most repo scripts use
  `-euo pipefail`. Deliberate: expected-failure scenarios must continue and be
  recorded; the header states the runner records rather than enforces.
- Tooling already enforces formatting and types at its own scope; skipped per
  the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/02-ground-grilling-recommendations.md`
and `.scratch/ariadne-skill-overlay/spec.md` (Implementation Decisions,
Scenario table, and the resolved evidence and interruption contracts).

- All eleven ticket acceptance criteria are addressed; the per-criterion
  mapping and evidence pointers are in the ticket's Comments entry.
- Requirements present but weaker than they appear: the round artifacts are
  the recorded session of the evaluation agent, not programmatic enforcement;
  the README and ticket disclose this and claim no universal reliability. The
  gate outcomes in E4/E5 are real CLI behavior; the deferral/rejection choices
  around them are model-followed.
- Requirements deliberately deferred to sibling tickets: user-answer
  evaluation and clarification branches (03), implementation composition (04),
  restoration and delegation (05), and the full compatibility evaluation (06).
  The new rule's Trigger names only the grilling path so those tickets extend
  rather than contradict it.
- Requirement implemented only by inspection: `to-spec` and `grill-with-docs`
  confirmation handoffs are preserved by not editing those skills and by the
  workflow section of the new rule; no end-to-end confirmation handoff was
  exercised in this ticket.
- Behaviour in the diff not asked for: none beyond routing, the packaging
  check entry, and the evaluation runner, all required by the ticket's
  evaluation clause.
- Test-expectation independence: the runner checks graph states produced by
  the real CLI (edge types, statuses, gate diagnostics); the round content
  checks are structural and are labeled as such, not as correctness evidence.

## Summary

Standards: 0 hard violations, 4 judgement calls (runner helper duplication,
deliberate rule restatement, `capture` exit codes, no `set -e`). Spec: 0
missing requirements within ticket scope, no scope creep, 3 disclosed limits
(sibling tickets, inspection-only handoff coverage, model-followed session).
