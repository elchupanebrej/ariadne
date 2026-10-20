# Task-Specific Route Composition and Validity

Type: grilling
Status: resolved

## Question

Given the agreed choice of relevant Master Path phases plus applicable standalone micro-skills, how should the navigator select and order a shortened route while preserving phase transitions, required review or validation gates, micro-skill dependencies, and context input/output contracts? Define what to do when no valid route covers the task.

## Notes

- Consult the confirmed contract in [Confirmed Navigator and Master Path Contract](01-confirmed-navigator-contract.md), the upstream [Moirai Dynamic Golden Path Re-weaving and Hysteresis Engine](../../epistemic-skill-assimilation/issues/11-moirai-golden-path-reweaving.md), and [Micro-Skill Manifest and Hermetic Isolation](../../epistemic-skill-assimilation/issues/07-micro-skill-manifest-and-hermetic-isolation.md).
- Use the grilling and domain-modeling skills for the live decision.
- Treat user-decision checkpoints and stepwise automatic execution as settled; focus on route construction and validity.

## Answer

- A route is valid only if it fully covers the task and preserves the Master Path's state transitions, applicable gates, required micro-skill dependencies, and context contracts.
- The Master Path manifest must declare an entry phase. Array order alone does not define where a task route starts. Route phases must follow declared transitions, including applicable conditional recovery transitions. A phase may be omitted only when the manifest declares a valid transition that bypasses it; the navigator must not infer or synthesize shortcuts.
- Review and validation gates must have machine-readable applicability. Retain a gate unless the manifest explicitly says it does not apply. If applicability is unknown, keep the gate; if it cannot be included on a valid path, report that no valid route exists.
- Include the transitive closure of required micro-skill dependencies (`required` defaults to `true`). Include optional dependencies only when needed for task coverage or a required gate. Order or load dependencies according to their declared kind: `setup` before the consumer, `policy` before and throughout the consumer, `subskill` at its declared invocation point, and `verification` after the skill it validates. A missing required dependency, dependency cycle, or dependency that cannot be placed consistently with its kind and contracts makes the route invalid.
- On each execution branch, every required context input must come from the task context, an earlier phase or skill output, or a declared fallback. Do not treat outputs from unrelated branches as available. If required context remains unavailable after allowed inference or a user checkpoint, the route is invalid.
- Shorten by removing only phases or skills that are unnecessary for complete task coverage and route validity; do not optimize by raw step count. If multiple valid routes remain with trade-offs, explain them and show a shortlist. If no valid route covers the task, identify the uncovered requirement or unsatisfied constraint, offer the closest applicable skills if any, and stop; automatic mode must not execute a partial route.
- The user accepted these recommended rules after receiving concrete context for the route-composition decision.

## Comments

The user approved the recommended route-composition defaults and the rule to remove only unnecessary steps, not to minimize a raw step count.
