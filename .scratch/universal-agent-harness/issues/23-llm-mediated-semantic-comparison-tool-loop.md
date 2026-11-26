# 23: Route Semantic Comparison Through the LLM Tool Loop

Category: bug
Status: resolved
Specification: [issue 26 — Semantic Core and Round-Trip E2E](26-semantic-core-round-trip-e2e-spec.md)
Decision: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), [ADR-0032](../../../docs/adr/0032-semantic-independence-of-canonical-components.md)
Related contracts: [Extraction](../assets/04-extraction-pipeline-specification.md), [Comparator](../assets/08-comparator-and-drift-engine-specification.md), [ADR-0023](../../../docs/adr/0023-two-tiered-deterministic-ast-and-pluggable-llm-extraction.md), [ADR-0026](../../../docs/adr/0026-multi-level-drift-engine-and-normative-modality-classification.md)

## Report

The cross-framework comparator presents a deterministic lexical score as semantic similarity. This is a product defect under the clarified requirement: semantic comparison must be performed by the LLM that is orchestrating the work.

The intended interaction is an explicit tool loop:

1. The LLM calls Evolution Lab to retrieve candidate components and their Canonical IR evidence and provenance.
2. Evolution Lab returns that evidence and control returns to the LLM.
3. The LLM compares the meaning, behavior, and constraints itself and forms a structured judgment.
4. The LLM calls Evolution Lab again with that judgment so the tool can record it and continue downstream work, such as visualization or synthesis.

The LLM is both the tool caller and the semantic judge. Evolution Lab must not invoke a hidden model provider to make this judgment.

## Agent / CLI boundary

The external agent owns sequencing and all model reasoning. The CLI performs deterministic operations only: prepare and return evidence, validate submitted judgments, persist them with provenance, and continue deterministic downstream work. It must not call an LLM callback as part of a CLI command.

This boundary also applies to the existing Tier 2 remainder-classification path. The deterministic analysis step must expose the intermediate remainder slices and required structural evidence in a stable artifact. The agent classifies those slices and submits structured classifications in a later tool call; the CLI validates and incorporates them into Canonical IR.

## Current behavior

`compare` computes a composite score locally from basis-dimension Jaccard, relationship-kind overlap and counts, and token-frequency cosine similarity. The cosine tokenizer is lexical and ASCII-based; it does not understand paraphrases, synonyms, or meaning. The comparison path has no LLM judgment handoff or continuation call. The same lexical thresholds are also used when matching normative provisions for semantic diffs and when inferring lineage events such as renames or specializations. A numeric result or semantic label can therefore look like a model judgment without having been one.

The original comparator specification explicitly prescribed token cosine. This ticket records the clarified product requirement as superseding that assumption; the spec, ADRs, and fixtures must be updated along with the implementation.

## Agreed first E2E scope (2026-10-13)

The first real-framework run is a complete decomposition and semantic round-trip of these immutable snapshots:

- `mattpocock/skills@49dd158d1076134a641b33efb035946536778336`
- `backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5`

It covers the full declared source scope of both repositories, including all discovered skills, workflows, policies, configurations, and other declared framework units. It must not reduce the comparison to selected examples. A completeness manifest accounts for every tracked source file and every stable evidence chunk; any excluded file has an explicit reason, and every in-scope chunk is processed by the external LLM.

The external calling agent controls a vendor-neutral prepare → judge → submit → continue tool loop. The CLI prepares deterministic evidence, validates submitted judgments, persists provenance, and performs deterministic continuation only. The external LLM performs semantic atomization, B1–B9 assignment (including policy components in B5), relationship interpretation, cross-source equivalence, and redundancy judgments. Lexical, token, polarity, resource, precedence, or workflow heuristics can be evidence, but cannot make semantic decisions or exclude declared scope.

Semantically equivalent components form the Semantic Core. Components not represented in the Core remain attributed to their source as Extensions and are stored in the shared extension pool with provenance. Unclassified remainder slices stay byte-preserved and source-scoped and are excluded from that pool until classified. “Linearly independent” means that each canonical atom contributes distinct semantics not already captured by the other atoms; complete coverage is demonstrated by successful reconstruction. B1–B9 category assignment alone does not prove independence.

Both original frameworks are reconstructed from the Semantic Core, their respective Extensions, and their provenance-bound remainder. Every original skill receives an LLM judgment of semantic equivalence against its reconstruction, with evidence, rationale, and an explicit uncertainty state. A negative or uncertain judgment is retained and does not count as a successful round-trip. The CLI verifies snapshot and file coverage, IDs, schema, source references, content hashes, and byte conservation.

## Acceptance criteria

- [x] The E2E pins the two accepted commit SHAs above and records the exact source manifest for each snapshot.
- [x] The manifest accounts for every tracked file and all in-scope framework units; every stable evidence chunk is judged, and no heuristic silently narrows the declared scope.
- [x] A live, vendor-neutral external agent demonstrates the prepare → LLM judgment → submit → continue cycle. Evolution Lab contains no model invocation or model-callback path; this first run does not require a CI pipeline.
- [x] Deterministic tests can replay the saved structured judgments through the same prepare/submit/continue contract without invoking a live model; no CI pipeline is configured as part of this scope.
- [x] The external LLM decomposes all in-scope semantics into atomic components, maps each to exactly one B1–B9 dimension (including B5 policies), and judges typed semantic relationships and non-redundancy. CLI structure and lexical signals are evidence only.
- [x] The external LLM classifies cross-source semantic equivalents into the Semantic Core and retains all non-core classified components as source-owned Extensions in the shared pool, with provenance and uncertainty recorded.
- [x] Every unclassified source slice remains byte-preserved, source-scoped, provenance-bound, and outside the shared extension pool until classified.
- [x] Both original frameworks are reconstructed from the Core, their own Extensions, and retained remainder; deterministic verification confirms source and manifest coverage, provenance integrity, and byte conservation.
- [x] Every original skill has an LLM semantic-equivalence judgment against its reconstruction, supported by source references, rationale, and uncertainty. Completion requires every skill to be judged equivalent.
- [x] No token-cosine score or heuristic is presented as semantic similarity. The comparator and extraction contracts identify all semantic judgments as external LLM decisions.

