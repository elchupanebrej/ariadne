# Decide the evaluation suite delivery boundary and completion evidence

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by: 01, 02, 03, 04, 05

## Question

What concrete host-side suite, entry points, fixture/runtime isolation, and report artifacts will count as delivery of this effort, and how should existing pilot work be reused without duplicating or falsely completing the separate Codex experiment? Define what completion means if the approved spending threshold stops the initial series before all planned attempts run.

## Context

The execution preflight demonstrates narrow capabilities; engineering-tool permissions, runtime mounts, actual graph operations, frozen cases, and the general runner remain delivery work. The corpus, scoring contract, model routes, and initial run budget are resolved. Collapse the resulting decisions into a buildable specification and delivery tickets before implementation; keep orchestration outside the Ariadne graph engine.

## Comments

### Delivery discussion started

The current maintainer session claimed this ticket before work. First-round proposals, not yet accepted:

- Deliver a repository-local host-side suite with entry points for preflight, running/resuming a frozen series, scoring retained traces, and rebuilding a report without additional model calls. Include twelve fixture scenarios, independent checks, scripted response policies, and a configuration manifest.
- Deliver an English Markdown comparison report plus machine-readable results linked to traces, with per-condition and per-group outcomes, costs, missing attempts, and limitations. Human dispute resolutions remain auditable.
- Separate suite readiness from completion of the planned series. If the spending limit stops the series, retain and report the partial result and remaining schedule without claiming all 96 attempts completed or raising the budget automatically. Decide whether this bounded outcome satisfies the effort's initial-delivery goal or leaves that goal pending.

Exact runtime/tool boundaries and reuse of prior pilot artifacts follow these first-round choices.

### Accepted first-delivery contract

The user accepted all three first-round proposals:

- A repository-local host-side suite with twelve fixture scenarios, independent checks, scripted responses, and entry points for preflight, running/resuming, scoring, and offline report rebuilding.
- An English Markdown report and machine-readable results linked to traces, exposing condition/group outcomes, costs, missing attempts, and limitations.
- If the approved spending threshold stops the series early, the working suite plus an honest partial-series report satisfies first delivery. The full 96-attempt series remains incomplete, its remaining schedule is retained, and spending authority does not expand automatically.

Runtime/tool boundaries and reuse of prior pilot artifacts remain to be settled; the ticket remains claimed.

## Answer

The user accepted the first-delivery contract and then all three recommendations on runtime boundaries, actual Ariadne operations, and reuse of prior work.

- Deliver a repository-local host-side suite containing twelve controlled fixture scenarios, independent checks, scripted response policies, and a frozen configuration manifest. Provide entry points for preflight, running/resuming a series, scoring retained traces, and rebuilding reports offline without new model calls.
- Deliver an English Markdown comparison report and machine-readable results linked to traces. Expose per-condition and per-group outcomes, expenses, missing attempts, limitations, and auditable human dispute resolutions.
- First support the verified Linux/WSL environment with OpenCode and bubblewrap. The evaluated agent may read and modify only its fixture project and run the scenario's required tools and tests; expose only the selected read-only skill/runtime resources needed for those operations. Evaluator files and reference answers remain inaccessible. Network access is limited to model connectivity, with fixture dependencies prepared in advance. The implementation must enforce these boundaries rather than treating the preflight's permissive network namespace as sufficient.
- In Ariadne conditions, use actual graph operations through Ariadne's normal interface. Each independent attempt has separate graph storage. Continuations within a scenario retain only scenario-authorized state; they do not inherit other attempts' state or the planning session.
- Reuse suitable prior scenarios, criteria, and verified mechanisms. Do not count old evidence as new comparative attempts or close the separate Codex pilot based on this OpenCode experiment. Keep host execution and evaluation orchestration outside the Epistemic Graph Engine.
- A working suite plus an honest partial-series report satisfies first delivery if the approved spending threshold stops the initial series. The planned 96-attempt comparison remains explicitly incomplete; retain the remaining schedule for continuation and do not expand the spending authorization automatically. Report coverage of every planned condition even when a condition lacks completed attempts, without inventing comparative conclusions.

These are accepted delivery requirements, not evidence that the suite has been built. Collapse the linked decisions into a buildable specification and delivery tickets before implementation. Historical pending-choice comments above are superseded by this answer.
