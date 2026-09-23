# Decide what a cross-skill continuation must carry

Type: grilling
Status: resolved
Labels: wayfinder:grilling
Parent: [Ariadne composition with Matt Pocock skills](../map.md)
Blocked by: 01, 02

## Question

What minimal continuation enables nested skills, a fresh session, or a delegated agent to resume with current graph grounds and proper task scope? How are unavailable or stale artifacts handled without a new memory or workflow subsystem?

## Context

handoff writes a temporary document, references existing artifacts instead of duplicating them, and includes suggested skills. A pointer alone does not ensure the next agent loads the contract.

## Provisional recommendation

Pass scope, active graph references, unresolved dependencies, targeted instructions, and the next epistemic obligation; reload and validate before dependent use. This is a proposal for the live decision session, not a resolution.

## Answer

**Subsequent refinement:** [Continuation transport](07-continuation-transport.md) supersedes the mandatory fresh-session document requirement in item 3 below. The historical answer is retained; use the accepted transport-neutral contract for current work.

The user explicitly accepted all five recommendations in the live discussion.

1. **Minimum continuation contents.** Carry the task goal and boundaries, authorized actions, references to the active graph branch and source documents, unresolved dependencies, provisional conclusions, and the next necessary epistemic step. Include references to the Ariadne rules the recipient must load. Reference complete documents rather than copying them.
2. **Freshness before dependent use.** Treat a handoff as a continuation pointer, not authority independent of the graph. Before a dependent action, the recipient reads the current relevant graph branch and checks significant changes to linked documents. Existing checks need not be repeated without cause; establish that their grounds remain applicable.
3. **Proportionate transfer medium.** Within a session, a brief contextual transfer suffices when the agent already has current grounds. A fresh session uses a handoff document with an explicit instruction to load the contract. Do not require a new file for every nested call or create a second decision ledger. The handoff skill retains ownership of its document procedure.
4. **Subagent results and graph writes.** By default, subagents return results, evidence, and proposed graph changes to the parent, which checks and applies them through supported operations. Direct writes require an explicitly assigned responsibility scope and a supported reconciliation mechanism. Independent reviewers receive relevant grounds without being instructed to reach a desired verdict.
5. **Missing context.** First attempt recovery from accessible Canonical Records and source artifacts. If recovery is impossible, identify the missing grounds and pause only dependent actions. Do not reconstruct decisions, evidence, or authority from supposed memory. Independent work may continue where its grounds are available.

This contract does not grant new permissions, assume automatic context inheritance, or add a memory or workflow runtime. The previously accepted task scope, provenance, artifact ownership, and resumption rules remain in force.

Evaluation implications include a stale handoff pointing to revised grounds, a same-session switch without unnecessary files, a fresh session requiring explicit rule loading, an unsupported subagent claim awaiting parent reconciliation, independent reviewer output, and an unavailable reference that blocks only dependent work. Concrete acceptance coverage belongs to the evaluation ticket; no execution results are claimed here.
