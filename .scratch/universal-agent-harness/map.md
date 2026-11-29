# Universal Agent Harness Metamodel & Evolution Lab

Label: `wayfinder:map`

## Destination

A decision-complete formal specification, architecture decision record set, and verified IR schema suite for the Universal Agent Harness Metamodel & Evolution Lab (system for analyzing, decomposing, reconstructing, comparing, tracking evolution, and synthesizing AI-agent harness frameworks and skill libraries). Implementation of runnable stages is handed off after all decisions are locked.

## Notes

- Effort scope: Universal Agent Harness Metamodel & Evolution Lab (as specified in ТЗ).
- Planning before doing (Decision 5.B): this Wayfinder effort produces decisions, formal schemas, and a consolidated `spec.md`; software build execution is handed off to a dedicated implementation effort once the route is clear.
- Subsystem placement: co-located TypeScript subsystem under `src/` (provisional working name `src/evolution-lab/`, final product branding TBD) with standalone CLI binary and optional Ariadne bridge.
- Runtime stack: Node 22+, TypeScript 5.9, Zod 4 for the 9-dimensional metamodel, 18 relations, and 15 IR schemas.
- Current extraction and semantic-decision boundary: deterministic CLI prepares evidence; the orchestrating agent invokes the external LLM for all semantic classification and judgment, then submits structured results for deterministic validation and continuation ([ADR-0031](../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md)).
- Storage layout: `.harness-lab/` outside Git tracking for content-addressed snapshots, IR artifacts, and lineage logs.
- Primary reference sources: `mattpocock/skills` and `backnotprop/pstack`, expandable to 10+ frameworks via registry without code edits.
- First live E2E scope is fixed to the full declared contents of `mattpocock/skills@49dd158d1076134a641b33efb035946536778336` and `backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5`, with complete source and chunk manifests.
- The first E2E decomposes all in-scope units into atomic B1–B9 components (including B5 policies), uses an external LLM to identify the Semantic Core and source-owned Extensions, reconstructs both original frameworks, and obtains an LLM equivalence judgment for every original skill.
- The live tool loop is controlled by a vendor-neutral external agent; Evolution Lab remains deterministic and does not select or invoke a model provider. No CI or benchmark evaluation is included in this E2E.
- For this effort, basis independence means each canonical component adds distinct semantics and the complete set reconstructs the source. B1–B9 are classification dimensions and do not, by themselves, prove independence.
- Asymmetric gap analysis and third-framework design are deferred until after the original-framework round-trip, then return for a separate Ariadne pass.
- The 9 Canonical Classification Dimensions: Contracts (B1), Operations (B2), Workflows (B3), Traits (B4), Policies (B5), Artifacts (B6), State (B7), Adapters (B8), Verification (B9).
- [ADR-0032](../../docs/adr/0032-semantic-independence-of-canonical-components.md) clarifies that basis independence is semantic non-redundancy among components; B1–B9 remain classification dimensions.
- Metamodel and Basis are versioned independently.
- Canonical Intermediate Representation (IR) preserves lossless representation with explicit unnormalized remainders and source provenance (repo, commit, file, line range, hash, extraction method, confidence, rationale).
- Git repository operations on 9p mounts must strictly use plumbing (see `docs/agents/git-plumbing.md`).
- All code changes under `src/` must pass `npm run test:arch` and maintain zero documentation drift.

## Decisions so far