## Comments

### 2026-11-25 — Comparison tool loop restored; live pinned E2E still owned by ticket 34

The agent-controlled tool loop is wired into `ariadne metis`: `prepare` / `submit` / `continue`
for source evidence and canonical decomposition, `core-prepare` / `core-submit` / `core-continue`
for cross-source comparison and Semantic Core/Extension classification, and `basis-prepare` /
`basis-submit` / `basis-continue` for the Semantic Basis audit. Every command is deterministic:
it returns evidence with provenance, validates revisions/ids/evidence references, persists
judgments with rationale and uncertainty, and continues. `--enable-llm` is rejected and
`tests/metis/semantic-loop-boundary.test.ts` guards the CLI against provider SDKs, clients, and
credential reads.

The comparator no longer presents lexical output as semantics. `compare` emits
`diagnostic_overlap` scores under matrices marked `judgment_state: "pending-external-llm"`, with
`semantic_judgment: "pending-external-llm"` on the envelope; the `similarity_score` /
`alignment_type` vocabulary is removed from the comparison schema and the visualization renders
numeric overlap bands only. `tests/metis/comparison.test.ts` asserts the diagnostic contract and
the absence of the old semantic labels.

Only the final acceptance bullet is verified here. The pinned-snapshot manifest, live external
judgment cycle, reconstruction, and per-skill equivalence bullets require the live run tracked
by [34-run-live-pinned-snapshot-e2e](34-run-live-pinned-snapshot-e2e.md); the round-trip CLI
(ticket 32) is still unwired in this checkout, so ticket 23 stays open.

Verification: `npm run typecheck:src` (pass), `npm run test:arch` (pass),
`npx vitest run tests/metis/comparison.test.ts tests/metis/core-classification.test.ts tests/metis/evidence-preparation.test.ts tests/metis/submit-decomposition.test.ts tests/metis/basis-audit.test.ts tests/metis/visualization.test.ts tests/metis/semantic-loop-boundary.test.ts --testTimeout 30000` (pass).

## Child Implementation Tickets

- [x] [27-prepare-pinned-framework-evidence](27-prepare-pinned-framework-evidence.md) — Resolved (`a720a5e`). Deterministic evidence preparation and manifests for both pinned framework snapshots.
- [x] [28-submit-canonical-decomposition-judgments](28-submit-canonical-decomposition-judgments.md) — Resolved (`ff6b19e`). Deterministic submission and validation of external LLM decomposition judgments.
- [x] [29-audit-semantic-basis-coverage-and-independence](29-audit-semantic-basis-coverage-and-independence.md) — Resolved (`1ac43f0e`). Deterministic basis audit CLI operations for component distinctness and evidence coverage.
- [x] [30-classify-semantic-core-and-source-extensions](30-classify-semantic-core-and-source-extensions.md) — Resolved (`4aa2fb13`). Pairwise comparison evidence, Core equivalence and Extension classification.
- [x] [31-reconstruct-framework-snapshots](31-reconstruct-framework-snapshots.md) — Resolved (`39dec4e1`). Deterministic reconstruction of both framework snapshots from Core, Extensions, and remainder with byte conservation.
- [x] [32-judge-per-skill-semantic-round-trip](32-judge-per-skill-semantic-round-trip.md) — Resolved (`ac4153d6`). Per-skill comparison evidence, external LLM equivalence judgment validation and persistence.
- [x] [33-replay-saved-judgments-offline](33-replay-saved-judgments-offline.md) — Resolved (`3f449959`). Deterministic offline replay of saved structured judgments reproducing the full pipeline without live model calls.
- [x] [34-run-live-pinned-snapshot-e2e](34-run-live-pinned-snapshot-e2e.md) — Resolved. Live external-judge run over both pinned snapshots: 145 chunks judged, 145 components, 53/53 skills equivalent; saved bundle replays offline.

## Comments

### 2026-11-26 — Closed by ticket 34

The live public seam now exists and was exercised: `roundtrip-prepare|submit|continue` plus deterministic `replay` were restored, the pinned manifests account for 190 and 238 tracked files, every stable evidence chunk was judged by the external agent, and the saved judgments replay through the same contract with no model call. Evidence: `.scratch/universal-agent-harness/evidence/34-live-roundtrip/`. Verification: `typecheck:src`, `test:arch` (27/27), `live-roundtrip-replay.test.ts`, `roundtrip-judgment.test.ts` all green.

## Deferred from this E2E

- Asymmetric gap analysis (capabilities present in one source and missing from the other).
- Design or construction of a third framework, including combining Extensions to produce a new framework.
- General semantic drift and lineage review beyond the judgments needed for decomposition and round-trip.
- Benchmark evaluation and CI integration.
- Selecting, bundling, or invoking an LLM provider from Evolution Lab.

