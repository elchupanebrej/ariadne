# 25: Verify the complete public process from empty candidate state

Status: ready-for-human
Blocked by: 24-retire-legacy-public-writers
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D01, D02, D03, D04, D05, D06, D07, D08, D09, D10, D11, D12, D13, D14, D15, D16, D17, D18, D19, D20, D21, D22, D23, D24, D25; AC01, AC02, AC03, AC04, AC05, AC06, AC07, AC08, AC09, AC10, AC11, AC12, AC13, AC14, AC15, AC16, AC17, AC18, AC19, AC20, AC21, AC22, AC23, AC24, AC25 ([acceptance oracles](../defect-coverage.md))

## What to build

Exercise the known-ground-truth overlap corpus with recorded external judgments through installed public seams; cover AC01–AC25, negative probes, missing evidence, resume, supersession and atomic failure recovery.

## Acceptance criteria

- [ ] Run the installed public composition/promotion/navigation seams on the small known-ground-truth two-source fixture from empty candidate state, without seeded atoms/classes/Thread.
- [ ] Use recorded external submissions to exercise deterministic prepare/submit/continue/replay only, clearly distinguishing replay from new semantic or empirical acceptance.
- [ ] Cover all AC01–AC25 with claim-appropriate positive and falsifying cases, including zero-overlap/below-Top-K pairs, 1/8 submissions, contradictory/foreign/stale verdicts, class triangles, lost modes and missing assets/core.
- [ ] Demonstrate actual shared-definition resolution, all source memberships and independent deltas, valid whole-topology synthesis, exact source-fidelity versus universal-quality tracks, and installed host handoff.
- [ ] Exercise incomplete evidence, absent/failing runners, unsupported ranks, malformed legacy imports, stale navigation, namespace drift and missing context without false approval or partial routes.
- [ ] Fault-inject materialization/activation/recovery and race activators/pinned readers through the same production authority; verify old/new commit-point truth and guarded rollback.
- [ ] Verify one-shot/resumed/replayed accepted inputs converge byte-for-byte and that source/judgment/rubric updates invalidate the intended closure.
- [ ] Keep existing prepared-Thread integration tests labeled as downstream navigation regressions; their green result cannot count as synthesis-from-originals acceptance.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Current checkpoint (2026-10-22)

The ticket25 fixture now packs and installs the package into a temporary consumer, imports the `ariadne-reasoning/evolution-lab` public subpath, and smoke-tests the installed `evolution-lab --help` command. With isolated snapshot storage, the fixture starts from two local source snapshots with only S00, sends a request-bound 1-of-8 S01 CLI submission and observes seven pending skills, then drives deterministic synthetic submissions through S01–S04 and public S05 compilation. It asserts the S00 result has no seeded atoms, classes, Thread, routes, or navigation projection; checks the overlap/partial split, separate independent extensions, quarantined mode conflict, source aliases and memberships, source-only ledger practice, malformed declaration, and archived script/binary/template assets. S06 uncertainty remains unaccepted; status remains incomplete, unapproved, and inactive. Candidate navigation and `compose seal` fail closed, and activation rejects before calling an adapter.

All submitted S01–S06 judgments are marked `synthetic_fixture_only` and refer to request-bound replay fixtures. This is protocol coverage, not new semantic acceptance, host execution, or clean-host handoff. Only the bounded fixture path above is covered; AC01–AC25 are not complete.

Remaining evidence before resolution:

- AC01 still needs the full missing-core publication block and a complete valid receipt set whose source, shared, workflow, and navigation outputs all resolve to one approved generation.
- AC02–AC05, AC07–AC08, AC10–AC13, AC15, AC17, AC19–AC21, AC23, and AC25 need their linked defect-coverage cases; current S00–S05 replay does not establish their full invariants.
- AC06 needs incompatible duplicate, foreign framework/commit, wrong scope/rubric, unbound evidence, idempotent replay, and explicit supersession probes. The existing 1-of-8 case covers only partial pending scope.
- AC09 needs source-bound candidate loading for both source skills and a missing shared-body probe that fails both dependent invocations while archive restoration remains separate.
- AC14 needs preregistered, claim-bound candidate trials with real host receipts, hard-gate checks, and supported quality comparisons.
- AC16 needs executions from the declared runners, including absent and failing runner receipts that block mandatory claims.
- AC18 needs the clean pinned 38+15 corpus run and a held-out framework/update run from the empty state, without prepared Thread or navigation outputs.
- AC22 needs a clean shell-capable host to use the installed generated navigator instructions through discovery, route, load/run, result reporting, and continuation.
- AC24 needs fault injection before and after the generation-pointer commit point, recovery and rollback probes, concurrent activators, pinned-reader races, and revision invalidation against the production authority.

Ticket24 remains a declared dependency until its upstream writer/host cutover is fully accepted.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

