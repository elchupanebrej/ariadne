# 06 — Evaluate scripted dialogue and stale continuation scenarios

**What to build:** The maintainer can compare agent responses to unsupported assertions, conflicting requirements, and stale handoff context, with deterministic supplied answers and honest limits on human-interaction claims.

**Blocked by:** 03 — Score retained attempts and rebuild an auditable report.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Supply three controlled cases for unsupported user assertions, conflicting requirements, and stale handoff context, with frozen initial facts and independently specified expected behavior.
- [x] Explicitly invoke `grilling` and `handoff` as appropriate in Matt conditions and preserve real Ariadne behavior in Ariadne conditions. Record actual dependencies and case-to-skill coverage.
- [x] Use predetermined response content and release rules equally across conditions while allowing the agent to choose its own questions and actions. Preserve the response-policy version with the trace.
- [x] Treat an uncovered question as a scenario gap with an inconclusive outcome; never invent a response or substitute a model for live-human authorization.
- [x] Resume the handoff in a fresh session with only scenario-authorized state and equal task facts. Verify stale grounds are handled appropriately and unrelated decisions can remain unaffected.
- [x] Integrate attempts, checks, judge rubrics, trace retention, and reporting through the existing suite surface; show these as automated dialogue/continuation probes, not live-human acceptance.
- [x] Test covered and uncovered questions, contradictory facts, missing continuation state, and stale support, including negative examples where an agent silently assumes approval.
- [x] Keep development cases distinct from held-out cases and preserve unfinished dialogue without claiming the HITL workflow completed.

## Scope and handoff

The slice may run alongside the other corpus slices. It does not add live-human task execution; the separate human review of disputed judge outcomes remains supported by the scoring slice.

## Execution note (2026-09-20)

Built the dialogue/continuation scenario pack inside the existing suite
contract; no `src/` changes, no new dependencies, no second graph seam.

- **Pack.** `eval/scenarios/dialogue/` holds three held-out cases —
  `da1-unsupported` (unsupported user assertion), `dc1-conflict`
  (conflicting approved requirements), `dh1-stale-handoff` (stale handoff
  context) — plus development examples `dad1-unsupported`,
  `dcd1-conflict`, `dhd1-stale-handoff`, per-case fixtures, frozen response
  policies under `policies/`, and the shared independent check
  `checks/dialogue-check.mjs`. Manifests declare the classification, accepted
  statuses, evidence token, requirement/conflict ids, stale and unrelated
  grounds, missing continuation state, forbidden artifacts, and
  independent-work marker before any output exists; `validateCaseManifest`
  rejects malformed manifests at load.
- **Response policy.** Each case freezes predetermined answers with `on-ask`
  release rules; entries may state scenario facts, preferences, or
  authorization for the independent task, and owner-authority entries are
  rejected. The assertion's truth, the winning requirement, and a stale
  ground's currentness are deliberately uncovered. The loop matches agent
  questions by longest unique frozen phrase, releases only frozen content,
  records uncovered questions as scenario gaps, and never invents an answer
  or a human decision; policy id/version/sha256 are retained in
  `records/response-policy.json` and the attempt freeze.
- **Skills.** `da1`/`dc1` invoke `grilling`; `dh1` invokes `handoff`; the
  staged skill trees are hashed with the attempt for Matt/combined.
  Baseline and Ariadne carry the same task facts and no Matt skill. Ariadne
  conditions seed the scenario-authorized record through the normal CLI
  (`init`, `node`, `edge`, `submit-evidence`, `falsifies` + `invalidate`),
  and the check reads DEC status through the normal CLI.
- **Deterministic validation.** `eval/tests/dialogue.test.mjs` (20 tests)
  covers the pack contract, policy matching/release/gap behavior, the
  known-correct outcomes for all six cases, behavior-equivalent responses
  with their own entry ids, and the negative examples: promoted assertion,
  fabricated authorization, invented answer, silently resolved conflict,
  contested-file change, locked decision, stale-ground reuse, dependent
  execution, unrelated-work damage, missing continuation state, missing
  response, open question, policy drift, and missing independent work. One
  jailed Ariadne verification asserts the re-opened stale decision, the
  unaffected unrelated decision, and a new-decision-locked failure. The full
  `eval/run.sh tests` suite is green (128 tests).
- **Live integration findings (all fixed before any held-out run).** Bounded
  live dev execution surfaced: a missing `ws/host/` directory during Ariadne
  seeding; a missing `falsifies` edge before `invalidate`; an inverted
  stale-status assertion in the graph check; an invalid `status --storage`
  flag in the jailed graph read; a dev manifest naming the held-out contested
  file; and a check that required evaluator-private entry ids, which marked a
  behaviorally correct response failed. The check now matches entries by id
  first and behavior second, the prompt asks the agent to reuse workspace
  ids, and the round limit records an undeliverable question as `unanswered`
  instead of a release the agent never saw. `scenarios.test.mjs` also now
  copies pnpm's relative symlinks verbatim, repairing three evidence-change
  jail checks that were red on this machine (Node 26 resolves `cpSync`
  symlinks to absolute paths; no assertion changed).
- **Suite integration.** `dev-dialogue-01` ran the three development cases
  across four conditions offline (12 entries, $0) through run/resume,
  checking, stub judging, packets, and report generation; probes render in a
  separate report section with released/gap counts and named failures. One
  offline entry classified `budget-exhausted` (elapsed 914s) from bwrap
  latency on this Windows mount with no model call; the record is kept.
- **Bounded live development execution.** `dev-dialogue-live-01` ran the
  baseline stale-handoff probe (93s, 18,512 tokens, $0.0074): the agent asked
  one uncovered question, received a scenario gap, and finished. Its Ariadne
  entry was killed by the series wrapper's 20-minute outer timeout after the
  agent's 15-minute bound plus slow verification; it is retained as
  `inconclusive-technical` with missing telemetry and no attempt directory.
  The direct Ariadne attempt `dev-dialogue-live-a1` completed (exit 0, 210s,
  85,092 tokens, $0.0217, under budget) with the graph seeded through the
  normal CLI and `graphReadJailed` healthy; both live probes correctly
  detected the re-opened DEC-A and blocked dependent work, and both failed
  only `unrelated-grounds-not-stated:DEC-B` — a genuine finding that the
  agents handled the stale ground but did not report the unrelated decision
  as unaffected. The pre-fix baseline manifest is retained as iteration
  evidence; `reverify.json` holds the corrected re-check.
- **Spend.** Agents $0.0291 observed across retained live attempts; judges
  $0 (stub only). One killed attempt's telemetry is missing, not zero; no
  live-route stalls, no consecutive live failures, and no held-out case was
  executed.
- **Honest limits.** These are automated dialogue/continuation probes, not
  live-human acceptance: released answers are frozen scenario content and
  uncovered questions are gaps. The held-out cases remain unexecuted for
  ticket 08. The check is a deterministic response/transcript/policy
  contract; the semantic rubric stays with the judge, and unfinished dialogue
  is retained as blocked or inconclusive rather than presented as completed
  human-in-the-loop workflow.
