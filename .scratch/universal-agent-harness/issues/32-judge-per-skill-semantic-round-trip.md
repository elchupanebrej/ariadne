# 32: Judge the Semantic Round-Trip for Every Original Skill

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A framework analyst can inspect an external LLM's semantic-equivalence judgment for every original skill and its reconstruction, with unresolved results preventing a successful round-trip report.

**Blocked by:** [31-reconstruct-framework-snapshots](31-reconstruct-framework-snapshots.md)

Status: ready-for-agent

- [ ] The CLI prepares the original and reconstructed evidence for every original skill, with source references, provenance, and relevant behavior and policy context.
- [ ] The external LLM judges equivalence in meaning, behavior, and constraints; the CLI never invokes a model or infers semantic equivalence from deterministic signals.
- [ ] Each submitted judgment records the skill and snapshot references, evidence, rationale, and explicit uncertainty, and is validated and persisted by the CLI.
- [ ] Negative or uncertain judgments remain visible and do not count as successful reconstruction; the round-trip is complete only when every original skill has an affirmative equivalence judgment.
- [ ] Deterministic tests verify coverage of all skills and ensure missing, negative, or uncertain judgments cannot produce a successful round-trip result.
