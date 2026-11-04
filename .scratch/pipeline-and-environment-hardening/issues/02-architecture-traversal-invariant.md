# Architecture invariant: no throwing schema parsers in recursive traversals

Status: ready-for-agent
Blocked by: 01-hot-path-cas-traversal-predicates

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 1, Solution 1,
User Story 2, Test Seam: architecture verification).

Existing precedent: `tests/architecture/generation-writer-boundary.test.ts` performs
real TypeScript AST analysis and embeds a synthetic falsifier. The new check must run
under `npm run test:arch` with no new runner.

## Required change

- Add `tests/architecture/hot-path-traversal-invariant.test.ts`.
- Scan production `src/**/*.ts` with the TypeScript compiler API.
- Flag any function that is recursive (direct self-call) and contains a throwing Zod
  schema parse (`.parse(...)` whose receiver is an identifier ending in `Schema`, or
  `z.<...>.parse`) on that hot path. `.safeParse(...)` is allowed.
- Keep the rule narrow enough to avoid false positives on non-recursive parsers.
- Include an embedded synthetic falsifier that calls the exported scanner helper on a
  source string and asserts the banned construct is detected; include a safe
  `safeParse` control that is not flagged.

## Acceptance

- The scanner reports zero violations on current `src/`.
- Synthetic falsifier proves the scanner fails when a recursive `.parse` is present.
- `npm run test:arch` passes.
