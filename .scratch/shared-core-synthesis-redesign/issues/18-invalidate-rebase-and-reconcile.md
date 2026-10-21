# 18: Invalidate, rebase and reconcile complete generations

Status: resolved
Blocked by: 13-verify-source-realization-fidelity
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D06, D17, D19, D24; AC06, AC17, AC19, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Source/judgment/rubric changes invalidate exact dependent closures; atom additions reopen set coverage; source deletions preserve other memberships; explicit rebase and one-shot/resume converge.

## Acceptance criteria

- [x] Track immutable result dependencies and complete-set roots so changes to source spans/context, accepted verdicts, mode/asset/compiler versions, tasks/rubrics, trust or approval policy invalidate the exact dependent closure.
- [x] A changed common body invalidates both source realizations/fidelity evidence and dependent workflow/navigation/approval, while a navigation renderer-only change preserves unaffected source semantics.
- [x] Adding an atom reopens full relation and set-level coverage even if old individual pair receipts are reused; source revision rebinding cannot silently relabel old semantic evidence.
- [x] Deleting a source skill removes only its realization/membership and retains common definitions still used elsewhere; source additions and identical matches outside pending pages remain represented.
- [x] Provide explicit run rebase against a new pinned generation, prepare changed obligations and reject stale/conflicting run submissions rather than merging mutable live state.
- [x] One-shot and multi-batch resumed runs with identical accepted inputs converge on identical complete index/artifact memberships and no fabricated lineage reassignment.
- [x] Preserve old immutable generations/receipts on invalidation and prevent superseded/revoked evidence from resurrecting current approval or authorizing fresh loads.

## Resolution map

1. `composition/invalidation.ts` records immutable digest-to-input edges and computes transitive result closures; `store.ts` captures S00–S12 root dependencies. `atomization.ts` binds each accepted skill verdict to its pinned source ref, exact source span, file context and atomization root. `composition-plan.ts`, `bundle-compilation.ts`, and `coordinator.ts` bind mode/asset/compiler, task/fixture/checker/rubric, host/trust, receipt and approval-policy inputs. Covered by `composition-atomization.test.ts`, `composition-bundle-compilation.test.ts`, and `composition-invalidation.test.ts`.
2. The dependency chain from S04 through S05–S12 invalidates realization, fidelity, workflow, trial, selection, navigation, approval and activation descendants when the common accepted body changes. A renderer-only seed removes S10–S12 and retains source roots. Covered by `composition-invalidation.test.ts` and the shared-body loader assertions in `composition-source-realizations.test.ts`.
3. `relations.ts` hashes the full sorted atom set into the relation scope and creates a set-level obligation separately from reusable pair receipts. Rebase creates a fresh scope and pending set obligation. Source revision checks reject stale semantic verdicts. Covered by `composition-invalidation.test.ts`, `composition-relation-scope.test.ts`, and `composition-source-realizations.test.ts`.
4. Realization compilation is derived from the complete accepted S01 membership and rejects inventory mismatches until reconciliation; recipes and bundle references are validated before emission, preserving common definitions still referenced by retained skills. Partial atomization accumulates accepted skills across submissions. Covered by `composition-atomization.test.ts` and `composition-source-realizations.test.ts`.
5. `compose rebase` and `rebaseComposition` pin the requested base, invalidate old-base descendants, reopen S03 obligations, clear approval/activation, and reject stale requests. Covered through the public CLI in `composition-invalidation.test.ts`.
6. Per-skill verdict refs and canonical complete source realization sets keep accepted membership independent of batch ordering; the new one-shot versus reverse-order resumed-batch case asserts the same complete S01 root, and deterministic compilation asserts the same artifact set and source identities. Covered by `composition-atomization.test.ts` and `composition-source-realizations.test.ts`.
7. Invalidation removes current aliases while retaining CAS objects and invalidation records; rebase deactivates the candidate and supersession changes verdict identity and invalidates dependent roots. Covered by `composition-invalidation.test.ts` and `composition-atomization.test.ts`.

Verification: targeted composition tests passed (5 files, 26 tests); source-rebinding and expanded invalidation tests passed (2 files, 12 tests); final atomization/convergence rerun passed (1 file, 5 tests); `npm run test:arch` passed (2 tests). `npm run typecheck` remains red on existing repository diagnostics documented in the implementation report; none point to the new invalidation module or added tests.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

