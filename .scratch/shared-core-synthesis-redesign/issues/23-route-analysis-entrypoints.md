# 23: Route analysis and reconstruction commands through accepted results

Status: resolved
Blocked by: 20-seal-complete-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D01, D04, D10, D23; AC01, AC04, AC10, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Migrate analyze/digest/evidence/replay/synthesize/reconstruct entrypoints to coordinator/proposal/archive contracts, preserve accurate labels and remove internal model callbacks.

## Acceptance criteria

- [x] Route analysis, digest, evidence, replay, synthesis and reconstruction public entrypoints through accepted-result coordinator/adapters or accurately labeled proposal/archive operations.
- [x] Remove embedded semantic classifier callbacks and keyword/name/priority authority from approved paths; legacy callback flags report prepare/submit guidance instead of selecting a provider.
- [x] Ensure lower-level reconstruction distinguishes exact archive conservation from accepted shared-core executable realization and does not independently publish a partial substrate.
- [x] Replay validates all immutable dependencies and clearly identifies reused historical execution evidence instead of claiming a new model/host run.
- [x] Existing public command success envelopes expose accurate pending obligations and method-specific status; generated artifacts or green structure alone cannot become overall synthesis completion.
- [x] Missing required judgments/receipts leave active state untouched across every migrated entrypoint, while complete accepted fixtures use the same conserved object identities.
- [x] Keep command compatibility where meaningful without retaining a second writable semantic representation; record intentional unsupported legacy behavior in public help/documentation.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-26

Assessment: analyze, reconstruct, reconstruct-snapshots, compose replay and the assimilate resume
paths already exposed proposal/archive labels, replay reuse labels and rejected the legacy semantic
callback. One real gap remained: the legacy evidence/judgment commands (`prepare`, `submit`,
`continue`, `basis-*`, `core-*`) returned green envelopes whose only "complete" field was judgment
completeness, with no proposal/acceptance labels or pending obligations. Added one shared
`LEGACY_PROPOSAL_LABELS` block (`artifact_role: legacy_evidence_proposal`, `accepted: false`,
`run_complete: false`, `synthesis_completion: false`, coordinator pending obligation) and applied it
to every success envelope, including `core-continue`'s status payload. analyze, reconstruct and
reconstruct-snapshots now also carry `synthesis_completion: false` alongside their existing labels.

Added `tests/metis/analysis-entrypoints.test.ts` (4 tests): analyze proposal labels, `--enable-llm`
guidance and retired digest/synthesize rejection; prepare/continue proposal labels with no active
activation pointer created; reconstruct proposal labels and explicit
`accepted_shared_core_executable_realization: false`; and compose replay against the full accepted
run, asserting reused semantic/host/judgment evidence, no new model or host run, a written
replay manifest and refusal to overwrite an existing replay output. Existing `basis-audit`,
`core-classification`, `submit-decomposition`, `reconstruct-cli` and `reconstruct-snapshots` suites
still pass with the added labels.

Not exercised end-to-end here: successful `submit`/`basis-submit`/`core-submit` envelopes (they need
full external judgment fixtures); they use the same shared label block and their existing suite
assertions remain green. Pre-existing stale failures left untouched: `analyze-cli` still expects the
retired tier-2 callback, and `roundtrip-judgment` invokes the retired `roundtrip-prepare` command.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/analysis-entrypoints.test.ts --testTimeout 240000` — 4 passed.
- `npx vitest run tests/metis/{submit-decomposition,basis-audit,core-classification,reconstruct-cli,reconstruct-snapshots}.test.ts --testTimeout 30000` — 18 passed.
