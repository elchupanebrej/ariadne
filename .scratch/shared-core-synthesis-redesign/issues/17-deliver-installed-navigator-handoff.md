# 17: Deliver the installed navigator and host result handoff

Status: ready-for-agent
Blocked by: 16-project-approved-navigation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#8-host-invocation-contract)
Traceability: D22; AC22 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose installed open/catalog/show/recommend/route/load/next commands, candidate-manifest pilot mode, valid generated examples, client-owned cursor and inspected step-result continuation; verify a clean host pilot.

## Acceptance criteria

- [ ] Publish nav open/catalog/show/recommend/route/load/next in the installed CLI and Ariadne bridge with help, version/feature detection and validated input/output schemas.
- [ ] Support approved-generation pinning and explicit isolated candidate-manifest mode across the same commands; candidate identities cannot be relabeled as approved or require a hidden runtime mapping.
- [ ] Generated instructions provide valid concrete task/request/result examples using available catalog IDs and paths, context binding, common-body loading and actionable errors without deep source imports.
- [ ] Use a host-owned cursor and occurrence-specific result history; validate task/route/generation/request identities, loaded definitions, output pointers and required gate evidence before returning the next step.
- [ ] Recommendation is default, automatic mode requires explicit host authorization, and next never executes or stores host delivery state; uncertainty or required user choices return checkpoints.
- [ ] A fresh host installs the package, discovers generated skills, loads and executes/inspects a real shared bundle, submits the result and receives valid continuation/recovery/terminal behavior without consulting repository source.
- [ ] Cover missing/old binary, invalid result occurrence, changed/missing asset/core, stale generation, unavailable context and required decision cases; these cannot yield a partial route or a scheduler-owned execution.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

