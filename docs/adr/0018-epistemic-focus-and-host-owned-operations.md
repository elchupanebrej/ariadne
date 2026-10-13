# Epistemic focus and host-owned operations

**Status: accepted.** Ariadne owns the Epistemic Graph: claims, evidence,
contradictions, decisions, provenance, invalidation, gates, and the projections
needed to inspect that state. It owns only the operational seam needed to
preserve, project, or validate the graph. A host owns task queues, delivery
plans, workflow semantics, agent loops, sessions, permissions, retries,
compaction, snapshots, and general-purpose memory. This boundary keeps a
single source of truth for epistemic validity while allowing Ariadne to be used
inside many hosts without becoming their runtime.

## Consequences

- Public material must describe Ariadne as an epistemic layer, never as a
  general workflow, task-management, memory, or agent-runtime product.
- A proposed harness capability requires an explicit graph invariant it
  protects. If it cannot name one, it belongs to the host or is unnecessary.
- Patterns from other projects may be distilled into graph improvements or a
  thin host boundary. They do not justify importing a scheduler, workflow DSL,
  second ledger, provider abstraction, or broad integration surface.
- A host integration begins as one documented, falsifiable pilot. It becomes a
  supported adapter only after that pilot preserves single ownership of both
  workflow state and epistemic state.

## Scope clarification: Evolution Lab

The co-located Evolution Lab is a bounded analysis tool for versioned agent
harness sources. Its repository archives, Canonical IR, comparison results,
and synthesis outputs are analysis artifacts; they are not host-owned runtime
snapshots, session state, or general-purpose memory. Its CLI and `ariadne lab`
bridge perform explicit analysis commands and do not run an agent loop, own a
task queue, or define delivery workflow semantics. Drift monitoring observes
source repositories for analysis, while the calling host retains ownership of
agent execution, scheduling, permissions, and task state. Behavioral
reconstruction and evaluation use host-injected runners, so execution remains
with the host.
