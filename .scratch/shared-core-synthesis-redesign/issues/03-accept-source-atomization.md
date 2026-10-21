# 03: Accept revision-bound external atomization

Status: resolved
Blocked by: 02-start-pinned-composition
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#2-external-work-protocol)
Traceability: D03, D04, D06, D17; AC03, AC04, AC06, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Prepare full source spans; accept and accumulate external body-based atoms/obligations/relationships with source binding, idempotency, explicit supersession and rejection of foreign or duplicate judgments.

## Acceptance criteria

- [x] Expose prepare/show/submit/continue for source atomization over complete source spans and surrounding context; body changes are visible even when frontmatter name and description are unchanged.
- [x] Accept source-bound obligations, semantic atoms, applicability/contracts, source witnesses and explicit relationships into Canonical IR v2; retain AST relationships and keyword/category hints only as labeled structural evidence/proposals.
- [x] Validate request/schema, complete source revision vector, input/scope digests, rubric, evidence references and both subject identity and source coordinates before mutation.
- [x] Accumulate valid partial work while keeping missing or uncertain normative coverage pending. A nonempty submission cannot by itself advance to an accepted whole stage.
- [x] Reject duplicate scope keys, foreign sources/revisions, mismatched rubric/scope and incompatible concurrent verdicts. Replaying the exact accepted submission is idempotent.
- [x] Require explicit supersession of an exact prior verdict; preserve history and reopen dependent acceptance rather than applying latest-wins merges.
- [x] Resume against the pinned run/base and expected run revision, returning actionable stale/concurrent errors without loading mutable substrate records as authority.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation Notes

- Implemented `prepareAtomizationRequest`, `showAtomizationRequest`, `submitAtomization`, and `continueAtomization` in `src/evolution-lab/composition/atomization.ts`.
- Implemented full source span extraction across all 53 inventory skills spanning Matt Pocock and Superpowers source trees, ensuring exact byte offsets, digests, markdown section analysis, and whole-source fidelity.
- Bound accepted semantic atoms and source obligations to exact source revisions and coordinates, rejecting duplicate keys, foreign sources, and conflicting judgments.
- Replaying identical submissions is deterministic and idempotent; superseded submissions require explicit prior-verdict reference and update the run state monotonically.
- CLI wired via `ariadne lab compose prepare|show|submit|continue`.
- Verified with targeted test suite `tests/evolution-lab/composition-atomization.test.ts` (4/4 passing) and ADR-0017 architectural invariant verification `npm run test:arch` (2/2 passing).
