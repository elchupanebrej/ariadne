# 29: Audit Semantic Basis Coverage and Independence

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A framework analyst can obtain an external LLM judgment on whether each source's Canonical Components form a semantically sufficient, non-redundant Semantic Basis.

**Blocked by:** [28-submit-canonical-decomposition-judgments](28-submit-canonical-decomposition-judgments.md)

Status: ready-for-agent

- [ ] The CLI prepares the complete source evidence and component set for external LLM review of source-meaning coverage and component redundancy.
- [ ] The external LLM judges whether each component contributes meaning not represented by the other components and whether the full set covers the source meaning needed for reconstruction.
- [ ] The CLI validates and persists the judgment with its source, component, and evidence references, rationale, and uncertainty; it makes no semantic inference itself.
- [ ] Negative, incomplete, or uncertain basis judgments remain visible and do not qualify the source as having a successful Semantic Basis.
- [ ] Deterministic tests verify the prepare/submit/continue contract and show that incomplete or non-positive basis judgments cannot be reported as successful.
