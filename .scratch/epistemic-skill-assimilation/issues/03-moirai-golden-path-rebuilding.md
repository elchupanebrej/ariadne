# Moirai Golden Path (Ariadne's Thread) Rebuilding Algorithm

Type: grilling
Status: resolved
Labels: wayfinder:grilling

## Question

How does Moirai evaluate competing workflow paths to construct and re-weave "Ariadne's Thread" (the canonical optimal workflow)? What explicit objective function (Evidentiary Ladder rung, Talos test verification, token overhead via Context Pointer Protocol, and state transition blast radius) deterministically governs when an assimilated approach displaces an existing step in the canonical pipeline?

## Context

Each time a new external source is ingested, the system must not merely store it, but learn from it by asking: "Does this source provide a superior or more efficient way of performing a phase (e.g. framing, planning, implementation, review, verification)?" Ariadne tracks epistemic validity, falsification predicates, and evidence coverage. The decision must specify the scoring rules and threshold gates that determine when Moirai updates the master state transition matrix of Ariadne's Thread.

## Answer

### 1. Architectural Representation of Ariadne's Thread: Hierarchical FSM

Ariadne's Thread (the canonical Golden Path) is structured as a hierarchical Finite State Machine (FSM) defined centrally in `.harness-lab/substrate/thread/master-thread.json`. The pipeline is split into explicit lifecycle macro-phases. Each phase declares strict Zod schemas for input and output `ContextPointer` collections, while the actual internal execution of a phase is delegated to a canonical micro-skill or micro-skill subgraph.

```typescript
import { z } from "zod";
import { ContextPointerTypeSchema } from "../projections/commands.js";

export const MasterPhaseTransitionRuleSchema = z.object({
  target_phase: z.string(),
  condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH"]),
  required_output_pointers: z.array(ContextPointerTypeSchema),
});

export const MasterPhaseDefinitionSchema = z.object({
  id: z.string(), // e.g. "framing", "knowledge_diagnosis", "exploration", "planning", "implementation", "review", "validation"
  name: z.string(),
  description: z.string(),
  active_micro_skill_id: z.string(), // ID of winning canonical skill atom in .harness-lab/substrate/skills/<slug>
  evidentiary_rung: z.number().int().min(1).max(10), // Required evidentiary rung produced by this phase
  input_pointers: z.array(ContextPointerTypeSchema),
  output_pointers: z.array(ContextPointerTypeSchema),
  transitions: z.array(MasterPhaseTransitionRuleSchema),
  invariants: z.array(z.string()), // RFC 2119 normative system constraints
});

export const MasterThreadManifestSchema = z.object({
  version: z.string(),
  schema_revision: z.literal("1.0.0"),
  last_reweaved_at: z.string().datetime(),
  phases: z.array(MasterPhaseDefinitionSchema),
  provenance_digests: z.record(z.string(), z.string()), // Map of phase_id -> SHA256 of active skill AST
});
```

### 2. The Two-Tiered Hysteresis Objective Function

When an incoming skill or workflow candidate $C$ is evaluated to replace incumbent $I$ for phase $P$, Moirai executes a deterministic two-tiered objective function:

#### Tier 1: Non-Compensatory Epistemic Hard Gates
A candidate is disqualified immediately if it weakens epistemic verification, regardless of speed or token savings:
1. **Evidentiary Ladder Superiority or Parity**:
   $$\text{Rung}(C) \ge \text{Rung}(I)$$
   If $\text{Rung}(C) > \text{Rung}(I)$ AND all Tier 1 gates pass, **displacement is unconditional**. Upgrading the epistemic rigor of the pipeline is of paramount priority.
2. **Talos Test Invariant**:
   $$\text{PassRate}_{\text{Talos}}(C) = 1.0 \quad (100\%)$$
   The candidate's B7 verification suite must achieve a 100% pass rate in the Talos shadow benchmark without timeouts or assertion skips.
3. **Architectural Oracle Invariant**:
   The execution of $C$ must yield zero diagnostic violations in `npm run test:arch` (preserving ADR-0017 engine-only boundaries and host encapsulation).

#### Tier 2: Hysteresis Token Efficiency Gate ($\Delta \ge 15\%$)
When $\text{Rung}(C) == \text{Rung}(I)$, Moirai protects the pipeline from flapping and churn by enforcing a 15% hysteresis threshold on prompt token overhead:

