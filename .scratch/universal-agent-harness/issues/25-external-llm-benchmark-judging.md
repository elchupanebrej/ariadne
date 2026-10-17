# 25: Move Benchmark Quality Judgments to the External LLM Loop

Category: bug
Status: needs-triage
Decision: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md)
Related contracts: [Evaluation](../assets/11-empirical-evaluation-and-ablation-engine-specification.md), [ADR-0029](../../../docs/adr/0029-empirical-evaluation-and-causal-ablation-engine.md)

## Report

Behavioral evaluation must separate externally judged semantic quality from deterministic execution and metric aggregation. The external agent controls the tool loop and invokes the LLM for rubric-based qualitative judgment; the CLI prepares trial inputs, validates submitted results, and computes deterministic summaries. The configured benchmark executor may run trials, but semantic scoring stays outside the CLI.

## Current behavior

`eval` invokes an injected benchmark runner from the CLI command flow. The standalone CLI has no empirical runner and offers `--allow-surrogate`, which produces local substring-based estimates. Although reports distinguish `empirical` from `surrogate`, there is no explicit agent-controlled prepare/execute/judge/submit cycle for LLM evaluation.

## Desired behavior

The CLI creates stable benchmark trial records tied to the selected suite, harness configuration, and task IDs, then returns control to the agent. The agent orchestrates target-harness execution and invokes an external LLM judge for rubric-based semantic qualities such as task adequacy, instruction following, or behavioral equivalence. The agent submits structured per-trial observations and judgments through a subsequent tool call.

The CLI validates trial identity, provenance, result shape, and metric bounds, then deterministically aggregates actual execution measurements and submitted judgments. The CLI does not call an LLM. A substring-based surrogate must never be presented as an empirical result or as an LLM quality judgment; if retained, it is clearly labeled as a lexical diagnostic only.

## Acceptance criteria

- [ ] Benchmark evaluation exposes an agent-controlled prepare → external execution/LLM judging → submit → deterministic aggregation cycle.
- [ ] Trial records have stable task IDs and identify the benchmark suite and harness configuration used.
- [ ] Qualitative semantic scores are produced by the external LLM judge and include the rubric/version, rationale, evidence, and uncertainty.
- [ ] The CLI validates submitted results and deterministically aggregates objective execution metrics and external judgments without invoking a model.
- [ ] Duplicate, missing, mismatched, or malformed trial submissions are reported explicitly and cannot silently produce a passing evaluation.
- [ ] Substring-based surrogate estimates are never labeled empirical or used as semantic quality judgments.
- [ ] An end-to-end test covers the external judge handoff and verifies the persisted report distinguishes measured metrics, LLM judgments, and any lexical diagnostic.
- [ ] An end-to-end run evaluates real framework snapshots pinned to commit SHAs; synthetic benchmark fixtures remain separate coverage.

## Out of scope

- Selecting or bundling a model provider inside Evolution Lab.
- Replacing deterministic timing, token counts, pass/fail aggregation, schema checks, or provenance validation.
