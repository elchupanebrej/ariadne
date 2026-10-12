# Universal Agent Harness Metamodel & Evolution Lab

Label: `wayfinder:map`

## Destination

A decision-complete formal specification, architecture decision record set, and verified IR schema suite for the Universal Agent Harness Metamodel & Evolution Lab (system for analyzing, decomposing, reconstructing, comparing, tracking evolution, and synthesizing AI-agent harness frameworks and skill libraries). Implementation of runnable stages is handed off after all decisions are locked.

## Notes

- Effort scope: Universal Agent Harness Metamodel & Evolution Lab (as specified in ТЗ).
- Planning before doing (Decision 5.B): this Wayfinder effort produces decisions, formal schemas, and a consolidated `spec.md`; software build execution is handed off to a dedicated implementation effort once the route is clear.
- Subsystem placement: co-located TypeScript subsystem under `src/` (provisional working name `src/evolution-lab/`, final product branding TBD) with standalone CLI binary and optional Ariadne bridge.
- Runtime stack: Node 22+, TypeScript 5.9, Zod 4 for the 9-dimensional metamodel, 18 relations, and 15 IR schemas.
- Extraction boundary: two-tiered architecture (deterministic AST baseline for reproducible CI + pluggable LLM semantic classifier).
- Storage layout: `.harness-lab/` outside Git tracking for content-addressed snapshots, IR artifacts, and lineage logs.
- Primary reference sources: `mattpocock/skills` and `backnotprop/pstack`, expandable to 10+ frameworks via registry without code edits.
- The 9 Canonical Basis Dimensions: Contracts (B1), Operations (B2), Workflows (B3), Traits (B4), Policies (B5), Artifacts (B6), State (B7), Adapters (B8), Verification (B9).
- Metamodel and Basis are versioned independently.
- Canonical Intermediate Representation (IR) preserves lossless representation with explicit unnormalized remainders and source provenance (repo, commit, file, line range, hash, extraction method, confidence, rationale).
- Git repository operations on 9p mounts must strictly use plumbing (see `docs/agents/git-plumbing.md`).
- All code changes under `src/` must pass `npm run test:arch` and maintain zero documentation drift.

## Decisions so far

