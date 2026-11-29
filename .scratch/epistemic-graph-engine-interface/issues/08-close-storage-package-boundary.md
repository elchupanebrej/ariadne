# 08: Close the storage package boundary

**What to build:** Storage internals are no longer importable from outside the graph module: every CLI command, test seed, and non-CLI consumer reaches storage only through the public workspace handle and the batch API. No behaviour change for callers; the full suite stays green.

*(Closed at the re-scoped predicate below: protected triple plus two recorded exceptions. The three residual source seams are follow-ups 07–09, per ADR-0017.)*

**Blocked by:** None (can start immediately).

Status: resolved

- [x] Zero non-allowlisted importers of the protected triple (`storage.ts`, `storage-driver.ts`, graph barrel) — enforced by `tests/architecture/engine-only-imports.test.ts`, allowlist exactly `init.ts` (bootstrap) and `tests/graph/storage.test.ts` (subject)
- [x] `npm run typecheck:src` clean and the verification pair green (`typecheck:src`, `test:arch`); the recorded targeted runs (`tests/graph`, `tests/cli`, `tests/core`) stay green as before
- [x] Residual `lock`/`journal`/`legacy` source seams tracked as follow-ups 07–09 in `.scratch/graph-engine-followups/issues/`, not left implicit

## Implementation (2026-09-30)

**Verdict: ADR-consistent subset implemented; the closure predicate stops at an owner decision.**

Closed ADR-consistently:
- `src/graph/index.ts` no longer re-exports storage internals. Dropped re-exports: `storage`,
  `storage-driver`, `lock`, `journal`, `legacy`, `recovery` (per ADR-0017: `GraphStorage` is a
  private implementation module not exported from the package entry; raw lock/transaction
  primitives are not public). Kept: `domain`, `epistemic-graph`, `integrity`, `derivation`,
  `invalidation`, `traversal`, `report-engine`, `narrative-engine`, `migration`, `capacity`.
  The barrel has zero importers (grep over `src/`, `tests/`, `scripts/`), so no caller changes.
- `tests/architecture/engine-only-imports.test.ts` gained a guard asserting the barrel stays free
  of storage-internals re-exports, so the boundary cannot regress silently.
- Non-allowlisted importers of the protected triple (`storage.ts`, `storage-driver.ts`, barrel):
  zero. The existing invariant is green and the allowlist is untouched (`init.ts`,
  `tests/graph/storage.test.ts`).

Verification: `tsc --noEmit` clean; `tests/architecture/` 2/2; `tests/graph/` 215/215;
`tests/cli/` 283/283 (first run: 7 built-executable spawn timeouts — the recorded WSL
load-flake class from issue 07, all green on rerun); `tests/core/` 188/188. Full-suite run
skipped per orchestrator instruction (`eval/**` zero-test noise); AC 2 therefore holds only at
the prescribed targeted scope and is left unchecked.

Unresolved predicate (owner decision, deliberately not guessed): AC 1 "zero external importers
of storage internals (lock/journal/driver/legacy modules)" cannot hold as written without
breaking recorded decisions. Three classes remain:
1. `src/cli/commands/init.ts` — the ADR-0017-sanctioned bootstrap exception (`GraphStorage`
   paths, `withRootLock`, `resetCanonicalAuthority`, `stageAndSwapProjection`,
   `assertNotLegacyWorkspace` before any engine handle can exist). Closing it requires either an
   ADR-0017 amendment or a new public bootstrap API; both are outside this ticket's mandate.
2. Persistence-subject tests and followups-01 recorded-reason sites (`tests/graph/journal.test.ts`,
   `tests/graph/lock.test.ts`, `tests/graph/crash-recovery.test.ts`, `tests/benchmarks/generator.ts`,
   `tests/cli/merge-check.test.ts`, and sibling scenario tests). "Zero" would forbid importing the
   module in the very tests whose subject is that module; followups 01 already sanctions these.
3. Source deep-importers of journal/legacy helpers with no supported API substitute:
   `src/harness/attempt.ts` (attempt ledger via `executeWriteCycle`/`readAttemptEvents`),
   `src/adapters/gsd/operational-notice.ts` (`executeWriteCycle`), `src/merge/three-way.ts`
   (`createFramedRecord`), and the `assertNotLegacyWorkspace` mutation guard in `edge`, `gate`,
   `invalidate`, `node`, `supersede`, `waive`. Routing these behind the engine needs new public
   surface (attempt-ledger ops, notice writes, receipt framing, legacy guard) or changes error
   ordering (behaviour change), which the spec defers or forbids here.

Owner question: (a) record init.ts's raw persistence imports as a permanent allowlist entry in
ADR-0017 (or add a sanctioned bootstrap API), and (b) re-scope AC 1 to "zero non-allowlisted
importers of `storage.ts`/`storage-driver.ts`/barrel" (true and now enforced) plus the recorded
persistence-subject exceptions — or schedule the class 3 migrations as a follow-up ticket.

## Comments

Resolved 2026-11-23 by owner decision, no code change.

- **(a) init.ts stays a permanent allowlist entry.** ADR-0017 now records the bootstrap exception
  as part of the interface decision (root resolution, root lock, legacy guard, canonical-authority
  reset, and projection swap all precede any engine handle). A public bootstrap API was rejected:
  it would expose the same raw persistence to the same one caller under a new name.
- **(b) AC 1 re-scoped** to the protected triple, which is true and enforced. "Zero importers of
  every internal" was rejected because it forbids the module in tests whose subject it is, and
  because three source seams have no sanctioned substitute yet.
- **Correction to the 2026-09-30 note:** the residual source class is 11 files, not 4 + the
  `assertNotLegacyWorkspace` guards. `src/cli/commands/template.ts` (legacy guard) and
  `src/cli/commands/doctor.ts` (`readFramedRecords`) were missing from class 3. Grouped by seam:
  `assertNotLegacyWorkspace` in `edge`, `gate`, `invalidate`, `node`, `supersede`, `waive`,
  `template` (7); `createFramedRecord`/`readFramedRecords` in `merge/three-way.ts`,
  `cli/commands/doctor.ts` (2); `executeWriteCycle`/`readAttemptEvents`/`appendNoticeRecord` in
  `harness/attempt.ts`, `adapters/gsd/operational-notice.ts` (2); `init.ts` (allowlisted).
- **Follow-ups filed** (`.scratch/graph-engine-followups/issues/`): `07-legacy-guard-seam`,
  `08-framed-record-seam`, `09-attempt-and-notice-write-cycle`. Each closes its seam on the public
  handle and then adds its module to the protected set in `engine-only-imports.test.ts`.
- Persistence-subject test imports (`journal`, `lock`, `crash-recovery`, `migration`, and the
  scenario suites) remain unguarded and unallowlisted while those modules stay outside the
  protected set; when a module joins the protected set, each remaining site records its reason at
  the import, as follow-ups 01 did for the framed-byte sites.
- Verification: `npm run typecheck:src` clean; `npm run test:arch` green. No `src/` or `tests/`
  change, so the 2026-09-30 targeted results (`tests/graph`, `tests/cli`, `tests/core`) stand. Full
  suite not re-run (recorded WSL parallel-load flake class; `eval/**` zero-test noise).
