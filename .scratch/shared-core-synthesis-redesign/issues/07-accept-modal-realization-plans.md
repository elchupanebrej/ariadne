# 07: Accept complete modal and source realization plans

Status: resolved
Blocked by: 06-accept-consistent-shared-core
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#1-immutable-objects-and-schemas)
Traceability: D07, D08, D10, D11; AC07, AC08, AC10, AC11 ([acceptance oracles](../defect-coverage.md))

## What to build

Accept canonical bodies, executable responsibility boundaries, full modes/predicates, source recipes and capability contracts without heuristic arbitration.

## Acceptance criteria

- [x] Prepare and accept an external CompositionPlan over the accepted common core, source obligations and complete support/context evidence; pending proposals are not compiler authority.
- [x] Specify canonical bodies or justified exemplars, executable single-responsibility bundle boundaries, typed contracts, dependency kinds, assets and rich capability/runtime metadata.
- [x] Provide a source realization recipe for every source skill version, conserving ordering/branches, exceptions, mode bindings, context and source-specific deltas; unsupported obligations block acceptance.
- [x] Represent modes with complete invariant/mode bodies, typed parameters, predicate AST, explicit defaults/overlap rules and prohibited combinations; a mode-label list alone is rejected.
- [x] Missing predicate facts yield unknown/checkpoints and cannot waive gates; arbitrary code evaluation and hidden natural-language condition inference are disallowed.
- [x] Require accepted rationale for composing, preserving or excluding each relevant practice; no source-priority, keyword/polarity or strictness heuristic supplies semantic authority.
- [x] Accept a mode-plan update only when all retained mode behavior remains represented; expose missing body/constraint and contradictory binding errors before compilation.

## Verification

Verified via `tests/evolution-lab/composition-modal-plans.test.ts` (5/5 tests passing) and `npm run test:arch` (2/2 invariants passing):
1. Predicate AST validation and 3-valued Kleene evaluation (`true | false | unknown`), rejecting arbitrary code/scripts.
2. Request preparation covering all 53 source skills, bundles, modes, and practice dispositions with deterministic pagination.
3. Strict checks on bundle acyclic dependencies, complete mode bodies (rejecting label-only lists), and mandatory source obligation coverage.
4. Stage S04 acceptance transitioning status to ready for S05 Compilation.
5. CLI commands `compose prepare S04`, `compose show <reqId>`, `compose submit <submission>` working end-to-end.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

