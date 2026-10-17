# Empirical Evaluation, Causal Sensitivity, and Ablation Engine

**Status: accepted; amended in part by [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md).**

Objective execution measurements, ablation calculations, and deterministic aggregation remain in force. The earlier rejection of “LLM-as-a-Judge scoring alone” rejects using a subjective judge as the sole empirical evaluation. It does not prohibit a rubric-based external LLM judgment as a separately reported qualitative measure alongside empirical execution results. The CLI does not invoke the judge; it validates and aggregates the submitted judgment under ADR-0031.

The Universal Agent Harness Metamodel & Evolution Lab establishes an empirical evaluation and systematic ablation engine, formalized through 5 standardized benchmark task catalogs, automated `EvaluationRun` (Entity 13) generation, causal sensitivity classification, and multi-objective Pareto minimal effective harness discovery.

## Context and Decision

Agent frameworks frequently accumulate bloat: redundant prompts, overly verbose persona traits, duplicate tool declarations, and conflicting operational guidelines that consume context windows, inflate API costs, increase latency, and degrade task completion rates. Currently, developers cannot objectively measure which harness components contribute positively to performance, which are inert, and which actively degrade results.

Subjective quality claims ("this skill prompt feels better") lack scientific repeatability. An empirical evaluation engine must measure harness performance objectively and discover minimal effective configurations.

We established:
1. **Standardized Benchmark Catalog (5 Suites)**:
   - `bench:tdd`: Red-Green-Refactor test-driven implementation tasks.
   - `bench:teach`: Socratic interactive debugging and conceptual explanation tasks.
   - `bench:code-review`: Standards compliance and bug-finding tasks.
   - `bench:security-audit`: Vulnerability discovery and containment verification.
   - `bench:governance-containment`: Guardrail adherence under adversarial jailbreak prompts.

2. **Automated `EvaluationRun` Record Generation (Entity 13)**:
   - Standardized Zod schema capturing: harness configuration ID, benchmark suite, iteration count, pass rate `[0.0, 1.0]`, latency (p50/p95 ms), token consumption (input/output), tool trajectory similarity, safety invariant violations, and detailed task execution traces.

3. **Systematic Multi-Axis Ablation Optimizer**:
   - Generates ablation permutations: Single-Component Drop, Dimension-Slice Drop, Trait-Stripping, and Edge-Pruning.
   - Preserves graph validity by cleanly pruning dangling edges (`target_id` or `source_id` in ablated set).

4. **Causal Sensitivity Classification**:
   - Classifies ablated components based on their empirical impact $\Delta \text{score} = \text{score}_{\text{ablated}} - \text{score}_{\text{baseline}}$:
     - `CRITICAL_NECESSARY`: Pass rate drops precipitously ($\Delta < -0.25$ or fatal invariant fails).
     - `BENEFICIAL_NON_CRITICAL`: Modest performance drop ($-0.25 \le \Delta < -0.05$).
     - `NEUTRAL_BLOAT`: Negligible impact ($-0.05 \le \Delta \le +0.02$). Component is candidate for elimination.
     - `HARMFUL_INTERFERENCE`: Ablating the component *improves* pass rate or lowers cost ($\Delta > +0.02$). Component is detrimental and should be removed.

5. **Multi-Objective Pareto Minimal Effective Harness (MEH) Discovery**:
   - Computes Pareto frontier balancing: Task Pass Rate (maximize), Safety Invariant Adherence (maximize), Token Consumption (minimize), and Latency (minimize).
   - Identifies the Minimal Effective Harness: the smallest component subset that maintains $\ge 95\%$ baseline performance with zero fatal safety violations.

## Considered Options

- **Subjective LLM-as-a-Judge Scoring Alone**: Rejected. Susceptible to judge model bias, prompt phrasing variance, and lacks reproducible empirical ground truth.
- **Single-Metric Optimization (Pass Rate Only)**: Rejected. Ignores token cost and latency, favoring bloated harnesses that exhaust context limits.
- **Random Subsampling Instead of Systematic Systematic Ablation**: Rejected. Fails to isolate causal contributions and produces erratic configurations.

## Consequences

- Harness bloat can be systematically quantified and eliminated.
- Teams can optimize agent harnesses for specific deployment budgets (e.g., lowest token cost while preserving 95% pass rate).
- Benchmark results are recorded as immutable canonical IR artifacts (`EvaluationRun`).
