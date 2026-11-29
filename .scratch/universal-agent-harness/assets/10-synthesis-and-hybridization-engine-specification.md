# Stage 6: Synthesis and Hybridization Engine Specification

**Specification Version**: 1.2.0

**Status**: Amended by ADR-0031 and ADR-0036; prior verification covers version 1.0 behavior

**Stage**: Stage 6 (ТЗ Section 11 & Section 15 — Stage 6: Синтез и гибридизация)  
**Authors**: Universal Agent Harness Systems Architecture Lead  
**Linked Code Assets**:
- Schemas & Engine Implementation: [`10-synthesis-and-hybridization-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine-schemas.ts)
- Automated Verification Suite: [`10-synthesis-and-hybridization-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine.test.ts)
- Metamodel & Canonical Basis: [`02-metamodel-and-basis-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/02-metamodel-and-basis-schemas.ts)
- Snapshot Registry: [`03-snapshot-registry-and-ingestion-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/03-snapshot-registry-and-ingestion-schemas.ts)
- Extraction Pipeline: [`04-extraction-pipeline-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/04-extraction-pipeline-schemas.ts)
- Reference Framework Decomposition: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)
- Reconstructor & Fidelity Verifiers: [`07-reconstructor-and-fidelity-verifiers-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers-schemas.ts)
- Cross-Framework Comparator: [`08-comparator-and-drift-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-schemas.ts)
- Visualization Engine: [`09-visualization-and-exploration-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine-schemas.ts)

## Current Contract Amendment — ADR-0031 and ADR-0036

[ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md) and [issue 24](../issues/24-llm-mediated-synthesis-conflict-analysis.md) supersede any version 1.0 rule that lets CLI heuristics infer relevance, detect semantic conflicts, classify severity, or select a resolution. The CLI prepares candidate evidence and provenance, then returns control to the agent. The external LLM judges relevance and conflict, proposes a resolution, and submits a structured result through the agent. The CLI validates and applies only that submitted result, subject to declared composition-plan constraints. The strategies and conflict categories below are judgment vocabulary, not an automatic local arbitration algorithm; the earlier verification does not cover this amended contract.

[ADR-0036](../../../docs/adr/0036-conflict-judgment-boundary-and-synthesis-retirement.md) completes the amendment: `ariadne metis synthesize` and its recipe-driven heuristic engine are retired, and synthesis runs through the composition coordinator. S03 `CONFLICT` verdicts are the only conflict source; S04 `CompositionPlan.conflict_resolutions` records one explicit external resolution per quarantined atom with rationale, evidence, uncertainty, and any declared deterministic policy. Missing or `needs_evidence` resolutions block S04 acceptance and S05 compilation. The legacy recipe fields and arbitration strategies are historical vocabulary, not a supported execution path.

---

## 1. Executive Summary & Stage Objectives

Stage 6 formalizes and implements the **Synthesis and Hybridization Engine** of the Universal Agent Harness Metamodel & Evolution Lab. While Stages 1–5 focused on ingesting, decomposing, comparing, and visually exploring existing agent frameworks, Stage 6 delivers the generative capability to combine basis components from heterogeneous, divergent frameworks into novel, robust, conflict-free composite agent harnesses.

### 1.1 Core Problems Solved
1. **Component Hybridization Across Frameworks**:
   - Synthesizing basis elements across the 9 Canonical Basis dimensions (B1 Contracts, B2 Operations, B3 Workflows, B4 Traits, B5 Policies, B6 Artifacts, B7 State, B8 Adapters, B9 Verification) from two or more heterogeneous frameworks (e.g. merging `mattpocock/skills` operational execution toolchains with `backnotprop/pstack` architectural governance and blast-radius containment).
   - Establishing declarative `HybridizationRecipe` manifests that specify source framework snapshots, component selection criteria, namespace prefixing, and optimization objectives.

2. **Policy Reconciliation and Conflict Arbitration**:
   - Heterogeneous frameworks frequently define incompatible behavioral boundaries, contradictory RFC 2119 normative constraints (e.g., immediate git commits vs strictly gated change approval), and overlapping execution triggers.
   - The external LLM identifies and classifies 4 categories of collisions from the evidence packet:
     - `InvariantCollision` (contradictory normative contracts in B1/B5)
     - `PrecedenceCollision` (conflicting authority, priorities, or modality levels)
     - `ResourceStateCollision` (competing mutations on shared state in B7 or artifacts in B6)
     - `ExecutionPathCollision` (incompatible workflow branches or terminal conditions in B3)
   - The external LLM proposes a resolution using the declared goals and constraints; the CLI validates and applies the explicitly submitted result. The four strategy names are available as judgment or recipe vocabulary:
     - `strict-precedence` (ordered framework priority list)
     - `conservative-most-restrictive` (strictest fail-closed invariant wins: `MUST NOT` > `MUST` > `SHOULD` > `MAY`)
     - `explicit-override` (declarative per-rule manual arbitration)
     - `synthesis-union` (conditional domain multiplexing or namespaced coexistence)

