# External Agent-Controlled LLM Semantic Judgment

**Status: accepted.**

**Date: 2026-10-13**

## Context

The prior Evolution Lab decisions assigned semantic work to local heuristics or an optional LLM classifier invoked from the CLI. The clarified requirement is that the LLM is external to the CLI, is called by the orchestrating agent, and performs the semantic reasoning itself. The agent then resumes the tool loop with a structured judgment.

This requirement applies to remainder classification, cross-framework component matching, semantic diffs, lineage classification, synthesis conflict analysis and resolution, and qualitative benchmark judgments. Earlier specifications prescribe different behavior in these areas, so this ADR governs their current boundary.

## Decision

Evolution Lab uses an agent-controlled prepare → judge → submit tool loop for semantic decisions:

1. The agent asks the CLI to prepare the relevant source material, candidate components, structural facts, and provenance in a stable intermediate artifact.
2. The CLI returns control to the agent without asserting semantic equivalence, conflict, lineage, or quality conclusions.
3. The agent invokes an external LLM. That LLM selects relevant candidates and makes the semantic judgment, including a proposed synthesis resolution or qualitative benchmark score when applicable.
4. The agent submits a structured result in a subsequent CLI call.
5. The CLI validates IDs, source revisions, evidence references, result shape, declared constraints, and provenance; persists the judgment; and resumes deterministic work.

The CLI never selects a model provider, invokes an LLM, or executes an LLM callback. The agent owns sequencing and model reasoning.

Every submitted judgment records the applicable component or trial IDs, framework and commit provenance, source references, rubric or judgment schema version, rationale, and uncertainty. Semantic judgments remain distinguishable from deterministic measurements and structural evidence.

Deterministic CLI work remains appropriate for repository ingestion, snapshots and hashes, AST extraction, source locations, structural relationship facts, lossless remainder slicing, schema and provenance validation, stable serialization, explicit graph rewiring, application of an already submitted decision, and objective benchmark measurements and aggregation.

Lexical or structural heuristics may be exposed as evidence or diagnostics. They must not silently exclude candidates, choose a semantic classification, claim semantic similarity, infer a conflict, choose a conflict resolution, or produce a qualitative benchmark judgment. The external LLM classifies the complete declared comparison scope, which the agent may send in stable chunks.

Benchmark execution measurements remain empirical and separately reported. An external LLM judge may evaluate rubric-defined qualities such as task adequacy, instruction following, or behavioral equivalence; its judgment supplements rather than replaces measured execution results. A lexical surrogate is never an empirical result or semantic judgment.

## Alternatives Considered

### Invoke a pluggable model from a CLI callback

Rejected. It hides model reasoning inside a command, prevents the orchestrating agent from inspecting intermediate evidence, and violates the requirement that the CLI perform deterministic work only.

### Keep deterministic heuristics as semantic decision makers

Rejected. Token overlap, keyword polarity, fixed arbitration rules, and local substring checks cannot reliably determine meaning, context-dependent conflicts, or qualitative behavior.

### Keep semantics entirely manual

Rejected. It does not meet the requirement for the external agent's LLM to perform semantic comparison and continue the tool loop.

## Consequences

- Extraction, comparison, drift/lineage, synthesis, and evaluation need provider-neutral prepare and submit interfaces.
- The CLI must persist intermediate evidence and accepted judgments with provenance so a later tool call can resume deterministically.
- Existing cosine similarity, semantic thresholds, conflict heuristics, and callback-based LLM paths are not authoritative semantic judgments.
- Prior decisions ADR-0023, ADR-0026, ADR-0028, and ADR-0029 are amended only within the scopes stated above; deterministic parsing, structural integrity, objective measurement, and serialization remain in force.
- End-to-end tests must exercise the agent → CLI evidence → external LLM judgment → CLI submission → deterministic continuation cycle.
- The defect records [23](../../.scratch/universal-agent-harness/issues/23-llm-mediated-semantic-comparison-tool-loop.md), [24](../../.scratch/universal-agent-harness/issues/24-llm-mediated-synthesis-conflict-analysis.md), and [25](../../.scratch/universal-agent-harness/issues/25-external-llm-benchmark-judging.md) own implementation and validation gaps.
