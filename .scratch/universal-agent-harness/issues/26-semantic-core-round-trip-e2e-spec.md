# Spec: Semantic Core Decomposition and Round-Trip E2E

Status: resolved
Implementation issue: [Issue 23 — LLM-mediated semantic comparison tool loop](23-llm-mediated-semantic-comparison-tool-loop.md)
Related decisions: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), [ADR-0032](../../../docs/adr/0032-semantic-independence-of-canonical-components.md)

## Problem Statement

I need to understand how two real agent frameworks decompose into reusable semantic building blocks, which capabilities they share, and which belong to only one framework. I also need evidence that each original framework and skill can be reconstructed from the decomposition without losing its meaning, behavior, policies, or source-specific details.

The comparison must cover the complete declared scope of both pinned repositories. Lexical similarity or other local heuristics cannot decide meaning, and a CLI that calls an LLM internally would hide the reasoning needed to inspect and continue the work.

## Solution

Use a deterministic public CLI as an evidence and persistence tool, called by a vendor-neutral external sub-agent. The sub-agent obtains stable, complete evidence from the CLI, invokes a live LLM to make semantic judgments, submits structured judgments back to the CLI, and continues the workflow.

Decompose the complete declared scope of both source snapshots into atomic canonical components assigned to B1–B9. The external LLM judges which components share meaning and belong to the Semantic Core, which remain source-owned Extensions, and whether the basis is semantically non-redundant. Keep unclassified source slices byte-preserved and attributed to their source.

Reconstruct each original framework from the Semantic Core, that framework's Extensions, and its preserved remainder. The external LLM judges semantic equivalence for every original skill and its reconstruction. Deterministic tests replay saved judgments without a live model; the live E2E uses the external LLM. No CI pipeline is configured in this scope.

## User Stories

1. As a framework analyst, I want each source snapshot pinned to an immutable commit, so that every judgment and reconstruction can be traced to reproducible inputs.
2. As a framework analyst, I want a manifest to account for every tracked source file and every discovered framework unit, so that no relevant skill, policy, workflow, or configuration disappears from the declared scope.
3. As an external sub-agent, I want the CLI to return all evidence in stable chunks with a completeness manifest, so that I can process large repositories without silently skipping content.
4. As an external LLM judge, I want source text, structural facts, IDs, and provenance in each evidence packet, so that semantic judgments can be reviewed against their evidence.
5. As a framework analyst, I want each source meaning decomposed into atomic canonical components, including policies in B5, so that behavior and constraints can be compared independently.
6. As a framework analyst, I want each component mapped to exactly one B1–B9 dimension and related components connected with typed relationships, so that the decomposition has a consistent canonical representation.
7. As a framework analyst, I want the LLM to judge that every component contributes distinct meaning and that the complete component set covers the source, so that the resulting semantic basis is both non-redundant and sufficient for reconstruction.
8. As a framework analyst, I want semantically equivalent components from both sources represented in the Semantic Core, so that shared capability is explicit.
9. As a framework analyst, I want non-core components retained as source-owned Extensions in a shared pool, so that each original framework remains reconstructible and the extensions remain available for later composition.
10. As a framework analyst, I want unclassified remainder slices preserved byte-for-byte with source provenance and excluded from the shared pool, so that round-trip fidelity does not depend on premature semantic classification.
11. As a framework maintainer, I want to reconstruct each original framework from the Semantic Core, its own Extensions, and its preserved remainder, so that the decomposition can reproduce the source frameworks.
12. As a framework maintainer, I want an external LLM to judge every original skill against its reconstruction for meaning, behavior, and constraints, so that semantic equivalence is evaluated directly rather than inferred from structure or token overlap.
13. As a reviewer, I want negative and uncertain judgments retained with their rationale and evidence, so that unresolved semantics remain visible and cannot be reported as successful reconstruction.
14. As a test maintainer, I want deterministic tests to replay saved structured judgments through the same CLI contract, so that automated verification does not need a live model.
15. As a project maintainer, I want the live agent caller to be vendor-neutral and outside the CLI, so that the protocol can be driven by different agents without provider-specific code in Evolution Lab.

## Implementation Decisions

