# Dynamic generation-manifest skill resolution for verification runners

Status: ready-for-agent
Blocked by: none

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 4, Solution 4,
User Stories 5 and 11).

The activation pilot runner
`.scratch/shared-core-synthesis-redesign/evidence/s12-activation-pilot-runner.ts`
hardcodes discovery skill identifiers (`ariadne-navigator`, `testing`, `debugging`).
Synthesis now clusters discrete skills into shared core bundles, so fixed slugs make
the runner brittle.

The sealed generation contains `.harness-lab/navigation/skill-catalog.json` (derived
index with `slug`, `bundle_ref`, `task_capabilities`, `capability_metadata`) and
`.harness-lab/navigation/generation-manifest.json` (`namespace.managed_skill_slugs`,
`expected_outputs`). Precedent for manifest-derived lookup:
`tests/evolution-lab/generation-activation.test.ts:191-207`.

## Required change

- Add `scripts/lib/generation-skills.mjs` with helpers that read a sealed generation
  root + canonical generation id and resolve:
  - all materialized discovery skill paths,
  - a skill path by capability id or capability task type,
  - the navigator skill path derived from the generation manifest (not a hardcoded
    constant).
- Missing capability/manifest entries must throw a clear actionable error.
- Refactor `s12-activation-pilot-runner.ts` to resolve testing/debugging/navigator
  paths through the helper instead of hardcoded skill identifiers.
- Add a vitest test under `tests/tools/` using synthetic generation metadata.

## Acceptance

- No pre-synthesis skill identifier is asserted in the pilot runner.
- Synthetic catalog with a renamed/reclustered slug still resolves by capability.
- Targeted test and `npm run typecheck` pass.
- `npm run test:arch` passes.
