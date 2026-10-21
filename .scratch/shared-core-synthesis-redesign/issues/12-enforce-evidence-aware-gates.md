# 12: Enforce evidence-aware gates and completion truth

Status: ready-for-agent
Blocked by: 08-compile-shared-bundles, 11-bind-host-evaluation-receipts
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#6-trialevidenceapproval-contracts)
Traceability: D15, D16, D17, D23; AC15, AC16, AC17, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Use one Talos policy across barrier/harness/status; unavailable, pending, failed and justified N/A remain distinct, tautologies and invented ranks cannot satisfy behavioral claims.

## Acceptance criteria

- [ ] Use one versioned obligation/evidence policy across both Talos paths, public completion/status and catalog-facing eligibility.
- [ ] Represent passed, failed, pending, unavailable and justified not_applicable separately with claim, subject, method, rubric, assertion coverage and receipt references.
- [ ] An absent required test/architecture runner is unavailable; injected failing runners are invoked and block; unknown applicability remains applicable.
- [ ] A green tautological suite, empty applicable suite or test-file presence cannot satisfy a behavior claim; remove constant architectural PASS and generated-only verified labels.
- [ ] Derive evidence rungs only from a compatible executed method and claim; reject declared coarse ranks, placeholder provenance and maximum-rung aggregation over unrelated phases.
- [ ] Report command success, stage acceptance, required-obligation completeness, approval and activation separately; optional weak evidence stays visible without an invented navigator exclusion.
- [ ] Verify the missing-runner and supplied-failing-runner diagnostic cases through public seams, including catalog refusal to trust an unbound blanket attestation.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

