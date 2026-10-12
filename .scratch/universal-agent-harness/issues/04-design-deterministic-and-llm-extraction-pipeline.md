# Design deterministic and LLM extraction pipeline

Type: task
Status: resolved
Blocked by: 02-formalize-metamodel-and-basis-schemas, 03-design-snapshot-registry-and-ingestion
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: universal-harness-lead

## Question

How does the discovery, parsing, and component mapping pipeline operate to extract canonical components across the 9 dimensions while enforcing evidence-first provenance and lossless remainder capture?

## Context

ТЗ Section 5.2, 5.3, 6.2, 6.3, 6.4 specify:
- Discovery: skills, commands, agent definitions, workflows, configurations, policies, scripts, dependencies.
- Parsing: Deterministic AST parser for markdown/code/config where possible; structured LLM extraction for semantic decomposition.
- Component mapping: Map mechanisms to the 9-dimensional canonical basis, preserving confidence ratings and candidate alternatives.
- Provenance enforcement: Strict link to source location, content hash, line range, and extraction rationale.
- Lossless representation: Any unmapped text/instructions preserved in unnormalized remainder with metrics on unnormalized fraction.

## Answer

The formal design specification, executable Zod 4 schemas, core extraction algorithms, and verified Vitest test suite have been completed and linked as canonical assets:
- **Formal Specification Document**: [assets/04-extraction-pipeline-specification.md](../assets/04-extraction-pipeline-specification.md)
- **Executable Zod 4 Schema Suite & Core Algorithms**: [assets/04-extraction-pipeline-schemas.ts](../assets/04-extraction-pipeline-schemas.ts)
- **Verified Vitest Test Suite**: [assets/04-extraction-pipeline-schemas.test.ts](../assets/04-extraction-pipeline-schemas.test.ts) (8/8 tests green)

### Key Architectural Resolutions

1. **Discovery Engine (Section 6.2 & 5.2)**:
   - Indexes 8 discrete discoverable unit kinds (`skills`, `commands`, `agent_definitions`, `workflows`, `configurations`, `policies`, `scripts`, `dependencies`) across repository snapshots using adapter hints without requiring code modifications.
   - Enforces normalized, path-traversal-free repository-relative paths (`NormalizedRelativePathSchema`).
   - Generates a content-addressed `DiscoveryManifest` mapping discovered units to their constituent files and SHA-256 digests.

2. **Two-Tiered Extraction Boundary (Section 6.3)**:
   - **Tier 1 (Deterministic AST Parser)**:
     - Parses Markdown frontmatter, section header hierarchy (H1–H6), fenced code blocks, and RFC 2119 normative keywords (`MUST`, `SHOULD`, `MAY`, `NEVER`) offline.
     - Operates with zero network calls, zero API keys, and sub-second execution, guaranteeing reproducible CI builds and regression testing.
     - Computes precise 1-indexed line ranges (`line_start`, `line_end`), byte offsets, and cryptographic SHA-256 slice digests.
   - **Tier 2 (Pluggable Structured LLM Extraction)**:
     - Triggered when freeform prose instructions lack explicit keywords or exhibit semantic ambiguity.
     - Constrained by JSON Schema via Zod 4 (`LLMSemanticDecompositionSchema`), enforcing temperature 0.0 with deterministic seed control.
     - Extracts primary basis dimension, confidence score $[0.0, 1.0]$, candidate alternatives with rationale, and inferred relationships.
     - `--deterministic-only` CLI flag gracefully disables Tier 2, capturing unparsed prose cleanly in the lossless remainder container without workflow failures.