3. **Multi-Target Re-composition**:
   - Re-composing the synthesized IR into both host-agnostic Portable Agent Skills (`SKILL.md`) format and native framework structures.
   - Retaining end-to-end cryptographic provenance tuples (`hybrid_sources`) back to original parent repositories, commits, and line ranges.

4. **Stage 6 Quality Gate & Verification Oracles**:
   - Automated verification engine enforcing 4 strict quality criteria:
     - Structural integrity (no dangling edges, valid 18 relationship endpoint contracts)
     - Contract compatibility (coherent preconditions and invariants)
     - Absence of fatal collisions ($C_{\text{fatal}} \equiv 0$)
     - 100% provenance retention across all hybridized components.

---

## 2. Hybridization Architecture & Theoretical Foundation

```mermaid
flowchart TD
    subgraph INPUTS["Heterogeneous Canonical IR Sources"]
        IR_A["Framework A IR\n(e.g. mattpocock/skills: TDD, Operations)"]
        IR_B["Framework B IR\n(e.g. backnotprop/pstack: Governance, Blast-Radius)"]
        RECIPE["Declarative Hybridization Recipe\n(Sources, Objectives, Arbitration, Rewiring)"]
    end

    subgraph ENGINE["Synthesis and Hybridization Engine"]
        EXTRACTOR["Cross-Framework Component Extractor\n(Namespace Prefixing & Isolation)"]
        CONFLICT_DETECTOR["Policy Conflict Detector\n(Invariant, Precedence, State, Workflow Collisions)"]
        ARBITRATOR["Conflict Arbitration & Policy Reconciler\n(Precedence, Conservative, Explicit, Union)"]
        REWIRER["Relationship Graph Rewirer\n(18 Relationship Kinds cross-wiring)"]
        COMPOSITE_IR["Synthesized Hybrid Canonical IR\n(Reconciled B1-B9 Entities & Multi-Source Provenance)"]
    end

    subgraph OUTPUTS["Multi-Target Re-composition"]
        PORTABLE["Portable Agent Skills Recomposer\n(.agent/skills/<slug>/SKILL.md)"]
        NATIVE["Native Format Recomposer\n(package.json / pstack.yaml trees)"]
        AUDIT["Stage 6 Acceptance Quality Gate\n(Structural, Compatibility, Fatal Collisions == 0)"]
    end

    IR_A --> EXTRACTOR
    IR_B --> EXTRACTOR
    RECIPE --> EXTRACTOR
    EXTRACTOR --> CONFLICT_DETECTOR
    RECIPE --> CONFLICT_DETECTOR
    CONFLICT_DETECTOR --> ARBITRATOR
    RECIPE --> ARBITRATOR
    ARBITRATOR --> REWIRER
    RECIPE --> REWIRER
    REWIRER --> COMPOSITE_IR
    COMPOSITE_IR --> PORTABLE
    COMPOSITE_IR --> NATIVE
    COMPOSITE_IR --> AUDIT
    PORTABLE --> AUDIT
    NATIVE --> AUDIT
```

### 2.1 Theoretical Formalization of Component Hybridization

Let $\mathcal{F}_A = \langle \mathcal{C}_A, \mathcal{R}_A, \mathcal{P}_A \rangle$ and $\mathcal{F}_B = \langle \mathcal{C}_B, \mathcal{R}_B, \mathcal{P}_B \rangle$ be two decomposed Canonical IR snapshots where:
- $\mathcal{C}$ is the set of component definitions across the 9 basis dimensions $B_1, \dots, B_9$.
- $\mathcal{R} \subseteq \mathcal{C} \times \mathcal{K}_{\text{rel}} \times \mathcal{C}$ is the set of 18 typed directed relationships.
- $\mathcal{P}$ is the set of normative policies and contract invariants.

A **Hybridization Recipe** $\mathcal{H}$ defines:
1. Source selections $S_A \subseteq \mathcal{C}_A$ and $S_B \subseteq \mathcal{C}_B$.
2. Namespace isolation functions $\phi_A: S_A \rightarrow \mathcal{C}'_A$ and $\phi_B: S_B \rightarrow \mathcal{C}'_B$.
3. An arbitration policy $\alpha: \mathcal{P}_A \times \mathcal{P}_B \rightarrow \mathcal{P}_{\text{reconciled}} \cup \{\bot_{\text{fatal}}\}$.
4. A set of cross-framework rewiring edges $\mathcal{R}_{\text{cross}} \subseteq (\mathcal{C}'_A \cup \mathcal{C}'_B) \times \mathcal{K}_{\text{rel}} \times (\mathcal{C}'_A \cup \mathcal{C}'_B)$.

