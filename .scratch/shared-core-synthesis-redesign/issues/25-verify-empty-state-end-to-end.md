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
- [x] Use recorded external submissions to exercise deterministic prepare/submit/continue/replay only, clearly distinguishing replay from new semantic or empirical acceptance.
- [ ] Cover all AC01–AC25 with claim-appropriate positive and falsifying cases, including zero-overlap/below-Top-K pairs, 1/8 submissions, contradictory/foreign/stale verdicts, class triangles, lost modes and missing assets/core.
- [ ] Demonstrate actual shared-definition resolution, all source memberships and independent deltas, valid whole-topology synthesis, exact source-fidelity versus universal-quality tracks, and installed host handoff.
- [ ] Exercise incomplete evidence, absent/failing runners, unsupported ranks, malformed legacy imports, stale navigation, namespace drift and missing context without false approval or partial routes.
- [ ] Fault-inject materialization/activation/recovery and race activators/pinned readers through the same production authority; verify old/new commit-point truth and guarded rollback.
- [ ] Verify one-shot/resumed/replayed accepted inputs converge byte-for-byte and that source/judgment/rubric updates invalidate the intended closure.
- [x] Keep existing prepared-Thread integration tests labeled as downstream navigation regressions; their green result cannot count as synthesis-from-originals acceptance.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Comments

### 2026-11-25: Empty-state protocol acceptance re-run

The prior empty-state acceptance suite and its two-source fixture were deleted in `abf3a15a`, so this run restored `tests/fixtures/shared-core-empty-state` from `2096bdaa` and wrote a new harness against the current public seams (`ariadne metis compose` and `src/metis/composition`).

Commands and outcomes (worktree `agent/shared-core-25`, HEAD `dd4b180`):

- `npx vitest run tests/metis/empty-state-protocol-acceptance.test.ts --testTimeout 180000 --maxWorkers=1` -> 1 file, 5 tests passed, 22.19s.
- `npm run typecheck:src` -> passed.
- `npm run test:arch` -> 4 files, 26 tests passed.

What the run proves, all from empty S00 with recorded `protocol_fixture_only` submissions:

- The public CLI entrypoint (`runCli`, the `ariadne metis` seam; not the packed npm artifact) creates only the S00 root, no atoms/classes/Thread, with 8 skill and 3 source-unit pending items.
- A 1/8 skill submission leaves 7 skills and 3 source units pending and accepts no S01 root; exact replay is a cache hit with unchanged roots and revision; foreign `run_id` and stale-revision non-replays reject.
- S01-S05 compile four shared classes, quarantine the contradictory safe-edit mode pair, keep source-only atoms, load one shared bundle from both sources, keep source deltas out of the other source, preserve aliases, and stay unapproved/inactive with no S06-S10 roots.
- Sealed archives preserve the executable script mode, binary asset bytes, template and malformed declaration. Incomplete seal and unapproved activation fail closed.

Criteria left unchecked and why:

- Criterion 1: promotion and navigation seams cannot run; S07-S10 do not exist at this HEAD.
- Criterion 3: only a subset of AC01-AC25 is covered. AC03/04/08/10/11/13/14/15/16/17/19/20/21/22/23/25 lack end-to-end cases.
- Criterion 4: shared resolution and deltas pass, but whole-topology synthesis, the source-fidelity versus universal-quality tracks, and installed host handoff are absent.
- Criterion 5: runner absence/failure, unsupported ranks, legacy import, stale navigation and namespace drift are not exercised.
- Criterion 6: no generation-activation fault-injection or racing-activator harness exists; the previous suite was deleted in `abf3a15a`.
- Criterion 7: exact replay is idempotent, but one-shot versus resumed convergence and source/judgment/rubric invalidation closures are not exercised.

Criterion 8 was satisfied by adding a one-line label to the prepared-Thread suites. Two of those suites (`navigation-projection.test.ts`, `navigation-reconciliation.test.ts`) already fail at this HEAD; the label records their role and does not claim a green acceptance.

Evidence receipt: `evidence/25-empty-state-protocol-acceptance-20261125.json`. This is deterministic protocol evidence only; it is not live semantic synthesis or host-execution acceptance.

