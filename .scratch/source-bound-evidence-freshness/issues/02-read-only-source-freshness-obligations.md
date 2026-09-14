# 02 — Read-Only Source Freshness Obligations

**What to build:** A fresh agent can explicitly select a graph and FRAME root and read current source-freshness obligations, including the Evidence Requests and supporting results needed for revalidation.

**Blocked by:** 01 — Source-Bound Evidence Round Trip.

**Status:** resolved

- [x] Expose source comparison through the public graph projection and a user-facing CLI path for explicitly selected storage and FRAME root.
- [x] Report no detected change when every declared accessible file matches its checked digest; any changed file requires revalidation.
- [x] Cover uncommitted changes and comment-only edits using whole-file content comparison.
- [x] Report inaccessible sources and absent/empty bindings as unknown freshness. Preserve known mismatches when another declared source is inaccessible.
- [x] Include references to relevant Evidence Requests and Evidence Results, so a fresh agent can inspect the check rather than infer one from prose.
- [x] Repeated reads with unchanged graph and source observations produce deterministic output and leave canonical history, evidence validity, and decisions unchanged.
- [x] Verify explicit pilot selection wins when automatic ancestor discovery would select another storage location; reject invalid selection without silently switching graphs.
- [x] Do not infer renames, crawl URLs, discover undeclared dependencies, or claim matching digests establish environment stability or dependency completeness.
- [x] Verify the complete comparison matrix through EpistemicGraph and selection/output behaviour through the CLI; no test-only seed interface is introduced.

## Comments

Resolved on branch `codex/first-version`. Per-AC evidence (all in `tests/graph/source-freshness.test.ts` (10 tests) and `tests/cli/source-freshness.test.ts` (4 tests)):

- AC1: `EpistemicGraph.readSourceFreshness(frameId, current)` (`src/graph/epistemic-graph.ts`, pure logic in `src/graph/freshness.ts`) plus `ariadne freshness <FRAME-id> [--storage <path>] [--format json]` (`src/cli/commands/freshness.ts`, wired in `src/cli/index.ts`, help in `src/cli/contract.ts`).
- AC2: all-match reports `freshness: "current"`, `requires_revalidation: false`; any mismatch reports `"stale"`/`true` (single- and multi-source cases).
- AC3: whole-file `computeContentDigest` comparison (reused from ticket 01, not duplicated) covers never-committed bytes and comment-only edits; CLI test proves it through working files.
- AC4: null/missing observations and absent (`undefined`) or empty (`[]`) bindings report `"unknown"`; mixed changed+inaccessible still reports `"stale"` with per-source `match`/`mismatch`/`inaccessible` detail.
- AC5: every obligation carries `evidence_id`, `evidence_request`, `checked_claim`, `checked_scope`.
- AC6: two consecutive reads are `toEqual`; `readEvents`, materialized graph, and `DEC` node identical before/after; CLI asserts `GRAPH.jsonl` bytes unchanged and repeated stdout identical.
- AC7: `--storage` pointing at another workspace returns that graph's `frame_id`; nonexistent storage exits 2 with `INVALID_INPUT` and no ancestor fallback in stdout; unknown FRAME exits 2.
- AC8: same bytes under a renamed path report `unknown` (exact-path equality only); report text asserted free of environment-stability/dependency-completeness claims; header documents the limits.
- AC9: matrix via Test Seam only (`inMemory`, `open`+`init`, `addNode`, `addEdge`, `submitEvidenceResult`); CLI via `runCli` for selection/output; no seed interface added.

Design notes: no `src/index.ts` export changes (public API lock holds); domain takes host-supplied observations and never reads working files — the CLI assembles them from the workspace as a read-only projection convenience. No mutation, no permission grant, no reopening (ticket 04's slice). `npx tsc --noEmit` clean; focused suites green (117 tests across 9 files); full `npm test`: 1052/1053 pass, single timeout in heavy `format-migration` fixture that passes in isolation (pre-existing parallel-load flake class noted in ticket 01).

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.

