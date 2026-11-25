# 01 — JSON Export of Validated Decisions

Spec: [Validated Learning Projection](../spec.md)

**What to build:** A read-only engine projection and `ariadne learning <FRAME-id> --format json` that exports each live decision under the FRAME whose claim/evidence coverage is `supported`, with canonical pointers to its supporting evidence and each evidence's source freshness.

Blocked by: none

Status: resolved

- [x] Add `readValidatedLearning(frameId, observations)` to the Epistemic Graph Engine's public read surface; the projection stays pure and mutates nothing.
- [x] Select only `DEC` subjects whose coverage status is `supported`; reuse the coverage rules instead of re-deriving them.
- [x] Emit `frame_id`, `lessons[]`, and `summary`; each lesson carries `decision_id`, `statement`, `decision_scope`, `status`, coverage rungs, `freshness`, `requires_revalidation`, and `evidence[]`.
- [x] Each evidence entry carries `evidence_id`, `verdict`, `rung`, `freshness`, `requires_revalidation`, and `sources[]` with path, checked digest, current digest, and comparison status.
- [x] Evidence with a mismatched declared digest reports `stale`, `requires_revalidation: true`, and the changed path; evidence with no declared sources reports `unknown` and an empty `sources` list.
- [x] Lesson freshness is the worst among its evidence (`stale` > `unknown` > `current`); `requires_revalidation` is true when any evidence requires it.
- [x] `summary` reports reachable decisions, coverage counts, and freshness counts.
- [x] `ariadne learning <FRAME-id> --format json` is registered in the CLI dispatcher and help, and fails closed on an unknown FRAME the way `coverage` does.
- [x] `--storage <path>` selects the workspace root the way `freshness` does.
- [x] Two runs over an unchanged graph and observations produce byte-identical JSON.
- [x] Running the command writes no files and appends no journal records.

## Comments

2026-11-25 — Implemented engine projection `readValidatedLearning(frameId, observations)` in `src/graph/learning.ts`, reusing `readClaimEvidenceCoverage` for selection and `readSourceFreshness` for evidence freshness. Added `EpistemicGraph.readValidatedLearning` to the public read surface, `ariadne learning <FRAME-id> --format json` with `--storage`, dispatcher wiring, and CLI help.

Verification:
- `npm run typecheck:src` — passed.
- `npm run test:arch` — 4 files, 26 tests passed.
- `npx vitest run tests/graph/validated-learning.test.ts tests/cli/validated-learning.test.ts --testTimeout 15000` — 2 files, 19 tests passed.
- `npx vitest run tests/cli/contract.test.ts tests/cli/subcommand-help.test.ts tests/cli/coverage.test.ts tests/graph/coverage.test.ts --testTimeout 15000` — 4 files, 104 tests passed.
