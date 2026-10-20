# Recommendation and Route Evaluation Contract

Type: grilling
Status: resolved

## Question

Which observable scenarios, reference inputs, and acceptance thresholds should establish that the navigator's skill recommendations and task-specific routes meet their contracts? Define pass/fail criteria for eligibility and ranking, valid and invalid routes, transition and gate preservation, dependency closure, context chaining, and the no-valid-route response. Identify which outcomes must block acceptance and which should be reported as uncertainty or a shortlist, without reopening the already-settled behavior contracts.

## Notes

- Consult the [Confirmed Navigator and Master Path Contract](01-confirmed-navigator-contract.md), [Recommendation Ranking and Tie-Breaking Contract](02-recommendation-ranking-and-ties.md), and [Task-Specific Route Composition and Validity](03-task-route-composition.md).
- Evaluation coverage for generated artifact freshness remains dependent on the separate projection ownership and reconciliation decision.
- Use the grilling and domain-modeling skills for the live decision.

## Answer

### Reference inputs and acceptance threshold

- Maintain a versioned, fixed conformance set. Use structured candidate catalogs and task contexts for recommendation cases, plus Master Path manifests and task requirements for route cases. Fixtures record expected eligibility, exclusion reasons, dominance relations, route validity, and required uncertainty or shortlist behavior; they do not require exact prose matches.
- Include positive and negative cases for every contractual rule. Acceptance requires every required assertion in the fixed set to pass (100%); there is no aggregate score that can offset a contract violation and no general accuracy percentage for arbitrary free-form requests.

### Recommendation cases

- Verify that skills which failed their gates are excluded. Also exclude candidates with a hard task, skill-contract, or host-runtime incompatibility, including a missing required runtime capability.
- Verify that partial task fit, soft contract/runtime differences, and weak evidence do not independently disqualify a gate-approved candidate. Explanations must use task fit, contract compatibility, runtime compatibility, and verification evidence as separate criteria.
- Include a clear winner, a dominated candidate, and incomparable candidates whose criteria trade off. The expected ordering follows Pareto dominance only; do not impose a scalar score or lexicographic priority. For incomparable candidates, expect a trade-off explanation and shortlist. Ask a targeted question only when its answer could change the selection.
- Describe verification evidence on the existing 10-rung Evidentiary Ladder; do not add a recommendation-specific scale or mapping.

### Route cases

- Valid-route fixtures verify the declared entry phase and transitions, including declared bypasses and applicable conditional recovery transitions. They retain applicable gates; unknown gate applicability is treated as applicable.
- Verify the transitive closure of required dependencies (required by default), include optional dependencies only when needed for task coverage or a required gate, and enforce dependency-kind ordering: `setup` before its consumer, `policy` before and throughout it, `subskill` at its declared invocation point, and `verification` after the skill it validates.
- Context inputs must come from the task, an earlier step on the same execution branch, or a declared fallback. Context from another branch is unavailable. A route must cover the task and preserve all required transitions, gates, dependencies, and context contracts. When multiple valid routes have trade-offs, expect an explanation and shortlist; raw step count is not a selection criterion.
- Invalid-route fixtures cover undeclared transitions, omitted applicable or unknown gates, missing/cyclic/unplaceable dependencies, missing or cross-branch context, and incomplete task coverage. If context remains unavailable after allowed inference or a user checkpoint, expect no valid route.
- For no valid route, expect the uncovered requirement or unsatisfied constraint and the closest applicable skills, if any. Stop without proposing a partial route; automatic mode must not execute one.

### Blocking failures and uncertainty

Any failed required assertion blocks acceptance. This includes incorrect eligibility or exclusion, incorrect dominance/shortlist behavior, acceptance of an invalid route, loss of a required transition, gate, dependency, or context input, and a partial route or execution. Weak evidence, soft differences, and incomparable trade-offs are expected uncertainty cases when reported according to the settled contracts; their presence alone is not a failure. Evaluation of generated-artifact freshness remains dependent on the separate projection ownership and reconciliation decision.
