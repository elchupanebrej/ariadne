# History Point Coordinates

Type: grilling
Status: resolved
Blocked by: none
Labels: wayfinder:grilling

## Question

How should callers specify the two graph history points to compare? Should Ariadne accept integer journal sequence numbers, record SHA-256 digests, git commit revisions, or a flexible locator? What should be the default target when only one point is supplied?

## Context

Ariadne's canonical persistence (`src/graph/journal.ts`) writes framed records with monotonic `sequence` integers (1..N) and `payloadDigest` (SHA-256) into `GRAPH.jsonl`.
Git commits may or may not exist at every journal sequence in local developer or host workflows.
The candidate rationale (`docs/research/epistemic-focus-improvements/08-decision-support-delta.md`) asks to "define stable revision/offset/digest inputs rather than an implicit 'latest'".

## Answer

1. **Canonical locator:** Monotonic journal sequence integers (`sequence: 1..N`) are the primary canonical coordinates for history points, adhering to ADR 0018 (host-independent epistemic persistence).
2. **Flexible locator:** The parser also accepts full or prefix SHA-256 record payload digests (`payloadDigest`), resolving them against the journal. Git commit SHA resolution is an optional host-level convenience when running in a git working tree, mapped to the corresponding journal state, but git is not required.
3. **Defaults:** If only a single `<from>` point is supplied, `<to>` defaults to the latest committed sequence (HEAD of the journal).
4. **Validation:** Supplying non-existent sequences, digests that match multiple records or none, or a range where `from > to` fails immediately with diagnostic code `INVALID_HISTORY_POINT`.
