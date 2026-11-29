# Spec: Give the Epistemic Graph Engine its interface

Status: resolved

## Problem Statement

The Epistemic Graph Engine — which the Release Compatibility Contract (issue 06) declares
"the deep public graph module" — has never been given its interface. The event dialect,
state derivation, frontier semantics, projection renderers, and the `GraphStorage` facade
all live in one overloaded module, causing a three-file import cycle and byte-for-byte
duplicated fold logic in the engine's own facade class. CLI commands and a dozen other
consumers import storage internals directly, and the CLI workspace resolver hands every
command two independent handles over the same Storage Root, each backed by its own driver,
with no shared coordination. Anyone changing frontier semantics, event folding, or
projections must know which of two implementations they are touching, and callers routinely
reach past the public interface into locking machinery.

## Solution

Deepen the existing `EpistemicGraph` class into the single public interface of the Epistemic
Graph Engine, absorbing the write, projection, and atomicity paths it previously lacked.
Pure graph domain logic moves to a dependency-free domain module inside the graph package,
breaking the import cycle and collapsing the duplicated logic. The CLI workspace resolver
returns exactly one engine handle, and every external consumer of storage internals is
migrated to the public interface or the domain module (the `init.ts` bootstrap and the
seams tracked as follow-ups 07–09 excepted — ADR-0017). Recorded as ADR-0017.

## User Stories

1. As a CLI command author, I want a single workspace handle exposing status reads, curated
   mutations, event access, and projection regeneration, so that I never have to know which
   of two handles to use or import graph internals.
2. As a maintainer of frontier semantics, I want the frontier/terminal logic to exist in
   exactly one place, so that a change cannot silently diverge between the engine facade
   and the storage module.
3. As a maintainer of event folding, I want one `applyEvents` implementation, so that the
   event log is folded identically no matter which caller replays it.
4. As a maintainer of the graph package, I want the import cycle between recovery, storage,
   and the storage driver eliminated, so that the dependency graph of the engine is acyclic.
5. As a consumer needing atomic multi-event writes (merge reconciliation, multi-agent
   delta application, merge sync), I want a purpose-built batch operation on the public
   interface that holds the storage lock internally, so that my write is atomic without me
   importing lock primitives.
6. As a CLI command author, I want workspace resolution to happen exactly once per
   invocation, so that two resolution paths can never disagree about the Storage Root.
7. As a test author, I want to exercise command behavior through the CLI runner and engine
   behavior through the public interface, so that storage refactorings do not break
   unrelated command tests.
8. As a reader of the Release Compatibility Contract, I want the engine's public surface
   to match the documented contract, so that `EpistemicGraph` is the deep module the
   contract already promises.
9. As a future contributor, I want the migration to be incremental with old and new paths
   coexisting, so that each command port is a small, reviewable, revertible change.
10. As a release manager, I want no contract member's behavior to change, so that the
    refactor ships without a major version bump.
11. As an agent navigating the codebase, I want the domain module to be a leaf with no
    dependencies on the storage driver or recovery, so that understanding events, frontier,
    or projections does not require understanding locking.
12. As a maintainer of projection rendering, I want renderers owned by the domain module,
    so that index and card rendering follow the same canonical-record rules everywhere.

## Implementation Decisions

- Interface owner: the existing `EpistemicGraph` class is deepened to be the sole public
  interface, per ADR-0017 and contract issue 06. A new Workspace service module was
  considered and rejected as a second center of gravity.
- Domain split: pure domain logic — event schema, event folding, frontier/terminal
  semantics, and projection renderers — moves to a single domain module inside the
  graph package that is free of storage, locking, and recovery dependencies. zod and
  the canonical core schemas/types (nodes, edges) count as allowed dependencies of
  that module. Decision (review disposition 2026-09-13): code stands — the schemas
  are the canonical definitions (single source of truth since followups 03), so
  importing them is the intended direction, not a leaf violation.
- Increment (a) is internal to the graph package: only the storage module, the storage
  driver, journal recovery, and the engine facade repoint to the domain module. No external
  importer changes in this increment. Completion predicate: zero import cycles inside the
  graph package, duplicated fold logic deleted, suite green.
- Increment (b): the CLI workspace resolver returns the environment and the engine handle
  only. All external importers of storage internals — roughly eighteen source files across
  CLI commands, adapters, gates, harness, merge, multi-agent, and teaching, plus the test
  suite — are repointed to the public interface or the domain module, ported incrementally
  per command with old and new paths coexisting (expand-contract). The residual storage
  handle is dropped only when no consumer remains.
