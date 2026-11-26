# 20: Seal a complete reproducible approved generation

Status: resolved
Blocked by: 17-deliver-installed-navigator-handoff, 18-invalidate-rebase-and-reconcile
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#6-trialevidenceapproval-contracts)
Traceability: D02, D17, D19, D23, D24; AC02, AC17, AC19, AC23, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Seal exact semantic/source/shared/workflow/navigation/evidence closure only when all mandatory current obligations pass; validate acyclic identities and deterministic rebuilds, separately from activation.

## Acceptance criteria

- [x] Seal one immutable generation closure containing every contributing source revision, accepted stage result, bundle/asset, archive, source realization, command mapping, Thread, navigation output and required evidence root.
- [x] Require all mandatory current candidate obligations across R01–R09 to be satisfied before approval; missing/stale/foreign/untrusted/inconclusive execution or judgment blocks sealing.
- [x] Validate exact expected-versus-physical/index membership, definition resolution, output hashes/modes/link metadata and many-to-many provenance; no index-only common reuse or unresolved member/exemplar can pass.
- [x] Keep semantic/build inputs, compiled artifact roots and approval/generation identity acyclic; final-generation hashes cannot be embedded into their own hashed children, and evaluated bodies are not rerendered with later roots.
- [x] Identical accepted inputs, receipt set and compiler/policy versions reproduce identical outputs/generation identity; new stochastic receipts are distinct inputs even when scores happen to match.
- [x] Keep approval and activation separate: an approved inactive candidate cannot report overall activated completion and sealing cannot depend on a future activation receipt.
- [x] Retain all referenced CAS roots and failed-stage evidence for replay/rollback rather than deleting them on a rejected candidate.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-26

Assessment: `sealGeneration`/`resolveApprovedGeneration` already implemented the S11 contract; the
missing piece was positive verification. Added a synthetic accepted-run fixture
(`tests/metis/fixtures/approved-generation.ts`) that drives the real coordinator from empty S00 to
accepted S10 over the recorded two-source corpus, then builds a recorded live-host pilot, completion
evidence and a full seal. No production sealing code was changed.

The fixture exposed one integration gap: navigation's frozen `WorkflowTrialPlan` schema rejected
`target_precision: 0`, which `freezeWorkflowTrialPlan` accepts for deterministic comparisons. The
navigation schema now accepts a non-negative precision so an accepted S08 plan with zero precision
can be projected and sealed.

Added `tests/metis/generation-seal.test.ts` (5 tests): one immutable closure with every source
artifact, accepted root, bundle/asset, realization, command mapping, Thread/navigation projection,
index/provenance and retained CAS member; mandatory-obligation, incomplete-completion, untrusted
pilot, foreign gate claim and tampered-comparison rejection with failed-stage evidence retained;
candidate membership drift rejection; no generation identity embedded in its own hashed children;
byte-identical reproduction for identical inputs; distinct identity for a changed receipt; and
approval kept separate from activation (R09/R10 stay unsatisfied, prior generations retained).

Not exercised: the pinned 38+15 corpus, real host/model execution, filesystem power-loss durability,
and the sealed generation's activation (covered by ticket 21). Receipts are synthetic verified-host
replay evidence only; no semantic or empirical superiority claim is made.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/generation-seal.test.ts --testTimeout 300000` — 5 passed.
- `npx tsc --noEmit` — no errors in the new fixture/tests; only the pre-existing missing
  `tests/metis/fixtures/synthetic-generation-approval.ts` / `persisted-accepted-run.ts` modules remain.
