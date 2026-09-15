# 03 — Durable Evidence Submission Without Duplicates

**What to build:** A host can retain and deliver one attempt's result, recover from a lost acknowledgement, and obtain the same canonical Evidence Result without duplicating observations.

**Blocked by:** 01 — Source-Bound Evidence Round Trip.

**Status:** resolved

- [x] Accept a host-assigned attempt identifier with the target graph/root and retained observation artifact through the public submission boundary.
- [x] An identical submission for the same attempt returns the existing canonical Evidence Result reference, including after closing and reopening the graph.
- [x] A different payload under an already accepted attempt identifier is rejected without changing the original result or partially accepting a replacement.
- [x] A genuinely new check execution with a new identifier can record a distinct observation even when its statement and outcome match an earlier result.
- [x] Verify a commit followed by a lost acknowledgement is recoverable by resubmitting the retained artifact; verify duplicate deliveries cannot race into multiple authoritative results.
- [x] Persist uniqueness within Ariadne's canonical graph ownership, without adding a host-attempt lifecycle ledger or inferring whether the host should rerun a check.
- [x] Document that the host allocates the identifier before execution and durably retains the complete artifact before delivery; host artifacts are delivery material rather than canonical epistemic evidence.
- [x] Exercise durable acceptance and conflict behaviour through EpistemicGraph, plus the CLI artifact-delivery response and error contract.

## Comments

Resolved on branch `codex/first-version`. Per-AC evidence (all in `tests/graph/durable-evidence-submission.test.ts` (6 tests) and `tests/cli/submit-evidence.test.ts` (6 tests)):

- AC1: durable path of `submitEvidenceResult` (`src/graph/evidence.ts`) accepts the host `attempt_id` with the retained observation; `attempt_id` is recorded on the canonical EVD node (`src/core/schemas/nodes.ts`); `ariadne submit-evidence <artifact-file> [--storage <path>]` (`src/cli/commands/submit-evidence.ts`, wired in `src/cli/index.ts`) delivers the retained file to the selected target graph.
- AC2: same attempt plus exact-payload equality (`stableStringify`) returns the existing node with no new event; `attempt_id` persists on the node so dedup survives reopen. Graph test reopens a filesystem graph between deliveries; every CLI invoke reopens, so the CLI retry test proves it too.
- AC3: a differing payload under the same attempt throws `IDEMPOTENCY_CONFLICT` inside `batch` before any append. Tests assert the original node is `toEqual`-unchanged, the EVD count stays 1, and no partial replacement node exists; CLI asserts exit 2, `IDEMPOTENCY_CONFLICT` on stderr, and the original verdict intact.
- AC4: the dedup key is the attempt identifier, not statement/outcome; a new attempt with a new EVD id records a second node. Both suites assert two nodes with equal statements.
- AC5: lost-acknowledgement recovery is resubmission of the retained bytes (graph + CLI tests); concurrent duplicates serialize on the graph append inside `batch` (no new locks — the host owns retry). A `Promise.all` duplicate-delivery test asserts one authoritative node and identical references.
- AC6: uniqueness lives in canonical EVD records only (asserted after reopen; node list shows just `EVD-*` + setup request, no ledger types/files); the conflict message never advises rerunning (asserted case-insensitively).
- AC7: documented in the `src/graph/evidence.ts` header (host allocates before execution, retains the complete artifact before delivery; artifacts are delivery material, only the accepted EVD is authoritative) plus the `attempt_id` schema comment; the CLI strips delivery-only target pointers instead of storing them.
- AC8: domain behaviour uses only the Test Seam (`inMemory`, `open`+`init`, `batch`, `getNode`, `listNodes`); CLI covers the delivery response (canonical node JSON, exit 0) and error contract (conflict exit 2 `IDEMPOTENCY_CONFLICT`, malformed exit 2 `INVALID_INPUT`, nothing recorded).

Design notes: no-`attempt_id` input keeps the exact ticket-01 path (existing suites green); additive optional `attempt_id`, no Persisted-Format Version change; no `src/index.ts` export changes (24-value public API lock holds); CLI_HELP +1 line. `npx tsc --noEmit` clean; focused suites green (12 new + 97 adjacent); full `npm test`: 1064/1065, the single failure a built-executable help case that passes in isolation (pre-existing parallel-load flake class noted in tickets 01/02).

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.

