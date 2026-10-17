# 28: Submit LLM-Judged Canonical Decomposition

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A vendor-neutral external agent can use the public CLI to turn all in-scope evidence from both Framework Snapshots into provenance-bound Canonical Components, with the external LLM making every semantic decision.

**Blocked by:** [27-prepare-pinned-framework-evidence](27-prepare-pinned-framework-evidence.md)

Status: resolved

- [ ] The CLI returns stable evidence for external judgment and accepts submitted judgments through a prepare → submit → continue interaction that can resume across chunks.
- [ ] The external LLM determines atomic meaning, assigns each Canonical Component to exactly one B1–B9 dimension, interprets typed semantic relationships, and includes policy meaning in B5.
- [ ] The CLI validates submitted component IDs, source revisions, evidence references, schema, and provenance, then persists judgments and their rationale and uncertainty.
- [ ] Every in-scope evidence chunk is accounted for; lexical or structural signals may appear as evidence but cannot decide atomization, dimension, relationships, or scope.
- [ ] Missing, invalid, or uncertain judgments remain visible and cannot be reported as a completed decomposition; deterministic tests exercise the public CLI contract without a live model.
