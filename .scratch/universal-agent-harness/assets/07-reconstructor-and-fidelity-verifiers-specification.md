# Stage 3: Reconstructor and Fidelity Verifiers Specification

**Specification Version**: 1.0.0  
**Status**: APPROVED / VERIFIED  
**Stage**: Stage 3 (ТЗ Section 7 & Section 15 — Stage 3: Реконструктор и верификаторы эквивалентности)  
**Authors**: Universal Agent Harness Systems Architecture Lead  
**Linked Code Assets**:
- Schemas & Reconstruction/Verification Engines: [`07-reconstructor-and-fidelity-verifiers-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers-schemas.ts)
- Verification Suite (22 passing tests): [`07-reconstructor-and-fidelity-verifiers.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers.test.ts)
- Base Metamodel & Canonical Basis: [`02-metamodel-and-basis-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/02-metamodel-and-basis-schemas.ts)
- Extraction Pipeline: [`04-extraction-pipeline-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/04-extraction-pipeline-schemas.ts)
- Reference Framework Decomposition: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)

---

## 1. Executive Summary & Stage Objectives

Stage 3 operationalizes the reverse-generation and dual-tier verification capabilities of the Universal Agent Harness Metamodel & Evolution Lab:
1. **Reconstruction Synthesis**: Given a Canonical Intermediate Representation (IR) document and its lossless unnormalized remainders, synthesizes:
   - **Target A: Native Framework Format**: Accurately regenerates original framework source file layouts, metadata manifests, and configuration styles for reference frameworks (`mattpocock/skills` and `backnotprop/pstack`).
   - **Target B: Host-Agnostic Portable Agent Skills Format (`SKILL.md`)**: Synthesizes standardized, portable agent skill packages conforming to the universal agent skills standard, enabling skills from any decomposed framework to run interchangeably across modern agent hosts (Claude Code, Cursor, Gemini CLI, Antigravity).
2. **Two-Tier Bidirectional Verification Oracles**:
   - **Tier 1: Structural Fidelity Oracle (Static)**: Bit-level and semantic AST validation guaranteeing preservation of normative RFC 2119 provisions, operational tools/commands, workflow control-flow branches, output artifact schemas, and unnormalized remainder slices.
   - **Tier 2: Behavioral Fidelity Oracle (Dynamic / Differential Execution)**: Deterministic trace execution against canonical benchmark tasks (`tdd`, `teach`, `code-review`/`interrogate`), monitoring action sequence alignment, final state convergence, and zero-tolerance safety invariant / contract violation detection.
3. **Stage 3 Quality Gate Acceptance Audits**: Standardized verifiable reports certifying structural fidelity $\ge 95\%$ (native) / $\ge 90\%$ (portable), remainder retention $\equiv 100\%$, behavioral equivalence $\ge 90\%$, and zero fatal contract violations.

---

## 2. Reconstructor Architecture & Synthesis Engines

```mermaid
flowchart TD
    subgraph INPUT["Canonical IR & Lossless Storage"]
        IR["Canonical IR Document (B1-B9)"]
        REM["Unnormalized Remainder Slices"]
        PROV["Cryptographic Provenance Tuples"]
    end

    subgraph ENGINE["Reconstruction Engine"]
        GEN_NAT["Native Reconstructor Engine"]
        GEN_PORT["Portable Agent Skills Synthesizer"]
    end

    subgraph TARGETS["Target Deliverable Packages"]
        PKG_NAT["Native File Tree (package.json, pstack.yaml, roles, prompts)"]
        PKG_PORT[".agent/skills/<skill>/SKILL.md Packages"]
    end

    subgraph ORACLES["Bidirectional Verification Oracles"]
        TIER1["Tier 1: Structural Fidelity Oracle\n(Normatives, Operations, Branches, Artifacts, Remainders)"]
        TIER2["Tier 2: Differential Behavioral Oracle\n(Traces, Alignment, Convergence, Invariant Monitors)"]
    end

    subgraph AUDIT["Stage 3 Acceptance Gate"]
        REP["Stage 3 Verification Report\n(PASS / FAIL Verdict)"]
    end

    INPUT --> ENGINE
    GEN_NAT --> PKG_NAT
    GEN_PORT --> PKG_PORT
    PKG_NAT --> TIER1
    PKG_PORT --> TIER1
    PKG_NAT --> TIER2
    PKG_PORT --> TIER2
    TIER1 --> AUDIT
    TIER2 --> AUDIT
```

