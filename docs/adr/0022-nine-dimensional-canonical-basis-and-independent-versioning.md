# Nine-Dimensional Canonical Basis and Independent Versioning

**Status: accepted; basis interpretation clarified by [ADR-0032](0032-semantic-independence-of-canonical-components.md).**

ADR-0032 clarifies that B1–B9 are canonical classification dimensions, not a numerical vector space. The first E2E's independence requirement applies to the semantic components assigned to those dimensions.

The Universal Agent Harness Metamodel establishes nine canonical classification dimensions (B1–B9), 18 typed relationship kinds with endpoint contracts and anti-reflexivity constraints, and an independent triple versioning coordinate system (`metamodel_version`, `basis_version`, `analyzer_version`). The semantic independence requirement for components assigned to those dimensions is defined by ADR-0032.

## Context and Decision

Different agent frameworks model components using disparate abstractions: skills, tools, workflows, prompts, personas, guardrails, state hooks, and evaluators. To compare, synthesize, and track evolution across frameworks without information loss or semantic conflation, the system requires a structurally stable canonical representation with traceable source provenance.

We resolved this by defining:
1. **The 9 Canonical Basis Dimensions (B1–B9)**:
   - `Contracts` (B1): Preconditions, postconditions, invariants, caller/host capability requirements.
   - `Operations` (B2): Atomic executable actions, tools, commands, API calls, side-effect declarations, retry policies.
   - `Workflows` (B3): Sequential/DAG/state-machine execution models, phase sequences, terminal conditions.
   - `Traits` (B4): Behavioral personas, cognitive tone, verbosity, operational guidelines.
   - `Policies` (B5): Guardrails, permissions, precedence ranks, strict blocking vs audit enforcement.
   - `Artifacts` (B6): Inputs, outputs, intermediate documents, schemas, persistence scopes.
   - `State` (B7): Ephemeral turns, session variables, persistent workspaces, eviction policies.
   - `Adapters` (B8): Runtime shims, MCP servers, target platforms (`claude-code`, `gemini-cli`, `agent-skills`).
   - `Verification` (B9): Oracles, assertions, benchmark suites, pass/fail criteria, fatal vs retry verdicts.

2. **18 Typed Relationship Kinds**:
   `invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, and `derived_from`.
   Every relationship enforces source/target dimension endpoint contracts and strict anti-reflexivity (`source_id !== target_id`).

3. **Independent Versioning Coordinates**:
   - `metamodel_version` (1.0.0): Governs entity record layouts, envelope structures, relationship syntax, and ID formatting.
   - `basis_version` (1.0.0): Governs the semantic taxonomy of the 9 canonical dimensions and classification primitives.
   - `analyzer_version` (1.0.0): Governs parser implementation logic, heuristics, and AST extraction rules.

Separating these coordinates ensures that refining taxonomy tags bumps `basis_version` without breaking metamodel schemas, and tuning parser heuristics bumps `analyzer_version` without invalidating historical basis mappings.

## Considered Options

- **Single Global Monolithic Version String**: Rejected. Bumping a single version whenever parser regexes or AST heuristics change would suggest the fundamental metamodel or semantic basis changed, causing false-positive compatibility failures across historical IR snapshots.
- **Unconstrained Free-Form Tags Instead of 9 Fixed Basis Dimensions**: Rejected. Free-form tagging leads to semantic drift, fragmented vocabularies across frameworks, and failure of automated cross-framework matrix comparisons.
- **Untyped Relationship Graph**: Rejected. Allowing arbitrary untyped edges prevents automated relationship rewiring during hybridization and makes cycle detection and policy conflict analysis impossible.

## Consequences

- All extracted components must map to exactly one canonical Basis dimension (B1–B9).
- All graph relationships must be typed with one of the 18 canonical kinds and satisfy endpoint dimension constraints.
- IR documents record all three version strings in their root envelope.
