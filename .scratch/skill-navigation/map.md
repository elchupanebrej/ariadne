# Universal Skill Navigation and Master Path: Wayfinding Map

Labels: wayfinder:map

## Destination

Produce an implementation-ready specification for an assimilation-generated, framework-neutral Master Path and a recompilable universal navigation meta-skill. The map is complete when the remaining recommendation and route-composition decisions are clear; implementation follows outside this map.

## Notes

- Domain: user-facing navigation over the promoted skill substrate, including individual micro-skill use and task-specific routes.
- The confirmed product contract is recorded in [Confirmed Navigator and Master Path Contract](issues/01-confirmed-navigator-contract.md). Do not restate it in this index.
- Treat [Epistemic Skill Assimilation & Emulation Engine](../epistemic-skill-assimilation/spec.md) as the upstream design. Its resolved [Moirai Dynamic Golden Path Re-weaving and Hysteresis Engine](../epistemic-skill-assimilation/issues/11-moirai-golden-path-reweaving.md), [Micro-Skill Manifest and Hermetic Isolation](../epistemic-skill-assimilation/issues/07-micro-skill-manifest-and-hermetic-isolation.md), and [Continuous Assimilation Lifecycle and Talos Barrier](../epistemic-skill-assimilation/issues/12-continuous-assimilation-staging-and-talos-barrier.md) already own their respective decisions. Reopen them only if a specific incompatibility with this map is found.
- Preserve imported ask-matt and wayfinder sources. The new navigator may reuse shared micro-skills.
- Keep documents in English. Follow the local tracker conventions in docs/agents/issue-tracker.md.
- The implementation-ready output is [Universal Skill Navigation and Master Path](spec.md).
- Planning only: do not implement the navigator or change runtime behavior while this map has open decisions.

## Decisions so far

- [Confirmed Navigator and Master Path Contract](issues/01-confirmed-navigator-contract.md): The user confirmed the product boundary and operating modes.
- [Recommendation Ranking and Tie-Breaking Contract](issues/02-recommendation-ranking-and-ties.md): Hard incompatibilities exclude candidates; eligible skills are compared across independent criteria, with evidence kept on the existing ladder and trade-offs surfaced as a shortlist.
- [Task-Specific Route Composition and Validity](issues/03-task-route-composition.md): Routes follow declared entry points and transitions, preserve applicable gates and required dependencies/context contracts, and omit only unnecessary steps; invalid routes fail closed with a concrete gap.
- [Recommendation and Route Evaluation Contract](issues/04-recommendation-and-route-evaluation.md): A versioned conformance set must pass every contract assertion; hard eligibility or route violations block acceptance, while correctly surfaced uncertainty and trade-offs are expected outcomes.
- [Generated Skill Projection Ownership and Reconciliation](issues/05-generated-skill-projection-ownership-and-reconciliation.md): Generated outputs are idempotent, drift-protected projections; demotion removes only verified unchanged outputs, and failed promotion or rollback preserves the last committed set.
- [Generated Artifact Freshness Acceptance Criteria](issues/06-generated-artifact-freshness-acceptance.md): Freshness requires every generated output to match its approved snapshot and declared overlays, with all fixed conformance assertions passing.
- [Host Adapter Discovery Outputs](issues/07-host-adapter-discovery-outputs.md): `.agents/skills` is the only discovery projection in scope; native host manifests remain separate overlays for a future effort with a concrete host requirement.

## Not yet specified

None currently identified.

## Out of scope

- Editing or replacing imported ask-matt or wayfinder source skills.
- Implementing the navigator, Master Path compilation, or native projection. This map ends at an implementation-ready specification.
- Generating native host-specific discovery manifests beyond `.agents/skills`; those require a separate effort after a concrete host requirement and discovery contract are identified.
