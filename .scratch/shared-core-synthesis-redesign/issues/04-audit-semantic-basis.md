# 04: Audit atomicity, independence and semantic coverage

Status: resolved
Blocked by: 03-accept-source-atomization
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D03, D04, D25; AC03, AC04, AC25 ([acceptance oracles](../defect-coverage.md))

## What to build

Advance only after accepted within-source independence and complete obligation coverage; splits and negative/uncertain audits reopen required work.

## Acceptance criteria

- [x] Prepare an external basis audit that covers every source unit and proposed atom, including normative prose and exceptions outside skill entry files.
- [x] Require responsibility/split rationale and a removal witness for each accepted atom; category labels, short files or a whole skill description do not prove atomicity.
- [x] Require complete within-source non-redundancy and whole-source meaning coverage; expected overlap between sources is left for shared-core classification rather than blocking this stage.
- [x] Keep byte conservation and semantic coverage separate: preserved remainder does not discharge an unmapped normative obligation.
- [x] Negative or uncertain findings prepare explicit split/merge/coverage repairs and keep the stage incomplete; no renderer repairs semantics automatically.
- [x] Changing an atom or audited set invalidates the relevant audit/result root; only exact unchanged audit units may be reused, and set completeness is rechecked.
- [x] Demonstrate through the public loop that a redundant or uncovered fixture cannot proceed, while a fully justified fixture yields an AcceptedBasis reference.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implementation Notes

- Implemented `prepareBasisAuditRequest`, `showBasisAuditRequest`, `submitBasisAudit`, and `continueBasisAudit` in `src/evolution-lab/composition/basis-audit.ts`.
- S02 basis audit request packages full scope including all S01 accepted atoms, all source obligations, and non-skill source units from inventory (rules, support assets, commands, configs).
- Enforces strict validation on responsibility rationale and removal witnesses: rejects category labels ("Contracts", "workflow category"), short file excuses, and trivial/tautological removal statements.
- Enforces within-source non-redundancy: within-source redundancy reports failure/repair, while cross-source overlap is permitted and preserved for S03 relations.
- Distinguishes byte conservation from semantic coverage: rejects discharging mandatory normative obligations through remainder without an accepted covering atom.
- Negative or uncertain findings prepare explicit `semantic-repair` obligations and halt stage advancement (`stage_status: "incomplete"`).
- Successfully validated full submissions advance to immutable `AcceptedBasis` stored in CAS, populate `stage_roots.S02`, set `stage = "S02"`, and prepare the S03 relations comparison request.
- Changes or supersessions in S01 automatically invalidate downstream `stage_roots.S02` and `stage_roots.S02_accumulated`.
- CLI commands `compose prepare --stage S02`, `show`, `submit`, and `continue` fully wired and verified with JSON output and contract-aligned exit codes (2, 3, 4).
- Verified with targeted test suite `tests/evolution-lab/composition-basis-audit.test.ts` (6/6 passing) and ADR-0017 architectural invariant suite `npm run test:arch` (2/2 passing).
