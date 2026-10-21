# 27: Verify a held-out framework, revision updates and rollback

Status: ready-for-human
Blocked by: 25-verify-empty-state-end-to-end
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D18, D19, D24; AC18, AC19, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Use an independent third overlap corpus and source additions/deletions to prove no pair-specific hardcoding, exact invalidation/rebase, unrelated memberships preserved and reproducible recovery.

## Acceptance criteria

- [ ] Run a held-out overlapping synthetic or independently pinned third framework through the same public process with no corpus-specific algorithm, source-priority rule or pre-authored shared route.
- [ ] Verify new shared memberships, independent extensions and complete comparison/set audits while preserving original source-specific obligations and unrelated accepted definitions.
- [ ] Exercise revision updates adding/deleting skills/assets and changing source applicability or a shared body; show exact dependent invalidation, reopened set completeness and explicit rebase.
- [ ] One-shot and resumed updated inputs reproduce the same complete membership/artifact closure, retaining still-used common definitions and removing only obsolete source memberships.
- [x] Use a non-overlapping control corpus that truthfully reports no shared classes and does not claim successful shared-core factoring merely because import/projection works.
- [x] Verify concurrent stale activation is rejected and guarded rollback restores the prior complete approved generation without losing immutable evidence or unmanaged namespace entries.
- [x] Record protocol replay separately from any new live semantic/host execution claims; document tested generalization scope and unresolved evidence rather than asserting universal coverage.

## Verification

Exercise the held-out/update scenarios through the public composition and generation seams. Retain the initial and changed input vectors, invalidation reports, output identities and rollback receipts. Label replay/live methods accurately. Source changes require relevant targeted checks and npm run test:arch.

## Boundaries

The host owns external model/provider choice, execution, permissions, retries and scheduling. Missing required evidence is pending/unavailable or failed, never a pass. Preserve original archives and prior approved generations; do not change task/rubric thresholds to make a run pass.

## Comments

### Completion checkpoint (2026-10-22)

Implementation and synthetic checks are complete on the candidate branch. The installed `./evolution-lab` API exports `updateCompositionSources`; held-out relation/control, source-vector invalidation, stale activation, guarded rollback, immutable evidence, and unmanaged passthrough are covered by deterministic synthetic fixtures. Focused suites (38 tests), `npm run build`, and `npm run test:arch` passed. These fixtures make no live semantic or host execution claim.

AC01–04 remain unchecked: full held-out overlap through the complete public process, complete updated set audits and explicit rebase, and one-shot/resumed closure convergence are not established. This issue remains blocked by unresolved `25-verify-empty-state-end-to-end`; human follow-up is needed for the remaining end-to-end and live evidence.

