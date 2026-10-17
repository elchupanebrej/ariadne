# Design synthesis and hybridization engine

Type: task
Status: resolved
Amended by: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md); current implementation gap: [issue 24](24-llm-mediated-synthesis-conflict-analysis.md)
Assignee: universal-harness-lead
Blocked by: 07-design-reconstructor-and-fidelity-verifiers, 08-design-cross-framework-comparator-and-drift-engine, 09-design-visualization-and-exploration-engine
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)

## Question

How does the synthesis and hybridization engine combine components from heterogeneous frameworks, reconcile conflicting contracts and policies, and generate optimized composite agent harnesses?

## Context

ТЗ Section 11 and Section 15 (Stage 6) specify:
- Component hybridization across frameworks: combining basis elements from multiple frameworks into novel composite configurations (e.g., combining `mattpocock/skills` operational toolchains with `backnotprop/pstack` architectural governance and blast-radius containment).
- Policy reconciliation and conflict arbitration: resolving conflicting invariants, precedence rules, and overlapping behavioral boundaries across heterogeneous component libraries.
- Re-composition of synthesized harnesses into native and portable formats (`SKILL.md`).
- Quality gates validating synthesized harness structural integrity, contract compatibility, and absence of unresolved fatal collisions.

## Answer

Stage 6 Synthesis and Hybridization Engine specifications have been formally established, operationalized in executable TypeScript/Zod 4 engines, and validated against an automated 20-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`10-synthesis-and-hybridization-engine-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine-specification.md)
- **Zod Schemas & Synthesis Engines**: [`10-synthesis-and-hybridization-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine-schemas.ts)
- **Automated Verification Suite (20/20 Passing Tests)**: [`10-synthesis-and-hybridization-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine.test.ts)

### 2. Key Architectural Resolutions

1. **Declarative Hybridization Recipes & Manifests**:
   - Formalized `HybridizationRecipeSchema` defining input framework sources with priority ranks and namespace prefixes, optimization objectives (`safety-first`, `velocity-first`, `balanced-governance`, `custom`), arbitration strategy, target formats, explicit override rules, and relationship rewiring rules.
   - Pinned reference fixture: `CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK` combining `mattpocock/skills` operational toolchains with `backnotprop/pstack` architectural governance and blast-radius containment.

2. **Cross-Framework Component Hybridization**:
   - `hybridizeComponents` extracts basis components across the 9 Canonical Basis dimensions (B1–B9) from heterogeneous Canonical IR snapshots, establishes namespace isolation via deterministic IDs (`cmp:hybrid:<prefix>:<dimension>:<name>`), and records multi-source cryptographic provenance (`hybrid_sources`).
   - Slices and aggregates lossless remainders from parent frameworks, maintaining strict byte conservation invariants.

3. **Policy Reconciliation & Conflict Arbitration Engine**:
   - `detectPolicyConflicts` evaluates candidate pairs to detect four distinct conflict categories:
     1. `invariant_collision`: Direct contradictory normative RFC 2119 provisions (e.g. auto-commit vs mandatory approval prompt).
     2. `precedence_collision`: Overlapping execution authority boundaries (permissive shell commands vs strict allowlist sandboxes).
     3. `resource_state_collision`: Conflicting state keys or persistence semantics.
     4. `execution_path_collision`: Incompatible workflow termination criteria (unbounded loops vs max iteration limits).
   - `reconcilePolicies` arbitrates collisions via four pluggable strategies:
     1. `conservative-most-restrictive`: Fail-closed governance prevails; strictest security boundary (`MUST NOT` > `MUST` > `SHOULD`) wins.
     2. `strict-precedence`: Framework priority rank order dictates winning clauses.
     3. `explicit-override`: Recipe-declared explicit rules dictate custom text and resolution semantics.
     4. `synthesis-union`: Multiplexed conditional execution branches preserving dual-mode behavior.
   - Halts synthesis deterministically with an audit failure if any fatal conflict remains unresolved without a matching rule.

4. **Cross-Framework Graph Rewiring (18 Relationship Kinds)**:
   - `rewireRelationships` weaves cross-framework edges using all 18 typed relationship kinds (e.g., connecting `pstack:blast-radius` policy to `constrains` `mattpocock:tdd:execute-tests`).
   - Enforces endpoint validation to guarantee zero dangling edges.

5. **Multi-Target Re-composition**:
   - `recomposeSynthesizedHarness` outputs synthesized packages across multiple target formats:
     - **Portable Agent Skills (`SKILL.md`) format**: Full specification with standardized YAML frontmatter (`hybrid_sources`, `arbitration_strategy`, `canonical_basis_dimensions`, `portable_schema_version: "1.0.0"`) and complete reconciled Markdown sections.
     - **Native formats**: `native-mattpocock` (`package.json` + skill trees) and `native-pstack` (`pstack.yaml` + `roles/architect.yaml`).
   - Every file computes cryptographic SHA-256 digests and exact byte lengths.

6. **Stage 6 Acceptance Quality Gates**:
   - `auditStage6SynthesisEngine` runs automated audits verifying 5 core criteria: structural integrity (0 dangling edges), contract compatibility (0 unresolved contradictory clauses), absence of fatal collisions ($C_{\text{fatal}} \equiv 0$), 100% multi-source provenance retention, and valid package artifact generation.
   - Verified 20/20 green tests in Vitest.

### 3. Crystallized Gherkin Scenarios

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
