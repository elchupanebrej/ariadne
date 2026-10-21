# 11: Accept task-bound host execution and qualitative receipts

Status: ready-for-agent
Blocked by: 03-accept-source-atomization
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#6-trialevidenceapproval-contracts)
Traceability: D14, D15, D17; AC14, AC15, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose frozen trial plans and external execution/qualitative submission over immutable subjects; validate host trust, artifacts, task/rubric/configuration identity and trial coverage.

## Acceptance criteria

- [ ] Expose preregistered trial plans and external execution/qualitative submission through public deterministic commands; the host chooses provider/model and performs execution.
- [ ] Bind each trial to exact subject/baseline artifact closures, claim, task/fixture/checker/rubric digests, host/model configuration, applicability, seed/iteration and stopping rule.
- [ ] Require inspectable logs/traces, output artifact/checker digests, actual loaded definitions, failures and measured metrics with units; keep qualitative rubric judgments separate.
- [ ] Reject wrong subject/source/track, stale rubric/configuration, duplicate trial cells, impossible/non-finite measurements and unavailable logs/artifacts without fabricating replacement values.
- [ ] Record the host identity/trust boundary explicitly; a digest alone cannot establish that an execution occurred, and untrusted self-report remains unverified.
- [ ] Aggregate exactly the planned applicable cells, retaining failed/inconclusive results, per-task/skill strata and missing-work lists; insufficient precision remains inconclusive.
- [ ] Demonstrate a real host-executed fixture through this seam and separately label replay/surrogate evidence; source-fidelity and universal-quality tracks cannot be interchanged.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

