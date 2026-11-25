# 29: Audit Semantic Basis Coverage and Independence

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A framework analyst can obtain an external LLM judgment on whether each source's Canonical Components form a semantically sufficient, non-redundant Semantic Basis.

**Blocked by:** [28-submit-canonical-decomposition-judgments](28-submit-canonical-decomposition-judgments.md)

Status: resolved

- [x] The CLI prepares the complete source evidence and component set for external LLM review of source-meaning coverage and component redundancy.
- [x] The external LLM judges whether each component contributes meaning not represented by the other components and whether the full set covers the source meaning needed for reconstruction.
- [x] The CLI validates and persists the judgment with its source, component, and evidence references, rationale, and uncertainty; it makes no semantic inference itself.
- [x] Negative, incomplete, or uncertain basis judgments remain visible and do not qualify the source as having a successful Semantic Basis.
- [x] Deterministic tests verify the prepare/submit/continue contract and show that incomplete or non-positive basis judgments cannot be reported as successful.

## Comments

### 2026-11-25 — Implemented and verified

`basis-prepare`, `basis-submit`, and `basis-continue` are wired into `ariadne metis`
(`src/metis/cli/basis-audit.ts`, `src/metis/cli/runner.ts`). `basis-prepare` writes a
self-contained `basis-review.json` carrying every evidence chunk with content hash, every
preserved remainder slice, and each judged component with provenance, normative statement, and
evidence references. `basis-submit` validates revisions, component ids, and evidence ids, then
persists assessments and the coverage judgment with rationale and uncertainty. `basis-continue`
derives status only from submitted verdicts: `successful` requires every component assessed
`confident`, a `confident` whole-source coverage judgment, and full chunk coverage, so negative,
uncertain, and unassessed work stays visible and cannot be reported as a successful Semantic
Basis. No command invokes a model or reads credentials; `--enable-llm` is rejected.

Verification: `npm run typecheck:src` (pass), `npm run test:arch` (pass),
`npx vitest run tests/metis/basis-audit.test.ts tests/metis/evidence-preparation.test.ts tests/metis/submit-decomposition.test.ts tests/metis/semantic-loop-boundary.test.ts --testTimeout 30000` (pass).
