# Hot-path CAS and relation traversal predicates

Status: ready-for-agent
Blocked by: none

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 1, Solution 1, User Stories 1 and 9).

Deep CAS closures in `src/evolution-lab/composition/generation-seal.ts` are walked
three times per artifact (`mandatoryCasRefs`, `typedCasRefs`, `digestStrings`) and the
recursive extractors use `flatMap` allocation. `validateComparisonEvidence` also
recursively walks every CAS value with callbacks and still performs a throwing
`TrialPlanSchema.parse` inside the recursive `findPlans` closure.

## Required change

- Replace recursive `flatMap` CAS extractors with iterative, stack-based walkers that
  use the existing non-throwing `isDigest` predicate.
- Make the comparison-evidence walkers iterative and remove throwing schema `.parse`
  calls from recursive traversal closures; use `safeParse` on the hot path and only
  build a parsed value after the fast structural predicate succeeds.
- Preserve exact traversal semantics: same refs collected, same conflict ordering,
  same error codes.
- Add a targeted regression test proving a deep/wide synthetic CAS closure is walked
  without recursion depth failures and collects the same refs as before.

## Acceptance

- `npm run typecheck` passes.
- Targeted `tests/evolution-lab/generation-seal.test.ts` and
  `tests/evolution-lab/generation-activation.test.ts` pass.
- `npm run test:arch` passes.
