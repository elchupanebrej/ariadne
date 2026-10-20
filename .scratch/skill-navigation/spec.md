# Universal Skill Navigation and Master Path

Status: ready-for-agent

## Problem Statement

The assimilation substrate already stores promoted micro-skills, verification evidence, provenance, and Ariadne's Thread. Engineers still need a consistent way to discover an approved skill for a task or follow a valid shortened path through the promoted skills. The codebase has not yet implemented a generated universal navigator or end-to-end freshness and reconciliation for its navigation outputs.

Without that contract, hosts can make inconsistent skill recommendations, omit required gates or context, or continue using stale generated artifacts after the approved substrate changes.

## Solution

Compile a static, framework-neutral Master Path and a universal navigation meta-skill from the approved canonical substrate. Whenever an assimilation candidate passes its gates, compile the Master Path, navigator, and accepted-skill projections to `.agents/skills` from that candidate snapshot in staging. Activate the whole managed output set with successful promotion.

The navigator supports browsing the accepted skill catalog, recommending one skill for a task, and composing a shortened task route from declared Master Path phases and applicable standalone micro-skills. It recommends by default. Automatic mode is available only when the user explicitly requests it. In that mode the navigator supplies one next step at a time; the host agent owns execution, task state, context, and the agent loop, and returns the result before the next transition is considered.

The compiler and navigator fail closed on incompatible candidates, invalid or incomplete routes, conflicting generated slugs, stale or locally edited managed outputs, and failed promotion. They preserve the previous committed output set on failure.

## User Stories

1. As a developer, I want to inspect the catalog of gate-approved micro-skills so that I can discover capabilities available in the promoted substrate.
2. As a developer, I want to describe a task and receive a relevant skill recommendation so that I can start with a suitable capability.
3. As a developer, I want recommendations to exclude skills that have not passed their gates so that unapproved skills are never presented as eligible.
4. As a developer, I want a candidate excluded when it cannot meaningfully address my task, violates an explicit task or skill-contract requirement, or requires a runtime capability my host lacks so that hard incompatibilities do not appear as viable choices.
5. As a developer, I want partial task fit and soft contract or runtime differences compared rather than treated as automatic exclusions so that the navigator can explain useful trade-offs.
6. As a developer, I want task fit, contract compatibility, runtime compatibility, and verification evidence explained as separate criteria so that I can understand the recommendation.
7. As a developer, I want verification evidence described on the project's existing 10-rung Evidentiary Ladder so that recommendation evidence remains consistent with the rest of Ariadne.
8. As a developer, I want gate-approved candidates with weak verification evidence to remain eligible but rank transparently so that uncertainty is visible without inventing another disqualification rule.
9. As a developer, I want incomparable candidates shown as a shortlist with their trade-offs so that the navigator does not hide conflicts behind a scalar score or fixed priority order.
10. As a developer, I want a targeted clarification only when my answer could change the recommendation so that the navigator asks questions that affect the outcome.
11. As a developer, I want a task-specific route composed from relevant Master Path phases and applicable standalone micro-skills so that I can follow only the necessary work while preserving valid execution order.
12. As a developer, I want route construction to start from an explicitly declared entry phase and follow declared transitions, including applicable recovery transitions, so that array order or inferred shortcuts cannot change workflow meaning.
13. As a developer, I want a phase omitted only when the manifest declares a valid bypass so that route shortening cannot skip an undeclared transition.
14. As a developer, I want review and validation gates retained unless machine-readable manifest data says they do not apply so that an unknown applicability state cannot silently remove a required gate.
15. As a developer, I want every required micro-skill dependency included transitively and optional dependencies included only when needed for task coverage or a required gate so that the route remains complete without adding unrelated skills.
16. As a developer, I want dependencies ordered or loaded according to their declared kind—setup, policy, subskill, or verification—so that consumers receive their prerequisites at the required point.
17. As a developer, I want every required context input supplied by the task, an earlier step on the same execution branch, or a declared fallback so that route steps never rely on unrelated branch outputs.
18. As a developer, I want a route rejected when it has incomplete task coverage, an invalid transition, a missing or cyclic dependency, an unplaceable dependency, an unsatisfied gate, or unavailable context so that invalid paths fail closed.
19. As a developer, I want route shortening to remove only phases and skills unnecessary for full coverage and validity so that raw step count cannot override required work.
20. As a developer, I want an explanation of the uncovered requirement and the closest applicable skills when no valid route exists so that I can decide how to proceed without receiving a partial route.
21. As a developer, I want automatic mode to require an explicit request and present only the next step for host execution so that the host remains in control of task state and execution.
22. As a developer, I want the host agent to inspect each step's result before asking the navigator for the next transition so that later steps use only available context and user decisions remain checkpoints.
23. As a maintainer, I want successful promotion of changed approved inputs to trigger regeneration automatically so that navigation artifacts stay aligned with the canonical substrate.
24. As a maintainer, I want regeneration to be idempotent for unchanged inputs so that repeated builds produce the same managed output set and contents.
25. As a maintainer, I want each generation tied to an approved substrate snapshot, gate state, declared overlays, generator version, provenance, and output digests so that artifact freshness can be verified.
26. As a maintainer, I want stale, missing, unexpected, or provenance-mismatched outputs to block acceptance so that a partially updated navigation set cannot be treated as current.
27. As a maintainer, I want local edits to generated outputs surfaced without silent overwrite so that intentional changes can be moved into the canonical substrate or a declared overlay.
28. As a maintainer, I want demotion to remove only generated outputs verified as managed and unchanged so that unrelated files and local edits are preserved.
29. As a maintainer, I want failed promotion or rollback to preserve the previous committed output set byte-for-byte so that a failed rebuild cannot leave mixed artifact versions.
30. As a maintainer, I want an existing skill slug conflict to stop generation and report the conflict so that generated skills never overwrite unrelated skills.
31. As a maintainer, I want `.agents/skills` to be the only per-skill discovery projection in this specification so that native host formats remain a separate effort requiring a concrete host contract.

