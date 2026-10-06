# Replay and Storage Boundary

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

How should the engine reconstruct the two graph states from `GRAPH.jsonl`? Should it execute two full replays (replay to point A, replay to point B), or replay up to point A, clone/snapshot, and continue replaying events between A and B? How should missing or corrupted sequence records be handled?

## Context

Ariadne's journal is append-only with atomic transactions and monotonicity guarantees (`src/graph/journal.ts`).
Replaying events sequentially guarantees that historical states are exact without needing persistent snapshot storage.
ADR 0017 requires all graph operations to go through the `EpistemicGraph` engine seam.

## Answer

1. **In-memory single-pass replay:** Under a root read lock (`withRootLock`), sequential journal scan processes framed records from 1 up to `to`. When sequence `from` is reached, the in-memory graph state is cloned to form Graph A. Replay continues up to sequence `to` to form Graph B.
2. **Comparison engine:** The in-memory delta calculator compares Graph A and Graph B and performs topological traversal for `downstream_impact`.
3. **No disk artifacts:** No temporary or persistent files are written; the operation is strictly read-only and memory-bound.
4. **Integrity checks:** Uses standard `FramedRecord` CRC32 and SHA-256 checks from `journal.ts`. A corrupted journal triggers fail-closed error with diagnostic `JOURNAL_CORRUPTED`.
