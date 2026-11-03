# 14: Propose and validate whole universal workflows

Status: ready-for-agent
Blocked by: 13-verify-source-realization-fidelity
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D12, D13; AC12, AC13 ([acceptance oracles](../defect-coverage.md))

## What to build

Prepare/submit complete workflow graphs with practice accounting, arbitrary phase mutations, typed guards, branch-local context, gates, recovery and terminals; no preseeded Thread.

## Acceptance criteria

- [ ] Prepare/submit complete external workflow candidate graphs from accepted capabilities, source constraints and fidelity results, starting without a pre-authored expected Thread.
- [ ] Support whole topology changes: add an absent phase, split/merge/remove/reorder phases, replace practices, and introduce explicit branches, bypasses, recovery and terminal conditions.
- [ ] Account for every source practice as retained/shared/combined/conditional/replaced/excluded with domain-specific rationale and source contribution references.
- [ ] Require at least two materially different candidates where a real composition choice exists, or an explicit reviewed no-alternative rationale; a copied template is only a proposal input.
- [ ] Validate immutable bundle/mode references, reachable domain coverage, mandatory gates, branch-local context, typed guards/defaults and bounded recovery independently from dependency DAG checks.
- [ ] Unknown predicates cannot create a bypass, outputs of unrelated branches cannot supply context, and unsafe/unsupported quarantined practices cannot enter the canonical path.
- [ ] Compile exact deterministic candidate artifacts before evaluation; changing a source/capability input creates a new candidate identity rather than mutating the trial subject.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

