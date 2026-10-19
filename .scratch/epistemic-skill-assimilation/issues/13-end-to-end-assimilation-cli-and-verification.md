# 13: End-to-End Assimilation CLI, Drift Daemon Integration, and Architecture Verification

Status: ready-for-agent
Blocked by: 12-continuous-assimilation-staging-and-talos-barrier

## What to build

Integrate all components into the unified public CLI (`runEvolutionLabCli(["assimilate", ...])`, `--poll`, `--resume`), connect the background Drift Daemon, and verify end-to-end multi-framework ingestion against reference targets (`mattpocock-skills`, `obra-superpowers`). Verify that the complete suite of integration tests and architecture oracles (`npm run test:arch`) passes with zero regressions.

## Acceptance Criteria

- [ ] Top-level CLI command `assimilate` executes complete end-to-end digestion, diffing, synthesis, and staging verification.
- [ ] Drift Daemon successfully detects upstream Git commit changes during `--poll` and advances through fast-path or pauses on divergence.
- [ ] End-to-end integration tests verify ingestion of sample multi-skill packages and confirm Proteus dispatch execution.
- [ ] `npm run test:arch` passes with 100% success, confirming ADR-0017 engine-only import invariants and acyclic dependencies.