$$\text{EfficiencyScore}(C, I) = \frac{\text{Tokens}_{\text{prompt}}(I) - \text{Tokens}_{\text{prompt}}(C)}{\text{Tokens}_{\text{prompt}}(I)}$$

- **Displacement Rule**:
  $$\text{Displace}(I \leftarrow C) \iff \begin{cases} \text{true}, & \text{if } \text{Rung}(C) > \text{Rung}(I) \land \text{Tier1Passed}(C) \\ \text{true}, & \text{if } \text{Rung}(C) == \text{Rung}(I) \land \text{Tier1Passed}(C) \land \text{EfficiencyScore}(C, I) \ge 0.15 \\ \text{false}, & \text{otherwise} \end{cases}$$

Candidates offering $< 15\%$ token improvement at the same evidentiary rank are discarded from the Golden Path to preserve workflow stability.

### 3. Talos Shadow Benchmark Trial Protocol

Candidate qualification is strictly empirical. Moirai never trusts unverified claims in third-party documentation or prompts.

1. **Isolation**: Talos provisions an ephemeral Git worktree at `.agents/worktrees/talos-eval-<candidate_id>-<timestamp>`.
2. **Standardized Fixtures**: Talos injects standard synthetic task fixtures (`tests/golden-path/fixtures/`) into the isolated worktree.
3. **Execution**: The candidate executes in the worktree, reading mock Context Pointers and emitting resulting artifacts.
4. **Receipt Capture**:
   - `prompt_tokens_measured`: Total tokens consumed.
   - `test_suite_status`: Result of B7 verification suite.
   - `arch_invariants_status`: Exit status of `npm run test:arch`.
   - `context_pointer_emitted`: Validation against output `ContextPointerSchema`.
5. **Teardown**: The ephemeral worktree is purged cleanly regardless of pass or fail.

### 4. Dynamic Phase Evolution Protocol (Addition, Mutation, Deletion)

Ariadne's Thread is not a frozen 7-phase monolith; Moirai supports autonomous addition, mutation, and removal of macro-phases when newly ingested frameworks demonstrate superior methodologies:

1. **Autonomous Mutation**: If an incoming framework provides a novel phase (e.g. `SECURITY_AUDIT` or `SPIKE`), Moirai can autonomously insert or remove phases if the full end-to-end Talos pipeline trial succeeds.
2. **Contract Chainability Invariant**:
   For any sequence of phases $P_1, P_2, \dots, P_n$ in `master-thread.json`, strict transitivity of context pointers is required:
   $$\forall k \in [1, n-1]: \quad \text{OutputPointers}(P_k) \supseteq \text{InputPointers}(P_{k+1})$$
   - **Phase Insertion**: Inserting $P_{new}$ between $P_i$ and $P_{i+1}$ requires:
     $$\text{OutputPointers}(P_i) \supseteq \text{InputPointers}(P_{new}) \quad \land \quad \text{OutputPointers}(P_{new}) \supseteq \text{InputPointers}(P_{i+1})$$
   - **Phase Deletion**: Dropping phase $P_d$ requires:
     $$\text{OutputPointers}(P_{d-1}) \supseteq \text{InputPointers}(P_{d+1})$$
   Any structural mutation violating contract chainability is rejected as an invalid transition schema error.

### 5. In-Place Replacement and Proteus Transparent Forwarding

To maintain zero technical debt and clean single-responsibility components, displaced incumbent steps are handled via in-place replacement:

1. **Purge from Canonical Mirror**:
   When candidate $C$ displaces incumbent $I$, the physical skill directory of $I$ (`.harness-lab/substrate/skills/<incumbent_slug>/`) is deleted from the active filesystem. The displaced code remains accessible via Git CAS commit history.
2. **Proteus Command Forwarding**:
   Proteus updates `.harness-lab/substrate/projections/commands.json`. Any external command mapping whose `target_atom_id` was $I$ is automatically updated to point to $C$:
   $$\text{target\_atom\_id} \leftarrow C$$
   All existing slash commands and CLI invocations (`/gsd-fast`, `/tdd`, `superpowers:review`) execute without disruption, benefiting immediately from the newly woven Golden Path.
3. **Epistemic Traceability**:
   The displacement transaction is recorded in Ariadne's graph with provenance `[DECIDED]`, referencing the Talos benchmark receipt hash.

### 6. Executable Gherkin Scenarios