- [Decide runtime stack and repo placement](issues/01-decide-runtime-stack-and-repo-placement.md) — Co-located TypeScript subsystem under src/ (provisional name TBD) with Zod 4 schemas, two-tiered deterministic AST + LLM extraction, .harness-lab/ storage, and strict planning-to-spec handoff.
- [Formalize metamodel and basis schemas](issues/02-formalize-metamodel-and-basis-schemas.md) — Formalized the 9-dimensional canonical basis (B1–B9), 18 typed relationships with endpoint contracts, 15 canonical IR entities, source provenance tuples, lossless remainder accounting, and deterministic stable entity IDs with verified Zod 4 schemas.
- [Design snapshot registry and ingestion](issues/03-design-snapshot-registry-and-ingestion.md) — Specified 9p-optimized ingestion using bare git mirrors and plumbing extraction, declarative FrameworkRegistry with 10 reference frameworks (2 primary + 8 config-only), content-addressed immutable snapshots with SHA-256 Merkle manifests, and strict storage decoupling from IR analysis data.
- [Design deterministic and LLM extraction pipeline](issues/04-design-deterministic-and-llm-extraction-pipeline.md) — Specified two-tiered extraction boundary (Tier 1 deterministic AST parser for offline CI + Tier 2 pluggable structured LLM semantic classifier), adaptive 8-unit discovery engine, 1D interval union lossless remainder accounting, and cryptographic SHA-256 slice provenance verification.
- [Specify foundation CLI grammar and synthetic fixtures](issues/05-specify-foundation-cli-grammar-and-synthetic-fixtures.md) — Specified core CLI grammar (sync, discover, analyze, validate) with deterministic POSIX exit codes and JSON envelopes, formalized all 14 Stage 1 synthetic drift fixtures across 15 drift categories and 10 entity lineage events, and verified validation engine oracles with 22 passing tests.
- [Specify reference framework decomposition and provenance](issues/06-specify-reference-framework-decomposition-and-provenance.md) — Specified deterministic decomposition rules, canonical IR mapping into the 9 Canonical Basis dimensions (B1–B9) and 18 relationship kinds for mattpocock/skills and backnotprop/pstack snapshots, cryptographic SHA-256 provenance slice verification, lossless remainder accounting with strict byte conservation proofs, and Stage 2 acceptance audit quality gates with 20 passing tests.
- [Design reconstructor and fidelity verifiers](issues/07-design-reconstructor-and-fidelity-verifiers.md) — Specified dual-target reconstructors (native framework formats and host-agnostic Portable Agent Skills SKILL.md format), Tier 1 structural fidelity oracles with 100% remainder retention, Tier 2 differential behavioral execution oracles across tdd/teach/code-review benchmark tasks with zero fatal contract violations, and Stage 3 quality gate acceptance audits with 22 passing tests.
- [Design cross-framework comparator and drift engine](issues/08-design-cross-framework-comparator-and-drift-engine.md) — Specified multi-level comparison engine across 6 matrix permutations (component, structural, behavioral), semantic diff isolating textual variance from normative requirement modifications, 15 historical drift category detectors, and 10 entity lineage lifecycle events with verified Zod 4 schemas and 29 passing tests.
- [Design visualization and exploration engine](issues/09-design-visualization-and-exploration-engine.md) — Specified 4 core views (Metamodel Graph Explorer with B1–B9 basis colors and 18 relationships, Multi-Level Matrix Visualizer across 6 permutations with drill-down, Historical Evolution Drift Timeline with 15 categories, Semantic Diff & Lineage DAG Viewer), multi-modal delivery with self-contained offline HTML bundle as primary CI artifact, terminal TUI, vector SVG/JSON exporters, and Stage 5 quality gate acceptance audit with 26 passing tests.
- [Design synthesis and hybridization engine](issues/10-design-synthesis-and-hybridization-engine.md) — Specified cross-framework component hybridization across Basis Dimensions (B1–B9), declarative recipes, policy conflict arbitration (4 collision categories, 4 resolution strategies), graph rewiring across the 18 typed relationship kinds, multi-target re-composition into portable SKILL.md and native formats, and Stage 6 acceptance quality gates with 20 passing tests.
- [Design empirical evaluation and ablation engine](issues/11-design-empirical-evaluation-and-ablation-engine.md) — Formalized 5 standardized benchmark suites (TDD, Teach, Review, Sec, Gov), automated EvaluationRun generation (Entity 13), systematic multi-axis ablation optimizer with clean edge pruning, causal sensitivity classification, and multi-objective Pareto minimal effective harness discovery with 20 passing tests.
- [Design continuous drift monitoring daemon](issues/12-design-continuous-drift-monitoring-daemon.md) — Specified continuous drift monitoring daemon with atomic process mutual exclusion and heartbeat TTL, 9p-friendly remote HEAD probing and cache short-circuiting, incremental AST decomposition parity, normative modality shift classification, downstream hybrid regression gating, HMAC-SHA256 authenticated webhooks, and append-only audit ledgers with 23 passing tests.

## Not yet specified

<!-- Fog of war: in-scope questions to graduate as the frontier advances -->

_None remaining. All in-scope architectural stages have graduated into active frontier and dependency-wired tickets (11, 12, 13)._


## Out of scope

<!-- Work ruled beyond the destination; closed, never graduates -->

- Replacing existing production agent host runtimes (Claude Code, Gemini CLI, OpenCode) with a custom general-purpose LLM execution daemon.
- Unverifiable subjective quality scoring without empirical verification or user-defined optimization objective functions.
- Destructive rewriting or mutating of third-party source repositories.