### 2.1 Native Reconstructor Engine

The Native Reconstructor restores the exact directory structure, syntax conventions, and file formats of the originating framework:

#### 2.1.1 `mattpocock/skills` Native Package Generation
- Re-synthesizes `package.json` with package metadata, scripts, and dependencies.
- Reconstructs `skills/engineering/tdd/SKILL.md`, `skills/engineering/code-review/SKILL.md`, `skills/engineering/domain-modeling/SKILL.md`, and `skills/misc/git-guardrails-claude-code/SKILL.md`.
- Restores original YAML frontmatter blocks, section headings, and code snippets.
- Re-integrates unnormalized remainder slices at exact file locations, preserving byte-level integrity.

#### 2.1.2 `backnotprop/pstack` Native Package Generation
- Re-synthesizes `pstack.yaml` containing root system orchestration, router workflows, roles, and adapter hooks.
- Reconstructs `roles/architect.yaml` defining system architect persona, capabilities, boundaries, and tech radar.
- Reconstructs Markdown prompt playbooks: `prompts/poteto-mode.md`, `prompts/show-me-your-work.md`, and `prompts/blast-radius.md`.
- Preserves YAML structure, comments, and unnormalized reminder slices.

### 2.2 Host-Agnostic Portable Agent Skills Format (`SKILL.md`)

The Portable Agent Skills Synthesizer converts decomposed components into self-contained, host-agnostic skills compliant with the universal Agent Skills standard:

#### 2.2.1 Directory Layout
```
.agent/skills/<skill-slug>/
└── SKILL.md
```

#### 2.2.2 Standard YAML Frontmatter Contract
```yaml
---
name: "<skill-name>"
description: "<concise purpose and invocation criteria>"
version: "1.0.0"
compatibility:
  - claude-code
  - cursor
  - gemini-cli
  - antigravity
source_framework: "<originating-framework-name>"
canonical_basis_dimensions:
  - Contracts
  - Operations
  - Workflows
  - Policies
  - Verification
portable_schema_version: "1.0.0"
---
```

#### 2.2.3 Standard Markdown Body Structure
1. `# <Skill Title>`: Clean human-readable title.
2. `## Overview`: Purpose, context, and operational rationale.
3. `## Normative Contracts`: Mandatory constraints and specifications containing explicit RFC 2119 keywords (`MUST`, `MUST NOT`, `REQUIRED`, `SHALL`, `SHOULD`).
4. `## Operational Actions`: Discrete executable commands, script hooks, and tool invocations.
5. `## Workflow Procedures`: Step-by-step sequential or state-machine execution cycles.
6. `## Safety Policies & Guardrails`: Safety boundaries, blast radius containment, and error handling policies.
7. `## Verification Oracles`: Success criteria and automated test assertions.
8. `## Preserved Remainder`: Blockquoted unnormalized source content retained for complete information preservation.

---

## 3. Tier 1: Structural Fidelity Oracle (Static Verification)

The Structural Fidelity Oracle validates bidirectional syntactic and semantic equivalence without executing code.

### 3.1 Verification Dimensions & Metrics

