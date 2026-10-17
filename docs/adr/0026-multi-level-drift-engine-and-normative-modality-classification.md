# Multi-Level Framework Comparator, Drift Engine, and Normative Modality Classification

**Status: accepted; amended in part by [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md).**

Deterministic source, commit, AST, and relationship facts remain in force. Component equivalence, semantic diffs, and lineage classifications are judgments from the external LLM through ADR-0031. Jaccard, token cosine, and lexical thresholds may be evidence or diagnostics only; they cannot assert semantic similarity, classify meaning changes, or silently exclude candidates. The original score formulas and their associated fixtures describe the earlier contract and must be revised before implementation conforms to the amended boundary.

The Universal Agent Harness Metamodel & Evolution Lab establishes a multi-level cross-framework comparator operating across 6 matrix permutations, 15 historical drift categories, 10 entity lineage lifecycle events, and normative RFC 2119 modality transition detection.

## Context and Decision

As agent skill libraries and frameworks evolve across versions, practitioners must detect breaking behavioral changes, prompt regressions, tool interface churn, and policy modifications. Standard line-based diff tools (`git diff`) show character modifications but cannot discern whether an edit is a harmless wording refinement or a breaking relaxation of safety invariants (e.g. changing `MUST require human confirmation` to `SHOULD require human confirmation`).

Furthermore, cross-framework comparisons require evaluating systems along three orthogonal layers:
- Component alignment (do the two frameworks share equivalent tools/skills?).
- Structural topology (how do the workflow DAGs, dependencies, and artifacts compare?).
- Behavioral outcomes (do they achieve equivalent success rates and safety compliance?).

We established:
1. **Multi-Level Comparison Matrix (6 Permutations)**:
   - Evaluates pairs across $3 \times 2$ matrix permutations: Component (syntactic signature vs semantic intent), Structural (dependency graph vs artifact flows), and Behavioral (trajectory compliance vs task completion rate).
   - Classifies every cell into one of 7 standardized alignment states: `identical`, `subsumed`, `extended`, `divergent`, `disjoint`, `incompatible`, or `unmapped`.

2. **15 Historical Drift Categories**:
   - Classifies repository evolution into 15 discrete drift categories: `contract-drift`, `tool-drift`, `workflow-drift`, `trait-drift`, `policy-drift`, `artifact-drift`, `state-drift`, `adapter-drift`, `evaluator-drift`, `dependency-drift`, `prompt-drift`, `schema-drift`, `modality-drift`, `analyzer-drift`, and `basis-drift`.
   - Each category assigns an objective severity rating: `benign`, `warning`, or `breaking`.

3. **10 Entity Lineage Lifecycle Events**:
   - Tracks entity lifecycle transitions across snapshots: `created`, `modified`, `deprecated`, `removed`, `split`, `merged`, `renamed`, `promoted`, `demoted`, and `re-anchored`.

4. **Normative RFC 2119 Modality Transition Engine**:
   - Isolates normative requirements and maps keyword transitions: `strengthened` (`SHOULD` -> `MUST`), `weakened` (`MUST` -> `SHOULD`/`MAY`), `added`, `removed`, and `altered`.
   - Modality weakening on policy guardrails or verification assertions automatically triggers breaking drift classification (`is_breaking: true`).

## Considered Options

- **Unstructured Textual Diffing Only**: Rejected. Obscures whether prompt modifications alter normative contracts, introducing silent safety regressions.
- **Flat Single-Score Distance Metric**: Rejected. Collapsing multi-dimensional harness differences into a single scalar (e.g. cosine similarity) fails to explain *why* or *where* frameworks diverge.
- **Manual Human Change Log Curation**: Rejected. Infeasible across rapid multi-commit releases and open-source ecosystems.

## Consequences

- Automated CI comparisons detect breaking upstream framework drift immediately.
- Lineage DAGs track component evolution history losslessly across arbitrary Git commit ranges.
- Semantic diffs separate cosmetic text edits from critical policy and contract shifts.
