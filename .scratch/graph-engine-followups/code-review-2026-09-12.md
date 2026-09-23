# Whole-branch code review: Epistemic-Graph-Engine interface

Date: 2026-09-12. Scope: `git diff 09d0e88...2b15933` (three-dot) — 16 commits,
tickets 01–07 (`50850cd`…`2b15933`), 71 files, +3039/−1953.

Out of scope (newer commits on the branch, not reviewed here):
`9eb3577`, `e53e02a`, `211d985` (CI portability / batch projection / worktree bytes).

Spec sources: `.scratch/epistemic-graph-engine-interface/spec.md`,
`docs/adr/0017-epistemic-graph-as-sole-public-interface.md`,
`.scratch/epistemic-graph-engine-interface/issues/01`–`07`.

Standards sources: `AGENTS.md`, `docs/agents/domain.md`,
`docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`,
plus the Fowler smell baseline (judgement calls only; repo standards override).

## Standards

## (a) Documented standards — no hard violations
- `AGENTS.md` § Documentation language: no non-English docs/artifacts added; comments, names, receipts all English.
- `docs/agents/issue-tracker.md` § Conventions / Wayfinding: diff touches no `.scratch/` paths; no combined-tickets file, `Status:`/`Comments`/`Blocked by:` untouched.
- `docs/agents/triage-labels.md` table (5-role vocabulary): no labels added or renamed.
- `docs/agents/domain.md` § File structure: single-context layout preserved — no `CONTEXT-MAP.md`, no `src/<context>/docs/adr/`; new `src/graph/domain.ts` stays inside existing context.
- `docs/agents/domain.md` § Use glossary's vocabulary + Flag ADR conflicts: terminology (`Storage Root`, `Canonical Record`/`canonical records`, `Derived Projection`/`projections`) matches `CONTEXT.md`; `src/graph/storage.ts` header and `tests/architecture/engine-only-imports.test.ts` explicitly cite and enforce ADR-0017 (sole-interface + domain split), no silent override.

## (b) Smell baseline — judgement calls only, standard wins on conflict
- Possible Shotgun Surgery: one logical change (engine handle) edits 71 files (`resolveCliWorkspace` → every CLI/test importer). Gathered per ADR-0017 expand-contract, so accepted.
- Possible Duplicated Code — `src/graph/storage-driver.ts`: `readRawState` / `readCard` / `listCards` repeat `try { readFile/readdir } catch (e) { if code==="ENOENT" return null/undefined/[]; throw }`.
- Possible Repeated Switches on `GraphEvent.kind`: `if (event.kind === "node") ... else if (event.tombstone)` recurs in `src/graph/domain.ts:applyEvents`, `src/graph/epistemic-graph.ts:batch()` (`parsed.flatMap((event) => event.kind === "node" ? ...`), `src/merge/reconcile.ts`.
- Possible Mysterious Name / Duplicated Code: two edge keys for one concept — `domain.ts: edgeKey` vs `delta.ts: edgeReceiptKey` (`"${edge.source}:${edge.type}:${edge.target}"`). Rename fixes collision but leaves divergent separators unexplained.

## Spec

(a) Missing / partial vs asked-for
- Wholesale test-seeding migration exceeds scope. Spec Out of Scope: "Wholesale migration of the full test suite to new seams beyond the per-command pairing." Diff migrates ~32 test files wholesale (tickets 06 batches `30b7bd8`/`d097d31`/`2520f0f`); ticket 06 AC "No test file imports storage internals" directly contradicts the spec line.
- Batch atomicity is partial vs story 5. Spec story 5: "I want a purpose-built batch operation ... so that my write is atomic"; ticket 02 AC: "Tests cover concurrent-writer serialization and partial-failure atomicity". Implemented guarantee covers only "the canonical event append is the all-or-nothing unit" (`epistemic-graph.ts` batch docs); "a projection failure after the append surfaces as a recoverable projection error rather than rolling events back" — projections are explicitly non-atomic.
- Domain leaf weaker than spec. Spec story 11: "I want the domain module to be a leaf with no dependencies on the storage driver or recovery"; Implementation Decisions: "moves to a single dependency-free domain module ... zod counts as an allowed dependency". `domain.ts` additionally imports `../core/schemas/edges.js`, `nodes.js`, `../core/types/nodes.js`. Passes ticket 01's narrower AC ("no dependency on the storage driver, recovery, or locking") but not the spec's "dependency-free (except zod)" line.

(b) Scope creep — not asked for
- Unrelated hardening rode along. Ticket 05 Comments: "worktree-manager.ts carries a pre-existing unrelated realpath/alias hardening change"; ticket 06 Comments: "worktree symlink/alias coverage, migration realpathSync/mockRestore robustness rode along". Nothing in spec/ADR/tickets 05-06 asks for `realpathSync.native` / alias-boundary logic.
- Cosmetic rename. `delta.ts` `edgeKey` → `edgeReceiptKey` (`0f1944e`); ticket 05 explicitly left it: "`delta.ts` keeps a colon-joined `edgeKey` ... left as-is". No spec/ADR line requests it.
- New byte-level public surface + path literals. Spec story 1 promises "status reads, curated mutations, event access, and projection regeneration"; ADR (b) promises "`{ environment, graph }`" plus batch. Diff adds `GraphBatch.readRawState()` / `StorageDriver.readRawState()/readCard()/listCards()` and hardcodes `join(storageRoot, "STATE.yaml"/"INDEX.md"/"cards")` in `merge-sync.ts`, replacing `storage.statePath/indexPath/cardsDirectory/graphPath`. Ticket 04 left "`"STATE.yaml"` path literal intimacy" as residual, not as a directive to hardcode.

(c) Looks implemented but wrong
- `InMemoryStorageDriver.readRawState()` returns `JSON.stringify(this.state)`, while filesystem returns raw file bytes. Ticket 07 purpose: "merge-sync ported off the raw `STATE.yaml` file read" so callers "can patch host-owned fields without losing their original formatting" (batch docs). The in-memory variant loses formatting and file-vs-object fidelity, so `patchStateJson` preservation behaviour diverges by driver.
- `preserveStableCards` semantics changed. Old code re-read the card file *after* `regenerateIndexUnlocked` and restored `before` when "after !== before && withoutRevisionDate(after) === withoutRevisionDate(before)". New code compares in-memory `renderCard(node)` to `before` and never re-reads the post-regen file — a driver write transform or normalization would now decide differently, violating story 10 ("no contract member's behavior to change").

## Summary

- Standards: 0 hard violations, 4 judgement-call smells — worst: the two divergent edge-key separators (`domain.ts` vs `delta.ts`) left unexplained.
- Spec: 8 findings (3 missing/partial, 3 scope creep, 2 looks-wrong) — worst: `preserveStableCards` no longer re-reads the post-regen card file, changing behaviour against story 10.
