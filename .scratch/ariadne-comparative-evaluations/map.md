# Build and use comparative evaluations for Ariadne

Labels: wayfinder:map
Status: resolved

## Destination

A working, reproducible evaluation suite with initial live-agent comparative runs and an evidence-backed report covering baseline, Ariadne alone, Matt Pocock skills alone, and Ariadne with Matt Pocock skills.

## Notes

- The decisions have been synthesized into the [comparative evaluation specification](spec.md), marked ready-for-agent for delivery planning. Implementation and the comparative series remain pending.
- Decision map complete; delivery pending. All seven child questions/tasks are resolved. Next collapse the linked decisions into a specification and delivery tickets, then implement and run the bounded initial series. Map resolution means the route is settled, not that the destination has been delivered.
- The user explicitly selected a working suite rather than a specification. Execution is included in this effort: after resolving prerequisite decisions, implement and run the suite through linked delivery work. Charting itself does not claim delivery or resolve human decision tickets.
- User-approved comparison: all four conditions on the same tasks.
- User-approved primary outcomes: task-result correctness, handling of evidence, and reconsideration after falsification. Record elapsed time and tokens separately as costs.
- Consult grilling and domain-modeling for human decision tickets. Preserve the Epistemic Focus Boundary in [Epistemic focus and host-owned operations](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md): evaluation orchestration belongs to the host, not the Epistemic Graph Engine.
- Reuse [Agent Reopening Evaluation Protocol](../epistemic-focus-wayfinding/issues/05-agent-reopening-evaluation-protocol.md) and [Decide acceptance evidence for cross-skill composition](../ariadne-matt-skill-composition/issues/06-evaluation.md). Their accepted scope remains authoritative; a new four-condition experiment is not a silent rewrite of the earlier two-condition protocol.
- Preserve the existing composition constraint against modifying Matt Pocock skills. Pin the exact skills and revisions tested; installed availability does not establish behavioral coverage.
- Coordinate delivery with [Fresh-Session Codex Pilot](../source-bound-evidence-freshness/issues/05-fresh-session-codex-pilot.md) and [Controlled Agent Benefit Evaluation](../source-bound-evidence-freshness/issues/06-controlled-agent-benefit-evaluation.md). Do not duplicate their implementation obligations or mark them complete without evidence.
- Scripted action replays are regression fixtures, not live-agent comparative evidence. Keep development examples separate from frozen evaluation cases; retain negative, null, incomplete, and failed runs.
- Local tracker convention: open tickets start unclaimed; claim by setting Status to claimed before work; resolve with an Answer and a linked gist here. Documents are written in English.

## Decisions so far

- [Decide the host and isolation of the four evaluation conditions](issues/01-execution-conditions.md) — OpenCode with `opencode-go/deepseek-v4.1-flash`, explicit activation, isolated attempts, and frozen versions; operational verification remains a separate prerequisite.
- [Decide the first task corpus and Matt Pocock skill coverage](issues/02-corpus-and-skill-coverage.md) — Controlled fixtures cover evidence changes, engineering work, and separately reported automated dialogue/continuation probes; live-human scenarios are deferred.
- [Decide independent scoring and retained evidence](issues/03-scoring-and-evidence.md) — Independent checks plus GLM-5.3 semantic judging with human dispute review, partial blinding, and retained evidence distinguish failures from inconclusive attempts.
- [Verify the OpenCode execution conditions before comparative runs](issues/05-opencode-execution-preflight.md) — Both OpenCode Go routes work with high; development probes verified discovery, skill loading, evaluator-file exclusion, traces, and judging, with delivery limits recorded.
- [Decide the initial run budget and interpretation rules](issues/04-run-design-and-budget.md) — Plan 96 agent attempts with bounded judging/retries, per-attempt limits, and a shared USD 25 client-accounted stopping threshold; preserve incomplete and negative outcomes.
- [Decide the evaluation suite delivery boundary and completion evidence](issues/06-delivery-boundary.md) — Deliver a Linux/WSL host-side suite and auditable reports with real graph operations; a budget-stopped partial series can satisfy first delivery without completing the planned comparison.
- [Decide when to rerun evaluations and how results affect Ariadne changes](issues/07-routine-use.md) — Advisory use, scoped reruns, immutable result versions, and separation of regression/held-out cases; later experiments require separate tasks and budgets.

## Not yet specified

<!-- No remaining pre-delivery decisions are identified. Result-dependent follow-up execution is outside this first-delivery effort. -->

## Out of scope

- Modifying Matt Pocock skills to improve a condition's score.
- Moving agent execution, session management, or evaluation scheduling into Ariadne's graph engine.
- Claims of universal skill compatibility, model independence, or general superiority from an initial pilot.
- Live-human scenario execution in the initial automated comparison; the accepted corpus decision defers it and preserves the broader composition acceptance obligation.
- Executing additional experiments prompted by first-series findings; record them as separate tasks under the accepted routine-use policy, without extending first delivery or its budget.
