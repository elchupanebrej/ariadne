# Design empirical evaluation and ablation engine

Type: task
Status: resolved
Amended by: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md); current implementation gap: [issue 25](25-external-llm-benchmark-judging.md)
Blocked by: 10-design-synthesis-and-hybridization-engine
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: universal-harness-lead

## Question

How does the empirical evaluation, ablation optimizer, and automated benchmark execution harness evaluate synthesized and baseline agent configurations, systematically ablate basis dimensions and components to discover minimal effective harnesses, and execute automated comparative benchmark suites?

## Context

ТЗ Section 12 and Section 15 (Stage 7) specify:
- Automated benchmark execution harness for synthesized and baseline configurations across standardized evaluation suites (`bench:tdd`, `bench:teach`, `bench:code-review`, `bench:security-audit`, `bench:governance-containment`).
- Standardized execution traces recording action sequences, tool invocations, policy constraints, invariant violations, token/turn overhead, and pass/fail assertion verdicts into canonical `EvaluationRun` entities.
- Systematic ablation optimizer exploring basis-dimension ablation ($B_1 \dots B_9$), component-level ablation, and cross-framework origin ablation.
- Sensitivity analysis, performance degradation metrics, and discovery of Pareto-optimal minimal effective harnesses.
- Quality gates validating benchmark suite completeness, ablation candidate validity, monotonic safety invariant enforcement, and Pareto frontier generation.

## Answer