The resulting **Synthesized Hybrid IR** is:
$$\mathcal{F}_{\text{hybrid}} = \langle \mathcal{C}'_A \cup \mathcal{C}'_B, \mathcal{R}'_A \cup \mathcal{R}'_B \cup \mathcal{R}_{\text{cross}}, \mathcal{P}_{\text{reconciled}} \rangle$$
subject to the mandatory invariant:
$$\bot_{\text{fatal}} \notin \mathcal{P}_{\text{reconciled}} \iff C_{\text{fatal}} = 0$$

---

## 3. Policy Reconciliation & Conflict Arbitration

When assembling components from multiple frameworks, the CLI returns relevant source material, attributes, relationships, and provenance in a stable evidence packet. The external LLM judges whether items are relevant, compatible, or in conflict, classifies any conflict, and proposes a resolution. The CLI validates and applies the submitted judgment; it does not infer conflict from text or fields.

### 3.1 The 4 Conflict Categories

1. **Invariant Collision (`invariant_collision`)**:
   Two components assert incompatible RFC 2119 normative obligations on the same target entity or behavioral scope.
   *Example*: Component A asserts `MUST commit modified code immediately upon test green`, while Component B asserts `MUST NOT execute git commit without explicit user-approval prompt`.

2. **Precedence Collision (`precedence_collision`)**:
   Overlapping governance rules where the authority hierarchy is ambiguous or divergent across frameworks.
   *Example*: Framework A grants unrestricted shell command execution in `Operations` (B2), while Framework B enforces an allowlist-only execution policy in `Policies` (B5).

3. **Resource State Collision (`resource_state_collision`)**:
   Mutually exclusive mutations or conflicting eviction rules on shared state variables (`State` B7) or generated documents (`Artifacts` B6).
   *Example*: Framework A writes execution logs to `.scratch/logs/turn.jsonl`, while Framework B mandates structured append-only storage in `.pstack/audit.log`.

4. **Execution Path Collision (`execution_path_collision`)**:
   Contradictory workflow branches, cycle limits, or termination conditions in `Workflows` (B3).
   *Example*: Framework A mandates an infinite self-healing loop until all tests pass, while Framework B enforces a hard limit of 3 retry iterations before halting.

### 3.2 The 4 Arbitration Strategies

The following strategies may appear in an explicit recipe or in an LLM-proposed judgment. The CLI never infers which strategy to use. An unmatched explicit override remains unresolved; it does not fall back to a local heuristic.

| Strategy | Algorithmic Mechanism | Use Case |
|---|---|---|
| `strict-precedence` | Applies only when the recipe explicitly declares source priority and the submitted judgment identifies the relevant policies. | Governance wrapper frameworks (e.g. PStack) overriding default execution libraries. |
| `conservative-most-restrictive` | The external LLM interprets policy meaning and proposes the restrictive resolution; the CLI only applies the submitted result. | Security-critical, fail-closed production deployment harnesses. |
| `explicit-override` | Applies an explicit recipe rule to the conflict identified by the external LLM. An unmatched conflict remains unresolved. | Custom bespoke agent configurations with fine-grained rule tuning. |
| `synthesis-union` | The external LLM proposes coexistence under scoped conditions or distinct namespaced execution modes. | Multi-modal agents operating in dual modes (e.g. interactive vs automated). |

### 3.3 Conflict Severity Classification

The external LLM submits a severity judgment (`benign`, `warning`, or `fatal`) with rationale, evidence references, and uncertainty. The CLI validates and records it. Uncertain or unsupported conflicts remain unresolved; severity labels and resolution are not inferred from token polarity, field overlap, or a fixed default strategy.

---

## 4. Multi-Target Re-composition Pipeline

Synthesized harnesses are compiled into deployable artifacts across two primary target formats:

### 4.1 Portable Agent Skills (`SKILL.md`) Target
Compiles the hybrid harness into an open, host-agnostic Agent Skills package (`.agent/skills/<slug>/SKILL.md`):
- **Frontmatter**: Standard YAML header specifying `name`, `description`, `version`, `hybrid_sources` (listing parent framework IDs and commit SHAs), `arbitration_strategy`, `canonical_basis_dimensions`, and `portable_schema_version: "1.0.0"`.
- **Markdown Body**:
  - `## Overview`: High-level summary of the hybrid harness and combined value proposition.
  - `## Normative Contracts & Invariants`: Reconciled, conflict-free RFC 2119 rules.
  - `## Operational Actions`: Integrated tool definitions and executable CLI invocations.
  - `## Workflow Procedures`: Coordinated multi-phase execution DAGs.
  - `## Safety Policies & Guardrails`: Blast-radius containment and access control invariants.
  - `## Verification Oracles`: Benchmark assertions and automated test gates.
  - `## Preserved Remainder`: Consolidated lossless remainders from parent frameworks.

