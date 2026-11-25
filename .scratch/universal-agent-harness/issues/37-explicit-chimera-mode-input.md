# 37: Require Explicit Chimera Mode and Equivalence Input

Parent: [24-llm-mediated-synthesis-conflict-analysis](24-llm-mediated-synthesis-conflict-analysis.md)

**What to build:** Chimera stops assigning policy components to modes by keyword and stops deduplicating components by normalized name; callers must supply the shared, per-mode, and equivalence grouping explicitly.

Status: resolved

- [x] Deriving a modal synthesis from source documents without explicit shared components, per-mode components, and equivalence grouping fails with an actionable error.
- [x] The substring mapping to `fast-inline` / `strict-isolated` and the normalized-name equivalence fallback are removed; no lexical rule assigns a mode or an equivalence class.
- [x] `JudgmentRequest` still records the proposed modes, source evidence, and rationale for external review; an unapproved proposal is never presented as a resolved synthesis.
- [x] Explicit-input behavior through shared, per-mode, divergent, and custom mode inputs remains unchanged.
- [x] Tests cover the removed inference path (error) and the explicit path, and no model invocation path is added.
- [x] `npm run typecheck:src` and `npm run test:arch` pass.

## Comments

### 2026-11-25 — Implemented

- `synthesizeModalSemanticCore` now rejects `sourceDocuments` derivation unless `sharedComponents`, `modeComponents` (or `divergentComponents`), and `equivalenceClassId` are supplied explicitly, with an error naming every missing input.
- Removed the policy keyword substring mapping to `fast-inline` / `strict-isolated` and the normalized-name component deduplication. Shared components deduplicate only by exact `id`.
- Source documents now contribute evidence and provenance only; component placement comes solely from the explicit inputs.
- `JudgmentRequest` remains `pending_agent_review` with proposed modes, source skills, and rubric; no approval or resolved-synthesis flag is emitted.
- Verification: `npm run typecheck:src` (pass), `npm run test:arch` (4 files, 26 tests, pass), `npx vitest run tests/metis/chimera.test.ts tests/metis/chimera-modal-synthesis.test.ts` (12 tests, pass).
- Pre-existing unrelated failures in `tests/metis/talos.test.ts` (`metis.digestSource` returns no `skills_digested`) reproduce at the pre-change checkout and are not caused by this ticket.
