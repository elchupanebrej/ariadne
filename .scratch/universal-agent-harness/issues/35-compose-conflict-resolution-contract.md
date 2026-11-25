# 35: Resolve Synthesis Conflicts Through External Judgment in Composition

Parent: [24-llm-mediated-synthesis-conflict-analysis](24-llm-mediated-synthesis-conflict-analysis.md)

**What to build:** The composition coordinator records and validates one explicit external resolution for every canonical atom judged to be in conflict, and applies only the submitted decision.

Status: resolved

- [x] `CompositionPlan` carries `conflict_resolutions`, keyed by atom ref, with exactly one entry per atom dispositioned `conflict`.
- [x] Each entry lists `conflict_cell_refs` covering every accepted S03 `CONFLICT` cell for that atom, a `resolution` of `alternative_mode`, `precedence`, `union`, `exclude`, or `needs_evidence`, a rationale, optional uncertainty, at least one validated evidence ref, and the winning atom or mode ref where applicable.
- [x] An optional `deterministic_policy_ref` is accepted only when it names a declared plan constraint; no priority, restrictiveness, polarity, keyword, or default strategy may choose the resolution.
- [x] S04 submission rejects missing, duplicate, contradictory, unknown-ref, and evidence-free resolutions; `CROSS_MODE` and `EXTENSION` keep their existing S03 disposition path.
- [x] `needs_evidence` and unresolved conflicts block S04 acceptance and S05 compilation while leaving the run resumable; no quarantined atom reaches compiled output unreported.
- [x] Deterministic tests cover accepted, missing, duplicate, unknown-ref, evidence-free, contradictory-disposition, and `needs_evidence` cases; no model invocation path is added.
- [x] `npm run typecheck:src` and `npm run test:arch` pass.

## Comments

### 2026-11-25 — Implemented

- `CompositionPlan.conflict_resolutions` is atom-keyed and required by the accepted-plan schema.
- S04 accepts only explicit decisions: it rejects missing, duplicate cell/evidence refs, non-conflict dispositions, unknown atoms/cells/modes, undeclared `deterministic_policy_ref`, evidence-free entries, outcome-field contradictions, and `needs_evidence`.
- `prepareCompositionPlanRequest` adds `conflict_cells` per quarantined atom to the evidence packet; conflict cells come only from accepted S03 verdicts.
- S05 bundle compilation refuses a stored plan whose quarantined atom lacks a resolution or carries `needs_evidence`.
- Verification: `npm run typecheck:src` (pass), `npm run test:arch` (4 files, 26 tests, pass), `npx vitest run tests/metis/composition-conflict-resolutions.test.ts` (7 tests, pass), `npx vitest run tests/metis/composition-submission-examples.test.ts` (8 tests, pass), `npx vitest run tests/metis/composition-modal-plans.test.ts tests/metis/composition-start.test.ts` (17 tests, pass).
- No model invocation or callback path was added.