- [Decide runtime stack and repo placement](issues/01-decide-runtime-stack-and-repo-placement.md) — Co-located TypeScript subsystem under src/ (provisional name TBD) with Zod 4 schemas, two-tiered deterministic AST + LLM extraction, .harness-lab/ storage, and strict planning-to-spec handoff.
- [Formalize metamodel and basis schemas](issues/02-formalize-metamodel-and-basis-schemas.md) — Formalized the 9-dimensional canonical basis (B1–B9), 18 typed relationships with endpoint contracts, 15 canonical IR entities, source provenance tuples, lossless remainder accounting, and deterministic stable entity IDs with verified Zod 4 schemas.
- [Design snapshot registry and ingestion](issues/03-design-snapshot-registry-and-ingestion.md) — Specified 9p-optimized ingestion using bare git mirrors and plumbing extraction, declarative FrameworkRegistry with 10 reference frameworks (2 primary + 8 config-only), content-addressed immutable snapshots with SHA-256 Merkle manifests, and strict storage decoupling from IR analysis data.
- [Design deterministic and LLM extraction pipeline](issues/04-design-deterministic-and-llm-extraction-pipeline.md) — Preserves deterministic AST parsing, adaptive 8-unit discovery, lossless remainder accounting, and SHA-256 provenance. Its former in-CLI Tier 2 classifier is amended by ADR-0031; external-agent remainder judgments are tracked in [issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md).
- [Specify foundation CLI grammar and synthetic fixtures](issues/05-specify-foundation-cli-grammar-and-synthetic-fixtures.md) — Specified core CLI grammar (sync, discover, analyze, validate) with deterministic POSIX exit codes and JSON envelopes, formalized all 14 Stage 1 synthetic drift fixtures across 15 drift categories and 10 entity lineage events, and verified validation engine oracles with 22 passing tests.
- [Specify reference framework decomposition and provenance](issues/06-specify-reference-framework-decomposition-and-provenance.md) — Specified deterministic decomposition rules, canonical IR mapping into the 9 Canonical Basis dimensions (B1–B9) and 18 relationship kinds for mattpocock/skills and backnotprop/pstack snapshots, cryptographic SHA-256 provenance slice verification, lossless remainder accounting with strict byte conservation proofs, and Stage 2 acceptance audit quality gates with 20 passing tests.
- [Design reconstructor and fidelity verifiers](issues/07-design-reconstructor-and-fidelity-verifiers.md) — Specified dual-target reconstructors (native framework formats and host-agnostic Portable Agent Skills SKILL.md format), Tier 1 structural fidelity oracles with 100% remainder retention, Tier 2 differential behavioral execution oracles across tdd/teach/code-review benchmark tasks with zero fatal contract violations, and Stage 3 quality gate acceptance audits with 22 passing tests.
- [Design cross-framework comparator and drift engine](issues/08-design-cross-framework-comparator-and-drift-engine.md) — Defines deterministic matrices, structural evidence, drift taxonomy, and lineage record shapes. Semantic matching, diff, and lineage judgments are amended by ADR-0031; implementation is tracked in [issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md).
- [Design visualization and exploration engine](issues/09-design-visualization-and-exploration-engine.md) — Specified 4 core views (Metamodel Graph Explorer with B1–B9 basis colors and 18 relationships, Multi-Level Matrix Visualizer across 6 permutations with drill-down, Historical Evolution Drift Timeline with 15 categories, Semantic Diff & Lineage DAG Viewer), multi-modal delivery with self-contained offline HTML bundle as primary CI artifact, terminal TUI, vector SVG/JSON exporters, and Stage 5 quality gate acceptance audit with 26 passing tests.
- [Design synthesis and hybridization engine](issues/10-design-synthesis-and-hybridization-engine.md) — Preserves declarative recipes, deterministic graph rewiring, and multi-target serialization. Conflict meaning and proposed resolution now come from the external LLM; implementation is tracked in [issue 24](issues/24-llm-mediated-synthesis-conflict-analysis.md).
- [Design empirical evaluation and ablation engine](issues/11-design-empirical-evaluation-and-ablation-engine.md) — Preserves objective measurements, deterministic aggregation, ablation, and Pareto analysis. Rubric-based qualitative judgments are supplied by the external LLM and remain distinct from measured outcomes; implementation is tracked in [issue 25](issues/25-external-llm-benchmark-judging.md).
- [Design continuous drift monitoring daemon](issues/12-design-continuous-drift-monitoring-daemon.md) — Specified continuous drift monitoring daemon with atomic process mutual exclusion and heartbeat TTL, 9p-friendly remote HEAD probing and cache short-circuiting, incremental AST decomposition parity, normative modality shift classification, downstream hybrid regression gating, HMAC-SHA256 authenticated webhooks, and append-only audit ledgers with 23 passing tests.
- [Consolidate unified specification and ADR set](issues/13-consolidate-unified-specification-and-adr-set.md) — Compiled the original Stage 1–7 resolutions into spec.md and ADR-0021–0030. ADR-0031 amends the semantic-decision boundary; ADR-0032 clarifies the semantic independence contract.
- [Prepare pinned framework evidence](issues/27-prepare-pinned-framework-evidence.md) — Implemented deterministic `prepare` CLI operation providing complete, stable evidence chunks, hashes, and evidence manifests under `.harness-lab/evidence/` with pinned registry entries.
- [Submit canonical decomposition judgments](issues/28-submit-canonical-decomposition-judgments.md) — Implemented deterministic `submit` and `continue` CLI operations validating and persisting external-LLM decomposition judgments, provenance anchors, rationale, and uncertainty without internal model calls.
- [Audit semantic basis coverage and independence](issues/29-audit-semantic-basis-coverage-and-independence.md) — Implemented deterministic `basis-audit` preparation, validation, and status evaluation checking component distinctness and complete evidence coverage without local semantic inference.
- [Classify the Semantic Core and Source Extensions](issues/30-classify-semantic-core-and-source-extensions.md) — Implemented deterministic `core-prepare`, `core-submit`, and `core-continue` operations generating pairwise comparison evidence, validating external-LLM Core equivalence and Extension judgments, and persisting complete status accounting.
- [Reconstruct Both Framework Snapshots](issues/31-reconstruct-framework-snapshots.md) — Implemented deterministic `reconstruct-snapshots` CLI operation reconstructing original framework snapshots from the Semantic Core, source Extensions, and Preserved Remainder, verifying complete scope, provenance, and remainder conservation with zero semantic claims.
- [Judge the Semantic Round-Trip for Every Original Skill](issues/32-judge-per-skill-semantic-round-trip.md) — Implemented deterministic `roundtrip-prepare`, `roundtrip-submit`, and `roundtrip-continue` CLI operations providing per-skill comparison evidence, validating external-LLM semantic equivalence judgments, and requiring affirmative judgments for all skills before round-trip success.
- [Replay Saved Judgments Without a Live LLM](issues/33-replay-saved-judgments-offline.md) — Implemented deterministic `replay` CLI operation reproducing the complete decomposition, core classification, reconstruction, and round-trip verification from saved structured judgments without a live model, network provider, or callback.

