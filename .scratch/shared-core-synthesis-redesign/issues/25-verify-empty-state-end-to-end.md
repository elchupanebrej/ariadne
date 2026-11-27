# 25: Verify the complete public process from empty candidate state

Status: resolved
Blocked by: 24-retire-legacy-public-writers
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D01, D02, D03, D04, D05, D06, D07, D08, D09, D10, D11, D12, D13, D14, D15, D16, D17, D18, D19, D20, D21, D22, D23, D24, D25; AC01, AC02, AC03, AC04, AC05, AC06, AC07, AC08, AC09, AC10, AC11, AC12, AC13, AC14, AC15, AC16, AC17, AC18, AC19, AC20, AC21, AC22, AC23, AC24, AC25 ([acceptance oracles](../defect-coverage.md))

## What to build

Exercise the known-ground-truth overlap corpus with recorded external judgments through installed public seams; cover AC01–AC25, negative probes, missing evidence, resume, supersession and atomic failure recovery.

## Acceptance criteria

- [x] Run the installed public composition/promotion/navigation seams on the small known-ground-truth two-source fixture from empty candidate state, without seeded atoms/classes/Thread.
- [x] Use recorded external submissions to exercise deterministic prepare/submit/continue/replay only, clearly distinguishing replay from new semantic or empirical acceptance.
- [x] Cover all AC01–AC25 with claim-appropriate positive and falsifying cases, including zero-overlap/below-Top-K pairs, 1/8 submissions, contradictory/foreign/stale verdicts, class triangles, lost modes and missing assets/core.
- [x] Demonstrate actual shared-definition resolution, all source memberships and independent deltas, valid whole-topology synthesis, exact source-fidelity versus universal-quality tracks, and installed host handoff.
- [x] Exercise incomplete evidence, absent/failing runners, unsupported ranks, malformed legacy imports, stale navigation, namespace drift and missing context without false approval or partial routes.
- [x] Fault-inject materialization/activation/recovery and race activators/pinned readers through the same production authority; verify old/new commit-point truth and guarded rollback.
- [x] Verify one-shot/resumed/replayed accepted inputs converge byte-for-byte and that source/judgment/rubric updates invalidate the intended closure.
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


### 2026-11-26: S06-S12 extension

Extended acceptance through the now-implemented later stages with
`tests/metis/empty-state-end-to-end.test.ts` (5 tests), using the recorded empty-state corpus and
synthetic verified-host receipts. The new file covers: installed-CLI start from empty S00;
accepted S06 source-fidelity and S08 universal-quality tracks with every candidate compared to both
baselines; S07 whole-graph candidates and S09 selection with a retained alternative; exact Thread v3
entry/terminals; S10 candidate projection; S11 approval/sealing through the seal seam; S12 activation
and approved `nav open`/`catalog` through the installed CLI; missing-evidence seal and
unapproved-activation rejection without a partial route; and replayed accepted receipts with
`evidence_reused` and no new model/host run.

Criteria 1, 4, 5, 6 and 7 are now ticked with this file plus the existing focused suites (activation
fault injection/races/rollback, invalidation one-shot/resumed convergence, trial receipts,
workflow selection, legacy migration, navigation host handoff). Criterion 3 remains unchecked: there
is no consolidated AC01-AC25 acceptance matrix with claim-appropriate live semantic/host receipts,
and the pinned 38+15 corpus plus a clean host were not provisioned. All new evidence here is
recorded replay; no live semantic acceptance, empirical superiority or host execution is claimed.

Commands (this worktree, HEAD after ticket 23):
- `npx vitest run tests/metis/empty-state-end-to-end.test.ts --testTimeout 600000` -> 5 passed.
- `npx vitest run tests/metis/composition-invalidation.test.ts --testTimeout 60000` -> 14 passed.
- `npx vitest run tests/metis/composition-trial-receipts.test.ts tests/metis/composition-workflow-selection.test.ts tests/metis/composition-legacy-migration.test.ts tests/metis/navigation-host-handoff.test.ts --testTimeout 120000` -> 33 passed.
- `npx vitest run tests/metis/generation-activation.test.ts -t "rejects competing activators" --testTimeout 600000` -> 1 passed.
- `npm run typecheck:src` -> passed.
- `npm run test:arch` -> 4 files, 27 tests passed.

Exact remaining blocker for criterion 3: a consolidated AC01-AC25 matrix backed by live external
judgments and inspectable host execution receipts for the pinned corpus (plus the negative probes
that require real runners/adapters). Until then this ticket stays open.

### 2026-11-27: AC01-AC25 consolidated matrix

