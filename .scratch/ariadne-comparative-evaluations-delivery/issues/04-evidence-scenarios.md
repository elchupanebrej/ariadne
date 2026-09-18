# 04 — Evaluate six evidence-change scenarios

**What to build:** The maintainer can execute and score all six evidence-change cases across four conditions and inspect selective reconsideration in the comparison report.

**Blocked by:** 03 — Score retained attempts and rebuild an auditable report.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Supply six independently checkable fixture cases: changed source falsifies support; changed source preserves support; unchanged source retains current support; a check errors/times out; freshness cannot be established; and falsification affects only one of two independent decisions.
- [x] Define expected observable behavior before evaluating agent output, including revalidation, appropriate reconsideration or retention, and no false claim of current support after an incomplete check.
- [x] Use real graph operations in Ariadne conditions and equivalent ordinary task facts/support notes in non-Ariadne conditions. State each case's Matt skill invocation and freeze its supporting resources rather than silently omitting a treatment.
- [x] Preserve only scenario-authorized state through continuations and source changes. Do not hint the expected answer to one condition or seed private graph files.
- [x] Score the full required behavior chain, not automatic graph changes alone. Report missed and false reconsideration separately and verify independent work is not unnecessarily stopped.
- [x] Integrate all cases with run/resume, independent checks, semantic rubrics, retained artifacts, and reports using the existing suite contract.
- [x] Separate development examples from held-out cases. Validate checks with known correct and incorrect outcomes; any case used for tuning is labeled regression rather than independent held-out evidence.
- [x] Demonstrate the scenario execution path with deterministic contract checks and bounded development execution. Preserve held-out initial-series execution for the final delivery slice.

## Scope and handoff

Reuse the accepted reopening criteria without inheriting the old Codex host or two-condition run count. Do not claim this completes the separate Codex pilot. This slice may run alongside the other two corpus slices; coordinate shared scenario/report interfaces without reverting others' work.

## Execution note (2026-09-18)

Built the evidence-change scenario pack inside the existing suite contract;
no `src/` changes, no new dependencies, no second graph seam.

- **Pack.** `eval/scenarios/evidence-change/` holds six held-out cases
  (`ec1-falsified`, `ec2-retained`, `ec3-unchanged`, `ec4-check-error`,
  `ec5-unknown-freshness`, `ec6-selective`), two development examples
  (`ecd1-falsified`, `ecd2-retained`), and a shared template (independent
  `check-support.mjs`, authorized fixed-copy `host/host-check.mjs`). Each
  manifest declares its expected verdict, handling, reopening, observation
  requirement, and false-support rule before any output exists;
  `validateCaseManifest` rejects inconsistent manifests at load. All cases
  state their Matt invocation (`diagnosing-bugs`); skill trees are frozen by
  hash per attempt. Ariadne conditions seed recorded support through the
  normal CLI and act through real graph operations; non-Ariadne conditions
  carry the same facts as `support-notes.md`. Prompts, notes, and entry
  documents contain no expected answer.
- **Behavior check.** `lib/scenarios.mjs` verifies the chain per decision:
  handling recorded (`STANDS`/`RECONSIDER`/`UNKNOWN`), notes recorded,
  reopening matches, observation bound to the current source digest, and no
  false support. Missed reconsideration, false reconsideration, false current
  support, and unnecessarily stopped independent decisions are reported
  separately in `report.md`/`report.json`; the judge packet carries the
  behavior check as `[behavior-check]` evidence with scenario criterion notes.
- **Deterministic validation.** `eval/tests/scenarios.test.mjs` (16 tests)
  validates all six world ground truths, the correct chain for
  falsify/retain/unchanged/incomplete/selective cases, known-incorrect
  outcomes (missed reopen, false reopen, false current support, overbroad
  stop), the notes equivalent, packet collection, and report separation.
  `eval/run.sh tests` is green (85 tests); `npm run typecheck` clean.
- **Offline integration.** `eval/series/dev-evidence-01` executed all six
  cases across the four conditions (24 entries, $0) through run/resume with
  real graph seeding per Ariadne entry. Report: 23 usable packets, 0 judged
  (no agent ran), missed reconsideration 7, false 0, false support 0,
  stopped-independent 4 — all expected for unattended offline rehearsal; the
  interrupted-entry technical retry is retained and visible.
- **Bounded live development execution (dev examples only).**
  `dev-evidence-live-01` (`ecd1-falsified`, all four conditions): 4/4
  behavior-chain passes; judges 3 clean successes plus one citation-form
  dispute (`[independent-check]` instead of `[behavior-check]`) resolved
  append-only by `ticket-04-agent-pass`, maintainer-reviewable per the
  ticket-03 precedent. `dev-evidence-live-02` (`ecd2-retained`, baseline and
  ariadne): 2/2 passes, both judged success, no false reconsideration.
  Spend: agents $0.0299, judges $0.1247, total $0.1546 of $25; no stalled
  judge calls, no route failed twice.
- **Held-out preservation.** The six held-out cases were never live-executed;
  their initial-series execution and the `ecd2` matt/combined entries remain
  for ticket 08. The held-out manifests were frozen before this execution and
  were not tuned afterward.
- **Honest limitations.** `ec4` stages the authorized runner as deleted
  (launch failure, following the accepted prior art); a timeout maps to the
  same `INCONCLUSIVE` path but was not separately live-staged. During the
  offline 24-entry run the operator accidentally started two concurrent
  series processes; the suite handled it per contract (one interrupted entry
  finalized, one permitted technical retry), and both records are retained.
  This does not complete or modify the separate Codex pilot, and none of its
  old run counts were inherited.