3. **Component Mapping & Relationship Generation (Section 5.3 & 6.4)**:
   - Maps extracted primitives to the 9 Canonical Basis Dimensions:
     - `Contracts` (B1): Preconditions, postconditions, invariants, capability checks.
     - `Operations` (B2): Executable scripts, tool invocations, shell commands.
     - `Workflows` (B3): Phase sequences, DAG pipelines, state transitions.
     - `Traits` (B4): Personas, tone guidelines, cognitive reasoning principles.
     - `Policies` (B5): Guardrails, safety constraints, precedence rankings.
     - `Artifacts` (B6): Document formats, templates, persistence scopes.
     - `State` (B7): Session variables, scratchpad memory, lifecycle scopes.
     - `Adapters` (B8): Host environment wrappers, CLI bridges.
     - `Verification` (B9): Evaluation assertions, test suites, acceptance oracles.
   - Automatically establishes relationships across the 18 typed relationship kinds (e.g. `Contracts constrains Operations`), strictly enforcing endpoint dimension contracts from ADR/Ticket 02.
   - Adjudication defaults to `ast-priority`, with confidence gating and `ExtractionClaim` tracking when competing candidate dimensions are present.

4. **Cryptographic Provenance Verification**:
   - `verifySourceProvenanceSlice` algorithm validates that lines `[start, end]` in raw source content strictly produce the recorded `content_hash`.
   - Any source tampering, line shift, or unauthorized instruction mutation triggers immediate verification failure.

5. **Lossless Remainder Accounting & Metrics**:
   - Implements a 1D interval union engine (`mergeIntervals` and `computeComplementIntervals`) that computes disjoint covered line spans and complementary unmapped intervals.
   - Mathematical conservation invariant holds: $\text{mapped\_lines} + \text{remainder\_lines} = L_{\text{total}}$ and $\text{normalized\_bytes} + \text{unnormalized\_bytes} \le \text{total\_source\_bytes}$.
   - Classifies unmapped text into `frontmatter_unmapped`, `markdown_section_unmapped`, `inline_comment`, `code_comment`, `directive_unmapped`, and `trailing_content`.
   - Computes `unnormalized_remainder_ratio` and `normative_coverage_ratio` with configurable alerting thresholds.

### Crystallized Gherkin Scenarios

```gherkin
Feature: Deterministic and LLM Extraction Pipeline

  Scenario: Offline deterministic AST extraction of skill file
    Given an ingested snapshot of "mattpocock/skills" containing "skills/code-review/SKILL.md"
    When the extraction pipeline executes with mode "deterministic-only"
    Then zero network calls or LLM API invocations are made
    And 3 ComponentDefinitions of dimension "Contracts" are extracted from normative keywords
    And 1 ComponentDefinition of dimension "Operations" is extracted from the bash code block
    And 1 Relationship of kind "constrains" is established between Contracts and Operations
    And all extracted entities have verified SHA-256 SourceReferences.

  Scenario: Lossless remainder accounting preserves unmapped comments
    Given a source file of 25 lines containing 12 lines of normative rules and 13 lines of developer comments
    When the component mapping engine partitions the source content
    Then 12 lines are indexed as mapped component intervals
    And exactly 13 lines are captured across RemainderSlice records
    And the conservation check confirms mapped_lines + remainder_lines equals 25
    And the unnormalized_remainder_ratio reflects the exact remainder byte fraction.

  Scenario: Cryptographic provenance tampering detection
    Given a valid ComponentDefinition extracted from line 8 of "SKILL.md"
    When an unauthorized mutation alters "MUST verify" to "MAY skip" in the source file
    And the provenance verifier inspects the source reference
    Then verification fails with a cryptographic hash mismatch error
    And the tampering is isolated before downstream IR generation.

  Scenario: Pluggable LLM extraction with candidate alternatives
    Given a prose section describing cognitive review guidelines without explicit RFC 2119 keywords
    When the LLM extraction tier classifies the section with mode "hybrid"
    Then a ComponentDefinition of dimension "Traits" is created with confidence 0.88
    And an ExtractionClaim is created recording an alternative hypothesis for dimension "Policies" with confidence 0.45
    And the full Canonical IR Document validates against CanonicalIRDocumentSchema.
```

