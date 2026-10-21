# 06: Accept consistent shared classes and residuals

Status: resolved
Blocked by: 05-account-comparison-scope
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#1-immutable-objects-and-schemas)
Traceability: D02, D07, D10; AC02, AC07, AC10 ([acceptance oracles](../defect-coverage.md))

## What to build

Resolve every atom into context-scoped shared, delta, mode, source-only or conflict dispositions; validate many-to-many factoring and class consistency.

## Acceptance criteria

- [x] Aggregate complete relation evidence into an immutable shared-core result with a disposition for every source/base atom, preserving all original member references.
- [x] Validate IDENTICAL, directional EXTENSION, ALTERNATIVE_MODE, CONTRADICTION and pair-level NOVEL with explicit context/domain and source witnesses on both sides; derive atom-level novelty only from complete scope.
- [x] Require set-level partial/many-to-many factoring and independent residual coverage, reopening atomization/audit if an extension embeds an additional independent responsibility.
- [x] Reject the triangle IDENTICAL(A,B), IDENTICAL(B,C), CONTRADICTION(A,C) unless an accepted domain separation resolves it; never union classes by name or transitivity alone.
- [x] Every class member, exemplar and derived canonical definition resolves under the same immutable-reference convention; invented ranks cannot select unresolved or unjustified exemplars.
- [x] Keep conflicting/source-only behavior explicitly segregated from canonical eligibility; unsupported required source behavior remains an unresolved full-synthesis obligation.
- [x] Show that both equivalent source memberships survive and independent source behavior is not collapsed into a single hybrid skill.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation Notes

- Implemented `submitSharedCore`, `lookupRelation`, and `detectContradictionTriangles` in `src/evolution-lab/composition/shared-core.ts`.
- Validates that comparison scope is completely resolved before accepting shared core (rejects premature submissions with `PENDING_CELLS`).
- Detects contradiction triangles (`IDENTICAL(A,B)`, `IDENTICAL(B,C)`, `CONFLICT(A,C)`) across triples and rejects them with `CONTRADICTION_TRIANGLE` unless an explicit domain separation justification is supplied.
- Validates shared classes: requires all member atoms to resolve in the accepted basis, verifies exemplar membership and rationale without invented ranks, and enforces independent residual delta statements on EXTENSION dispositions.
- Derives dispositions for every atom: `shared` (IDENTICAL member), `delta` (EXTENSION member), `mode` (ALTERNATIVE_MODE member), `conflict` (quarantined), or `source_only` (independent across all cross-source pairs).
- Preserves both source member references intact in `class.members`, preventing collapse into a single hybrid skill identity.
- Emits immutable `AcceptedSharedCore` in CAS, sets `stage_roots.S03`, advances `stage = "S03"`, `status = "advanced"`, and prepares S04 Composition request.
- CLI wired via `compose submit --kind shared-core` with JSON output and contract-aligned exit codes.
- Verified with targeted test suite `tests/evolution-lab/composition-shared-core.test.ts` (5/5 passing) and ADR-0017 architectural invariant suite `npm run test:arch` (2/2 passing).
