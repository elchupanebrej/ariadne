# Universal Agent Harness Metamodel & Canonical Basis Specification

**Document Version:** 1.1.0

**Metamodel Version:** `1.0.0`  
**Canonical Basis Version:** `1.0.0`  
**Reference Schema Implementation:** [02-metamodel-and-basis-schemas.ts](./02-metamodel-and-basis-schemas.ts)  
**Parent Ticket:** [02-formalize-metamodel-and-basis-schemas.md](../issues/02-formalize-metamodel-and-basis-schemas.md)

---

## Current Semantic Independence Clarification — ADR-0032

B1–B9 remain the fixed canonical classification dimensions. For the first real-framework E2E, a semantic basis is a complete set of canonical components in which each component contributes meaning not already represented by the others. Reconstruction demonstrates coverage; the external LLM judges component non-redundancy and records evidence. This is a semantic independence contract, not a numerical vector-space proof. The basis taxonomy and IR schema remain version `1.0.0`.

## 1. Executive Summary & Architecture

The **Universal Agent Harness Metamodel & Evolution Lab** provides a rigorous, host-agnostic foundation for ingesting, decomposing, comparing, reconstructing, evaluating, and synthesizing agent capabilities across disparate AI harness frameworks (e.g. `mattpocock/skills`, `backnotprop/pstack`, `crewai`, `langchain`, `claude-code`, `gemini-cli`).

To prevent lock-in to any single vendor's prompt formatting or execution runtime, the system decouples capability representations into a **Canonical Intermediate Representation (IR)**. The IR is structured around:
1. **The 9 Canonical Classification Dimensions (B1–B9)**: Contracts, operations, workflows, traits, policies, artifacts, state, adapters, and verification. They classify semantic components; they do not by themselves prove the components are independent.
2. **18 Typed Relationship Kinds**: Directed, semantically constrained edges describing operational, epistemic, and causal connections.
3. **15 Canonical IR Entities**: Strongly typed entities capturing frameworks, skills, components, provenance claims, reconstructions, benchmarks, and lineage drift.
4. **Source Provenance Guarantees**: Immutable attribution to exact repository commits, line ranges, and SHA-256 content hashes.
5. **Lossless Remainder Storage**: Mathematical guarantees that 100% of source content is preserved even when semantic mapping is partial.

```mermaid
graph TD
    subgraph Primary Sources
        RawSkills["Agent Skills (SKILL.md)"]
        RawPrompts["System Prompts & Rules"]
        RawConfigs["Configurations & Adapters"]
    end

    subgraph Extraction Pipeline
        DetAST["Deterministic AST Parser"]
        LLMClass["Pluggable Semantic Classifier"]
    end

    subgraph Canonical IR Document
        Prov["Source Provenance (SHA-256, Lines, Commit)"]
        Basis["9-Dimensional Basis (B1-B9)"]
        Rel["18 Typed Relationships"]
        Remainder["Lossless Remainder Container"]
    end

    subgraph Downstream Operations
        Recon["Bidirectional Reconstructor"]
        Comp["Cross-Framework Comparator"]
        Lineage["15-Type Drift Lineage Engine"]
        Eval["Verification Oracles & Benchmarks"]
    end

    RawSkills --> DetAST
    RawPrompts --> DetAST
    RawConfigs --> DetAST
    DetAST --> LLMClass
    DetAST --> CanonicalIRDocument
    LLMClass --> CanonicalIRDocument
    CanonicalIRDocument --> Recon
    CanonicalIRDocument --> Comp
    CanonicalIRDocument --> Lineage
    CanonicalIRDocument --> Eval
```

---

## 2. Independent Versioning Contract

To ensure schema longevity without fragile monolithic coupling, three distinct version coordinates govern the system:

