# 15: Select an evaluated default and compile Thread v3

Status: ready-for-agent
Blocked by: 14-propose-whole-workflow-graphs
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D12, D13, D14, D17; AC12, AC13, AC14, AC17 ([acceptance oracles](../defect-coverage.md))

## What to build

Compare exact candidates against both applicable baselines with preregistered quality trials, preserve incomparable alternatives, reject hard regressions and compile the chosen evaluated graph.

## Acceptance criteria

- [ ] Evaluate exact whole-workflow candidates against both applicable original baselines using the preregistered trial/qualitative protocol, separately from source-fidelity trajectory imitation.
- [ ] Filter hard constraint violations before comparing task correctness, adequacy, instruction/gate compliance, compatibility, resources and transition burden; unsupported rungs and fabricated scores cannot decide selection.
- [ ] Represent uncertainty/inconclusive dimensions and Pareto-incomparable alternatives explicitly; neither source order, arbitrary scalar ranking nor unconditional higher-rung displacement chooses the winner.
- [ ] Accept a coherent default only with a task-domain rationale and justified contributions from both sources; if no supported default exists, return a focused pending product decision rather than invent one.
- [ ] Use 15% token hysteresis, if retained, only as a local comparable replacement stability policy after applicable hard/quality gates; it does not construct the whole graph.
- [ ] Compile Thread v3 from the exact evaluated graph plus selection references, preserving explicit entry/terminals/guards/gates/contexts/modes and scoped revision/evidence vectors without rerendering evaluated operational bodies.
- [ ] Reject unsupported superiority claims and material regressions under the frozen evaluation policy; retained alternatives must remain discoverable and source fidelity must not be reported as universal improvement.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

