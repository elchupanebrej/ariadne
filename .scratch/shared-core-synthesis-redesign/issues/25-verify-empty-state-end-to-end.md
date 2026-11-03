# 25: Verify the complete public process from empty candidate state

Status: ready-for-agent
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

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

