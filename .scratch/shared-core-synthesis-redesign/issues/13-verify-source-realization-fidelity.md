# 13: Verify each actual source realization against its original

Status: ready-for-agent
Blocked by: 10-preserve-source-command-closures, 12-enforce-evidence-aware-gates
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#6-trialevidenceapproval-contracts)
Traceability: D09, D14, D17; AC09, AC14, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Run separate per-skill semantic and differential A/reconstructed-A and B/reconstructed-B tracks against the compiled closures; unmet strata and unavailable execution block fidelity.

## Acceptance criteria

- [ ] Prepare semantic fidelity review for every source skill over the original evidence and actual compiled facade, expanded dependency closure, source deltas and selected modes.
- [ ] Run source A versus reconstructed A and source B versus reconstructed B as separate tracks with identical matched trial tasks/configuration and inspectable host receipts.
- [ ] Enforce zero fatal violations, pass-rate delta at least -0.05, trajectory similarity at least 0.85 and token ratio at most 1.15 in the applicable source-fidelity strata; handle a zero denominator through explicit justified applicability and absolute measurement.
- [ ] Keep per-skill/task/mode/conditional coverage so aggregate scores cannot hide a failing or missing source skill.
- [ ] Archive conservation, structural closure, semantic review and behavioral execution remain separate claims; reviewing archive copies against themselves cannot establish reconstruction fidelity.
- [ ] Removing/changing a common body invalidates both affected source fidelity subjects; missing, stale or unavailable execution/review prevents an accepted fidelity result.
- [ ] Use a meaningful forbidden-outcome case or instruction mutation to show the behavioral checker detects lost source constraints instead of checking only generated text.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

