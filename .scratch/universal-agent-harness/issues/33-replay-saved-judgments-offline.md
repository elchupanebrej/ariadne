# 33: Replay Saved Judgments Without a Live LLM

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A maintainer can reproduce the complete decomposition and round-trip workflow through the same public CLI contract using saved structured judgments, without invoking a live model.

**Blocked by:** [32-judge-per-skill-semantic-round-trip](32-judge-per-skill-semantic-round-trip.md)

Status: ready-for-agent

- [ ] A saved judgment set can drive the same prepare/submit/continue contract as the live external-agent workflow without a provider, model callback, or network model invocation.
- [ ] Offline replay deterministically reproduces the manifest, Canonical Components and Semantic Basis results, Semantic Core and Extensions, Preserved Remainder, both reconstructions, and per-skill judgment outcomes.
- [ ] Replay reports missing chunks, invalid provenance, incomplete reconstruction, or negative and uncertain skill judgments as non-success.
- [ ] Deterministic tests use saved judgments and exercise the public CLI seam; CI pipeline setup remains out of scope.
