# 11: Moirai Dynamic Golden Path (Ariadne's Thread) Re-weaving and Hysteresis Engine

Status: ready-for-agent
Blocked by: 08-substrate-diff-and-adjudication-handshake, 10-proteus-command-projection-and-dispatch

## What to build

Implement Moirai's Golden Path synthesis engine governing Ariadne's Thread (`master-thread.json`). The module represents the engineering lifecycle as a hierarchical Finite State Machine declaring typed input and output Context Pointer contracts per macro-phase. When candidates are evaluated to replace an incumbent phase, Moirai executes the Two-Tiered Hysteresis Objective Function: unconditional displacement on higher Evidentiary Ladder rank ($\text{Rung}(C) > \text{Rung}(I)$), and a mandatory 15% prompt token reduction threshold ($\Delta \ge 15\%$) at evidentiary parity. The module enforces the Contract Chainability Invariant ($\text{Output}(P_i) \supseteq \text{Input}(P_{i+1})$) and triggers Talos shadow benchmark pre-qualification before updating the master thread manifest.

## Acceptance Criteria

- [ ] Generates and validates the hierarchical FSM schema in `master-thread.json`.
- [ ] Enforces unconditional displacement when candidate evidentiary rung exceeds incumbent rung.
- [ ] Enforces the 15% token savings hysteresis threshold at equal evidentiary rungs, preventing pipeline flapping.
- [ ] Validates the Contract Chainability Invariant across all adjacent and branched lifecycle phases.
- [ ] Executes candidate verification in an ephemeral worktree before permitting master manifest mutation.
