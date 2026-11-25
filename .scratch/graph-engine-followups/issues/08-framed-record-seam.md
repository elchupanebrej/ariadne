# 08 — Close the framed-record seam

**What to build:** framed-record read and write move behind the engine handle, so `doctor` and three-way merge stop importing `graph/journal.js` framing helpers. `journal` itself stays outside the protected set until the last source site (ticket 09) migrates.

**Blocked by:** None — can start immediately.

Status: resolved

- [x] A read-only engine method returns the persisted framed records the doctor repair check needs (`readFramedRecords` site in `src/cli/commands/doctor.ts`) without the caller passing a journal path it derived itself
- [x] Framing for the merge suffix (`createFramedRecord` site in `src/merge/three-way.ts`) is reachable through the public interface — a batch/merge-facing operation, not a raw framing export
- [x] Neither `doctor.ts` nor `three-way.ts` imports `graph/journal.js`; `init.ts` keeps its direct import (ADR-0017 bootstrap allowlist)
- [x] `npm run typecheck:src` and `npm run test:arch` green; `tests/cli/doctor.test.ts`, `tests/cli/merge-check.test.ts`, `tests/cli/merge.test.ts`, `tests/cli/merge-resolve.test.ts` green unchanged

## Notes

The doctor site reads already-persisted bytes to decide whether a repair is needed; the merge site frames events it is about to append. They are the read and write halves of the same framing concern, which is why they land together. Do not expose `FramedRecord` internals as a public type if a narrower return shape (valid records plus diagnostics) covers the doctor check.

`tests/benchmarks/generator.ts` and `tests/cli/merge-check.test.ts` stay legitimate persistence-layer imports with their followups 01 reasons; they are not part of this ticket.

`journal` protection: ticket 09 flips it once `harness/attempt.ts` and `adapters/gsd/operational-notice.ts` no longer import it, and records reasons for the persistence-subject tests.

## Comments

Resolved 2026-11-25.
- Read half: `EpistemicGraph.readFramedRecords()` returns `{ sequence, payload }` summaries for the canonical journal; the doctor check calls it on a handle opened at the resolved storage root and no longer derives a journal path for the read (the `stat` presence probe stays, so a missing graph is still reported as `Graph missing` with exit 2). `FramedRecord` internals are not exposed.
- Write half: `EpistemicGraph.frameMergeEvents(events, startSequence)` frames the merge suffix as canonical journal lines; `three-way.ts` calls it instead of importing `createFramedRecord`. It is a static merge-facing operation because three-way merge runs on branch text before a handle exists.
- `src/cli/commands/doctor.ts` and `src/merge/three-way.ts` import nothing from `graph/journal.js`; `init.ts` keeps its direct import. `journal` stays outside `PROTECTED_FILES` until ticket 09.
- Focused test added in `tests/graph/active-persistence.test.ts` (records readable after a mutation, merge suffix framing verifies as a frame, in-memory handle rejects the read).
- Verification: `npm run typecheck:src` clean; `npm run test:arch` 26/26 green; `npx vitest run tests/cli/{doctor,merge,merge-check,merge-resolve}.test.ts tests/graph/active-persistence.test.ts --maxWorkers=2 --testTimeout 30000` 53/53 green.