## Implementation Decisions

- The canonical skill source is the promoted substrate. The Master Path, universal navigator, generation manifest, and accepted-skill projections are managed outputs derived from a specific approved snapshot; generated outputs are not independent sources of truth.
- The Master Path is a static, framework-neutral projection of the existing Ariadne's Thread manifest and its approved micro-skills. The manifest must declare an entry phase, transitions, conditional recovery transitions, and machine-readable gate applicability. Array order does not define an entry point. The navigator may follow only declared transitions and bypasses.
- The catalog contains only gate-approved skills and the metadata needed for task fit, skill-contract compatibility, runtime compatibility, dependencies, context contracts, provenance, and verification evidence.
- Recommendation eligibility has two boundaries: passing the skill's gates is mandatory; among eligible candidates, only a hard task mismatch, explicit contract violation, or unavailable required host capability excludes a candidate. Partial fit, soft differences, and weak verification evidence remain comparison criteria.
- Compare eligible skills on task fit, contract compatibility, runtime compatibility, and verification evidence independently. Do not use lexicographic ordering or a combined scalar score. Candidate A dominates candidate B only when A is no worse on every applicable criterion and better on at least one. Explain trade-offs and show a shortlist for incomparable candidates. Ask a targeted question only when its answer could change the choice.
- Describe verification evidence using the existing 10-rung Evidentiary Ladder. Do not create a navigator-specific scale or map coarse canonical-exemplar labels onto the ladder without an established mapping.
- A valid task route must cover the task and preserve declared transitions, applicable gates, required dependency closure, and context contracts. Gate applicability must be machine-readable; unknown means applicable. A route may omit a phase only through a declared bypass.
- Include the transitive closure of required dependencies, with `required` defaulting to true. Include optional dependencies only when needed for coverage or a required gate. Respect dependency kind: `setup` precedes its consumer; `policy` applies before and throughout its consumer; `subskill` runs at its declared invocation point; `verification` follows the skill it validates. Missing required dependencies, cycles, or dependencies that cannot be placed consistently invalidate the route.
- Resolve context per execution branch. Required inputs must come from the task, an earlier step on that branch, or a declared fallback. After allowed inference or a user checkpoint, any remaining required input makes the route invalid. Outputs from unrelated branches are unavailable.
- Shorten only by removing steps unnecessary for complete coverage and route validity. If several valid routes have trade-offs, explain them and show a shortlist. If no route is valid, report the uncovered requirement or unsatisfied constraint and closest applicable skills, if any; never return or execute a partial route.
- Recommendation is the default mode. Automatic mode requires an explicit user request. In automatic mode the generated skill gives the host agent one next step; the host executes it, inspects its result, maintains task state and context, and requests the next transition. Ariadne does not own the scheduler, task queue, workflow state, session, permissions, retries, or agent loop.
- When an assimilation candidate passes its gates, compile the complete managed output set from that candidate snapshot in staging. Validate freshness and conformance and check for slug conflicts and generated-file drift before activation. Promote the approved canonical snapshot and its generated outputs as one managed generation; a failed activation leaves the previous committed set unchanged. Unchanged input snapshots must yield identical managed paths and contents.
- A generation manifest records the approved snapshot and gate state, declared overlays, generator version, expected managed outputs, output digests, and provenance links. Freshness means every expected output matches the reproducible projection of those inputs and references the same approved snapshot.
- Treat local edits as drift: report them and do not overwrite them silently. Intentional changes must be moved into the canonical substrate or a declared overlay before they become generation inputs. On demotion, remove only verified managed outputs that are unchanged; preserve unmanaged or changed files and report conflicts. A slug conflict with an existing skill stops generation. Failed promotion and rollback leave the previous committed output set unchanged.
- `.agents/skills` is the only per-skill discovery and invocation projection in scope. Native host-specific discovery manifests are excluded until a concrete host and discovery contract are specified in a separate effort.

## Testing Decisions