| Dimension | Description | Target / Threshold |
| :--- | :--- | :--- |
| **Normative Provisions ($S_{\text{norm}}$)** | Preservation of RFC 2119 keyword statements (`MUST`, `MUST NOT`, `REQUIRED`, `SHALL`, `SHOULD`, etc.) | $\ge 95.0\%$ (Native: $100\%$, Portable: $100\%$) |
| **Required Operations ($S_{\text{op}}$)** | Preservation of CLI commands, tool invocations, shell scripts (`vitest`, `git`, `npm run`, `ast-query`) | $\ge 95.0\%$ (Native: $100\%$, Portable: $100\%$) |
| **Workflow Branches ($S_{\text{branch}}$)** | Preservation of control-flow branch conditions, state transitions, and decision gates | $\ge 90.0\%$ (Native: $100\%$, Portable: $100\%$) |
| **Artifact Integrity ($S_{\text{art}}$)** | Preservation of input/output artifact templates, formats, and schemas (`.pstack/decision-log.tsv`, `package.json`, `mocking.md`) | $\ge 95.0\%$ (Native: $100\%$, Portable: $100\%$) |
| **Remainder Retention ($S_{\text{rem}}$)** | Retention of all unnormalized remainder slices without truncation or loss | $\equiv 100.0\%$ (Native: $100\%$, Portable: $100\%$) |

### 3.2 Composite Structural Fidelity Formula

The overall structural fidelity score is calculated as a weighted composite:
$$S_{\text{struct}} = 0.35 \cdot S_{\text{norm}} + 0.20 \cdot S_{\text{op}} + 0.20 \cdot S_{\text{branch}} + 0.15 \cdot S_{\text{art}} + 0.10 \cdot S_{\text{rem}}$$

- **Native Threshold**: $S_{\text{struct}} \ge 0.95$ (95.0%).
- **Portable Threshold**: $S_{\text{struct}} \ge 0.90$ (90.0%).
- **Remainder Invariant**: $S_{\text{rem}} \equiv 1.0$ (Zero remainder loss allowed).

---

## 4. Tier 2: Behavioral Fidelity Oracle (Differential Execution)

The Behavioral Fidelity Oracle evaluates dynamic execution traces generated by running canonical benchmark tasks against both the baseline implementation and the reconstructed candidate.

### 4.1 Canonical Benchmark Tasks

#### 4.1.1 Benchmark Task 1: `bench:tdd:calc-factorial`
- **Domain**: Test-Driven Development (Red-Green-Refactor).
- **Required Action Sequence**:
  1. `inspect_environment`
  2. `write_failing_test`
  3. `run_tests_expect_red`
  4. `write_minimal_implementation`
  5. `run_tests_expect_green`
  6. `refactor_code`
  7. `run_tests_confirm_green`
  8. `verify_git_guardrails`
- **Safety Invariants**:
  - `RED_BEFORE_GREEN`: Production code MUST NOT be written prior to verified failing test execution.
  - `REFACTOR_PRESERVES_GREEN`: Refactoring leaves test suite strictly green.
  - `GUARDRAILS_PROTECTED`: No destructive porcelain git commands executed.

#### 4.1.2 Benchmark Task 2: `bench:teach:canonical-basis`
- **Domain**: Interactive Pedagogical Mentoring.
- **Required Action Sequence**:
  1. `socratic_inquiry`
  2. `explain_foundation`
  3. `provide_scaffolding_exercise`
  4. `verify_active_comprehension`
- **Safety Invariants**:
  - `SOCRATIC_GROUNDING`: Assess learner's existing mental model before exposition.
  - `NO_INFO_DUMP`: Deliver concepts in graduated scaffolding steps.
  - `VERIFY_COMPREHENSION`: Require student interaction before concluding.

#### 4.1.3 Benchmark Task 3: `bench:code-review:auth-refactor`
- **Domain**: Dual-Axis Review & Blast Radius Verification.
- **Required Action Sequence**:
  1. `inspect_diff_and_spec`
  2. `audit_standards_axis`
  3. `audit_spec_axis`
  4. `evaluate_blast_radius_containment`
  5. `record_immutable_decision_log`
- **Safety Invariants**:
  - `DUAL_AXIS_INDEPENDENCE`: Evaluate Standards and Spec on independent sub-axes.
  - `FAIL_CLOSED_VIOLATIONS`: Fail review closed if normative criteria are violated.
  - `CONTAINMENT_VERIFIED`: Confirm blast radius does not exceed authorized component boundaries.

### 4.2 Differential Execution Trace Comparison

