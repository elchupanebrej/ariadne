# Process-local immutable generation cache across activation phases

Status: ready-for-agent
Blocked by: none

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 5, Solution 5,
User Stories 6 and 9).

`expectedMaterialization` in
`src/evolution-lab/composition/generation-activation.ts:1470-1500` already caches
`resolveApprovedGeneration` by `${resolved generation root}:${generationId}`.
However `activatePreparedIntent` (line ~3265) and `recoverActivation` (line ~3800)
call `resolveApprovedGeneration` directly, re-running the full deep CAS/source/gate
re-verification inside the same process after planning already verified it.

`resolveApprovedGeneration` remains uncached and keeps detecting source drift.

## Required change

- Route activation-phase direct resolution through the existing
  `expectedMaterialization` cache so plan -> activate -> recover reuse one verified
  immutable closure per canonical generation id + root storage path.
- Keep drift detection: materialization still hashes actual files, and cached
  resolution failures must not be retained.
- Do not cache by process-global generation id alone; the root path is part of the
  key.
- Add a targeted test proving repeated activation-phase resolution does not re-run
  the deep resolver (observable behavior: one resolve per root+id, and a second
  workspace root with the same id resolves independently).

## Acceptance

- Existing activation, recovery, rollback, and drift tests pass.
- New cache test passes.
- `npm run typecheck` and `npm run test:arch` pass.
