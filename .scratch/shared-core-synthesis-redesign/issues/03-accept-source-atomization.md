# 03: Accept revision-bound external atomization

Status: ready-for-agent
Blocked by: 02-start-pinned-composition
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#2-external-work-protocol)
Traceability: D03, D04, D06, D17; AC03, AC04, AC06, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Prepare full source spans; accept and accumulate external body-based atoms/obligations/relationships with source binding, idempotency, explicit supersession and rejection of foreign or duplicate judgments.

## Acceptance criteria

- [ ] Expose prepare/show/submit/continue for source atomization over complete source spans and surrounding context; body changes are visible even when frontmatter name and description are unchanged.
- [ ] Accept source-bound obligations, semantic atoms, applicability/contracts, source witnesses and explicit relationships into Canonical IR v2; retain AST relationships and keyword/category hints only as labeled structural evidence/proposals.
- [ ] Validate request/schema, complete source revision vector, input/scope digests, rubric, evidence references and both subject identity and source coordinates before mutation.
- [ ] Accumulate valid partial work while keeping missing or uncertain normative coverage pending. A nonempty submission cannot by itself advance to an accepted whole stage.
- [ ] Reject duplicate scope keys, foreign sources/revisions, mismatched rubric/scope and incompatible concurrent verdicts. Replaying the exact accepted submission is idempotent.
- [ ] Require explicit supersession of an exact prior verdict; preserve history and reopen dependent acceptance rather than applying latest-wins merges.
- [ ] Resume against the pinned run/base and expected run revision, returning actionable stale/concurrent errors without loading mutable substrate records as authority.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

