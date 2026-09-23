# Real-Agent Behavioural Pilot

## Decision to make

Measure whether Ariadne changes agent behaviour on tasks where evidence becomes
stale or a decision must be reconsidered. Do not make a quality claim until
this pilot produces traces.

## Why this improves the product

Deterministic graph and teaching tests establish contract correctness, not that
a real language model notices and uses the contract. DSPy provides a precedent
for explicit evaluation rather than prompt-only confidence; PWF provides a
recovery-oriented comparator. Ariadne needs evidence for its actual claim:
agents can recover from changed evidence without retaining unsupported
conclusions or repeating already valid work.

## Study shape

Use a small held-out corpus with deterministic oracles. Compare a baseline host
with the same host plus Ariadne artifacts. Include at least: a falsified
assumption, a stale source, an interrupted run, and a decision with incomplete
support. Record task outcome, missed reconsiderations, false reopenings,
recovery actions, tokens, wall time, and human intervention. Blind semantic
review where a deterministic oracle is impossible.

## Smallest slice

Define 6–12 cases, one host/model configuration, fixed prompts and tool
allowlist, and two repetitions per condition. Publish inputs, traces, scoring,
and failures. This is a screening pilot, not a benchmark or marketing result.

## Acceptance and falsification

The protocol is complete enough that another agent can reproduce the cases. A
result is inconclusive if traces are absent, baseline prompts differ materially,
or the oracle is unspecified. A null or negative result is valid evidence and
must remain in the report.

## Sources

- [Landscape evaluation proposal](../agent-engineering-landscape-2026-09-11.md#evaluation-plan-that-would-turn-the-distinction-into-evidence)
- [DSPy](https://github.com/stanfordnlp/dspy)
- [PWF](https://github.com/paul-gauthier/parallel-workflow-framework)