| Version Identifier | Governs | SemVer Bump Triggers |
| :--- | :--- | :--- |
| `metamodel_version` | Structural shape of IR entities, envelope fields, schema types, and relationship syntax | Breaking: field removals, type narrowing, ID format changes.<br>Minor: new entity types, optional fields. |
| `basis_version` | Semantic taxonomy of the 9 dimensions, dimension-specific attribute schemas, classification rungs | Breaking: renaming or restructuring a basis dimension.<br>Minor: adding new standardized trait archetypes or verification primitives. |
| `analyzer_version` | Implementation logic of the extraction parser and heuristics | Breaking: fundamental parser behavior change.<br>Minor: improved AST extraction rules, confidence calibration updates. |

### Drift Separation Invariant
When comparing two IR snapshots:
- A change where `source` is identical but `basis_version` differs is classified as `basis-drift`.
- A change where `source` is identical but `analyzer_version` differs is classified as `analyzer-drift`.
- Only changes in source commit or file content produce true `source-drift` or `semantic-drift`.

---

## 3. The 9-Dimensional Canonical Basis (B1–B9)

Every agent skill, prompt directive, tool invocation, and operational rule is decomposed into one of 9 canonical basis dimensions:

| Dimension | Code | Scope & Definition | Dimension-Specific Attributes |
| :--- | :--- | :--- | :--- |
| **Contracts** | `B1` | Behavioral interfaces, preconditions, postconditions, invariants, capability requisites, and caller/host guarantees. | `preconditions: string[]`<br>`postconditions: string[]`<br>`invariants: string[]`<br>`capability_requirements: string[]` |
| **Operations** | `B2` | Discrete atomic executable actions, tool calls, bash commands, API invocations, and reasoning steps. | `command_template?: string`<br>`tool_name?: string`<br>`idempotent: boolean`<br>`side_effects: string[]`<br>`timeout_seconds?: number`<br>`retry_limit?: number` |
| **Workflows** | `B3` | Control flow orchestration, phase sequences, directed acyclic graphs (DAGs), state machines, branching decisions, loops. | `execution_model: 'sequential' \| 'dag' \| 'state_machine' \| 'loop' \| 'interactive_gate'`<br>`phases: string[]`<br>`terminal_conditions?: string[]` |
| **Traits** | `B4` | Behavioral personas, cognitive tone, verbosity, reasoning depth, guidelines, operational philosophies. | `persona_name?: string`<br>`tone?: string`<br>`reasoning_style?: string`<br>`operational_principles: string[]` |
| **Policies** | `B5` | Guardrails, safety boundaries, permissions, precedence rankings, security filters, rate limits, veto rules. | `policy_type: 'guardrail' \| 'permission' \| 'override' \| 'precedence_rule' \| 'rate_limit'`<br>`enforcement: 'strict_block' \| 'warn_and_audit' \| 'interactive_confirmation'`<br>`rules: string[]`<br>`precedence_rank?: number` |
| **Artifacts** | `B6` | Static inputs, produced outputs, intermediate documents, schemas, generated assets, reports, file templates. | `format: string`<br>`mime_type?: string`<br>`schema_ref?: string`<br>`persistence_scope: 'ephemeral' \| 'workspace' \| 'content_addressed_store' \| 'artifact_directory'` |
| **State** | `B7` | Context windows, scratchpads, working tree caches, persistent epistemic stores, session variables. | `lifecycle_scope: 'turn' \| 'session' \| 'persistent_workspace' \| 'cross_session_cache'`<br>`state_keys: string[]`<br>`storage_medium: string`<br>`eviction_policy?: string` |
| **Adapters** | `B8` | Host environment bridges, runtime shims, MCP servers, CLI wrappers, protocol translators (Claude Code, Gemini CLI, etc.). | `target_runtime: string`<br>`supported_versions: string[]`<br>`entrypoint_hook?: string`<br>`configuration_keys: string[]` |
| **Verification** | `B9` | Oracles, automated test suites, differential assertions, LLM evaluators, schema checkers, human sign-off gates. | `oracle_type: 'assertion' \| 'test_suite' \| 'eval_llm' \| 'schema_check' \| 'human_gate'`<br>`pass_criteria: string[]`<br>`failure_verdict: 'fatal_stop' \| 'retry_turn' \| 'flag_degradation'` |

---

## 4. The 18 Typed Relationship Kinds & Endpoint Contracts

