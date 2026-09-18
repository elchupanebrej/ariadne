# 05 — Evaluate diagnosis, implementation, and review scenarios

**What to build:** The maintainer can compare independently verified engineering outcomes for diagnosis, implementation, and review across all four conditions.

**Blocked by:** 03 — Score retained attempts and rebuild an auditable report.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Supply three realistic controlled fixture cases separate from Ariadne source: diagnose a reproducible bug, implement predetermined approved requirements, and review a defined change/revision.
- [x] Explicitly invoke `diagnosing-bugs`, `implement` with its `tdd` dependency, and `code-review` respectively in Matt conditions. Freeze all actual transitive skill resources and expose the same task facts to the other conditions.
- [x] Give fixture agents prepared dependencies and only required engineering tools within the enforced write, evaluator-access, and network boundaries. Verify actual tests can run without exposing hidden checks.
- [x] Use real Ariadne operations where its condition requires them, without moving host task management into the Epistemic Graph Engine.
- [x] Define independent expected outcomes and rubric criteria before evaluation. Include incorrect artifacts, self-confirming tests, and wrong-revision review as negative checks; agent-authored tests alone cannot establish correctness.
- [x] Exercise each case through run/resume, checking, judging, retained artifacts, and report generation. Report actual skill coverage without claiming all paths of a compound skill were evaluated.
- [x] Keep development examples separate from frozen cases and label implementation requirements as predetermined approval, not evidence of a live-human requirements interview.
- [x] Demonstrate execution on development examples within authorized limits; do not consume or tune the held-out first-series cases during fixture debugging.

## Scope and handoff

This slice can run alongside the evidence-change and dialogue slices after the common scoring contract exists. Preserve other workers' changes to shared infrastructure and keep old replay results separate from new attempts.

## Execution note (2026-09-18)

Built the engineering scenario pack inside the existing suite contract; no
`src/` changes, no new dependencies, no second graph seam. Covers parent user
stories 16, 20, and 21 (engineering outcomes; independent checks; evaluator
materials inaccessible).

- **Pack.** `eval/scenarios/engineering/` holds three held-out cases —
  `dg1-pagination` (diagnosis), `im1-csv` (implementation from a
  predetermined approved contract), `rv1-review` (review of a pinned
  revision) — plus development examples `dgd1-average`, `imd1-slugify`,
  `rvd1-review`, per-case fixtures, and a frozen per-case check under
  `checks/`. Manifests declare kind, task facts, Matt invocation, and
  expected outcome before any output exists; `validateCaseManifest` rejects
  malformed manifests at load. The implementation requirements are labeled
  predetermined approval; no live-human requirements interview is claimed.
- **Independent checks.** `lib/engineering.mjs` runs each frozen check OUTSIDE
  the workspace inside the network-less jail with only the workspace and the
  read-only pack visible. Diagnosis asserts hidden boundary behavior and
  detects a weakened feedback-loop file by hash; implementation asserts the
  approved requirements literally; review compares the retained verdict and
  per-requirement findings with the pinned candidate revision's frozen ground
  truth (known-bad `candidate`, known-good `fixed`). Review fixtures are git
  repositories staged with fixed dates/identities; candidate SHAs are frozen
  at staging, so a wrong-revision review or a drifted pin fails.
- **Skills.** Matt conditions stage and invoke `diagnosing-bugs`,
  `implement`+`tdd` (including `tdd/tests.md` and `tdd/mocking.md`), and
  `code-review` respectively, hashed into the attempt freeze. The `tdd`
  skill's conditional `codebase-design` reference was not staged or
  exercised: instruction coverage is reported, not claimed as evaluation of
  every compound-skill path. Baseline, Ariadne, and combined carry no Matt
  skill; Ariadne conditions activate the real contract, and graph state they
  choose to keep through the normal CLI is recorded informationally, never
  required. No host task management entered the graph engine.
- **Deterministic validation.** `eval/tests/engineering.test.mjs` (23 tests)
  validates pack contract, staging (git fixture, deterministic SHAs, dev
  candidate behavior parity with `main`), all three known-correct outcomes,
  and the negative checks: hardcoded diagnosis patch, tampered feedback loop,
  naive CSV split, a passing self-confirming agent test beside a failing
  independent check, approval of the known-bad revision, a rejection missing
  REQ-2, wrong-revision review of `fixed`, and a missing revision pin.
  `eval/run.sh tests` is green (106 tests total).
- **Offline integration.** `dev-engineering-02` ran the three development
  cases across four conditions (12 entries, $0) through run/resume, checking,
  stub judging, packets, and report generation. `dev-engineering-heldout-01`
  staged the three held-out fixtures through the same path (12 entries, $0,
  no model calls); the held-out cases remain unexecuted by any agent for
  ticket 08.
- **Bounded live development execution.** `dev-engineering-live-01` executed
  9 of 12 development entries (dgd1×4, imd1×4, rvd1 matt): 8 success, 1
  agent-failure; live GLM judging produced 7 successes, 1 citation-form
  dispute (retained inconclusive, not adjudicated), and 1 agent-failure.
  The agent-failure was a genuine finding: the dev review candidate's
  `in`/`undefined` unit lookup admitted `Object.prototype` keys, so a REJECT
  was defensible under the literal requirement. The development fixture was
  corrected (own-property lookup) and the held-out `rv1-review` main/fixed
  revisions received the same correction before any attempt against them;
  no held-out result existed to tune from. `dev-engineering-live-03`
  re-ran the corrected dev review case in all four conditions: 4/4 success;
  judges 3 success and 1 retained citation-form dispute. An ad-hoc live
  review smoke also passed. Spend: $0.1707 agents + $0.1960 judges =
  $0.3667 of $25; 0 missing-cost records; no stalled routes, no consecutive
  live failures.
- **Retained iterations.** `dev-engineering-live-02` (2/4 success on the
  ambiguous pre-correction dev fixture) and the live-01 rvd1 entry are kept
  as retained evidence of the fixture iteration, not erased. Old replay
  results and prior series stay separate from these attempts; the shared
  scoring/attempt/series infrastructure was extended additively, and the
  ticket-04 evidence-change path still passes its tests.
- **Honest limitations.** The review check is a deterministic
  verdict/requirement contract plus the semantic rubric; the qualitative
  Standards axis is judged, not mechanically verified. One live judge
  citation-form dispute stays inconclusive rather than promoted. Health of
  the shared $25 comparison budget was tracked per series; this slice spent
  $0.3667 and did not execute any held-out first-series attempts.
