# 15: Implement Deterministic Decomposition & Canonical IR

**What to build:** End-to-end AST decomposition of ingested snapshots into the 9 Canonical Basis dimensions (B1–B9), 18 typed relationships, and 15 IR entities with 1D interval union lossless remainder accounting and SHA-256 slice provenance verification accessible via `evolution-lab analyze`.

**Blocked by:** 14-scaffold-subsystem-and-snapshot-ingestion

Status: resolved

- [ ] Implement the 8-unit discovery and decomposition engine operating offline on snapshot tar archives
- [ ] Map extracted components into Basis B1–B9 and enforce endpoint constraints across all 18 typed relationship kinds
- [ ] Calculate 1D interval union complements to guarantee 100% byte conservation in `unnormalized_remainder`
- [ ] Bind immutable 10-field `SourceReference` tuples with cryptographic SHA-256 slice digests
- [ ] CLI command `evolution-lab analyze --repo <id> --deterministic-only` persists valid `CanonicalIRDocument` under `.harness-lab/ir/`
- [ ] Pass decomposition verification tests for `mattpocock/skills` and `backnotprop/pstack` with zero data loss
