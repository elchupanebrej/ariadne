# 01 — Source-Bound Evidence Round Trip

**What to build:** An engineer can submit a source-bound Evidence Result through the public graph boundary and artifact ingestion, then read the same observation after reopening the graph. Historical evidence remains readable without invented source observations.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Accept an Evidence Request reference, verification method, checked claim and scope, observation time, declared source list, and confirmation, explicit falsification, or incomplete-verification outcome.
- [x] Represent each declared local source by its repository-relative path and whole-file checked-content digest. Support multiple sources and uncommitted content; a Git revision or observation time cannot substitute for content binding.
- [x] Preserve supporting check output or a durable reference and return a canonical Evidence Result reference through the public submission path.
- [x] Validate malformed observations at the graph boundary without partially recording them. Missing checked revisions remain unknown and incomplete, never fabricated.
- [x] Read historical Evidence Results without rewriting observations or backfilling current digests. Absent or empty source bindings remain distinguishable from known source observations.
- [x] Determine and document persisted-format compatibility. If a format transition is required, make it explicit, preserve historical records, and verify incompatible readers refuse it rather than silently discard new fields.
- [x] Demonstrate submission, readback, and graph reopen through the existing EpistemicGraph Test Seam; cover artifact ingestion through the CLI without duplicating the full domain matrix.
- [x] Keep execution and authorization host-owned. This slice records observations and does not add source-change-driven reopening.

## Comments

Resolved on branch `codex/first-version`. Per-AC evidence (all in `tests/graph/source-bound-evidence.test.ts` (18 tests) and `tests/cli/evidence-ingest.test.ts` (2 tests)):

- AC1: `submitEvidenceResult` (`src/graph/evidence.ts`) validates `evidence_request`, `method`, `checked_claim`/`checked_scope`, `observed_at`, `sources`, and `verdict` (SUPPORTED = confirmation, FALSIFIED = explicit falsification, INCONCLUSIVE = incomplete verification), then appends via public `addNode`. Round-trip readback test asserts every field.
- AC2: `SourceBindingSchema` (`src/core/schemas/nodes.ts`) requires repo-relative `path` + sha256-hex `content_digest`; tests cover two sources, digest-of-never-written (uncommitted) content, and rejection of git-rev-only entries and non-sha256 algorithms.
- AC3: submission requires `receipt`/`stdout_digest`/`telemetry_reference`; the returned `EVD-` node id is the canonical reference.
- AC4: schema parse happens before any graph access and the append is atomic; an 11-case matrix (bad digest, absolute/traversal paths, git-rev-only, bad/missing time, missing method/verdict/receipt, bad request ref) asserts rejection plus zero recorded `EVD` nodes.
- AC5: old-style `EVD` nodes read back with `sources === undefined`; an unrelated `updateNode` preserves digests; absent (`undefined`) vs empty (`[]`) vs populated bindings asserted distinct.
- AC6: no Persisted-Format Version change — additive optional fields, journal envelope stays schemaVersion 1 (asserted on disk), historical payloads parse, new bindings survive a canonical schema round trip, and `verifyFrame` refuses schemaVersion 2. Decision documented in the `src/graph/evidence.ts` header.
- AC7: domain tests use only the Test Seam (`inMemory`, `open`+`init`, `addNode`, `getNode`, `listNodes`, `updateNode`, `readFramedRecords`); CLI tests cover one ingest round trip plus one malformed rejection via `ariadne ingest` / `node get` / `node list`.
- AC8: no file I/O, session, authorization, or invalidation code added (`computeContentDigest` takes caller bytes; host reads files). No source-change-driven reopening.

Design notes: no `src/index.ts` export changes (24-value public API lock holds), no new CLI command (18-command grammar holds), one-line gate consistency fix so the new `evidence_request` field links like the existing `evidence_request_id` aliases. `npm test`: new/adjacent suites green; full runs show only pre-existing parallel-load flakes in env-heavy suites (`pack-smoke`, `merge-integration`, `mode-d`, `format-migration`), each passing in isolation.

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.

