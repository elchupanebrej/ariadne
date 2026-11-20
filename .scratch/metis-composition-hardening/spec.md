# Metis Composition Hardening: Leftovers

## Context

The framework-naming migration and the `ariadne-thread` playbook are committed. The public
surface is now `ariadne metis`, the legacy `evolution-lab` binary, `ariadne lab` bridge,
`digest` aliases, and the packaged `evolution-lab` skill are gone. Targeted CLI, composition-start,
substrate, bundle-inventory, and architecture suites are green.

The remaining work is not a new feature. It is the debt that keeps the documented S00–S12
composition flow from being trustworthy end to end: stale test fixtures, unproven
seal/activation, retained legacy state, and a few unfinished surface decisions.

## Goal

Make the Metis composition flow demonstrably green, activatable, and free of legacy runtime
paths, without weakening evidence claims or deleting user data without approval.

## Scope

- Align the canonical composition tests with the current coordinator contract.
- Prove seal, activation, recovery, and rollback with real host evidence.
- Inventory and retire `.harness-lab` legacy state.
- Finish the public-surface decisions left after the naming migration.
- Complete the stage-by-stage `WorkSubmission` examples in `ariadne-thread`.
- Verify the packed artifact on clean consumers.

## Out of scope

- Re-architecting the coordinator or the S00–S12 stage model.
- Adding an embedded LLM or heuristic semantic judge to the CLI.
- Replacing the host-owned pilot/evidence process with surrogate evidence.
