# 08: Substrate Diff, Equivalence Partitioning, and ADR-0031 Resumption Handshake

Status: ready-for-agent
Blocked by: 07-micro-skill-manifest-and-hermetic-isolation

## What to build

Implement the Substrate diffing engine and external LLM adjudication protocol (ADR-0031). Metis computes deterministic SHA-256 AST content hashes for zero-inference deduplication on intra-source updates. For cross-source ingestion, Metis groups components by Daedalus intent anchors and B1–B9 basis dimensions, computes lightweight diagnostic similarity scores, emits `adjudication-request.json`, and pauses execution. The engine provides a CLI resumption command (`resume-assimilation`) that strictly validates `JudgmentSubmissionSchema` (classifying candidates into `IDENTICAL`, `EXTENSION`, `ALTERNATIVE_MODE`, `CONTRADICTION`, `NOVEL`), promotes Canonical Exemplars, and routes contradictory atoms to isolated vendor quarantine namespaces.

## Acceptance Criteria

- [ ] Deterministic AST hashing recognizes identical components across source snapshots at zero inference cost.
- [ ] Cross-source candidate partitioning produces structured, bounded Top-K candidate pairs formatted in `adjudication-request.json`.
- [ ] Engine transitions session to `AWAITING_ADJUDICATION` without asserting internal semantic judgments when cross-source candidates exist.
- [ ] Resumption CLI validates structured judgments and rejects malformed or unverified candidate IDs.
- [ ] Canonical Exemplars are promoted upon superior evidentiary rank, and `CONTRADICTION` atoms are isolated into vendor quarantine.
