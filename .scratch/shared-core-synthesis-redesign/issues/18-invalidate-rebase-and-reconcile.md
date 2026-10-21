# 18: Invalidate, rebase and reconcile complete generations

Status: ready-for-agent
Blocked by: 13-verify-source-realization-fidelity
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D06, D17, D19, D24; AC06, AC17, AC19, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Source/judgment/rubric changes invalidate exact dependent closures; atom additions reopen set coverage; source deletions preserve other memberships; explicit rebase and one-shot/resume converge.

## Acceptance criteria

- [ ] Track immutable result dependencies and complete-set roots so changes to source spans/context, accepted verdicts, mode/asset/compiler versions, tasks/rubrics, trust or approval policy invalidate the exact dependent closure.
- [ ] A changed common body invalidates both source realizations/fidelity evidence and dependent workflow/navigation/approval, while a navigation renderer-only change preserves unaffected source semantics.
- [ ] Adding an atom reopens full relation and set-level coverage even if old individual pair receipts are reused; source revision rebinding cannot silently relabel old semantic evidence.
- [ ] Deleting a source skill removes only its realization/membership and retains common definitions still used elsewhere; source additions and identical matches outside pending pages remain represented.
- [ ] Provide explicit run rebase against a new pinned generation, prepare changed obligations and reject stale/conflicting run submissions rather than merging mutable live state.
- [ ] One-shot and multi-batch resumed runs with identical accepted inputs converge on identical complete index/artifact memberships and no fabricated lineage reassignment.
- [ ] Preserve old immutable generations/receipts on invalidation and prevent superseded/revoked evidence from resurrecting current approval or authorizing fresh loads.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

