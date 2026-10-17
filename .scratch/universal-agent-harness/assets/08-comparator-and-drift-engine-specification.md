# Stage 4: Cross-Framework Comparator and Drift Engine Specification

**Specification Version**: 1.1.0

**Status**: Amended by ADR-0031; prior verification covers version 1.0 behavior

**Stage**: Stage 4 (ТЗ Section 8, Section 9, & Section 15 — Stage 4: Кросс-фреймворк компаратор и движок дрифта)  
**Authors**: Universal Agent Harness Systems Architecture Lead  
**Linked Code Assets**:
- Schemas & Engine Implementation: [`08-comparator-and-drift-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-schemas.ts)
- Automated Verification Suite (29 passing tests): [`08-comparator-and-drift-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine.test.ts)
- Metamodel & Canonical Basis: [`02-metamodel-and-basis-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/02-metamodel-and-basis-schemas.ts)
- Foundation CLI Grammar & Synthetic Fixtures: [`05-cli-grammar-and-synthetic-fixtures-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/05-cli-grammar-and-synthetic-fixtures-schemas.ts)
- Reference Framework Decomposition: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)
- Reconstructor & Fidelity Verifiers: [`07-reconstructor-and-fidelity-verifiers-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers-schemas.ts)

---

## Current Contract Amendment — ADR-0031

[ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md) and [issue 23](../issues/23-llm-mediated-semantic-comparison-tool-loop.md) supersede this document wherever version 1.0 assigns semantic matching or classification to formulas, thresholds, or CLI-local heuristics. The CLI prepares and returns the complete declared comparison scope, Canonical IR evidence, deterministic structural facts, and provenance. The external LLM judges semantic matches, behavioral equivalence, normative meaning changes, and lineage; the agent submits those judgments in a later CLI call. Jaccard, cosine, token overlap, and structural measures are evidence or diagnostics only and cannot rank away candidates or determine semantic labels. The version 1.0 formulas, thresholds, and passing test count are historical and do not verify this amended contract.

## 1. Executive Summary & Stage Objectives

Stage 4 formalizes and implements the multi-level cross-framework comparison and historical evolution drift tracking subsystems of the Universal Agent Harness Metamodel & Evolution Lab:

1. **Three-Level Cross-Framework Comparison**:
   - **Level 1 (Component Level)**: Fine-grained entity-to-entity alignment evaluating Basis Dimension coverage (B1–B9), operation signatures, parameter schemes, and attribute compatibility.
   - **Level 2 (Structural Level)**: Graph topology analysis evaluating the 18 typed relationship kinds (`composes`, `extends`, `depends_on`, `delegates_to`, etc.), node adjacency, and execution DAG reachability.
   - **Level 3 (Behavioral Level)**: Operational trace alignment, invariant preservation parity, and failure-mode handling equivalence.
2. **Multi-Level Comparison Matrices across 6 Permutations**:
   - `skill × skill` (micro alignment)
   - `skill × component` (cross-abstraction alignment)
   - `framework × component` (macro-to-micro projection)
   - `framework × framework` (macro cross-framework comparison)
   - `framework_version × component` (versioned capability projection)
   - `framework_version × framework_version` (evolutionary cross-version alignment)
3. **Semantic Diff Engine**:
   - Isolates benign textual variance (whitespace, comments, syntactic phrasing) from normative requirement alterations.
   - Parses RFC 2119 keywords (`MUST`, `MUST NOT`, `SHALL`, `REQUIRED`, `SHOULD`, `RECOMMENDED`, `MAY`, `OPTIONAL`) and classifies modality transitions (`strengthened`, `weakened`, `added`, `removed`, `altered`).
4. **Historical Evolution Drift Engine**:
   - Analyzes transitions across Git commit SHAs ($SHA_1 \rightarrow SHA_2 \rightarrow \dots \rightarrow SHA_k$).
   - Accurately detects and classifies all **15 Drift Categories** with priority-based severity ratings (`benign`, `warning`, `breaking`).
5. **Entity Lineage Tracker**:
   - Solves entity identity across evolution, constructing a directed acyclic lineage graph (DAG) tracking the **10 Lifecycle Event Types** (`created`, `modified`, `removed`, `renamed`, `moved`, `split`, `merged`, `specialized`, `deprecated`, `reintroduced`).
6. **Stage 4 Acceptance Quality Gates**:
   - Standardized audit report confirming 100% matrix generation, 100% drift taxonomy coverage, 100% lineage event tracking, and semantic diff isolation across all 14 Stage 1 synthetic fixtures and Stage 2 reference frameworks (`mattpocock/skills` and `backnotprop/pstack`).

---

## 2. Comparator Architecture & Theoretical Foundation

```mermaid
flowchart TD
    subgraph INPUTS["Input Canonical IR Documents"]
        DOC_A["Canonical IR: Framework A (or Version 1)"]
        DOC_B["Canonical IR: Framework B (or Version 2)"]
    end

    subgraph ENGINE["Multi-Level Comparator Engine"]
        L1["Level 1: Component Evidence\n(Basis B1-B9, structural and lexical diagnostics)"]
        L2["Level 2: Structural Comparator\n(18 Relationship Kinds, Graph Topology, DAG Paths)"]
        L3["Level 3: Behavioral Comparator\n(Invariants, Action Traces, Failure Parity)"]
        COMP["Composite Score Evaluator\nS_comp = 0.40 S_1 + 0.35 S_2 + 0.25 S_3"]
    end

    subgraph MATRICES["The 6 Comparison Matrices"]
        M1["skill × skill"]
        M2["skill × component"]
        M3["framework × component"]
        M4["framework × framework"]
        M5["version × component"]
        M6["version × version"]
    end

    subgraph DRIFT_SYSTEMS["Evolutionary Drift & Lineage"]
        SDIFF["Semantic Diff Engine\n(Textual vs Normative RFC 2119 Separation)"]
        DRIFT["15 Historical Drift Category Classifier"]
        LINEAGE["10 Entity Lineage Lifecycle Tracker & DAG Graph"]
    end

    subgraph GATES["Stage 4 Quality Gate"]
        AUDIT["auditStage4ComparatorAndDriftEngine()\n(100% Pass / 29 Vitest Tests)"]
    end

    INPUTS --> ENGINE
    ENGINE --> MATRICES
    INPUTS --> SDIFF
    SDIFF --> DRIFT
    INPUTS --> DRIFT
    INPUTS --> LINEAGE
    MATRICES --> AUDIT
    DRIFT --> AUDIT
    LINEAGE --> AUDIT
    SDIFF --> AUDIT
```

### 2.1 Level 1: Component Evidence

The CLI reports deterministic properties of discrete entities (skills and components) as evidence:

1. **Canonical Basis Jaccard Metric**:
   $$J_{\text{basis}}(A, B) = \frac{|\text{Basis}(A) \cap \text{Basis}(B)|}{|\text{Basis}(A) \cup \text{Basis}(B)|}$$
   where $\text{Basis}(E) \subseteq \{B_1, \dots, B_9\}$.

2. **Operational Description Cosine Diagnostic**:
   $$S_{\text{cosine}}(A, B) = \frac{\vec{v}_A \cdot \vec{v}_B}{\|\vec{v}_A\|_2 \|\vec{v}_B\|_2}$$
   computed over normalized frequency token vectors derived from descriptions and operation templates.

These values are not semantic similarity scores and must not select, exclude, or rank candidates as a substitute for semantic judgment. The external LLM receives the full declared candidate scope and judges meaning and behavior.

### 2.2 Level 2: Structural Level Comparison

Structural comparison evaluates relationship graph topology:

1. **Relationship Kind Overlap**:
   $$J_{\text{kind}}(G_A, G_B) = \frac{|\text{Kinds}(E_A) \cap \text{Kinds}(E_B)|}{|\text{Kinds}(E_A) \cup \text{Kinds}(E_B)|}$$
   where $\text{Kinds}(E) \subseteq \{ \text{composes}, \text{extends}, \dots \}$ spans the 18 typed relationship kinds.

2. **Degree Ratio**:
   $$R_{\text{deg}}(G_A, G_B) = \frac{\min(|E_A|, |E_B|)}{\max(|E_A|, |E_B|, 1)}$$

3. **Combined Structural Score**:
   $$S_{\text{struct}}(A, B) = 0.70 \cdot J_{\text{kind}}(G_A, G_B) + 0.30 \cdot R_{\text{deg}}(G_A, G_B)$$

### 2.3 Level 3: Behavioral Evidence and Judgment

The CLI returns recorded outcomes, invariant results, and action traces as evidence. The external LLM judges behavioral equivalence and task adequacy where those conclusions depend on meaning. Deterministic benchmark measurements remain separately reported.

### 2.4 Semantic Alignment Judgment

The external LLM classifies each in-scope candidate pair using the submitted judgment schema and evidence packet. Labels such as `exact`, `equivalent`, `superset`, `subset`, `intersecting`, `disjoint`, and `incompatible` are semantic outcomes only when supported by the external judgment and its rationale, evidence references, and uncertainty. CLI validation checks the judgment structure and provenance; it does not derive a label from a composite score.

---

## 3. The 6 Multi-Level Comparison Matrices

| Matrix Permutation | Row Scope | Column Scope | Primary Analytical Purpose |
| :--- | :--- | :--- | :--- |
| **1. `skill_x_skill`** | Skills in Framework A | Skills in Framework B | Direct functional equivalence between modular agent capabilities (e.g. `tdd` vs `poteto-mode`). |
| **2. `skill_x_component`** | Skills in Framework A | Components in Framework B | Cross-abstraction mapping identifying how high-level skills project onto fine-grained basis components. |
| **3. `framework_x_component`** | Framework A (macro) | Components in Framework B | Macro-coverage analysis identifying which basis components of Framework B are covered by Framework A. |
| **4. `framework_x_framework`** | Framework A (macro) | Framework B (macro) | High-level architectural distance, shared basis dimensions, and aggregate structural density. |
| **5. `framework_version_x_component`**| Framework Version $V_1$ | Components in Version $V_2$ | Evolutionary audit identifying how component inventories evolve relative to release milestones. |
| **6. `framework_version_x_framework_version`** | Framework Version $V_1$ | Framework Version $V_2$ | Cross-version evolutionary distance and backward-compatibility audit. |

### 3.1 Matrix Schema Structure

Every comparison matrix conforms to `ComparisonMatrixSchema`:
```typescript
interface ComparisonMatrix {
  matrix_id: string;
  matrix_type: MatrixType;
  source_label: string;
  target_label: string;
  row_ids: string[];
  col_ids: string[];
  cells: ComparisonCell[];
  mean_similarity: number;
  density: number;
  highest_aligned_pairs: AlignedPairSummary[];
  generated_at: string;
}
```

---

## 4. Semantic Diff Engine: Textual vs Normative Separation

The CLI identifies deterministic text and modality-token changes. The external LLM determines whether phrasing preserves meaning or changes an obligation, and submits the semantic diff judgment. The CLI records that judgment with its evidence and provenance.

### 4.1 RFC 2119 Modality Taxonomy

The engine scans text for RFC 2119 modal verbs:
- **Strict Obligation**: `MUST`, `MUST NOT`, `SHALL`, `SHALL NOT`, `REQUIRED`
- **Advisory / Recommended**: `SHOULD`, `SHOULD NOT`, `RECOMMENDED`
- **Permissive / Optional**: `MAY`, `OPTIONAL`

### 4.2 Modality Shift Matrix & Change Types

```mermaid
stateDiagram-v2
    [*] --> SHOULD : Initial Advisory
    SHOULD --> MUST : strengthened (breaking)
    MUST --> SHOULD : weakened (permissive)
    [*] --> MUST : added
    MUST --> [*] : removed
```

- **`strengthened`**: Upgrading an advisory rule to strict obligation (`SHOULD` $\rightarrow$ `MUST`). Triggers `contract-drift` and `policy-drift` with `breaking` severity.
- **`weakened`**: Downgrading a mandatory constraint to advisory (`MUST` $\rightarrow$ `SHOULD`). Triggers `policy-drift` with `warning` severity.
- **`added`**: Introduction of new normative clause.
- **`removed`**: Deletion of normative clause.
- **`altered`**: The external LLM judges that an obligation's meaning changed despite an unchanged modality token.
- **`unmodified`**: The external LLM judges that a wording change preserves the obligation's meaning. Token cosine thresholds do not make this determination.

---

## 5. Historical Evolution Drift Engine: The 15 Drift Categories

The drift engine detects, classifies, and records all 15 categories across commit transitions:

```mermaid
graph TD
    subgraph "15 Historical Drift Categories"
        D01["1. source-drift (benign phrasing / formatting)"]
        D02["2. structural-drift (graph topology / node movement)"]
        D03["3. semantic-drift (rule meaning / prompt intent)"]
        D04["4. contract-drift (pre/postconditions / invariants)"]
        D05["5. operation-drift (tools / commands / parameters)"]
        D06["6. workflow-drift (execution DAG / phase branches)"]
        D07["7. trait-drift (persona / tone / principles)"]
        D08["8. policy-drift (safety guardrails / permissions)"]
        D09["9. artifact-drift (output schemas / templates)"]
        D10["10. state-drift (memory scoping / cache lifetime)"]
        D11["11. dependency-drift (external packages / tool prereqs)"]
        D12["12. behavioral-drift (execution outcome / trace deviation)"]
        D13["13. basis-drift (metamodel basis taxonomy version bump)"]
        D14["14. analyzer-drift (parser engine version bump)"]
        D15["15. runtime-drift (target platform / host adapter mismatch)"]
    end
```

### 5.1 Drift Category Specification Matrix

| Category | Definition | Primary Detection Trigger | Default Severity |
| :--- | :--- | :--- | :--- |
| **`source-drift`** | Raw text modified without altering normative contracts | Text diff detected while `normative_delta_count === 0` | `benign` |
| **`structural-drift`**| Relationship graph topology altered | Edge additions, deletions, or degree modifications | `warning` |
| **`semantic-drift`** | Interpretation or intent of rules altered | Normative text altered or phrasing cosine $< 0.4$ | `warning` |
| **`contract-drift`** | Preconditions, postconditions, or invariants modified | Attributes in dimension `B1_CONTRACTS` altered | `breaking` |
| **`operation-drift`** | Tool invocations, commands, or parameters altered | Attributes in dimension `B2_OPERATIONS` altered | `warning` |
| **`workflow-drift`**  | Execution sequence, DAG steps, or branch conditions altered| Attributes in dimension `B3_WORKFLOWS` altered | `warning` |
| **`trait-drift`**     | Persona, tone, or reasoning guidelines altered | Attributes in dimension `B4_TRAITS` altered | `benign` |
| **`policy-drift`**    | Guardrails, permissions, or security restrictions altered | Attributes in dimension `B5_POLICIES` altered | `breaking` |
| **`artifact-drift`**  | Output formats, schemas, or file templates altered | Attributes in dimension `B6_ARTIFACTS` altered | `warning` |
| **`state-drift`**     | Persistence scoping or memory keys altered | Attributes in dimension `B7_STATE` altered | `warning` |
| **`dependency-drift`**| External tool prerequisites or package imports altered | Dependencies in snapshot or package manifests altered | `warning` |
| **`behavioral-drift`**| Observable runtime outcome deviates under identical tasks | Differential behavioral execution parity $< 90\%$ | `breaking` |
| **`basis-drift`**     | Canonical basis metamodel version bumped | `basis_version` altered with zero source changes | `warning` |
| **`analyzer-drift`**  | Extraction parser engine bumped | `analyzer_version` altered with zero source changes | `warning` |
| **`runtime-drift`**   | Execution adapter or platform environment altered | Attributes in dimension `B8_ADAPTERS` altered | `warning` |

---

## 6. Entity Lineage Tracker: The 10 Lifecycle Event Types

The lineage tracker maintains entity identity across commits and release tags, constructing a directed acyclic graph (DAG):

```mermaid
graph LR
    subgraph "10 Entity Lineage Lifecycle Events"
        E01["created"] --> E02["modified"]
        E02 --> E04["renamed"]
        E02 --> E05["moved"]
        E02 --> E06["split"]
        E02 --> E07["merged"]
        E02 --> E08["specialized"]
        E02 --> E09["deprecated"]
        E09 --> E03["removed"]
        E03 --> E10["reintroduced"]
    end
```

### 6.1 Lineage Evidence and External Judgment

The CLI supplies snapshot presence, stable IDs, source paths, explicit deprecation markers, and other deterministic facts as candidate evidence. The external LLM judges identity and meaning-dependent lifecycle events, including rename, split, merge, and specialization, then submits its event labels with evidence and uncertainty. Exact presence or path facts may be reported deterministically, but similarity thresholds cannot infer semantic ancestry or silently discard candidate ancestors/descendants.

---

## 7. Stage 4 Acceptance Audit & Quality Gates

The Stage 4 Quality Gate executes through `auditStage4ComparatorAndDriftEngine()`:

```typescript
export function auditStage4ComparatorAndDriftEngine(): Stage4AuditReport
```

### 7.1 Acceptance Criteria

1. **Matrix Generation**: All 6 matrix permutations (`skill_x_skill`, `skill_x_component`, `framework_x_component`, `framework_x_framework`, `framework_version_x_component`, `framework_version_x_framework_version`) must be successfully generated and conform to `ComparisonMatrixSchema`.
2. **Drift Taxonomy Coverage**: 100% of the 15 drift categories must be covered and classified ($15 / 15$).
3. **Lineage Lifecycle Coverage**: 100% of the 10 entity lineage events must be detected and verified ($10 / 10$).
4. **Semantic Diff Isolation**: Semantic diff must cleanly isolate phrasing variance (`textual_variance_only: true`, 0 normative deltas) from modality strengthenings (`is_normative_change: true`, `change_type: strengthened`).

### 7.2 Verification Suite Audit Results

All 29 automated Vitest test cases pass:
- Multi-Level Comparison Primitives: **5 / 5 passing**
- The 6 Comparison Matrices: **6 / 6 passing**
- Semantic Diff Engine: **5 / 5 passing**
- 15 Historical Drift Categories: **5 / 5 passing**
- 10 Entity Lineage Events & DAG Graph: **7 / 7 passing**
- Stage 4 Quality Gate Audit: **1 / 1 passing**
- **Total Suite Result: 29 / 29 PASS (100% Compliance)**
