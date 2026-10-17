# 20: Implement Empirical Evaluation & Ablation Optimizer

**What to build:** Empirical evaluation harness executing 5 standardized benchmark suites, automated `EvaluationRun` record generation, systematic multi-axis ablation optimizer, causal sensitivity classifier, and multi-objective Pareto Minimal Effective Harness (MEH) discovery accessible via `evolution-lab eval`.

**Blocked by:** 16-implement-dual-target-reconstructor-and-fidelity-oracles, 19-implement-synthesis-engine-and-conflict-arbitration

Status: resolved

- [x] Implement benchmark execution harness supporting the 5 standardized benchmark suites (`bench:tdd`, `bench:teach`, `bench:code-review`, `bench:security-audit`, `bench:governance-containment`)
- [x] Automate `EvaluationRun` record generation conforming to Entity 13 schema with empirical metrics (pass rate, latency, tokens, safety violations)
- [x] Implement multi-axis ablation optimizer (single-component drop, dimension slice drop, trait stripping) with clean relationship edge pruning
- [x] Implement causal sensitivity classification (`CRITICAL_NECESSARY`, `BENEFICIAL_NON_CRITICAL`, `NEUTRAL_BLOAT`, `HARMFUL_INTERFERENCE`)
- [x] Implement multi-objective Pareto frontier solver and Minimal Effective Harness (MEH) discovery algorithm
- [x] CLI command `evolution-lab eval --harness <path> --benchmark <suite>` outputs empirical reports and ablation rankings
- [x] Pass Stage 7 evaluation and ablation test suites with 100% green verification