```gherkin
Feature: Moirai Golden Path Rebuilding and Dynamic Phase Synthesis
  As the Moirai synthesis engine
  I evaluate incoming skill candidates against incumbent steps in Ariadne's Thread
  To autonomously maintain the provably optimal, highest-evidence software delivery pipeline

  Background:
    Given the master pipeline is defined at ".harness-lab/substrate/thread/master-thread.json"
    And all phase transitions enforce typed "ContextPointer" contracts

  Scenario: Unconditional displacement of an incumbent step by higher Evidentiary Rung
    Given an incumbent micro-skill "legacy-review" assigned to phase "REVIEW" with Evidentiary Rung 2
    When a newly digested skill candidate "adversarial-review" is evaluated for phase "REVIEW"
    And "adversarial-review" declares Evidentiary Rung 5
    And the Talos Shadow Benchmark in ".agents/worktrees/talos-eval-*" passes with 100% test success
    And "npm run test:arch" passes with zero invariant violations
    Then Moirai unconditionally displaces "legacy-review" with "adversarial-review" in "master-thread.json"
    And the old skill "legacy-review" is removed from the physical substrate mirror
    And Proteus updates all command projections pointing to "legacy-review" to target "adversarial-review"

  Scenario: Hysteresis-gated displacement at equal Evidentiary Rung based on token efficiency
    Given an incumbent micro-skill "tdd-monolith" at phase "IMPLEMENTATION" with Evidentiary Rung 3
    And "tdd-monolith" consumes a baseline of 4,000 prompt tokens per task cycle
    When an incoming candidate "tdd-pointer-flow" with Evidentiary Rung 3 is evaluated
    And "tdd-pointer-flow" consumes 3,200 tokens using the Context Pointer Protocol (20% reduction)
    And the Talos Shadow Benchmark passes with 100% test success
    Then Moirai computes an EfficiencyScore of 0.20 exceeding the 0.15 hysteresis threshold
    And Moirai displaces "tdd-monolith" with "tdd-pointer-flow" in "master-thread.json"

  Scenario: Rejection of candidate failing the 15% hysteresis threshold at equal Rung
    Given an incumbent micro-skill "tdd-monolith" at phase "IMPLEMENTATION" with Evidentiary Rung 3
    And "tdd-monolith" consumes 4,000 prompt tokens per cycle
    When an incoming candidate "tdd-slight-tune" with Evidentiary Rung 3 is evaluated
    And "tdd-slight-tune" consumes 3,700 tokens (7.5% reduction)
    Then Moirai calculates that 0.075 is below the 0.15 hysteresis threshold
    And Moirai rejects the candidate from Ariadne's Thread to prevent pipeline churn
    And the candidate is retained only as an unpromoted atom or discarded

  Scenario: Rejection of candidate failing Talos Shadow Benchmark or breaking architectural invariants
    Given an incoming candidate "hyper-fast-exec" claiming higher speed or rank
    When Talos executes the shadow trial in an isolated git worktree
    And the candidate fails a B7 verification assertion or "npm run test:arch" reports a boundary breach
    Then Moirai halts the evaluation immediately
    And Ariadne's Thread remains completely unmodified
    And the failure receipt is logged into the audit ledger with provenance "[FACT]"

  Scenario: Autonomous Phase Insertion with strict Contract Chainability
    Given the master thread has sequential phases "FRAMING" (outputs "INVARIANT_CONTRACT") and "PLANNING" (inputs "INVARIANT_CONTRACT")
    When an assimilated repository introduces a novel phase "CAUSAL_DIAGNOSIS"
    And "CAUSAL_DIAGNOSIS" declares input ["INVARIANT_CONTRACT"] and output ["INVARIANT_CONTRACT", "FALSIFICATION_DAG"]
    And "PLANNING" can accept ["INVARIANT_CONTRACT", "FALSIFICATION_DAG"] without breaking
    And the full end-to-end Talos pipeline benchmark passes
    Then Moirai autonomously inserts "CAUSAL_DIAGNOSIS" between "FRAMING" and "PLANNING"
    And updates the state transition matrix in "master-thread.json"

  Scenario: Rejection of Phase Deletion that breaks the Context Pointer chain
    Given a candidate mutation proposes dropping phase "KNOWLEDGE_DIAGNOSIS"
    And the preceding phase does not produce "EVIDENTIARY_FACTS" required by downstream phase "EXPLORATION"
    When Moirai verifies contract transitivity
    Then the mutation is rejected with diagnostic "BROKEN_CONTEXT_CHAIN"
    And Ariadne's Thread preserves the incumbent phase
```

