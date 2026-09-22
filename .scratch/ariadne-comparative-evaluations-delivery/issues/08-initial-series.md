# 08 — Execute the initial comparison and publish first-delivery evidence

**What to build:** The maintainer receives the working suite and an auditable first-series report showing actual four-condition results, completeness, and any remaining schedule under the approved budget.

**Blocked by:** 07 — Support routine reruns and versioned corpus use.

**Status:** ready-for-agent

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [ ] Verify required deterministic suite checks and development preflight pass, including real engineering-tool permissions, model-only network access, evaluator isolation, both model routes, high settings, and trace/accounting capture.
- [ ] Freeze twelve held-out cases, their independent checks and rubrics, skill/runtime snapshots, configuration, and the balanced schedule before the initial comparison. Exclude cases already used for tuning from independent held-out claims.
- [ ] Execute the planned 96 agent attempts: twelve cases, four conditions, two independent repetitions. Use the selected DeepSeek route and GLM judge, both high, with the approved per-attempt and shared USD 25 limits.
- [ ] Account for judge calls and permitted technical retries within the same series budget. Do not restart with a fresh allowance to bypass an earlier stop; preserve technical failures and task errors.
- [ ] Stop new requests at the approved threshold, record any in-flight overshoot, and pause after three consecutive technical failures. Preserve remaining schedule and resumable state if the series stops early.
- [ ] Score usable traces with independent checks and versioned GLM judgments; retain missing judgments and human disputes honestly. Never invent a human adjudication to complete delivery.
- [ ] Publish English Markdown and machine-readable results with trace links, actual denominators, pairwise/group outcomes, missed/false reconsideration, costs, limitations, and unexecuted attempts. Retain null, negative, and inconclusive findings.
- [ ] Demonstrate offline rebuilding of the delivered report and inspectable resume state. Record whether all 96 attempts completed or first delivery is a budget-stopped partial series; do not imply unobserved condition coverage.
- [ ] Link operator documentation and verification evidence to the delivery result. Record later experiments as separate tasks without executing them under the initial allowance or closing the separate Codex pilot.

## Completion rule

The working suite plus an honest budget-stopped partial-series report can satisfy first delivery. A preflight-only result, fabricated scores, or an unreported technical blockage cannot. Full-series completion and first-delivery completion must be reported separately. Do not close or modify the source specification or resolved wayfinding tickets as part of publishing these implementation results.
