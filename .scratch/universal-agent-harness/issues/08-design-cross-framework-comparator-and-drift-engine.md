# Design cross-framework comparator and drift engine

Type: task
Status: resolved
Amended by: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md); current implementation gap: [issue 23](23-llm-mediated-semantic-comparison-tool-loop.md)
Assignee: universal-harness-lead
Blocked by: 06-specify-reference-framework-decomposition-and-provenance
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)

## Question

How does the comparison engine generate multi-level comparison matrices (component, structural, behavioral) and track the 15 types of historical evolution drift across commit SHAs?

## Context

ТЗ Section 8, Section 9, and Section 15 (Stage 4) specify:
- Three levels of cross-framework comparison: component level, structural level (graph topology and execution paths), behavioral level.
- Matrices: skill × skill, skill × component, framework × component, framework × framework, framework version × component, framework version × framework version.
- 15 drift types: source-drift, structural-drift, semantic-drift, contract-drift, operation-drift, workflow-drift, trait-drift, policy-drift, artifact-drift, state-drift, dependency-drift, behavioral-drift, basis-drift, analyzer-drift, runtime-drift.
- Entity lineage tracking across lifecycle events: created, modified, removed, renamed, moved, split, merged, specialized, deprecated, reintroduced.
- Semantic diff separating textual variance from normative requirement changes.

## Answer

Stage 4 Cross-Framework Comparator and Drift Engine specifications have been formally established, operationalized in executable TypeScript/Zod 4 engines, and validated against an automated 29-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`08-comparator-and-drift-engine-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-specification.md)
- **Zod Schemas & Comparator/Drift Engines**: [`08-comparator-and-drift-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-schemas.ts)
- **Automated Verification Suite (29/29 Passing Tests)**: [`08-comparator-and-drift-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine.test.ts)

### 2. Key Architectural Resolutions

1. **Three-Level Comparison Engine & Composite Alignment Scoring**:
   - **Level 1 (Component Level)**: Computes Canonical Basis Jaccard index $J_{\text{basis}}(A, B)$ across B1–B9 dimensions and token cosine similarity $S_{\text{cosine}}(A, B)$ across operational descriptions, isolating missing dimensions and attribute divergences.
   - **Level 2 (Structural Level)**: Analyzes relationship graph topology $G_A$ vs $G_B$, evaluating edge Jaccard similarity across the 18 typed relationship kinds and node degree ratios $R_{\text{deg}}$.
   - **Level 3 (Behavioral Level)**: Evaluates contract invariant parity ($J_{\text{inv}}$), action trace sequences, and error resilience parity.
   - **Composite Score**: Evaluates $S_{\text{composite}} = 0.40 \cdot S_{\text{comp}} + 0.35 \cdot S_{\text{struct}} + 0.25 \cdot S_{\text{behav}}$, deterministically categorizing cell alignment into 7 mutually exclusive classes: `exact` ($\ge 0.98$), `equivalent` ($\ge 0.85$), `superset`, `subset`, `intersecting`, `disjoint`, and `incompatible`.

2. **The 6 Multi-Level Comparison Matrices**:
   - `generateSkillSkillMatrix`: Micro-alignment between modular skills (e.g. `tdd` vs `poteto-mode`).
   - `generateSkillComponentMatrix`: Cross-abstraction mapping from skills to fine-grained basis components.
   - `generateFrameworkComponentMatrix`: Macro-to-micro projection of framework capabilities.
   - `generateFrameworkFrameworkMatrix`: Macro-level architectural distance and basis dimension overlap.
   - `generateFrameworkVersionComponentMatrix`: Milestone-relative component evolution.
   - `generateFrameworkVersionFrameworkVersionMatrix`: Cross-version evolutionary distance and backward-compatibility audit.
   - All matrices conform strictly to `ComparisonMatrixSchema` with cell grids, density, mean similarity, and ranked aligned pairs.

3. **Semantic Diff Engine (Textual vs Normative Separation)**:
   - Parses RFC 2119 keywords (`MUST`, `MUST NOT`, `SHALL`, `REQUIRED`, `SHOULD`, `RECOMMENDED`, `MAY`, `OPTIONAL`).
   - Categorizes modality transitions into `strengthened` (`SHOULD` $\rightarrow$ `MUST`), `weakened` (`MUST` $\rightarrow$ `SHOULD`), `added`, `removed`, `altered`, and `unmodified`.
   - Distinguishes benign phrasing edits (`source-drift`, `textual_variance_only: true`, 0 normative deltas) from legally/operationally binding changes (`semantic-drift`, `contract-drift`, `policy-drift`).

4. **15 Historical Evolution Drift Categories**:
   - Formalized and verified all 15 categories: `source-drift`, `structural-drift`, `semantic-drift`, `contract-drift`, `operation-drift`, `workflow-drift`, `trait-drift`, `policy-drift`, `artifact-drift`, `state-drift`, `dependency-drift`, `behavioral-drift`, `basis-drift`, `analyzer-drift`, and `runtime-drift`.
   - Analyzes commit transitions ($SHA_1 \rightarrow SHA_2$) with multi-commit chain tracking, 15-dimensional boolean drift vectors, and priority-based severity ratings (`benign`, `warning`, `breaking`).
   - Validated against all 14 Stage 1 synthetic drift benchmark fixtures.

5. **Entity Lineage Tracker & DAG Graph (10 Lifecycle Events)**:
   - Tracks entity identity across commits and release tags, classifying all 10 lifecycle events: `created`, `modified`, `removed`, `renamed`, `moved`, `split`, `merged`, `specialized`, `deprecated`, and `reintroduced`.
   - Constructs `EntityLineageGraph` (DAG with typed nodes, directed edges, confidence scores, and event count ledgers).

6. **Stage 4 Acceptance Quality Gate**:
   - `auditStage4ComparatorAndDriftEngine()` runs end-to-end audits against both reference frameworks and synthetic fixtures, passing 100% of quality gates (6/6 matrices, 15/15 drift categories, 10/10 lineage events, semantic diff isolation).

### 3. Crystallized Gherkin Scenarios

```gherkin
Feature: Stage 4 Cross-Framework Comparator and Drift Engine

  Scenario: Generating cross-framework comparison matrices
    Given two Canonical IR documents for "mattpocock/skills" and "backnotprop/pstack"
    When the comparison engine generates the "skill_x_skill" and "framework_x_framework" matrices
    Then all 6 matrix permutations are successfully computed and conform to ComparisonMatrixSchema
    And each cell contains composite, component, structural, and behavioral similarity scores
    And aligned pairs are ranked by composite similarity with basis overlap details.

  Scenario: Semantic diff isolating phrasing changes from normative contracts
    Given a component rule with text "The agent SHOULD verify git status prior to committing"
    When the rule text is updated to "The agent MUST verify git status prior to committing"
    Then the semantic diff engine reports "textual_variance_only: false"
    And a normative delta of type "strengthened" is flagged with modality shift "SHOULD -> MUST"
    And "contract-drift" and "policy-drift" are triggered with "breaking" severity.

  Scenario: Tracking historical evolution drift and entity lineage across commit SHAs
    Given a commit transition between SHA_A and SHA_B in framework history
    When the historical drift engine executes "classifyCommitDrift" and "detectEntityLineageEvents"
    Then all 15 drift categories and 10 entity lineage lifecycle events are accurately detected
    And an EntityLineageGraph DAG is generated recording ancestral and descendant relationships.
```
