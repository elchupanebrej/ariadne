# Content-Addressed Storage, 9p Plumbing Ingestion, and Lossless Remainder Provenance

**Status: accepted.**

The Universal Agent Harness Metamodel & Evolution Lab enforces content-addressed snapshot isolation under `.harness-lab/snapshots/` with SHA-256 Merkle manifests, uses strict Git plumbing for 9p filesystem performance, and implements 1D interval union unnormalized remainder accounting with cryptographic slice provenance verification.

## Context and Decision

Agent frameworks must be ingested from arbitrary local checkouts or remote Git repositories. Working across Windows WSL 9p mounts exposes severe I/O bottlenecks and hangs when running porcelain commands (`git status`, uncached `git diff`, `git log`). Furthermore, converting complex human-authored Markdown, prompts, and code into structured IR entities risks discarding subtleties not yet captured by the metamodel schema.

We established the following storage, ingestion, and provenance contracts:

1. **Storage Topology Decoupling**:
   - Raw Git snapshot mirrors are kept separate from extracted IR documents.
   - Snapshots live at `.harness-lab/snapshots/<framework-id>/<commit-sha>/` with an immutable `snapshot-manifest.json` containing the SHA-256 Merkle root.
   - Extracted canonical IR documents reside at `.harness-lab/ir/<framework-id>/<commit-sha>/canonical.json`.
   - The entire `.harness-lab/` directory is excluded from Git tracking via `.gitignore`.

2. **9p Git Plumbing Ingestion**:
   - Ingestion strictly forbids git porcelain commands.
   - Uses bare git mirrors (`git clone --bare --mirror`), remote ref inspection (`git ls-remote --heads`), tree extraction (`git archive --format=tar <commit>`), and object inspection (`git cat-file -p <blob>`), completely avoiding working tree file checkout overhead on 9p mounts.

3. **Lossless Remainder Accounting via 1D Interval Union**:
   - The extractor tracks every byte range claimed by extracted components within a source file.
   - Using 1D interval union merging, it partitions the file into extracted intervals and unclassified gaps.
   - Gaps are preserved verbatim in `unnormalized_remainder` slices, guaranteeing 100% byte coverage and zero information loss: $\sum \text{len}(\text{extracted}) + \sum \text{len}(\text{remainder}) = \text{len}(\text{source})$.

4. **Cryptographic Slice Provenance Verification**:
   - Every entity, claim, and remainder slice contains an immutable `SourceReference`: repository, 40-character commit SHA, normalized relative file path, 1-indexed line range (`start`, `end`), and SHA-256 digest (`content_hash`) of the exact text slice.
   - A cryptographic provenance verifier re-slices the source file at the declared line range and recomputes the SHA-256 digest; any mismatch immediately triggers a fatal `GATE_FAIL_PROVENANCE_MISMATCH`.

## Considered Options

- **Mutating User Working Trees or Ingestion In-Place**: Rejected. Risky, can clobber uncommitted local changes, and pollutes tracked repositories.
- **Dropping Unrecognized Content (Lossy Normalization)**: Rejected. Irreversibly loses context, prevents exact reconstructor fidelity, and breaks provenance integrity.
- **Full File Hashing Only without Slice Line-Range Verification**: Rejected. Prevents verifying whether individual fine-grained claims correspond to real source lines or hallucinations.

## Consequences

- Ingestion runs with zero 9p porcelain hangs.
- Extracted IR documents are guaranteed to be 100% information-preserving.
- Any discrepancy between extracted claims and source files is caught immediately by cryptographic provenance oracles.
