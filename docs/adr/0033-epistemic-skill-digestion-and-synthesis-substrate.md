# Epistemic Skill Digestion and Synthesis Substrate

**Status: accepted.**

**Date: 2026-10-17**

The system establishes an Epistemic Skill Digestion Substrate ("желудок"), combining Evolution Lab's deterministic Canonical Basis (B1–B9) decomposition and content-addressed storage with Ariadne's epistemic conflict arbitration and workflow synthesis.

Key architectural invariants:
1. **Dual Substrate Representation**: The substrate maintains both a content-addressed Canonical IR Graph and a physical filesystem cache (`.harness-lab/substrate/skills/<slug>/`) where each digested skill is accompanied by an autonomous B7 verification test suite for test harnesses.
2. **Anchored Semantic Clustering**: Multi-skill repositories are decomposed by identifying user-facing command/intent seeds and clustering AST component neighborhoods using natural language semantic classifications.
3. **Modal Semantic Core**: Contradictory policies across skills are reconciled into an invariant shared Semantic Core with explicit parameterized execution modes declared in YAML frontmatter (`modes: [...]`), validated via ADR-0031 compliant external agent judgments.
4. **Two-Level Modular Reconstruction**: Reconstruction emits discrete micro-skills, state-machine macro-workflows, and platform configuration overlays instead of monolithic single-file outputs.
5. **Unified CLI**: Executed via `ariadne digest <source>` with deterministic analysis and interactive agent confirmation gates.

## Considered Options

- **Monolithic single-file synthesis**: Rejected because emitting 60,000+ line hybrid files overwhelms model context windows and destroys fine-grained modularity.
- **Pure blind graph community detection (Louvain/Leiden)**: Rejected due to the hairball coupling problem where skills either fragment into tiny disconnected tokens or coalesce into a single giant component.
- **Strictness-wins pruning (`STRICTEST_WINS`)**: Rejected because it suppresses valid lightweight workflows (e.g. inline fast feedback) in favor of heavy protocols, eliminating developer choice.
