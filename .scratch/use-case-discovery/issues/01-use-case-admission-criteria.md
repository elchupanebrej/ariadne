# Use-Case Admission Criteria and White-Spot Definition

Type: grilling
Status: resolved
Blocked by:
Labels: wayfinder:grilling

## Question

What exact criteria determine whether an engineering problem qualifies as a high-value Ariadne use case rather than a standard LLM agent prompt? Specifically:
1. How is a "blind spot" defined: what specific failure modes of raw LLM agents (e.g. premature unverified code changes, hallucinated causal hypotheses, silent assumption breakage, compromise-settling on architectural trade-offs) require Ariadne's formal graph invariants?
2. What constitutes an "easy-to-implement" use case relative to Ariadne's existing capabilities (zero core schema changes, standard CLI node/edge commands, minimal prompt/skill wrappers)?
3. What is the required balance between autonomous agent execution and human auditability?

## Context

Ariadne is an epistemic layer, not a workflow engine (ADR 0018). Raw LLMs easily tackle straightforward local tasks (simple edits, syntax fixes, well-specified functions) without graph overhead. Ariadne delivers value when uncertainty, contradictions, unverified assumptions, or invalidation risks are decision-significant. Resolving this ticket establishes the objective filter for evaluating candidate use cases in 03.

## Answer

The admission criteria and definitions are established as follows:

1. **Blind-Spot / Failure-Mode Filter (Criterion D)**: An engineering task qualifies as an Ariadne use case if and only if it exhibits at least one of three systemic failure modes of raw LLM agents:
   - *Premature Action on Unverified Causal Hypotheses*: The agent edits code before empirically falsifying alternate explanations or proving a reproducible defect seam (`OBS` -> `HYP` -> `EVDREQ` -> `EVD`).
   - *Suboptimal Compromise on Architectural Contradictions*: The agent encounters conflicting engineering parameters (e.g. throughput vs. latency, safety vs. flexibility) and implements an arbitrary trade-off or patch rather than resolving the technical/physical contradiction via separation principles (`CTR` -> `TRF` -> `CAN`).
   - *Silent Invalidation of Foundational Premises*: Subsequent code changes modify files that back earlier evidence or assumptions, causing the agent to proceed on stale premises without detecting that decisions must be re-evaluated (`SourceBinding`, `freshness`, transitive invalidation cascade).

2. **Implementation Friction Threshold ("Easy-to-Implement", Criterion B with C ceiling)**:
   - Baseline: Zero modifications to core schemas or the `EpistemicGraph` storage engine. All candidate use cases must map cleanly onto existing node types (`FRAME`, `OBS`, `HYP`, `CTR`, `TRF`, `CAN`, `UNK`, `EVDREQ`, `EVD`, `VAL`, `TRANS`, `DEC`) and CLI commands (`init`, `node`, `edge`, `status`, `report`, `freshness`, `gate`, `viz`).
   - Permitted Delta: Ergonomic CLI templates (e.g. `ariadne template <case>`), prompt recipes, or specialized skill instructions in `.agents/skills/ariadne/rules/`. Minor CLI helper utilities (Level 2) are acceptable if they save multiple manual steps without altering the storage invariants or crossing ADR 0018 boundaries.

3. **Dual-Layer Standard for Specification (Profile D, Criterion C)**:
   Every canonical use case must document two synchronized layers:
   - *Autonomous Agent Protocol*: The exact CLI command sequence, graph operations, and evidence submissions executed by an autonomous agent.
   - *Human Audit Surface*: What an engineer/reviewer inspects at key milestones (the textual decision tree from `ariadne report` and visual projection from `ariadne viz`), accompanied by explicit verification and approval criteria.