### 4.2 Native Framework Format Target
Reconstitutes native framework configuration structures:
- `native-mattpocock`: Generates standard Node/TypeScript package layout with `package.json`, tool scripts, and individual skill folders.
- `native-pstack`: Generates `pstack.yaml` configuration, prompt markdown files (`poteto-mode.md`, `blast-radius.md`), and role definition files (`roles/architect.yaml`).

---

## 5. Cross-Framework Rewiring with 18 Relationship Kinds

When basis components from different frameworks are assembled, their internal relationships must be rewired, and new cross-framework edges must be established. The engine supports all 18 typed relationship kinds:

```
invokes | depends_on | precedes | produces | consumes | reads | modifies |
invalidates | constrains | configures | verifies | overrides | implements |
specializes | composes | conflicts_with | equivalent_to | derived_from
```

### Key Hybridization Rewiring Patterns:
1. **Governance Wrapping**: A `Policies` (B5) component from Framework B `constrains` an `Operations` (B2) or `Workflows` (B3) component from Framework A (e.g. `pstack:blast-radius` constrains `mattpocock:tdd:run-tests`).
2. **Oracle Verification**: A `Verification` (B9) component from Framework A `verifies` an `Artifacts` (B6) component produced by Framework B.
3. **Precedence Overriding**: An `overrides` relationship explicitly recording that a reconciled policy supersedes a legacy component.
4. **Composition**: A top-level composite `Skill` or `Workflow` `composes` sub-skills from heterogeneous sources.

---

## 6. Stage 6 Acceptance Quality Gates

The engine enforces four mandatory automated quality gates via `auditStage6SynthesisEngine()`:

| Gate | Acceptance Criterion | Verification Formula |
|---|---|---|
| **Gate 1: Structural Integrity** | All synthesized components have valid IDs and basis dimensions (B1–B9). All 18 relationship edges connect valid source and target endpoints. No dangling references. | $E_{\text{dangling}} = 0 \land \forall r \in \mathcal{R}: \text{validEndpoints}(r)$ |
| **Gate 2: Contract Compatibility** | Preconditions, postconditions, and invariants are mutually consistent. No contradictory RFC 2119 provisions remain in reconciled contracts. | $\text{Contradictions}(\mathcal{P}_{\text{reconciled}}) = \emptyset$ |
| **Gate 3: Zero Fatal Collisions** | All detected policy and invariant conflicts are resolved through arbitration. Unresolved fatal collision count must be exactly zero. | $C_{\text{fatal}} \equiv 0$ |
| **Gate 4: Full Provenance Retention** | 100% of synthesized components retain immutable `hybrid_sources` tracking back to original commit SHAs, file paths, and line intervals. | $P_{\text{retained}} = 100.00\%$ |

---

## 7. Crystallized Gherkin Scenarios

```gherkin
Feature: Stage 6 Synthesis and Hybridization Engine

  Scenario: Synthesizing hybrid harness combining Matt Pocock TDD with PStack Governance
    Given a Canonical IR document for "mattpocock/skills" containing TDD operations
    And a Canonical IR document for "backnotprop/pstack" containing blast-radius containment policies
    When the synthesis engine executes the "mattpocock-pstack-governed-tdd" recipe
    Then a hybrid Canonical IR document is produced containing basis components from both frameworks
    And a cross-framework relationship connects the blast-radius policy to constrain TDD operations
    And the output package is re-composed into a valid Portable Agent Skills "SKILL.md" document
    And all synthesized components preserve multi-source cryptographic provenance.

  Scenario: Detecting and arbitrating conflicting git commit policies
    Given a component from Framework A asserting "The agent MUST commit changes immediately"
    And a component from Framework B asserting "The agent MUST NOT commit changes without confirmation"
    When the conflict detection oracle evaluates the component pair
    Then an "invariant_collision" is detected with severity "fatal"
    When the arbitration engine applies the "conservative-most-restrictive" strategy
    Then the conflict is resolved in favor of the fail-closed "MUST NOT" invariant
    And the reconciled contract reflects the restricted safety policy
    And the unresolved fatal collision count evaluates to zero.

  Scenario: Failing Stage 6 quality gate on unhandled fatal collision
    Given two contradictory components with fatal invariant collisions
    And a recipe specifying no arbitration strategy and zero explicit override rules
    When the Stage 6 synthesis quality gate executes
    Then the audit reports a "FAIL" verdict
    And the report details the specific unhandled fatal collision
    And the synthesis engine halts without generating an unverified output package.
```