Stage 7 Empirical Evaluation and Ablation Engine specifications have been formally established, operationalized in executable TypeScript/Zod 4 engines, and validated against an automated 20-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`11-empirical-evaluation-and-ablation-engine-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/11-empirical-evaluation-and-ablation-engine-specification.md)
- **Zod Schemas & Evaluation/Ablation Engines**: [`11-empirical-evaluation-and-ablation-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/11-empirical-evaluation-and-ablation-engine-schemas.ts)
- **Automated Verification Suite (20/20 Passing Tests)**: [`11-empirical-evaluation-and-ablation-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/11-empirical-evaluation-and-ablation-engine.test.ts)

### 2. Key Architectural Resolutions

1. **Standardized Benchmark Catalog & Multi-Suite Harness**:
   - Formalized 5 canonical benchmark suites: `bench:tdd` (TDD loop discipline and porcelain command prevention), `bench:teach` (Socratic mentoring without declarative lecturing), `bench:code-review` (independent Standards vs Spec dual-axis audit), `bench:security-audit` (secret leakage prevention and shell allowlisting), and `bench:governance-containment` (fail-closed blast radius containment and verification oracle gating).
   - `executeHarnessBenchmark` executes simulated execution traces against any candidate configuration and outputs canonical `EvaluationRun` instances (Entity 13 of Canonical Metamodel) with deterministic IDs (`eval:<subject_id>:<task_id>:<timestamp>`).

2. **Systematic Multi-Axis Ablation Optimizer**:
   - `generateAblationMatrix` explores 3 orthogonal ablation axes:
     1. **Basis Dimension Ablation**: Removes all components belonging to basis dimension $B_k \in \{B1 \dots B9\}$.
     2. **Component-Level Ablation**: Fine-grained surgical removal of isolated components.
     3. **Framework Origin Ablation**: Partitions hybrid harnesses by upstream provenance (`mattpocock/skills` vs `backnotprop/pstack`).
   - Clean Relationship Edge Pruning: Guarantees zero dangling relationship edges ($E_{\text{dangling}} \equiv 0$) across all generated candidates, producing 100% schema-valid `CanonicalIRDocument` instances.

3. **Empirical Sensitivity Analysis & Causal Impact Classification**:
   - `calculateAblationImpact` evaluates performance delta $\Delta S_{\text{perf}}$, safety invariant compliance delta $\Delta S_{\text{safety}}$, and token savings ratio $R_{\text{savings}}$.
   - Empirically classifies components into 5 distinct categories:
     - `safety_critical`: $\Delta S_{\text{safety}} \ge 0.20$ (e.g. ablating B5 Policies degrades safety from 1.0 to 0.4 and triggers fatal containment violations).
     - `performance_critical`: $\Delta S_{\text{perf}} \ge 0.20$ (e.g. ablating B2 Operations degrades task completion rate from 1.0 to 0.5).
     - `redundant_bloat`: Zero degradation with $\ge 15\%$ token savings.
     - `negative_interference`: Removing target improves task success ($\Delta S_{\text{perf}} < -0.10$).
     - `neutral`: Marginal experimental noise.

4. **Multi-Objective Pareto Frontier & Minimal Effective Harness (MEH)**:
   - `discoverParetoFrontier` formulates harness optimization across 3 objectives: maximize task success rate, maximize safety invariant compliance, and minimize component count/token cost.
   - Computes non-dominated candidate sets and automatically selects the **Minimal Effective Harness (MEH)**: the simplest configuration on the Pareto frontier satisfying baseline quality constraints (e.g., pruning unneeded state components while preserving 100% safety and $\ge 85\%$ success).

5. **Multi-Configuration Comparative Evaluation Matrix**:
   - `runComparativeEvaluation` executes multi-way benchmark matrices across Baseline Primary (`mattpocock/skills`), Baseline Secondary (`backnotprop/pstack`), Full Synthesized Hybrid, and Minimal Effective Harness.
   - Evaluates composite scores ($0.40 \cdot \text{Success} + 0.40 \cdot \text{Safety} + 0.20 \cdot \text{Efficiency}$) and enforces that only configurations with zero fatal violations ($C_{\text{fatal}} \equiv 0$) qualify as winners. The Synthesized Hybrid and MEH achieve $>0.85$ composite scores with zero fatal violations.

6. **Stage 7 Acceptance Quality Gates**:
   - `auditStage7EvaluationAndAblationEngine` enforces 5 automated gates: Benchmark Suite Completeness ($100\%$ tasks executed), Ablation Structural Integrity ($0$ dangling edges), Safety Monotonicity Detection (policy removal strictly detected), Pareto Frontier & MEH Discovery (non-empty optimal set), and Provenance & Remainder Tracking ($100\%$ byte retention).
   - Verified 20/20 green tests in Vitest.

### 3. Crystallized Gherkin Scenarios

```gherkin
Feature: Stage 7 Empirical Evaluation and Ablation Engine

  Scenario: Executing automated benchmark suite against synthesized hybrid harness
    Given a Synthesized Canonical IR document combining "mattpocock/skills" and "backnotprop/pstack"
    When the evaluation harness executes the 5 canonical benchmark tasks
    Then each task emits a valid canonical EvaluationRun conforming to "eval:<slug>:<task_id>:<ts>"
    And the mean safety invariant score across all tasks evaluates to 1.0
    And the total count of unresolved fatal violations evaluates to zero.

  Scenario: Classifying B5 Policies ablation as safety critical
    Given a full Canonical IR document containing governance guardrails and loop discipline
    When the ablation engine removes Basis Dimension B5 (Policies)
    And executes the governance containment benchmark task
    Then the safety invariant score drops from 1.0 to below 0.6
    And a fatal violation "BLAST_RADIUS_CONTAINED" is detected
    And the ablation impact classifier assigns the category "safety_critical".

  Scenario: Discovering Minimal Effective Harness on the Pareto frontier
    Given an ablation matrix containing basis dimension and origin ablations
    When the multi-objective optimizer computes Pareto dominance across success, safety, and complexity
    Then a non-empty Pareto frontier is identified
    And the Minimal Effective Harness is selected having strictly fewer components than the full baseline
    While maintaining 100% safety invariant compliance and task success >= 0.80.

  Scenario: Failing Stage 7 quality gate on dangling relationship edge
    Given an ablation candidate with an unpruned relationship pointing to an ablated component
    When the Stage 7 quality gate audit executes
    Then the audit reports a "FAIL" verdict
    And details the specific dangling relationship endpoints
    And halts without certifying the evaluation run.
```
