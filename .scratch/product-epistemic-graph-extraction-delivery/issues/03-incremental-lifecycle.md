# 03: Incremental Revision Tracking, Supersession & Stale Evidence Invalidation

**What to build:** The incremental lifecycle engine that manages repository evolution over time. When developers make new commits, the pipeline updates `.ariadne/extract-manifest.json`, ingests only the commit delta `<last_revision>..HEAD`, supersedes replaced decisions using `ariadne supersede`, and flags empirical evidence as `POTENTIALLY_STALE` when backing test files are deleted or modified.

**Blocked by:** 01: Deterministic Product Context Collector CLI, 02: Product Epistemic Graph Synthesis Skill

**Status:** ready-for-agent

## Acceptance criteria

- [ ] `.ariadne/extract-manifest.json` tracks `last_extracted_revision`, `branch`, `extracted_at`, and `revision_chain`.
- [ ] Before incremental execution, `git merge-base --is-ancestor <last_extracted_revision> HEAD` is checked:
  - If linear fast-forward, collector extracts only `<last_extracted_revision>..HEAD`.
  - If diverged (rebase, squash, force-push), the tool halts with code 2 (`DIVERGED_HISTORY`) and prompts for `--full-rebuild`.
- [ ] Commits replacing an existing mechanism invoke `ariadne supersede <target-id> <new-id> --reason "..."`, transitioning the target node to `SUPERSEDED` and creating a `supersedes` edge per ADR-0016.
- [ ] Superseded decisions remain in graph history, preserving the audit trail of product evolution.
- [ ] When test files bound to `EVD` nodes are deleted or modified, the evidence is flagged as `POTENTIALLY_STALE` per ADR-0014, signaling dependent claims for re-verification without crashing the graph.
- [ ] Automated tests verify the complete lifecycle: initial ingest $\to$ new commit with supersession $\to$ test deletion $\to$ rebase divergence detection.