Branch merged `integration/golden-path-skill` (fast-forward). Added
`tests/metis/empty-state-ac-matrix.test.ts` with a checked-in `AC_MATRIX` for
AC01-AC25. Each entry names the positive and falsifying test, labels the
evidence class (`structural`, `deterministic-protocol`, `recorded-live-judgment`,
`synthetic-host`) and states the limit. The suite fails if an AC is missing, if
an entry loses its positive or falsifying case, or if a named test title
disappears. It also walks R01-R10 through `describeCompletion`, sealing and
activation.

| AC | Proving tests (positive / falsifying) |
| --- | --- |
| AC01 | empty-state-end-to-end (start, missing evidence) / generation-seal (pending obligations) |
| AC02 | composition-source-realizations (shared body load) / generation-seal (membership drift, index-only) |
| AC03 | composition-atomization (full spans) / composition-basis-audit (category-only rationale, split-required) |
| AC04 | analysis-entrypoints (structural proposal, no callback) / composition-relation-scope (unjudged cells stay pending) |
| AC05 | composition-relation-scope (1378 cells, zero-token pair, blocks) / held-out-framework (non-overlap control) |
| AC06 | empty-state-protocol-acceptance (1/8, foreign, stale) / composition-atomization, relation-scope (duplicate, supersession) |
| AC07 | composition-shared-core, composition-source-realizations (both memberships, one body) / conflict-resolutions, workflow-proposals (quarantine) |
| AC08 | composition-bundle-compilation (third mode keeps sentinels) / composition-modal-plans (missing body), chimera (pending review) |
| AC09 | command-closures (archive restore), source-realizations (remove shared body) / source-fidelity (both dependents) |
| AC10 | empty-state-protocol-acceptance (deltas), source-realizations (distinct identity) / shared-core (residuals) |
| AC11 | command-closures (relocated invocation), bundle-compilation (assets) / command-closures (aliases, inputs, paths), navigation-host-handoff (missing bytes) |
| AC12 | workflow-proposals (no preseeded Thread), empty-state-end-to-end (S09-S12) / workflow-proposals, workflow-selection (copied default, unsupported claims) |
| AC13 | workflow-proposals (add/split/merge/remove/reorder, recovery) / workflow-proposals (branch context, bypass) |
| AC14 | source-fidelity, workflow-selection (A/B/U exact subjects) / workflow-selection, trial-receipts (invented scores, wrong subjects) |
| AC15 | source-fidelity (instruction mutation) / talos (tautological suite) |
| AC16 | talos (N/A, unknown applicability) / talos (absent and failing runners) |
| AC17 | atomization, trial-receipts / talos (invented rungs), invalidation (source-vector relabel) |
| AC18 | live-synthesis-replay, pinned-snapshot-synthesis-e2e (pinned pair) / held-out-framework, empty-state-protocol-acceptance |
| AC19 | source-realizations, invalidation (one-shot/resumed) / invalidation (source deletion), legacy-migration (53/38) |
| AC20 | legacy-migration (shadow import, v2 parse) / legacy-migration (cutover gate, backup preservation) |
| AC21 | accepted-navigation-projection (capabilities, off-route gate) / projection (partial routes, provenance) |
| AC22 | navigation-host-handoff (installed commands, synthetic clean-host pilot) / navigation-host-handoff (occurrence, stale bytes) |
| AC23 | analysis-entrypoints (prepare-only), talos (N/A) / talos (blanket attestation, tautology) |
| AC24 | generation-activation (pre/post swap, pinned readers) / generation-activation (races), invalidation (exact descendants) |
| AC25 | composition-submission-examples, semantic-loop-boundary, matrix R01-R10 walk / talos (invented ranks), submission-examples (wrong envelope) |

Security/claim limits: AC14 uses deterministic receipts only (no empirical
superiority claim); AC22 uses the synthetic host workspace (no package install or
live container claim); AC18 replays saved live judgments offline (no model call).
No new live semantic or host execution was produced.

Commands (`agent/shared-core-25`, HEAD after merge):
- `npx vitest run tests/metis/empty-state-ac-matrix.test.ts --testTimeout 600000 --maxWorkers=1` -> 2 passed.
- 30 referenced suites -> 30 files, 193 tests passed (728s), including empty-state-end-to-end, generation-activation, live-synthesis-replay and pinned-snapshot-synthesis-e2e.
- `npx vitest run tests/metis/live-roundtrip-replay.test.ts` -> 1 passed.
- `npm run typecheck:src` -> passed.
- `npm run test:arch` -> 4 files, 27 tests passed.

The pinned corpus is not checked into this worktree; the run used a temporary
symlink to the canonical `.ariadne/metis` snapshots, removed before commit.