## Not yet specified

<!-- Fog of war: in-scope questions to graduate as the frontier advances -->

The semantic-decision boundary is decided by ADR-0031, the basis interpretation by ADR-0032, and the first real-framework E2E scope is agreed. The focused spec and approved test seam are recorded in [Issue 26](issues/26-semantic-core-round-trip-e2e-spec.md); implementation remains open in [Issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md):
- [Issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md): full-scope decomposition, Semantic Core and Extensions, original-framework reconstruction, and per-skill LLM semantic round-trip using the two pinned snapshots.
- [Issue 24](issues/24-llm-mediated-synthesis-conflict-analysis.md): synthesis conflict boundary triaged `ready-for-agent`; implementation is tracked in issues 35–39. Third-framework synthesis design remains deferred.
- [Issue 25](issues/25-external-llm-benchmark-judging.md): deferred external-LLM benchmark judgments alongside empirical results.


## Out of scope

<!-- Work ruled beyond the destination; closed, never graduates -->

- Replacing existing production agent host runtimes (Claude Code, Gemini CLI, OpenCode) with a custom general-purpose LLM execution daemon.
- Unsupported qualitative claims without a declared rubric, evidence, and uncertainty. Rubric-based external LLM judgments are allowed as separately reported qualitative results; they do not replace empirical measurements.
- Destructive rewriting or mutating of third-party source repositories.
