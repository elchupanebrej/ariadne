# 04: Audit atomicity, independence and semantic coverage

Status: ready-for-agent
Blocked by: 03-accept-source-atomization
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D03, D04, D25; AC03, AC04, AC25 ([acceptance oracles](../defect-coverage.md))

## What to build

Advance only after accepted within-source independence and complete obligation coverage; splits and negative/uncertain audits reopen required work.

## Acceptance criteria

- [ ] Prepare an external basis audit that covers every source unit and proposed atom, including normative prose and exceptions outside skill entry files.
- [ ] Require responsibility/split rationale and a removal witness for each accepted atom; category labels, short files or a whole skill description do not prove atomicity.
- [ ] Require complete within-source non-redundancy and whole-source meaning coverage; expected overlap between sources is left for shared-core classification rather than blocking this stage.
- [ ] Keep byte conservation and semantic coverage separate: preserved remainder does not discharge an unmapped normative obligation.
- [ ] Negative or uncertain findings prepare explicit split/merge/coverage repairs and keep the stage incomplete; no renderer repairs semantics automatically.
- [ ] Changing an atom or audited set invalidates the relevant audit/result root; only exact unchanged audit units may be reused, and set completeness is rechecked.
- [ ] Demonstrate through the public loop that a redundant or uncovered fixture cannot proceed, while a fully justified fixture yields an AcceptedBasis reference.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

