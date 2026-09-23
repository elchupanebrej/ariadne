# 04 — Incremental Revision Updates and Decision Supersession Lifecycle

Type: prototype
Status: resolved
Blocked by: 03

## Question

How should the extraction model track `source_revision` across runs to support incremental evolution, detecting when new commits supersede (`SUPERSEDED` / `supersedes`) or waive (`WAIVED` / `waived_by`) earlier decisions, and under what divergence conditions must the pipeline mandate a full graph rebuild instead of an incremental delta?

## Scope & Considerations

- Storing extraction metadata: recording `extracted_up_to_commit` in the graph or state manifest.
- Recognizing architectural supersession: when a new commit replaces an older mechanism (e.g. replacing an ORM, rewriting a subsystem), marking the old `DEC` / `CAN` as `SUPERSEDED` via `ariadne supersede`.
- Falsification cascade: when new commits delete or break tests, how dependent `CLM` nodes are invalidated or flagged as stale (`Potentially Stale Support` per ADR-0014 / CONTEXT.md).
- Full rebuild criteria: detecting non-linear history changes (rebases, squashes) that require discarding the incremental cursor.

## Answer

Resolved by interactive logic prototype in [incremental-lifecycle-demo.html](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/prototype/incremental-lifecycle-demo.html).

### Lifecycle and Incremental Model Specification

1. **Extraction State Manifest (`.ariadne/extract-manifest.json`)**:
   - Persists `last_extracted_revision` (full 40-char SHA), `extracted_at` (ISO timestamp), `branch_name`, and `revision_chain`.
   - Before incremental execution, runs `git merge-base --is-ancestor <last_extracted_revision> HEAD`:
     - **Success (Exit 0)**: History is a linear fast-forward; processes commits in `<last_extracted_revision>..HEAD`.
     - **Failure (Exit 1)**: History has diverged (rebase, squashed merge, force push).

2. **Divergence Policy & Full Rebuild**:
   - When ancestry check fails (`DIVERGED_HISTORY`), the pipeline rejects incremental delta generation to prevent corrupted causal graphs.
   - The engine triggers or prompts for `--full-rebuild`, re-evaluating the graph from current `HEAD` state and history.

3. **Incremental Decision Supersession ([ADR-0016](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md))**:
   - Commits replacing an existing mechanism or policy emit `ariadne supersede <target-id> <new-id> --reason "..."`.
   - The target node transitions to `SUPERSEDED`, recording `superseded_by`, while retaining its place in epistemic history.

4. **Stale Evidence Signaling ([ADR-0014](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0014-three-way-branch-epistemic-merge.md))**:
   - When test files or fixtures bound to existing `EVD` nodes are deleted or modified in new commits, the engine marks the evidence as `POTENTIALLY_STALE` without crashing, signaling the host to run `ariadne submit-evidence` or `ariadne gate` for re-verification.

