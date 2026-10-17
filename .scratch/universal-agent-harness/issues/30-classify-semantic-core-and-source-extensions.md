# 30: Classify the Semantic Core and Source Extensions

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A framework analyst can see which Canonical Components from the two snapshots express equivalent meaning in the Semantic Core and which classified components remain source-owned Extensions in the shared pool.

**Blocked by:** [29-audit-semantic-basis-coverage-and-independence](29-audit-semantic-basis-coverage-and-independence.md)

Status: ready-for-agent

- [ ] The CLI prepares complete, provenance-bound comparison evidence for the external LLM, including candidate-selection evidence across the full component scope.
- [ ] The external LLM judges cross-source semantic equivalence and classifies each resolved component as Semantic Core or source-owned Extension; lexical similarity and structural overlap cannot decide or silently exclude candidates.
- [ ] The CLI validates and stores each judgment with source revisions, component IDs, evidence, rationale, and uncertainty.
- [ ] Only judged semantic equivalents enter the Semantic Core; classified non-core components remain attributed to their source in the shared Extension pool.
- [ ] Unresolved or uncertain comparisons remain visible and are not silently counted as Core or Extension; deterministic tests cover the public judgment contract and provenance.
