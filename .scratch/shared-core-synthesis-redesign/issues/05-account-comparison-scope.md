# 05: Account for every semantic comparison

Status: ready-for-agent
Blocked by: 04-audit-semantic-basis
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#2-external-work-protocol)
Traceability: D05, D06; AC05, AC06 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose stable complete pair pages and explicit judged blocks; partial submissions keep unresolved cells pending regardless of lexical score or category.

## Acceptance criteria

- [ ] Enumerate the complete stable unordered pair scope over incoming accepted atoms and the pinned base's retained atoms, with directional fields for extensions and full atom-set identity.
- [ ] Expose deterministic bounded pages and counts so every cell is accepted, explicitly discharged by an external block judgment, reused with exact matching dependencies, or visibly pending.
- [ ] Lexical score, matching name/hash, category mismatch, Top-K and threshold changes may order diagnostics but cannot classify novelty or remove cells from semantic scope.
- [ ] Validate exact block membership, provenance and rationale, rejecting overlapping or contradictory explicit/block verdict coverage and stale reused receipts.
- [ ] Submitting one verdict for eight requested pairs leaves seven pending and cannot advance the composition stage.
- [ ] Cover a paraphrase with zero lexical overlap, more than five plausible matches and cross-category overlap; none silently disappears.
- [ ] Page order and chunk boundaries do not change the accepted scope/result for identical accepted judgments.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

