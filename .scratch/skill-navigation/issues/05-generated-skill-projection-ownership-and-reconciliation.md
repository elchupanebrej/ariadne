# Generated Skill Projection Ownership and Reconciliation

Type: grilling
Status: resolved

## Question

What is the ownership and reconciliation contract between the canonical substrate and generated navigation artifacts? Decide how repeated rebuilds, local edits to generated files, skill demotion, and rollback affect the Master Path, universal navigator, and `.agents/skills` projections. Preserve the confirmed rule that a slug conflict with an existing skill stops and reports the conflict instead of overwriting it.

## Notes

- Consult [Confirmed Navigator and Master Path Contract](01-confirmed-navigator-contract.md) and [Recommendation and Route Evaluation Contract](04-recommendation-and-route-evaluation.md).
- The accepted contract makes `.harness-lab/substrate/skills` canonical, projects accepted skills to `.agents/skills`, and recompiles the Master Path and universal navigator after a skill passes its gates. Do not reopen those decisions.
- Consult the upstream [Continuous Assimilation Lifecycle and Talos Barrier](../../epistemic-skill-assimilation/issues/12-continuous-assimilation-staging-and-talos-barrier.md) for the existing staging, promotion, and rollback boundary.
- Use the grilling and domain-modeling skills for the live decision. Keep this map planning-only.

## Answer

- Treat the Master Path, universal navigator, and `.agents/skills` outputs as managed projections of the canonical substrate. Rebuilding without source changes is idempotent.
- Detect local edits to generated outputs and report them; do not silently overwrite them. Intentional changes belong in the canonical substrate or an explicit overlay.
- On demotion, remove only outputs verified as managed and unchanged. Preserve other files and surface the conflict for resolution.
- A failed promotion or rollback preserves the last committed generated set.
- Preserve the confirmed slug-conflict rule: stop and report instead of overwriting an existing skill.
