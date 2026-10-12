# Formalize metamodel and basis schemas

Type: task
Status: resolved
Blocked by: 01-decide-runtime-stack-and-repo-placement
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: `universal-harness-lead`

## Question

What is the formal specification and code schema (e.g. Zod schemas) for the 9-dimensional canonical metamodel (Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification), typed relationships, stable entity IDs, source provenance tuples, and lossless remainder storage?

## Context

ТЗ Section 4 and Section 5 specify:
- 9 dimensions of the basis (`Contracts`, `Operations`, `Workflows`, `Traits`, `Policies`, `Artifacts`, `State`, `Adapters`, `Verification`).
- 18 typed relationship types (`invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, `derived_from`).
- Canonical IR entities: `Framework`, `FrameworkVersion`, `Skill`, `SkillVersion`, `ComponentDefinition`, `ComponentInstance`, `Relationship`, `ArtifactDefinition`, `WorkflowDefinition`, `SourceReference`, `ExtractionClaim`, `Reconstruction`, `EvaluationRun`, `Comparison`, `LineageEvent`.
- Provenance tuple (repo, commit, file path, line range, content hash, extraction method, analyzer version, basis version, confidence, rationale).
- Lossless preservation of unnormalized content.
- Metamodel and Basis must be versioned independently.

## Answer

The formal specification and verified Zod 4 code schemas have been completed and linked as canonical assets:
- **Formal Specification Document**: [assets/02-metamodel-and-basis-specification.md](../assets/02-metamodel-and-basis-specification.md)
- **Executable Zod 4 Schema Suite**: [assets/02-metamodel-and-basis-schemas.ts](../assets/02-metamodel-and-basis-schemas.ts)
- **Verified Vitest Test Suite**: [assets/02-metamodel-and-basis-schemas.test.ts](../assets/02-metamodel-and-basis-schemas.test.ts) (4/4 tests green)

### Key Architectural Resolutions

1. **Independent Versioning Coordinates**:
   - `metamodel_version`: Fixed to `"1.0.0"`. Governs entity record layouts, envelope structures, relationship syntax, and ID formatting.
   - `basis_version`: Fixed to `"1.0.0"`. Governs the semantic taxonomy of the 9 canonical dimensions, attribute schemas, and classification primitives.
   - `analyzer_version`: Fixed to `"1.0.0"`. Governs parser implementation logic, heuristics, and AST extraction rules.
   - *Invariance*: Upgrading extraction heuristics bumps `analyzer_version` (creating `analyzer-drift`), whereas refining dimension taxonomies bumps `basis_version` (creating `basis-drift`), without causing metamodel schema breakages.

2. **The 9-Dimensional Canonical Basis (B1–B9)**:
   - `Contracts` (B1): Preconditions, postconditions, invariants, caller/host capability requisites.
   - `Operations` (B2): Atomic executable actions, tools, commands, API calls, side-effect declarations, retry policies.
   - `Workflows` (B3): Sequential/DAG/state-machine execution models, phase sequences, terminal conditions.
   - `Traits` (B4): Behavioral personas, cognitive tone, verbosity, operational guidelines.
   - `Policies` (B5): Guardrails, permissions, precedence ranks, strict blocking vs audit enforcement.
   - `Artifacts` (B6): Inputs, outputs, intermediate documents, schemas, persistence scopes.
   - `State` (B7): Ephemeral turns, session variables, persistent workspaces, eviction policies.
   - `Adapters` (B8): Runtime shims, MCP servers, target platforms (`claude-code`, `gemini-cli`, `agent-skills`).
   - `Verification` (B9): Oracles, assertions, benchmark suites, pass/fail criteria, fatal vs retry verdicts.

3. **18 Typed Relationship Kinds with Endpoint Contracts**:
   - All 18 relationship kinds (`invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, `derived_from`) enforce strict source and target dimension restrictions.
   - Reflexive relationships (`source_id === target_id`) are rejected by schema invariants.

4. **15 Canonical IR Entities**:
   - `Framework`, `FrameworkVersion`, `Skill`, `SkillVersion`, `ComponentDefinition`, `ComponentInstance`, `Relationship`, `ArtifactDefinition`, `WorkflowDefinition`, `SourceReference`, `ExtractionClaim`, `Reconstruction`, `EvaluationRun`, `Comparison`, and `LineageEvent`.
   - Aggregated under `CanonicalIRDocumentSchema` representing a fully resolved snapshot.

5. **Source Provenance & Evidence Binding**:
   - Every entity, claim, and relationship anchors to an immutable `SourceReference`: repository, 40-character commit SHA, normalized file path, 1-indexed line range (`start`, `end`), and SHA-256 slice digest (`content_hash`).
   - Provenance records extraction method (`deterministic-ast`, `llm-structured`, `heuristic-regex`, `manual-curation`), analyzer version, basis version, confidence `[0.0, 1.0]`, and rationale.

6. **Lossless Remainder Storage**:
   - Unmapped frontmatter, comments, freeform markdown sections, and unknown directives are captured in `RemainderSlice` records with designated category and justification.
   - `RemainderMetrics` enforces the conservation invariant: $\text{normalized\_bytes} + \text{unnormalized\_bytes} \le \text{total\_source\_bytes}$ and calculates `unnormalized_remainder_ratio` and `normative_coverage_ratio`.

7. **Stable Entity ID Grammar**:
   - Deterministic, collision-free URI format: `fmk:<slug>`, `fmk-ver:<slug>:<sha>`, `skill:<fmk>:<slug>`, `skill-ver:<fmk>:<slug>:<sha>`, `cmp:<fmk>:<skill>:<dimension>:<name>`, `inst:<scope>:<name>`, `rel:<src>:<kind>:<target>`, `wf:<fmk>:<skill>:<name>`, `art:<fmk>:<name>`, `clm:<ver>:<hash>`, `rec:<format>:<skill>:<slug>`, `eval:<subj>:<nonce>`, `cmp-run:<a-id>:vs:<b-id>`, `lin:<id>:<sha>:<event>`.

### Crystallized Gherkin Scenarios

```gherkin
Feature: Canonical Metamodel and Basis Schemas

  Scenario: Validating a 9-dimensional component definition
    Given a raw markdown skill containing a normative precondition
    When the deterministic AST extractor parses the precondition
    Then a ComponentDefinition entity is generated with dimension "Contracts"
    And its ID follows the grammar "cmp:<fmk>:<skill>:Contracts:<name>"
    And its normative obligation is recorded as "MUST"
    And its SourceReference contains a verified SHA-256 content hash matching the line range.

  Scenario: Enforcing relationship endpoint constraints
    Given a Relationship entity of kind "invokes"
    When the source entity is a "ComponentDefinition" of dimension "Workflows"
    And the target entity is a "ComponentDefinition" of dimension "Operations"
    Then the schema validation succeeds.
    When the target entity is altered to dimension "Artifacts"
    Then the schema validation rejects the relationship with an endpoint contract violation.

  Scenario: Lossless remainder conservation
    Given an ingested source file of 4,000 bytes
    When 3,200 bytes are mapped to canonical basis components B1-B9
    And 800 bytes of freeform comments are unmapped
    Then exactly 800 bytes are stored in the LosslessRemainderContainer slices
    And the unnormalized_remainder_ratio evaluates to 0.20
    And the normative_coverage_ratio evaluates to 0.80
    And no source content is dropped.
```
