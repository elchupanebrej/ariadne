# 03: Metis Substrate Storage and CLI

**What to build:** Implement the Metis Substrate management engine providing dual representation: a content-addressed Canonical IR Graph index (`.harness-lab/substrate/index.json`) and a physical filesystem cache (`.harness-lab/substrate/skills/<slug>/`) where each skill is accompanied by an autonomous verification test suite (B7 Verification). Expose high-level CLI commands under `ariadne metis`.

**Blocked by:** 01-multi-unit-proteus-reconstructor, 02-anchored-semantic-clustering-daedalus.

Status: resolved
Work status: completed

- [x] Substrate engine manages persistent registry of digested skills and content-addressed components.
- [x] Physical skill mirror is automatically synchronized under `.harness-lab/substrate/skills/`.
- [x] Each physical skill directory contains its own autonomous verification suite for benchmark harnesses.
- [x] CLI commands `ariadne metis status` and `ariadne metis digest` are registered and operational.
- [x] Unit tests verify ingestion, deduplication, and physical cache mirroring.