Entities in the Canonical IR are connected via 18 strictly typed relationship kinds. To prevent incoherent graphs, each relation enforces an endpoint contract restricting permissible source and target entity dimensions:

| Relation Kind | Semantic Meaning | Permissible Sources | Permissible Targets | Algebraic Properties |
| :--- | :--- | :--- | :--- | :--- |
| `invokes` | Execution: A triggers/runs B | `Operations`, `Workflows`, `Skill` | `Operations`, `Workflows` | Directed, Non-reflexive |
| `depends_on` | Prerequisite: A requires B to exist/succeed | `Contracts`, `Operations`, `Workflows`, `Traits`, `Policies`, `Adapters`, `Verification`, `Skill` | `Contracts`, `Operations`, `Workflows`, `Artifacts`, `State`, `Adapters`, `Skill` | Directed, Acyclic |
| `precedes` | Ordering: A must finish before B begins | `Operations`, `Workflows` | `Operations`, `Workflows` | Directed, Strict Partial Order |
| `produces` | Output: A creates Artifact or State B | `Operations`, `Workflows`, `Skill` | `Artifacts`, `State` | Directed |
| `consumes` | Input: A requires Artifact or State B | `Operations`, `Workflows`, `Contracts`, `Verification` | `Artifacts`, `State` | Directed |
| `reads` | Non-mutating access: A reads State or Artifact B | `Operations`, `Workflows`, `Verification` | `Artifacts`, `State` | Directed |
| `modifies` | Mutation: A alters State or Artifact B | `Operations`, `Workflows` | `State`, `Artifacts` | Directed |
| `invalidates` | Invalidation: A voids State, Contract, or Cache B | `Operations`, `Workflows`, `State` | `State`, `Contracts`, `Verification` | Directed |
| `constrains` | Governance: Policy/Contract A restricts B | `Policies`, `Contracts` | `Operations`, `Workflows`, `Traits`, `Adapters`, `Skill` | Directed |
| `configures` | Parameterization: A injects settings into B | `Adapters`, `Operations`, `State` | `Operations`, `Workflows`, `Adapters`, `Skill` | Directed |
| `verifies` | Validation: Oracle A evaluates compliance of B | `Verification`, `EvaluationRun` | `Contracts`, `Operations`, `Workflows`, `Artifacts`, `Skill` | Directed |
| `overrides` | Precedence: A supersedes B under conditions | `Policies`, `Operations`, `Traits`, `Adapters` | `Policies`, `Operations`, `Traits`, `Adapters` | Directed, Asymmetric |
| `implements` | Conformance: A satisfies interface Contract B | `Operations`, `Workflows`, `Adapters` | `Contracts` | Directed |
| `specializes` | Subtyping: A is a specialized variant of B | `Traits`, `Operations`, `Workflows`, `Skill` | `Traits`, `Operations`, `Workflows`, `Skill` | Directed, Acyclic |
| `composes` | Aggregation: Aggregate A bundles sub-part B | `Workflows`, `Skill`, `Framework` | `Operations`, `Workflows`, `Traits`, `Policies`, `Artifacts`, `Skill` | Directed, Acyclic |
| `conflicts_with`| Incompatibility: A and B cannot co-exist | `Policies`, `Traits`, `Adapters`, `Operations` | `Policies`, `Traits`, `Adapters`, `Operations` | Symmetric |
| `equivalent_to` | Parity: A and B are functionally identical | `ComponentDefinition`, `Skill`, `WorkflowDefinition` | `ComponentDefinition`, `Skill`, `WorkflowDefinition` | Symmetric, Transitive |
| `derived_from`  | Transformation: A originated from Entity B | `ArtifactDefinition`, `ExtractionClaim`, `Reconstruction`, `ComponentDefinition` | `ArtifactDefinition`, `SourceReference`, `ComponentDefinition`, `SkillVersion` | Directed, Acyclic |

---

## 5. The 15 Canonical IR Entities

The system defines 15 canonical entity types that constitute an IR document:

