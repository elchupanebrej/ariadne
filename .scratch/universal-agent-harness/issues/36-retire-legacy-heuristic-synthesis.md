# 36: Retire Legacy Heuristic Synthesis and Rewrite the Stage 6 Gate

Parent: [24-llm-mediated-synthesis-conflict-analysis](24-llm-mediated-synthesis-conflict-analysis.md)

**What to build:** `ariadne metis synthesize` and its heuristic conflict engine are removed; compose is the only synthesis path, and `ariadne metis verify` proves the external-judgment boundary instead of exercising heuristic arbitration.

**Blocked by:** [35-compose-conflict-resolution-contract](35-compose-conflict-resolution-contract.md)

Status: resolved

- [x] `ariadne metis synthesize`, recipe parsing, `detectPolicyConflicts`, `reconcilePolicies`, `synthesizeHybridHarness`, their schemas, exports, and CLI help are removed.
- [x] No surviving CLI or library path infers a synthesis conflict or chooses a resolution from keywords, polarity, priority, restrictiveness, union, or a default strategy.
- [x] The Stage 6 `ariadne metis verify` gate runs a recorded S03 `CONFLICT` → S04 resolution fixture through compose, asserts the submitted decision is applied, and includes a missing or `needs_evidence` case that blocks S05.
- [x] Legacy synthesis tests are deleted or rewritten to assert the boundary; no test requires a heuristic conflict claim.
- [x] `CHANGELOG.md` records the removal and the migration to `ariadne metis compose`; documentation no longer advertises `synthesize`.
- [x] `npm run typecheck:src` and `npm run test:arch` pass; no model invocation path is added.

## Comments

### 2026-11-25 — Implemented

- Deleted `src/metis/synthesis/engine.ts`, `src/metis/synthesis/schemas.ts`, `src/metis/cli/synthesize.ts`, and the legacy `tests/metis/synthesis.test.ts`. Removed their barrel exports, CLI dispatch, help lines, command parity entry, and audit help probe.
- The Stage 6 `stage6.synthesis` audit gate now seeds a recorded S03 `CONFLICT` fixture and runs `compose prepare`/`submit` for missing, `needs_evidence`, and accepted decisions. It asserts the accepted plan carries the submitted precedent/exclude decision and that a stored `needs_evidence` resolution blocks S05 compilation.
- Added `docs/adr/0036-conflict-judgment-boundary-and-synthesis-retirement.md` (the accepted decision for this retirement) and updated `CHANGELOG.md`, `docs/metis-cli.md`, the root CLI usage, and the legacy-purge/CLI integration tests.
- `npm run typecheck:src` (pass), `npm run test:arch` (4 files, 26 tests, pass), `npx vitest run tests/metis/quality-audit.test.ts tests/metis/metis-legacy-purge.test.ts tests/metis/cli.test.ts` (9 tests, pass), `npx vitest run tests/metis/cli-integration.test.ts` (14 tests, pass).
- Pre-existing unrelated failure remains in `tests/metis/talos.test.ts` (`metis.digestSource` returns no `skills_digested`); it reproduces at the pre-change checkout.

### 2026-11-25 — Integration note on the Stage 6 command

The Stage 6 gate is `stage6.synthesis` in `src/metis/audit.ts` (surfaced by the quality-audit command), which now runs the recorded S03 `CONFLICT` → S04 fixture through compose. `ariadne metis verify` is the Talos substrate oracle and has no compose-stage input; wiring the conflict fixture into it would mix two unrelated acceptance surfaces. The behavior the bullet asks for is therefore implemented in the Stage 6 audit gate, not in `metis verify`. If a later ticket wants stage gates exposed under `metis verify`, this fixture should move with them.
