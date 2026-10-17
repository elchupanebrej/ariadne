# 24: Move Semantic Synthesis Conflict Analysis to the External LLM

Category: bug
Status: needs-triage
Decision: [ADR-0031](../../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md)
Related contracts: [Synthesis](../assets/10-synthesis-and-hybridization-engine-specification.md), [ADR-0028](../../../docs/adr/0028-component-hybridization-and-policy-conflict-arbitration.md)

## Report

Synthesis makes semantic decisions inside the CLI when it detects policy and behavior conflicts and chooses resolutions. Under the clarified architecture, the external agent's LLM must interpret meaning and propose conflict judgments; the CLI must remain deterministic.

## Current behavior

The synthesis engine detects collisions through deterministic text and field heuristics, including keyword/domain overlap, normative polarity, resource configuration comparisons, and workflow retry-mode patterns. It then applies fixed arbitration strategies such as source precedence, most-restrictive-wins, and union. These rules can miss paraphrased or context-dependent conflicts and can treat lexical cues as a complete semantic judgment.

## Desired behavior

The CLI deterministically prepares cross-source component evidence, attributes, and provenance, then returns control to the agent. The external LLM determines which items are relevant to compare, whether they conflict, are compatible, or need more evidence, and what resolution best fits the stated goals and constraints. The agent submits the structured judgment and resolution in a subsequent tool call. The CLI validates IDs, provenance, recipe constraints, and result shape, then applies only the explicit submitted decision and records it in the synthesized artifact.

The CLI must not call or select an LLM provider. Keyword overlap, polarity checks, resource comparison heuristics, retry-mode rules, precedence, most-restrictive-wins, and union must not infer a semantic conflict or choose a semantic resolution. A deterministic rule may be applied only when it is an explicit input/configuration choice, not an inferred substitute for the external LLM's judgment.

## Acceptance criteria

- [ ] The synthesis flow exposes candidate conflict evidence and returns control to the external agent before making semantic conflict claims.
- [ ] Candidate relevance, conflict judgments, and resolution proposals come from the external LLM and are submitted to the CLI in a subsequent tool call.
- [ ] The CLI validates submitted component IDs, source commits, provenance, recipe constraints, and structured decision fields before applying a resolution.
- [ ] Uncertain or unsupported conflicts remain explicit and cannot be silently resolved by lexical heuristics, fixed arbitration heuristics, or deterministic tie-breaking.
- [ ] Synthesis output records the judgment, rationale, evidence references, uncertainty, and any applied deterministic policy.
- [ ] An end-to-end test verifies the tool → LLM judgment → tool continuation → synthesis flow, including an unresolved or uncertain conflict.
- [ ] The end-to-end flow consumes components and provenance from real pinned snapshots of at least two frameworks, with any synthetic fixture tests kept as separate unit coverage.
- [ ] Synthesis specifications and fixtures describe this external-LLM boundary; the CLI remains deterministic and has no model invocation path.

## Out of scope

- Replacing deterministic relationship rewiring, source hashing, schema validation, or package serialization.
- Bundling or selecting an LLM provider inside Evolution Lab.