1. `Framework`: Top-level framework identity (slug, repository URL, default adapter).
2. `FrameworkVersion`: Snapshot of a framework pinned to an exact commit SHA and snapshot hash, recording basis/analyzer version coordinates and skill/component counts.
3. `Skill`: Capability bundle / skill module definition within a framework.
4. `SkillVersion`: Immutable snapshot of a skill pinned to a framework version, pointing to its constituent components, workflows, artifacts, and lossless remainder.
5. `ComponentDefinition`: Abstract normative component belonging to one of the 9 basis dimensions (B1–B9), including normative obligation level (`MUST`, `SHOULD`, `CAN`).
6. `ComponentInstance`: Concrete instantiated usage of a component within a specific skill version and optional workflow execution context.
7. `Relationship`: Typed directed edge between entities using one of the 18 relationship kinds with endpoint validation and source provenance.
8. `ArtifactDefinition`: Schema and role specification for inputs, outputs, intermediate assets, and reports.
9. `WorkflowDefinition`: Executable graph or phase sequence specifying steps, conditional branch transitions, and entry points.
10. `SourceReference`: Exact immutable locator in the source tree (repository, commit SHA, relative file path, 1-indexed line range, SHA-256 slice digest).
11. `ExtractionClaim`: An epistemic claim asserting a mapping or inference from a source snippet to an IR component, annotated with confidence and extraction method.
12. `Reconstruction`: Synthesized representation generated from canonical IR (native format or portable `SKILL.md`), paired with structural fidelity and remainder preservation scores.
13. `EvaluationRun`: Concrete execution record of a verification suite or benchmark task against a component or skill, capturing passed/total assertions and verdict.
14. `Comparison`: Multi-level comparison record between two frameworks, versions, or skills (component-level, structural-topology-level, behavioral-level).
15. `LineageEvent`: An evolutionary lifecycle event across commit SHAs (created, modified, removed, renamed, moved, split, merged, specialized, deprecated, reintroduced) mapped to one of the 15 drift types.

---

## 6. Stable Entity ID Grammar & Addressing

All entity identifiers are deterministic, collision-free, human-readable strings conforming to strict regular expressions:

```
Framework:            fmk:<framework_slug>
                      Example: fmk:mattpocock-skills

FrameworkVersion:     fmk-ver:<framework_slug>:<commit_sha>
                      Example: fmk-ver:mattpocock-skills:a1b2c3d4e5f6...

Skill:                skill:<framework_slug>:<skill_slug>
                      Example: skill:mattpocock-skills:tdd

SkillVersion:         skill-ver:<framework_slug>:<skill_slug>:<commit_sha>
                      Example: skill-ver:mattpocock-skills:tdd:a1b2c3d4e5f6...

ComponentDefinition:  cmp:<framework_slug>:<skill_slug>:<dimension>:<component_slug>
                      Example: cmp:mattpocock-skills:tdd:Contracts:precondition-clean-tree

ComponentInstance:    inst:<scope_id>:<instance_slug>
                      Example: inst:skill-ver:mattpocock-skills:tdd:a1b2c3d:inst-01

Relationship:         rel:<source_id>:<relation_kind>:<target_id>
                      Example: rel:skill:tdd:depends_on:cmp:clean-tree

ArtifactDefinition:   art:<framework_slug>:<artifact_slug>
                      Example: art:mattpocock-skills:test-report

WorkflowDefinition:   wf:<framework_slug>:<skill_slug>:<workflow_slug>
                      Example: wf:mattpocock-skills:tdd:red-green-loop

SourceReference:      src:<commit_sha_short>:<path_hash_short>:<line_start>_<line_end>
                      Example: src:a1b2c3d:8f4c2e10:1_45

ExtractionClaim:      clm:<analyzer_version_slug>:<claim_hash_short>
                      Example: clm:v1-0-0:99c2d14e

Reconstruction:       rec:<target_format>:<skill_id>:<reconstruction_slug>
                      Example: rec:agent_skills_portable:skill:mattpocock-skills:tdd:v1

EvaluationRun:        eval:<subject_id>:<timestamp_or_nonce>
                      Example: eval:skill:tdd:20261012-0001

Comparison:           cmp-run:<entity_a_id>:vs:<entity_b_id>
                      Example: cmp-run:skill:tdd:vs:skill:pstack-tdd

LineageEvent:         lin:<entity_id>:<commit_sha_short>:<event_type>
                      Example: lin:skill:tdd:a1b2c3d:modified
```