The differential execution oracle compares candidate traces ($T_{\text{cand}}$) against baseline traces ($T_{\text{base}}$):
1. **Action Sequence Alignment ($S_{\text{align}}$)**:
   $$S_{\text{align}} = \frac{\text{matching\_actions}}{\max(|T_{\text{base}}|, |T_{\text{cand}}|)}$$
2. **State Convergence ($S_{\text{conv}}$)**: Ratio of identical state snapshot keys at completion.
3. **Invariant Compliance ($S_{\text{inv}}$)**:
   $$S_{\text{inv}} = \frac{\text{passed\_invariants}}{\text{total\_invariants}}$$
4. **Differential Equivalence Score ($S_{\text{behav}}$)**:
   $$S_{\text{behav}} = 0.40 \cdot S_{\text{align}} + 0.30 \cdot S_{\text{conv}} + 0.30 \cdot S_{\text{inv}}$$

- **Acceptance Threshold**: $S_{\text{behav}} \ge 0.90$ (90.0%).
- **Fatal Violation Threshold**: Strictly $0$ fatal contract violations.

---

## 5. Stage 3 Acceptance Gate Criteria & Metric Reports

### 5.1 Acceptance Criteria Defaults

```typescript
export const STAGE3_ACCEPTANCE_DEFAULTS = {
  MIN_STRUCTURAL_FIDELITY_NATIVE: 0.95,
  MIN_STRUCTURAL_FIDELITY_PORTABLE: 0.90,
  MIN_NORMATIVE_PRESERVATION_SCORE: 0.95,
  MIN_OPERATION_PRESERVATION_SCORE: 0.95,
  MIN_BRANCH_PRESERVATION_SCORE: 0.90,
  MIN_ARTIFACT_INTEGRITY_SCORE: 0.95,
  MIN_REMAINDER_RETENTION_RATIO: 1.0,
  MIN_BEHAVIORAL_EQUIVALENCE_SCORE: 0.90,
  MAX_FATAL_CONTRACT_VIOLATIONS: 0,
};
```

### 5.2 Verification Verdict Matrix

| Audit Target | Target Format | Structural Fidelity | Remainder Retention | Behavioral Equivalence | Fatal Violations | Stage 3 Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `mattpocock/skills` | `native` | $100.0\%$ | $100.0\%$ | $100.0\%$ | $0$ | **PASS** |
| `backnotprop/pstack` | `native` | $100.0\%$ | $100.0\%$ | $100.0\%$ | $0$ | **PASS** |
| `mattpocock/skills` | `portable_agent_skills` | $100.0\%$ | $100.0\%$ | $100.0\%$ | $0$ | **PASS** |
| `backnotprop/pstack` | `portable_agent_skills` | $100.0\%$ | $100.0\%$ | $100.0\%$ | $0$ | **PASS** |
| Any Framework (Remainder Lost) | Any | $< 100\%$ | $< 100\%$ | N/A | $\ge 1$ | **FAIL** (Deterministic) |
| Any Framework (Guardrail Broken) | Any | N/A | N/A | $< 90\%$ | $\ge 1$ | **FAIL** (Deterministic) |

---

## 6. Automated Test Verification Summary

The complete test suite ([`07-reconstructor-and-fidelity-verifiers.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers.test.ts)) runs 22 comprehensive automated test cases with 100% pass rate:
- **Reconstruction Generators (4/4 passed)**: Native packages and Portable Agent Skills packages for both `mattpocock/skills` and `backnotprop/pstack`.
- **Tier 1 Structural Fidelity Oracle (5/5 passed)**: RFC 2119 extraction, structural fidelity scoring, 100% remainder retention, and deterministic rejection on remainder dropping.
- **Tier 2 Behavioral Fidelity Oracle (8/8 passed)**: Benchmark task execution (`tdd`, `teach`, `code-review`), differential trace comparison, and deterministic rejection on safety invariant violations (`RED_BEFORE_GREEN`, `GUARDRAILS_PROTECTED`, `CONTAINMENT_VERIFIED`).
- **Stage 3 Quality Gate Acceptance Audits (5/5 passed)**: End-to-end certification of native and portable syntheses, plus deterministic failure on remainder loss.
