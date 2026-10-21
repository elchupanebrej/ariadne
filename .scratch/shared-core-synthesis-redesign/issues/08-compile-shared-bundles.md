# 08: Compile reproducible shared bundles

Status: resolved
Blocked by: 07-accept-modal-realization-plans
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D02, D08, D10, D11, D15; AC02, AC08, AC10, AC11, AC15 ([acceptance oracles](../defect-coverage.md))

## What to build

Compile accepted definitions once with full mode bodies, explicit dependency DAG and localized assets; keep byte hashes, modes and structural evidence distinct from behavior.

## Acceptance criteria

- [x] Compile physical bundles deterministically only from accepted plans and immutable definitions, storing common operational bodies once per bundle closure rather than copying them into consumers.
- [x] Generate a complete runnable entry responsibility with typed inputs/outputs and the declared setup/policy/subskill/verification dependency closure; missing or cyclic required dependencies fail.
- [x] Render every accepted mode body and binding without editing an old markdown section in place; adding a third mode preserves the first two behaviors and sentinels.
- [x] Localize scripts, templates, references and binary assets by exact digests/modes, resolve package dependencies symbolically and reject parent traversal or link escapes.
- [x] Emit an ArtifactSet with complete output membership, dependency/load identities and per-stage input root; identical accepted inputs yield identical bytes and hashes without final-generation hash cycles.
- [x] Apply one versioned usability policy without truncating instructions or claiming size/category proves atomicity.
- [x] Generated frontmatter/link/schema checks are labeled structural; no placeholder suite or test-file presence is emitted as behavioral evidence.

## Verification

Verified via `tests/evolution-lab/composition-bundle-compilation.test.ts` (6/6 tests passing) and `npm run test:arch` (2/2 invariants passing):
1. Deterministic physical bundle compilation storing common operational bodies once per bundle closure in CAS without duplication into consumers.
2. Runnable entry responsibility with typed input/output contracts and strict dependency DAG verification, failing on missing dependencies and dependency cycles.
3. Rendering of modal clauses into independent rendered entries preserving sentinels across mode additions without in-place markdown mutation.
4. Asset localization with exact SHA-256 digests, git file modes (`100644`/`100755`), symbolic package resolution, and strict rejection of parent directory traversal (`..`) or link escapes.
5. Emitted `BundleArtifactSet` with complete sorted output memberships, transitive dependency identities, deterministic load identities, and stage input root referencing stage S04 without hash cycles.
6. Usability policy (`1.0.0`) applied without instruction truncation.
7. Validation receipts strictly labeled with `category: "structural"`, never emitted as behavioral evidence.
8. CLI commands `compose compile --run <id>` and `compose continue --run <id>` verified end-to-end.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

