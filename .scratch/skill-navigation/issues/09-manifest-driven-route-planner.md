# 09: Manifest-Driven Task Route Planner

Status: ready-for-agent

**What to build:** Let a developer request a shortened task route and receive a complete route that follows the Master Path and micro-skill contracts, or a concrete explanation when no valid route exists.

**Blocked by:** None (can start immediately).

- [ ] Extend the Master Thread Manifest contract with an explicit entry phase and machine-readable gate applicability; unknown gate applicability is treated as applicable.
- [ ] Build routes only from declared transitions, declared bypasses, and applicable conditional recovery transitions. Do not infer shortcuts from phase array order.
- [ ] Preserve applicable review and validation gates and include the transitive closure of required micro-skill dependencies; include optional dependencies only when needed for task coverage or a required gate.
- [ ] Order dependencies by kind: setup before its consumer, policy before and throughout its consumer, subskill at its declared invocation point, and verification after the skill it validates.
- [ ] Resolve required context on each execution branch from task context, an earlier step on that branch, or a declared fallback. Treat cross-branch outputs as unavailable.
- [ ] Shorten only by removing steps unnecessary for full task coverage and route validity. When several valid routes have trade-offs, explain them and show a shortlist.
- [ ] Fail closed on incomplete coverage, undeclared transitions, missing or cyclic dependencies, unplaceable dependencies, unsatisfied gates, or unavailable context. Return the uncovered requirement or constraint and closest applicable skills when no valid route exists; never produce a partial route.
- [ ] Add a versioned fixed conformance set covering valid and invalid route cases; every required assertion must pass.
- [ ] Keep route planning declarative and host-owned: this ticket does not add a scheduler, task-state store, or agent execution loop.
