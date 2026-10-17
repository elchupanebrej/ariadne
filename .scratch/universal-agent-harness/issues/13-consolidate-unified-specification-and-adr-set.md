# Consolidate unified specification and ADR set

Type: task
Status: resolved
Amended by: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), with implementation gaps in [issues 23–25](../map.md#not-yet-specified)
Blocked by: 11-design-empirical-evaluation-and-ablation-engine, 12-design-continuous-drift-monitoring-daemon
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: universal-harness-lead

## Question

How should all Stage 1–7 architectural resolutions, verified IR schemas, drift engines, and quality gate oracles be compiled into a consolidated, normative `spec.md` and complete ADR set to achieve the map's destination and execute implementation handoff?

## Context

Map Destination specifies:
- A decision-complete formal specification (`spec.md`), architecture decision record set, and verified IR schema suite for the Universal Agent Harness Metamodel & Evolution Lab.
- Implementation of runnable stages is handed off after all decisions are locked.
- Zero open decisions, complete Gherkin acceptance contracts, and unified schema catalog.

## Answer

All Stage 1–7 architectural resolutions, verified Zod 4 schemas, drift engines, and quality gate oracles have been compiled into a consolidated, normative specification (`spec.md`) and a complete 10-record Architecture Decision Record suite (ADR-0021 through ADR-0030), fulfilling the map's Destination in its entirety.

### 1. Concrete Deliverables
- **Unified Normative Specification**: [`spec.md`](../spec.md) — 16-section authoritative contract establishing the metamodel, canonical basis (B1–B9), 18 typed relationships, 15 IR entities, 9p git plumbing ingestion, two-tiered extraction, dual-target reconstruction, multi-level matrix comparison, 15 drift categories, 4-view visualization, synthesis recipes, empirical evaluation, continuous drift daemon, and implementation handoff.
- **Complete Architecture Decision Record (ADR) Suite**:
  1. [`ADR-0021`](../../../docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md): Universal Agent Harness Architecture (subsystem placement under `src/evolution-lab/`, toolchain sharing, pure planning-to-spec handoff).
  2. [`ADR-0022`](../../../docs/adr/0022-nine-dimensional-canonical-basis-and-independent-versioning.md): Nine-Dimensional Canonical Basis (B1–B9), 18 typed relationship kinds, and independent triple version coordinates.
  3. [`ADR-0023`](../../../docs/adr/0023-two-tiered-deterministic-ast-and-pluggable-llm-extraction.md): Two-Tiered Extraction Boundary (offline deterministic AST parser + pluggable LLM classifier, 8 discovery units).
  4. [`ADR-0024`](../../../docs/adr/0024-content-addressed-storage-and-lossless-remainder-provenance.md): Content-Addressed Storage, 9p plumbing ingestion, 1D remainder union, and SHA-256 slice provenance verification.
  5. [`ADR-0025`](../../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md): Dual-Target Reconstruction (native + portable `SKILL.md`) and multi-tiered fidelity verification oracles.
  6. [`ADR-0026`](../../../docs/adr/0026-multi-level-drift-engine-and-normative-modality-classification.md): Multi-Level Framework Comparator (6 permutations), 15 historical drift categories, 10 lineage events, and RFC 2119 modality shifts.
  7. [`ADR-0027`](../../../docs/adr/0027-multi-modal-visualization-and-exploration-engine.md): Multi-Modal Visualization (4 interactive views, offline zero-dependency HTML artifact, TUI renderer, vector SVG/JSON exporters).
  8. [`ADR-0028`](../../../docs/adr/0028-component-hybridization-and-policy-conflict-arbitration.md): Cross-Framework Component Hybridization (declarative recipes, 4 collision categories, 4 arbitration strategies, 18-kind rewiring).
  9. [`ADR-0029`](../../../docs/adr/0029-empirical-evaluation-and-causal-ablation-engine.md): Empirical Evaluation & Ablation Engine (5 benchmark suites, `EvaluationRun` Entity 13, causal sensitivity, Pareto MEH discovery).
  10. [`ADR-0030`](../../../docs/adr/0030-continuous-drift-monitoring-daemon-and-audit-ledger.md): Continuous Drift Monitoring Daemon (120s TTL lockfile, 9p remote HEAD probing, incremental AST cache, HMAC-SHA256 alerts, audit ledger).
- **Executable Zod 4 Schemas & Engine Modules**: 11 production-grade schema and engine assets under [`.scratch/universal-agent-harness/assets/`](../assets/).
- **Automated Verification Test Suites**: 11 Vitest test suites encompassing **217 automated tests with 100% green pass rate**.

### 2. Consolidated Quality Gates Matrix (Stages 1–7)
All 10 core Quality Gate audit functions have been verified against automated tests:
- `auditStage1Metamodel`: Basis B1–B9, 18 relations, 15 IR entities (4/4 tests).
- `auditStage1Ingestion`: Bare git plumbing, Merkle manifests, snapshot isolation (13/13 tests).
- `auditStage1Extraction`: Two-tiered extraction, 8 discovery units, 1D remainder union (18/18 tests).
- `auditStage1CliAndFixtures`: POSIX exit codes, 14 synthetic drift fixtures, 15 drift types (22/22 tests).
- `auditStage2Decomposition`: mattpocock/skills & pstack decomposition, byte conservation (20/20 tests).
- `auditStage3Reconstruction`: Native & portable reconstruction, 100% remainder retention (22/22 tests).
- `auditStage4Comparison`: 6 matrix permutations, 15 drift categories, 10 lineage events (29/29 tests).
- `auditStage5Visualization`: 4 core views, offline HTML report, TUI, vector SVG/JSON (26/26 tests).
- `auditStage6Synthesis`: Hybrid recipes, policy collision arbitration, 18-kind rewiring (20/20 tests).
- `auditStage7EmpiricalEvaluation`: 5 benchmark suites, EvaluationRun (Entity 13), Pareto MEH (20/20 tests).
- `auditStage7Daemon`: Process lockfile (120s TTL), 9p probing, incremental AST cache, HMAC alerts, audit ledger (23/23 tests).
- **Total: 217 / 217 passing tests across all stages.**

### 3. Implementation Handoff Roadmap
The Wayfinder effort is complete. Software build execution is structured into 4 sequential implementation waves under `src/evolution-lab/`:
- **Wave 1**: Foundation Runtime & Storage (`metamodel/`, `storage/`, `extractor/`).
- **Wave 2**: Decomposition & Reconstruction (`registry/`, `reconstructor/`, `oracles/`).
- **Wave 3**: Comparison, Drift & Visualization (`comparator/`, `lineage/`, `visualizer/`).
- **Wave 4**: Synthesis, Evaluation & Daemon (`synthesizer/`, `evaluator/`, `daemon/`, `cli/`).
Zero open architectural decisions remain.
