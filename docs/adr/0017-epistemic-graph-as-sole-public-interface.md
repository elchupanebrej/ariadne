# EpistemicGraph as the sole public interface of the Epistemic Graph Engine

## Status

accepted

## Context and decision

`src/graph/storage.ts` had accumulated the event dialect (`GraphEventSchema`), state derivation
(`stateForGraph`), frontier semantics (`isFrontierNode`/`isTerminalNode`), projection renderers
(`renderIndex`/`renderCard`), and the `GraphStorage` facade in one module, causing a three-file
import cycle (`recovery → storage → storage-driver → recovery`) and byte-for-byte duplicated
fold logic in `epistemic-graph.ts`. Meanwhile `resolveCliWorkspace` handed every CLI command two
independent handles over the same Storage Root — a `GraphStorage` and an `EpistemicGraph`, each
backed by its own driver — and 18 source files plus 32 test files imported `graph/storage.js`
internals directly.

Rather than introducing a new Workspace service module, we deepened the existing
`EpistemicGraph` to be the single interface of the Epistemic Graph Engine, absorbing the
write/projection/atomicity paths it previously lacked. This executes the Release Compatibility
Contract (issue 06), which already declares `EpistemicGraph` "the deep public graph module"
whose "constructor, storage driver, concrete storage classes, and storage paths are
implementation details," rather than adding a second center of gravity.

The refactor lands as two sequenced increments:

- **(a) Domain split (internal to `src/graph/`).** Pure domain logic — event schema,
  `applyEvents`, frontier/terminal semantics, renderers — moves to
  `graph/domain.ts`, free of storage/locking/recovery dependencies (zod and the
  canonical core schemas/types count as allowed). `storage.ts`, `storage-driver.ts`,
  `recovery.ts`, and `epistemic-graph.ts` import it; the cycle breaks and the duplicated
  `applyEvents`/`edgeKey`/state-fold logic is deleted. No external importer changes.
  Completion predicate: zero import cycles inside `graph/`, duplicate logic removed, suite green.
- **(b) Workspace handle (external migration).** `resolveCliWorkspace` returns
  `{ environment, graph }`; all external importers of `graph/storage.js` repoint to
  `EpistemicGraph` or the domain module, ported incrementally per command with old and new
  paths coexisting (expand-contract: the `storage` field is dropped only when no consumer
  remains). Tests migrate only alongside the command they cover; a full test-seam API
  (`seedEvents`/`readEvents`) is deferred to a follow-up.

## Consequences

- **Atomicity is curated, not exposed.** The three external atomic writers
  (`merge/reconcile`, `multiagent/delta`, `cli merge-sync`) gain a purpose-built batch
  operation on `EpistemicGraph` that holds the storage lock internally. Raw
  `withLock`/`transaction` are not part of the public interface. Rejected alternatives:
  exposing lock primitives (leaks locking semantics through the interface) and absorbing
  the reconcile/delta logic into `graph/` (a separate large refactor with no current need;
  revisit if new external atomic writers appear).
- **`GraphStorage` remains** as a private implementation module inside `src/graph/`
  (contract issue 06 already keeps it out of the public allowlist); its deletion was
  considered and rejected since the curated-mutation surface belongs on `EpistemicGraph`.
- **The two-driver divergence risk disappears** structurally: once commands stop
  constructing their own `GraphStorage`, only `EpistemicGraph` creates drivers.
- **The external boundary closes at a protected triple, not at "zero imports".** The
  closure predicate for increment (b) is *zero non-allowlisted importers of
  `storage.ts`, `storage-driver.ts`, and the graph barrel*, enforced by
  `tests/architecture/engine-only-imports.test.ts`. The allowlist is exactly two permanent
  entries: `src/cli/commands/init.ts` (bootstrap must resolve the root, take the root lock,
  run the legacy guard, reset canonical authority, and swap the projection before an engine
  handle can exist) and `tests/graph/storage.test.ts` (the module is its subject).
  "Zero importers of every storage internal" was rejected as the predicate because it
  forbids importing `lock`/`journal`/`legacy` in the very tests whose subject is that
  module, and because three residual source seams — the legacy-workspace guard, framed
  record read/write, and the attempt/notice write cycle — have no sanctioned public
  substitute yet. Those seams are tracked as follow-ups (`graph-engine-followups` 07–09);
  each migration adds its module to the protected set rather than re-opening this ADR.
- **The import cycle is treated as a locality defect, not a blocker** — the system works
  today; the domain split fixes it as a side effect rather than as an emergency.