- Tests verify externally observable behavior through two approved seams: the assimilation/promotion path and the navigator decision contract. Avoid tests coupled only to private helpers or exact explanation prose.
- The primary module boundaries are the managed-output compiler and reconciler, the assimilation promotion coordinator, the Master Thread Manifest validator, and the navigator's recommendation and route decision surface.
- Extend the end-to-end assimilation/promotion seam to verify that a gate-passed approved snapshot produces the complete Master Path, navigator, generation manifest, and `.agents/skills` set; generated references and digests resolve to the same snapshot; an unchanged rebuild is idempotent; and missing, stale, unexpected, or mismatched outputs fail acceptance.
- Exercise reconciliation through the same promotion seam: an existing slug conflict stops before overwrite; a local edit is surfaced and preserved; demotion deletes only unchanged managed outputs; and a failed generation or rollback preserves the previous committed output set byte-for-byte.
- Test the navigator contract with structured candidate catalogs, task contexts, Master Path manifests, and task requirements. Maintain a versioned fixed conformance set with positive and negative cases for each settled rule. Acceptance requires every required assertion to pass; no aggregate score compensates for a contract failure.
- Recommendation fixtures cover gate failure, hard task/contract/runtime mismatch, soft differences, weak evidence, Pareto dominance, incomparable trade-offs, shortlist behavior, and clarification only when the answer can change the selection. Assert evidence is described on the existing 10-rung ladder without requiring exact prose.
- Route fixtures cover declared entry points and transitions, declared bypasses, conditional recovery, applicable and unknown gates, required dependency closure, optional dependencies, dependency ordering, branch-local context, task coverage, and all no-valid-route conditions. Invalid routes must return a concrete gap and closest applicable skills when available; automatic mode must not execute a partial route.
- Use the existing [Moirai manifest and chainability tests](../../tests/evolution-lab/moirai-thread.test.ts), [micro-skill manifest tests](../../tests/evolution-lab/micro-skill-manifest.test.ts), [continuous assimilation lifecycle tests](../../tests/evolution-lab/continuous-assimilation-lifecycle.test.ts), and [end-to-end assimilation test](../../tests/evolution-lab/end-to-end-assimilation.test.ts) as prior art for schema validation, dependency contracts, promotion, and rollback behavior.
- The fixed conformance set also verifies that weak evidence, soft differences, and incomparable candidates are reported as expected uncertainty rather than treated as acceptance failures.

## Out of Scope

- Replacing, editing, or merging the imported ask-matt and wayfinder source skills. The navigator may reuse their shared micro-skills.
- Generating native host-specific discovery formats beyond `.agents/skills`; these require a separate effort after a concrete host requirement and discovery contract exist.
- Owning or implementing a general-purpose host runtime, scheduler, task queue, workflow state store, agent loop, session manager, permissions system, retry system, or memory system.
- Revisiting settled upstream product decisions. Implementation may extend existing assimilation, reconstruction, or promotion seams where required to satisfy this spec's generated-artifact contracts, without replacing their upstream contracts.
- Implementing this specification. This document defines the contract; implementation planning and execution follow separately.

## Further Notes

- Automatic mode is interpreted within the host-owned operations boundary: the navigator recommends and returns the next declared step; the invoking host agent performs the step and remains responsible for execution state and control flow. This preserves the user-confirmed stepwise behavior and ADR-0018.
- The existing portable-skill reconstructor currently emits `.agent/skills`, while the confirmed discovery projection for this feature is `.agents/skills`. The implementation must reconcile this at the projection boundary and test the required destination.
- The current assimilation promotion path copies skills, the Thread manifest, command projections, and provenance into canonical locations sequentially; rollback removes staging. It does not by itself establish the new all-or-nothing managed-output contract. The implementation must provide an activation boundary that preserves the previous committed set if any output or commit step fails.
- The generated navigator is a projection, not a second graph-storage API. Keep the graph engine's existing public interface boundary from ADR-0017.
- The map and its decision tickets are the decision sources for this specification: [Confirmed Navigator and Master Path Contract](issues/01-confirmed-navigator-contract.md), [Recommendation Ranking and Tie-Breaking Contract](issues/02-recommendation-ranking-and-ties.md), [Task-Specific Route Composition and Validity](issues/03-task-route-composition.md), [Recommendation and Route Evaluation Contract](issues/04-recommendation-and-route-evaluation.md), [Generated Skill Projection Ownership and Reconciliation](issues/05-generated-skill-projection-ownership-and-reconciliation.md), [Generated Artifact Freshness Acceptance Criteria](issues/06-generated-artifact-freshness-acceptance.md), and [Host Adapter Discovery Outputs](issues/07-host-adapter-discovery-outputs.md).
- Relevant architectural decisions include [Epistemic Focus and Host-Owned Operations](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [Dual-Target Reconstruction and Differential Fidelity Oracles](../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md), [External Agent-Controlled LLM Semantic Judgment](../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), and [Epistemic Skill Digestion and Synthesis Substrate](../../docs/adr/0033-epistemic-skill-digestion-and-synthesis-substrate.md).
