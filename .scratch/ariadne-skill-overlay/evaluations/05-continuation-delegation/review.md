# Code review: 05 — restore the task contract and carry it into delegated work

Fixed point: `3b70b077bdf56defdfea67d88d478dae0c931561` (HEAD). Reviewed set:
the staged ticket changes (`git diff --cached`, 76 files, +4433/−2) because the
work is uncommitted and the accepted interruption contract requires reviewing
the actual changes before commit. Foreign unstaged changes are excluded
(`CONTEXT.md`, `README.md`, `package.json`, `docs/*`, `src/cli/*`,
`tests/cli/*`, `.agents/skills/ariadne/rules/00-core.md`,
`.agents/skills/ariadne/rules/agent-rules.md`, and the unstaged `## Boundary`
hunk in `.agents/skills/ariadne/SKILL.md`). The `code-review` skill's parallel
sub-agent form is unavailable in this session; the limitation is disclosed and
both axes were run by the same reviewer with separate scopes, matching the
precedent recorded for ticket 04.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md` and `docs/agents/*.md` (issue-tracker, triage, domain),
the existing Ariadne rule and canonical-skill conventions, the canonical-skill
packaging checks, the ticket 01–04 evaluation-runner convention, and the Fowler
smell baseline from the skill.

- No hard violations found. The new rule follows the established rule-file
  shape: markdown with a title and short normative sections, cross-references
  to the operation rules (`composition.md`, `evidence.md`, `90-validate.md`)
  and to the installed skills (`handoff`, `claude-handoff`) rather than copied
  mechanics.
- Routing edits match the existing style: one compact clause in
  `.agents/skills/ariadne/SKILL.md`, two lines in the primer (Route plus the
  Continue delegation sentence), and one entry in `example/check.mjs`'s
  expected rule set. The root router word-count test passes.
- The installed `handoff`, `claude-handoff`, `implement`, `tdd`, `code-review`,
  `diagnosing-bugs`, `resolving-merge-conflicts`, and `grill-with-docs` files
  are not edited; the evaluation records their digests and asserts no worktree
  diff.
- Tooling-enforced scope passes: `npm run typecheck`; `tests/skills` (6 files /
  32 tests); both `example/check.mjs` checks; `npm run pack:smoke`. The full
  suite is environment-flaky (see Spec limits); every failing file passes in
  isolation.
- Judgement call — Duplicated Code: `run.sh` repeats the helper functions
  (`record`, `capture`, `snapshot`, `check_*`) from the ticket 01–04 runners.
  Deliberate: each evaluation runner is standalone and replayable from its own
  directory; the README states the replay contract.
- Judgement call — Duplicated Code: the rule restates short forms of
  grounds-before-action, freshness, and failure reporting. Deliberate:
  progressive disclosure requires the rule to be loadable alone, and each
  restatement names the normative rule.
- Judgement call — `run.sh` uses `set -uo pipefail` without `set -e`.
  Deliberate and necessary: expected-failure commands (gate failures) must
  continue and be recorded; the header states the runner records rather than
  enforces.
- Judgement call — `capture`/`capture_raw` merge stderr into captured files,
  so gate captures contain JSON followed by a human diagnostic line. The checks
  only grep; acceptable for an action trace, consistent with ticket 04.
- Judgement call — the evaluation keeps extra captures at evidence root
  (`e*-gate-*.json`, `e*-report.*`, `probe-*.txt`, transports, delegation)
  beyond the 01/02 convention of `commands.log` + `artifacts` + `rounds`. A
  superset consistent with the ticket 03/04 precedent; each check is auditable
  without reconstructing log line numbers.
- Judgement call — large evidence: three full-suite logs plus an
  isolated-default-timeout log are committed. The README and
  `test-suite-summary.log` explain them; the failing-isolated log records a
  real observation (default 5s test timeout) rather than hiding it, and the
  suite's own 15s timeout run passes.
- Judgement call — `evidence/delegation/live-subagent-output.raw.txt` keeps
  ANSI escapes; the cleaned copy sits beside it. Raw is preserved on purpose
  so the cleaned file is a visible transformation.
- Judgement call — the E4 returned claim is a labelled simulation. The live
  run that would have produced a real return timed out; the limitation is
  recorded in `live-subagent.md` and the README instead of being papered over.
- Judgement call — `run.sh` ends with `digest … >/dev/null`, a no-op leftover
  from the E7 digest recording. Harmless and kept so the committed runner is
  byte-identical to the one that produced the evidence.
- Tooling already enforces formatting and types at its own scope; skipped per
  the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/05-restore-and-delegate-contract.md`,
`.scratch/ariadne-skill-overlay/spec.md` (Implementation Decisions, Testing
Decisions, the Scenario table), and the resolved
`.scratch/ariadne-matt-skill-composition/issues/05-continuations.md` and
`07-continuation-transport.md`.

- All eleven ticket acceptance criteria are addressed; the per-criterion
  mapping and evidence pointers are in the ticket's Comments entry, and the
  README maps every scenario E1–E7.
- Transport neutrality implemented: the rule governs the payload, not the
  transport; E3 validates document, startup-prompt, and representative
  compaction-summary payloads, rule reloading, current grounds, and unchanged
  authority, and never requires a fresh-session file (E1).
- Continuation contract implemented: proportionate same-session transfer (E1),
  fresh-context reloading and fragment/version freshness (E2), parent
  reconciliation and explicit write scope (E4), reviewer independence (E4),
  missing-reference recovery without invented authority (E2).
- Task scope and delegation obligations implemented and observed: E5 isolates a
  new task; the E4 brief supplies obligations, scope, graph references,
  unresolved dependencies, and expected evidence, and the parent refuses the
  unsupported returned claim.
- Requirements present but weaker than they appear: rounds, payloads, and
  reconciliation narration are the recorded session of the evaluation agent,
  not programmatic enforcement. The README and ticket disclose this and claim
  no universal reliability. Graph states, gate diagnostics, digest
  comparisons, and probe results are real tool behavior; the classification
  and sequencing around them are model-followed.
- Requirement implemented only by observation: **host compaction** was not
  invoked. E3 validates the payload and the recipient's checks on a
  representative summary and marks actual host compaction unverified.
- Requirement implemented only by definition: **delegated direct writes**.
  The default return-and-reconcile path is exercised with `Write scope: none`;
  no subagent runtime was available to exercise an explicitly scoped direct
  write, so that remains unverified and is stated in the README.
- Delegation evidence limitation disclosed: the deterministic reconciliation
  uses a labelled simulated return; one genuine fresh-agent run
  (`opencode run`, under-specified prompt) is reported as a timed-out partial
  observation, including its placeholder receipt and missing invalidation. No
  fabricated subagent output is presented as live.
- Behaviour in the diff not asked for: none beyond routing, the packaging
  check entry, and the evaluation runner/evidence required by the ticket's
  evaluation clause. The foreign `## Boundary` hunk is not part of the staged
  diff.
- Test-expectation independence: the runner checks graph states produced by the
  real CLI, digest comparisons, gate diagnostics, and a raw probe output; the
  payload, round, and wording checks are structural and are labelled as such
  in the README, not as correctness evidence.
- Observations recorded rather than hidden: the full-suite flakes (3 runs: 2,
  4, 3 failures, all spawn/timeout signatures, isolated passes); the live
  subagent timeout; the foreign worktree hunk.
- Validation contract honoured: observable behaviour through supported graph
  interfaces; configuration/versions/initial graphs/traces/final changes and
  pass-fail rationale preserved; critical scenario rerun from a fresh directory
  (110 PASS / 0 FAIL); no fabricated evidence, hard-constraint bypass,
  dependent execution after invalidation, or expanded authority; untested
  configurations marked unverified.

## Summary

Standards: 0 hard violations, 10 judgement calls (runner helper duplication,
deliberate rule restatement, no `set -e`, stderr-merged captures, extra
evidence captures, large diagnostic logs, raw ANSI transcript, simulated
return, no-op digest line). Spec: 0 missing requirements within ticket scope,
no scope creep, 4 disclosed limits (host compaction not invoked, delegated
direct write not exercised, simulated return with a timed-out live observation,
environment-flaky full suite).
