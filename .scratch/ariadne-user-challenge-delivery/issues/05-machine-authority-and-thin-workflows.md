# 05: Machine Authority and Thin Workflow Wrappers

**What to build:** The Challenge Wrappers for machine-generated evidence and specialized thin workflows (teaching, authoring, setup, and migration). Machine outputs are strictly scoped as evidence rather than autonomous authority, with reproducible artifacts satisfying `EVDREQ`s. Teaching keeps formative errors in learning records while challenging ungrounded mastery claims; authoring preserves read-only raw material and scopes drafted claims as `UNRESOLVED`; setup and migration enforce `Block` on dependent commands while preserving human steps and providing the four exits without arbitrary bypass.

**Blocked by:** 01-core-contract-and-template, 02-branch-persistence-and-stacking.

Status: resolved

## Acceptance criteria

- [x] Machine outputs (tests, linters, CI, static checks) are established as evidence with demonstrated scope, never autonomous authority.
- [x] Decision-significant machine citations require verification of source/run, code revision, configuration, method, result, required evidence rung, and demonstrated claim scope.
- [x] Scope overreach receives the default `Question` grade; verified results support only claims within their demonstrated scope, while broader claims remain `UNRESOLVED`.
- [x] An `EVDREQ` is satisfied by a current, reproducible existing artifact meeting resolution conditions without requiring a mandatory fresh execution, reserving reruns for stale, missing, or execution-sensitive claims.
- [x] Teaching wrapper separates instructional interactions (exercises, formative hints, learner mistakes) into learning records (`.learning/lesson-*.md`, `OBS-*`) without firing epistemic challenges against the learner.
- [x] Teaching wrapper fires User Challenge strictly when curriculum prerequisites are challenged without grounds or when durable retention is claimed without spaced retrieval evidence.
- [x] Authoring wrapper preserves user-owned raw material read-only (IV4a) and permits drafting unverified statements as `PROPOSED`/`UNRESOLVED` without blocking creative generation.
- [x] Authoring wrapper fires User Challenge only when drafted unverified assertions are cited as authoritative grounds for subsequent engineering decisions, reserving resolution to the user-author via the four exits.
- [x] Setup and migration wrappers scope static checks strictly (syntax via `bash -n`, typecheck via `tsc --noEmit`), leaving broader provisioning or runtime equivalence claims `UNRESOLVED`.
- [x] Setup and migration wrappers enforce `Block` on dependent automated scripts upon check failure, while preserving human-operated steps and providing the four exits at interactive step prompts without arbitrary bypass.

## Implementation notes

- The teaching wrapper also challenges unsupported premises used to alter a curriculum method definition, as settled in [Issue 11](../../ariadne-user-challenge/issues/11-challenge-in-thin-workflows.md#teaching-workflow-pedagogical-flow-vs-user-challenge).