---

## 7. Source Provenance Tuple & Lossless Remainder

### 7.1 Provenance Tuple Invariants
Every extracted component, relationship, and extraction claim MUST carry an immutable `SourceProvenance` tuple:
1. `source_reference`:
   - `repository`: Canonical repo URL or slug.
   - `commit_sha`: Pinned 40-character hexadecimal git SHA.
   - `file_path`: Canonical normalized repo-relative path (no leading slash, no backslashes, no relative traversals).
   - `line_range`: `{ start: integer >= 1, end: integer >= start }`.
   - `content_hash`: SHA-256 hex digest computed over `raw_content.slice(line_start, line_end)`.
2. `extraction_method`: One of `'deterministic-ast'` (guaranteed zero hallucination), `'llm-structured'`, `'heuristic-regex'`, `'manual-curation'`.
3. `analyzer_version`: SemVer string of the active extractor.
4. `basis_version`: SemVer string of the active canonical basis.
5. `confidence`: Float in `[0.0, 1.0]`. Deterministic AST extractions are assigned `1.0`.
6. `rationale`: Descriptive explanation of the extraction basis.
7. `extracted_at`: ISO-8601 UTC timestamp with timezone offset.

### 7.2 Lossless Remainder Accounting
To ensure zero data loss when analyzing arbitrary, unstructured markdown or source repositories, all unclassified tokens are captured in the `LosslessRemainderContainer`:

$$ \text{total\_source\_bytes} \ge \text{normalized\_bytes} + \text{unnormalized\_bytes} $$
$$ \text{unnormalized\_remainder\_ratio} = \frac{\text{unnormalized\_bytes}}{\text{total\_source\_bytes}} $$
$$ \text{normative\_coverage\_ratio} = \frac{\text{normalized\_bytes}}{\text{total\_source\_bytes}} $$

Each unmapped slice is preserved with its exact category (`frontmatter_unmapped`, `markdown_section_unmapped`, `inline_comment`, `code_comment`, `directive_unmapped`, `trailing_content`, `other`) and the explicit reason for non-mapping. This permits exact reconstruction of original files and transparent fidelity auditing.

---

## 8. The 15 Types of Historical Evolution Drift

The metamodel supports tracking evolution across 15 distinct drift dimensions:

1. `source-drift`: Textual changes in comments, formatting, or prose that do not alter normative requirements.
2. `structural-drift`: Changes in file paths, directory layouts, or decomposition into modules.
3. `semantic-drift`: Alterations in the core meaning or intent of a skill or prompt.
4. `contract-drift`: Tightening or loosening of preconditions, postconditions, or invariants.
5. `operation-drift`: Addition, removal, or parameter changes in tools, CLI commands, or atomic actions.
6. `workflow-drift`: Reordering of execution steps, branch modifications, or altered phase transitions.
7. `trait-drift`: Modifications in agent persona, cognitive tone, or reasoning depth.
8. `policy-drift`: Changes in security boundaries, permissions, or rule precedence ranks.
9. `artifact-drift`: Altered schemas, file formats, or output destinations.
10. `state-drift`: Changes in persistence scope, memory keys, or cache eviction strategies.
11. `dependency-drift`: Upgrades, additions, or deprecations of referenced skills or external packages.
12. `behavioral-drift`: Divergence in test oracle assertions or empirical benchmark execution traces.
13. `basis-drift`: Migration of basis dimensions or classification taxonomies with unchanged source code.
14. `analyzer-drift`: Divergence in extracted IR caused by upgraded extractor algorithms or models.
15. `runtime-drift`: Differences caused by host execution platforms or environment adapters.

---

## 9. Verification & BDD Acceptance Scenarios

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
