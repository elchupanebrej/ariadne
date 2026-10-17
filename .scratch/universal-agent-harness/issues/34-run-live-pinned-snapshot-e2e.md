# 34: Run the Live E2E on Both Pinned Framework Snapshots

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A vendor-neutral external sub-agent completes the live prepare → LLM judgment → submit → continue workflow over the full declared scope of both pinned Framework Snapshots and leaves an auditable result that can be replayed offline.

**Blocked by:** [33-replay-saved-judgments-offline](33-replay-saved-judgments-offline.md)

Status: ready-for-agent

- [ ] The external sub-agent processes both accepted immutable snapshots and every in-scope evidence chunk; the run records the complete manifest and explicit reasons for exclusions.
- [ ] All semantic judgments are made by the external LLM, including decomposition, B1–B9 mapping, relationships, Semantic Basis coverage and independence, Core/Extension classification, and per-skill round-trip equivalence.
- [ ] The CLI remains deterministic and provider-neutral throughout the run; no model invocation or model callback is added to it, and no particular agent product is required.
- [ ] The run preserves all submitted judgments, rationale, uncertainty, evidence, and provenance in a form that can be replayed through the offline path.
- [ ] The report accounts for every original skill and surfaces all negative or uncertain results; the E2E counts as successful only if every skill is affirmatively judged equivalent.
- [ ] Replay of the captured judgments reproduces the recorded deterministic outputs without a live LLM; no CI pipeline is configured as part of this ticket.
