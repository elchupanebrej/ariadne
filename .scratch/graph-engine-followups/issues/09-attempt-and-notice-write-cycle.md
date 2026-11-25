# 09 — Close the attempt and notice write cycle

**What to build:** the attempt ledger and operational-notice writes go through engine operations that hold the storage lock internally, and `journal` joins the protected set in the architecture test. This is the last source site of the storage-internals boundary.

**Blocked by:** 08-framed-record-seam, 07-legacy-guard-seam — all remaining `src/` importers of `graph/journal.js` must be gone before the module can be protected (they can run in parallel; the guard flip needs both).

Status: resolved

- [x] Attempt persistence (`executeWriteCycle`/`readAttemptEvents` in `src/harness/attempt.ts`) becomes an engine operation; the attempt-ledger path is not computed by the caller
- [x] Operational-notice writes (`executeWriteCycle` in `src/adapters/gsd/operational-notice.ts`) use that same operation or one shaped beside it, not raw framing/locking
- [x] `journal` added to the protected module set in `tests/architecture/engine-only-imports.test.ts`; every remaining test importer carries a recorded reason at the import, following followups 01 (16 files today, mostly persistence-subject: `tests/graph/{journal,lock,crash-recovery,migration,cards,active-persistence,source-bound-evidence}.test.ts`, `tests/harness/{attempt,attempt-persistence,no-kernel}.test.ts`, `tests/scenarios/{persistence-crash-recovery,security-containment,format-migration}.test.ts`, `tests/fixtures/legacy-v0.test.ts`, `tests/benchmarks/generator.ts`, `tests/cli/{merge-check,doctor}.test.ts`)
- [x] After the flip, `init.ts` is the only `src/` importer of `journal`/`lock`/`legacy`/`storage`, and it is the recorded ADR-0017 bootstrap entry
- [x] `npm run typecheck:src` and `npm run test:arch` green; `tests/harness`, `tests/adapters` green unchanged; crash-recovery scenarios still green

## Notes

`journal.ts` also exports `appendNoticeRecord` and `appendAttemptEvent`, which may already be the right shape to build on rather than adding new surface. Keep the atomic unit the canonical event append (ADR-0017 consequence): a notice write that fails after the append must surface as a projection error, not roll events back.

Which of `lock`/`journal`/`legacy` to protect last is this ticket's call; `journal` is named because it holds the write cycle and the fencing primitives the callers reach past.

## Comments

Resolved 2026-11-25.
- Attempt persistence moved onto the engine: `EpistemicGraph.writeAttemptRecord(attemptId, options)` and `EpistemicGraph.readAttemptRecords(attemptId)` wrap the atomic write cycle and ledger read, computing `.orchestration/attempts/<id>.jsonl` internally. `src/harness/attempt.ts` passes only the attempt id and the cycle options it owns; `executeWriteCycle`/`readAttemptEvents` are no longer imported there.
- Operational notices use the sibling operation `EpistemicGraph.writeNoticeRecord(options)`; `src/adapters/gsd/operational-notice.ts` no longer imports `graph/journal.js`. The atomic unit stays the canonical event append: notice projection failure still surfaces as a projection error, not a rollback.
- `src/graph/journal.ts` added to `PROTECTED_FILES`. Every remaining test importer (16 files) is an allowlisted persistence-subject/fixture entry with its reason repeated as a comment at the import. `tests/harness/no-kernel.test.ts` now asserts the attempt module's import surface is the engine handle rather than the journal. `init.ts` remains the only non-`src/graph/` importer of `journal`/`lock`/`legacy`/`storage`, as the recorded ADR-0017 bootstrap entry.
- Focused test added in `tests/harness/attempt-persistence.test.ts`: the engine cycle writes the ledger at the canonical path and reads it back without a caller-supplied path.
- Consequence noted, not a blocker: `src/graph/epistemic-graph.ts` already imported the notice adapter for the invalidate banner, so the adapter now importing the engine handle makes that pair an import cycle. Node and the built CLI resolve it; a future split of the banner emission would remove it.
- Verification: `npm run typecheck:src` clean; `npm run test:arch` 26/26 green; `npx vitest run tests/harness tests/adapters tests/scenarios tests/cli/doctor.test.ts tests/cli/merge-check.test.ts --maxWorkers=4 --testTimeout 15000` 181/181 green; `npx vitest run tests/graph --maxWorkers=4 --testTimeout 15000` 279/279 green; `npm run build` then the built CLI `init` + `doctor --format json` on a temp root report the graph readable.