- Raw-state read: `GraphBatch.readRawState()` is part of the engine's read surface, added by
  followups ticket 07 so `merge-sync` can patch host-owned `STATE.yaml` fields without losing
  their original formatting. Decision (review disposition 2026-09-13): code stands — story 1's
  "status reads" and ADR-0017's "absorbing the write, projection, and atomicity paths" cover it;
  no new spec surface beyond this note.
- Atomicity: the three external atomic writers gain a purpose-built batch operation on the
  public interface that acquires the storage lock internally. Raw lock and transaction
  primitives are not exposed. Absorbing the callers' logic into the graph package was
  considered and deferred (see Further Notes). Decision (review disposition 2026-09-13):
  code stands — the all-or-nothing unit is the canonical event append; projections are
  derived and rebuildable, so a projection failure after the append surfaces as a
  recoverable projection error rather than rolling events back (documented on
  `GraphBatch.batch`). Story 5's "atomic" reads at the canonical-record level.
- `GraphStorage` remains as a private implementation module inside the graph package; it is
  not exported from the package entry, and its only importer outside the graph package is the
  `init.ts` bootstrap exception recorded in ADR-0017.
- The two-driver divergence risk disappears structurally: only the engine creates storage
  drivers after migration.
- The import cycle is treated as a locality defect, not a release blocker.

## Testing Decisions

- Good tests exercise external behavior only: CLI behavior through the runner entry with
  injected cwd and streams, engine behavior through the public interface (`open` on a real
  temp root, or the in-memory factory). No new test imports the storage module or the
  storage driver.
- Increment (a) is verified by the existing suite staying green plus targeted tests of event
  folding and frontier semantics through the domain module's consumers.
- Increment (b) is verified command-by-command: each ported command's existing tests stay
  green at the CLI seam without modification, proving behavior preservation.
- The batch atomicity operation gets tests covering concurrent-writer serialization and
  partial-failure atomicity through the public interface.
- Prior art: the CLI test suite already drives the runner entry with injected streams; graph
  and gate tests already construct real storage roots in temporary directories.

## Out of Scope

- A public test-seeding API (`seedEvents`/`readEvents` on the package entry) — deferred to a
  follow-up.
- Absorbing merge reconciliation or multi-agent delta logic into the graph package as domain
  operations.
- Any change to the on-disk hybrid layout (state file, event log, index) governed by ADR-0002.
- Any change to Release Compatibility Contract membership or semantics.
- Wholesale migration of the full test suite to new seams beyond the per-command pairing.
  Decision (review disposition 2026-09-13): superseded — tests migrated alongside the
  commands they cover in three batches (`30b7bd8`/`d097d31`/`2520f0f`) per ticket 06;
  the two framed-byte sites stay persistence-layer imports with recorded reasons
  (followups 01 allowlist).
- The CLI argument-parsing consolidation and node-type unification surfaced by the same
  architecture review (independent candidates).

## Verification (2026-11-23)

Closed. Domain split, atomic batch, and single-handle workspace are implemented, and the package
boundary now closes at the ADR-0017 protected triple (`storage.ts`, `storage-driver.ts`, graph
barrel) rather than at "zero imports of any internal". `src/graph/index.ts` re-exports no storage
internals; `src/cli/commands/init.ts` is the recorded bootstrap exception; `tests/graph/storage.test.ts`
is the module-subject exception; `tests/architecture/engine-only-imports.test.ts` enforces both and
is green. Residual `lock`/`journal`/`legacy` source seams are tracked as `graph-engine-followups`
07–09. The 2026-09-30 verification (core implemented; a `narrate.ts` barrel import found and fixed)
stays recorded in engine-interface issue 08.

## Further Notes

- Decisions were reached through a validated grilling session and recorded in
  ADR-0017 (`docs/adr/0017-epistemic-graph-as-sole-public-interface.md`), which is the
  authoritative record of the rejected alternatives (new Workspace module, dissolving
  `GraphStorage`, exposing lock primitives, absorbing caller logic into the graph package).
- Architecture-review context: the overload of the storage module and the duplicated fold
  logic were surfaced by a knowledge-graph build and a codebase deepening survey; the
  survey's other candidates remain open and untracked.
