# Distribution build-freshness guard for autonomous runners

Status: ready-for-agent
Blocked by: none

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 3, Solution 3,
User Stories 4, 8, 11).

Scripts and bins silently execute stale `dist/` output when source is newer:
`bin/evolution-lab`, `scripts/run-product-lifecycle.mjs`,
`scripts/synthesize-product-graph.mjs`, and `scripts/run-benchmark.mjs`. The only
existing fresh-build precedent is `scripts/pack-smoke.mjs`, which rebuilds first.
Shared script helpers live in `scripts/lib/`.

## Required change

- Add `scripts/lib/build-freshness.mjs` exporting a helper that compares the newest
  tracked build input (`src/**/*.ts`, `tsconfig.build.json`) modification time with
  the newest compiled `dist/**` file and throws an actionable "run npm run build"
  error when source is newer or `dist/` is missing.
- Call the helper before any `dist/` import fallback in the four runners above.
- Keep the check filesystem-local: no git, no build execution, no new dependencies.
- Add a small vitest test under `tests/tools/` using temporary directories and
  synthesized mtimes to prove fresh passes and stale throws.

## Acceptance

- Stale source/output timestamps exit with a clear rebuild instruction.
- Fresh timestamps do not block execution.
- `npm run typecheck` and the new targeted test pass.
- `npm run test:arch` passes.