- Pin mattpocock/skills at 49dd158d1076134a641b33efb035946536778336 and backnotprop/pstack at fce11a3442cfd59a21136de0b7010474c6a10ef5.
- Cover the full declared repository scope, not selected examples. The manifest accounts for every tracked file as in-scope or explicitly excluded with a reason, and records every evidence chunk and its judgment state.
- Use one public CLI integration seam for the prepare → external LLM judgment → submit → continue loop. The external agent may be a sub-agent and is not tied to a particular product.
- Keep the CLI deterministic: ingest and hash snapshots, discover source units, prepare stable evidence, validate and persist submitted judgments, preserve remainders, and continue deterministic processing. The CLI does not select or invoke an LLM or run model callbacks.
- Assign all semantic reasoning to the external LLM: semantic atomization, candidate selection, B1–B9 mapping, relationship interpretation, policy meaning, cross-source equivalence, source-extension classification, non-redundancy, and per-skill reconstruction equivalence. Lexical and structural heuristics are evidence only; they cannot make semantic decisions or remove scope.
- Interpret semantic independence as non-redundancy among canonical components: each component contributes meaning not represented by the others, and the complete set reconstructs the source. B1–B9 are classification dimensions and do not by themselves prove independence.
- Put semantically equivalent components in the Semantic Core. Keep classified non-core components source-owned as Extensions and available in the shared extension pool. Keep unclassified remainder source-scoped until it is classified.
- Reconstruct both source frameworks and obtain an LLM semantic-equivalence judgment for every original skill. An uncertain or negative judgment remains visible; completion requires every original skill to be judged equivalent.
- Use saved structured judgments for deterministic test replay. The live E2E uses the external LLM; CI setup is not part of this scope.
- Exact CLI command spelling and judgment payload schemas are implementation details to settle while implementing the already agreed prepare/submit behavior.

## Testing Decisions

- Test externally visible CLI behavior, manifests, submitted results, and reconstruction outputs; do not test internal helper structure.
- Use one highest-level integration seam: run the full prepare → judge → submit → continue protocol through the public CLI, driven by a vendor-neutral external sub-agent.
- Run one live E2E against both pinned snapshots. Verify complete source/chunk accounting, valid provenance, all in-scope semantic judgments, Semantic Core and source-owned Extensions, preserved remainders, both reconstructed frameworks, and an equivalent judgment for every original skill.
- Replay saved judgments in deterministic tests. These tests must not invoke a live model and must expose missing chunks, invalid provenance, incomplete reconstruction, or negative/uncertain skill equivalence as non-success.
- Keep CI pipeline setup out of scope. Saved judgment replay must remain suitable for future CI.
- Prior art: public CLI contract tests in tests/cli/contract.test.ts, source-bound artifact round-trip tests in tests/cli/evidence-ingest.test.ts, and orchestration E2E tests in tests/tools/worktree-orchestration-e2e.test.ts. Existing Evolution Lab schema and synthetic-fixture tests are planning artifacts, not evidence that this real-framework E2E already works.

## Out of Scope

- Asymmetric capability-gap analysis between the two frameworks.
- Designing or constructing a third framework.
- Combining Extensions to produce a new skill or framework.
- General semantic drift and lineage analysis beyond judgments required for decomposition and reconstruction.
- Benchmark evaluation, CI pipeline setup, or choosing an LLM provider.
- Rewriting either upstream source repository.

## Further Notes

- Semantic Core, Source Extension, Preserved Remainder, Semantic Basis, and Semantic Round-Trip use the definitions in the project glossary.
- The broader Evolution Lab specification and issue 23 carry the same agreed scope.
- Repository inspection found no runnable Evolution Lab CLI entrypoint or Evolution Lab implementation under src in this checkout, despite older implementation issues being marked resolved. Treat their completion notes as prior planning history and verify the actual implementation surface before relying on it.
- After both original frameworks pass the round-trip, return to Ariadne for the separate gap-analysis and third-framework decisions.

## Comments

### 2026-11-26 — Resolved

The implementation surface now exists under `src/metis/**` and the live round-trip ran over both pinned snapshots: 145 chunks judged by the external agent, 145 components, 12 relationships, both basis audits successful, 9 core equivalences and 127 extensions, both reconstructions verified, 53/53 skills confidently equivalent. Ticket 23 (tool loop), 29 (basis audit) and 34 (live E2E) carry the evidence; the earlier note about a missing CLI entrypoint is historical.
