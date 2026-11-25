# 15: Select an evaluated default and compile Thread v3

Status: resolved
Blocked by: 14-propose-whole-workflow-graphs
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D12, D13, D14, D17; AC12, AC13, AC14, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Compare exact candidates against both applicable baselines with preregistered quality trials, preserve incomparable alternatives, reject hard regressions and compile the chosen evaluated graph.

## Acceptance criteria

- [x] Evaluate exact whole-workflow candidates against both applicable original baselines using the preregistered trial/qualitative protocol, separately from source-fidelity trajectory imitation.
- [x] Filter hard constraint violations before comparing task correctness, adequacy, instruction/gate compliance, compatibility, resources and transition burden; unsupported rungs and fabricated scores cannot decide selection.
- [x] Represent uncertainty/inconclusive dimensions and Pareto-incomparable alternatives explicitly; neither source order, arbitrary scalar ranking nor unconditional higher-rung displacement chooses the winner.
- [x] Accept a coherent default only with a task-domain rationale and justified contributions from both sources; if no supported default exists, return a focused pending product decision rather than invent one.
- [x] Use 15% token hysteresis, if retained, only as a local comparable replacement stability policy after applicable hard/quality gates; it does not construct the whole graph.
- [x] Compile Thread v3 from the exact evaluated graph plus selection references, preserving explicit entry/terminals/guards/gates/contexts/modes and scoped revision/evidence vectors without rerendering evaluated operational bodies.
- [x] Reject unsupported superiority claims and material regressions under the frozen evaluation policy; retained alternatives must remain discoverable and source fidelity must not be reported as universal improvement.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-25

Assessment: the S08/S09 implementation in `src/metis/composition/workflow-selection.ts` plus the
coordinator S08/S09 wiring already met the contract; the reset had removed focused verification.
One real gap was fixed: a qualitative dimension verdict of `inconclusive` was still being scored as
a measured value, so a dimension could read "better" from an inconclusive judgment. Such cells now
yield no observation, which leaves the dimension (and the candidate assessment) explicitly
inconclusive instead of letting uncertainty decide selection.

Pinned acceptance snapshots are absent in this worktree (`.ariadne/metis/snapshots/` does not
exist), so the deterministic contract is covered with snapshot-free fixtures: synthetic two-source
S00–S07 roots, four frozen candidate-by-original-baseline S08 plans, and live-host execution plus
qualitative receipts revalidated by `loadS09Inputs`. Recorded receipts establish protocol behaviour
only; no live semantic or host execution claim is made.

Added `tests/metis/composition-workflow-selection.test.ts` (8 tests): per-baseline preregistered
universal-quality plans separated from source-fidelity claims; unsupported superiority claims and
caller-supplied scores/ranks/rungs rejected; non-compensatory regression and hard-constraint failure
filtered before selection; inconclusive evidence represented and routed to a focused product
decision; Pareto-incomparable alternatives retained with rationale while a higher declared phase
rung is ignored; a 1% token improvement accepted where a non-compensatory regression is not, so the
15% hysteresis rule never constructs or gates the whole graph; missing/incomplete S08 evidence and
uncited input roots rejected; Thread v3 compiles the exact evaluated graph with entry, terminals,
mandatory gate, modes, evidence vector and source revision vector, leaving the evaluated candidate
set byte-identical.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/composition-workflow-selection.test.ts --testTimeout 60000` — 8 passed.
- `npx vitest run tests/metis/composition-submission-examples.test.ts --testTimeout 30000` — 7 passed,
  1 failed at baseline: `Missing snapshot manifest at .ariadne/metis/snapshots/...` (pinned snapshots
  absent in this worktree, unrelated to this change).
- `npx vitest run tests/metis/generation-activation-cache.test.ts` — pre-existing failure, missing
  `tests/metis/fixtures/synthetic-generation-approval.js` module (unrelated to this change).
