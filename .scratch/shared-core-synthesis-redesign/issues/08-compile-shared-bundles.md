# 08: Compile reproducible shared bundles

Status: ready-for-agent
Blocked by: 07-accept-modal-realization-plans
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D02, D08, D10, D11, D15; AC02, AC08, AC10, AC11, AC15 ([acceptance oracles](../defect-coverage.md))

## What to build

Compile accepted definitions once with full mode bodies, explicit dependency DAG and localized assets; keep byte hashes, modes and structural evidence distinct from behavior.

## Acceptance criteria

- [ ] Compile physical bundles deterministically only from accepted plans and immutable definitions, storing common operational bodies once per bundle closure rather than copying them into consumers.
- [ ] Generate a complete runnable entry responsibility with typed inputs/outputs and the declared setup/policy/subskill/verification dependency closure; missing or cyclic required dependencies fail.
- [ ] Render every accepted mode body and binding without editing an old markdown section in place; adding a third mode preserves the first two behaviors and sentinels.
- [ ] Localize scripts, templates, references and binary assets by exact digests/modes, resolve package dependencies symbolically and reject parent traversal or link escapes.
- [ ] Emit an ArtifactSet with complete output membership, dependency/load identities and per-stage input root; identical accepted inputs yield identical bytes and hashes without final-generation hash cycles.
- [ ] Apply one versioned usability policy without truncating instructions or claiming size/category proves atomicity.
- [ ] Generated frontmatter/link/schema checks are labeled structural; no placeholder suite or test-file presence is emitted as behavioral evidence.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

