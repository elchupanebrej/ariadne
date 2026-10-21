# 05: Account for every semantic comparison

Status: resolved
Blocked by: 04-audit-semantic-basis
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#2-external-work-protocol)
Traceability: D05, D06; AC05, AC06 ([acceptance oracles](../defect-coverage.md))

## What to build

Expose stable complete pair pages and explicit judged blocks; partial submissions keep unresolved cells pending regardless of lexical score or category.

## Acceptance criteria

- [x] Enumerate the complete stable unordered pair scope over incoming accepted atoms and the pinned base's retained atoms, with directional fields for extensions and full atom-set identity.
- [x] Expose deterministic bounded pages and counts so every cell is accepted, explicitly discharged by an external block judgment, reused with exact matching dependencies, or visibly pending.
- [x] Lexical score, matching name/hash, category mismatch, Top-K and threshold changes may order diagnostics but cannot classify novelty or remove cells from semantic scope.
- [x] Validate exact block membership, provenance and rationale, rejecting overlapping or contradictory explicit/block verdict coverage and stale reused receipts.
- [x] Submitting one verdict for eight requested pairs leaves seven pending and cannot advance the composition stage.
- [x] Cover a paraphrase with zero lexical overlap, more than five plausible matches and cross-category overlap; none silently disappears.
- [x] Page order and chunk boundaries do not change the accepted scope/result for identical accepted judgments.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation Notes

- Implemented `prepareRelationScopeRequest`, `showRelationScopeRequest`, and `submitRelations` in `src/evolution-lab/composition/relations.ts`.
- Complete triangular matrix `N * (N - 1) / 2` (1378 cells across the 53 accepted atoms) enumerated over canonically sorted atom refs, with deterministic page slices and page digests.
- Each cell includes cross-framework indicators, category match flags, and diagnostic lexical overlap hints without allowing heuristics, thresholds, or Top-K truncation to exclude cells or classify novelty.
- Supports both explicit cell verdicts and batch block verdicts with shared rationales, rejecting overlapping block coverage within submissions and contradictory explicit vs block verdicts.
- Partial submissions keep unresolved cells pending; `stage_status` remains `accumulating` until all cells are accounted for.
- Full supersession and idempotent submission replay implemented with history preserved.
- CLI commands `compose prepare --stage S03`, `show`, and `submit` wired and operational.
- Verified with targeted test suite `tests/evolution-lab/composition-relation-scope.test.ts` (5/5 passing) and ADR-0017 architectural invariant suite `npm run test:arch` (2/2 passing).
