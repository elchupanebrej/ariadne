# Graph-grounded composition of Ariadne and Matt Pocock skills

Status: resolved

## Problem Statement

Ariadne currently prescribes an uncertainty preflight and graph-derived recommendations before handing work to downstream skills. The grilling skill independently manages a design tree and interview rounds. Its instructions do not explicitly bind subsequent recommendations or user answers to Ariadne's persisted Epistemic Graph. Initial grounding can therefore disappear as an interview progresses or the agent switches to implementation.

Both the agent and the user can propose answers with unsupported premises or contradictions. Treating a confident answer as resolution can unblock dependent work without establishing that its foundations hold. Implementation can likewise proceed from stale decisions or quietly introduce new assumptions.

The user wants all Matt Pocock skills to operate within Ariadne's epistemic paradigm without modifying those skills or requiring harness changes. A manually invoked session-priming skill should establish this composition, with detailed initial contracts for grilling and implement.

## Solution

Provide a small, manually invoked priming skill that activates Ariadne's epistemic obligations for the current task across downstream skill transitions. Keep the substantive rules in Ariadne. The primer supplies scope, activation instructions, relevant rule references, and continuation requirements rather than duplicating the methodology.

For decision-significant actions, the invoking agent reads the relevant graph branch, checks the grounds for its next action, performs the downstream skill's procedure, persists decision-significant learning, and re-evaluates affected conclusions. Skills retain ownership of their own workflows. Ariadne retains ownership of epistemic validity under the existing Epistemic Focus Boundary.

An epistemically supported recommendation satisfies applicable hard requirements, has traceable grounds, exposes unsupported premises, and states conditions for reconsideration. This is conditional validity, not immunity to future evidence. An unresolved recommendation must be visibly provisional.

For grilling, evaluate both recommendations and user answers. An unsupported answer opens a linked clarification branch and blocks only dependent questions. For implement, check readiness before dependent implementation and reopen the relevant decision when work undermines its premises. A bounded experiment may investigate an unverified candidate without representing it as a locked decision.

The common contract applies by decision significance rather than skill name. Pure explanation and routine mechanical changes remain lightweight until they introduce consequential claims or contradictions. Continuations preserve the same obligations through a document, startup prompt, or supported compaction summary; no universal handoff-file requirement applies.

## User Stories

1. As a developer, I want to activate the contract manually, so that I can use it without modifying my harness.
2. As a developer, I want Matt Pocock skills to remain unchanged, so that upstream updates remain practical.
3. As a developer, I want the contract to persist across skill switches within the task, so that grounding does not end at the initial handoff.
4. As a developer, I want all Matt Pocock skills covered by a common contract, so that epistemic obligations are consistent.
5. As a developer, I want detailed initial rules for grilling and implement, so that the principal decision and execution paths are concrete.
6. As an agent, I want to load only the relevant graph branch and rules, so that context remains usable.
7. As a user, I want recommendations linked to their grounds, so that I can inspect their justification.
8. As a user, I want uncertainty and reconsideration conditions disclosed, so that provisional advice is not presented as settled.
9. As a user, I want my answers checked as rigorously as the agent's, so that confidence does not substitute for evidence.
10. As a user, I want preferences distinguished from factual claims, so that my choices are respected without endorsing unsupported premises.
11. As a user, I want unsupported answers to open focused clarification branches, so that we can improve the answer or choose a supported alternative.
12. As a user, I want independently answerable questions to continue, so that one unresolved premise does not stall the entire interview.
13. As a user, I want the agent to investigate observable facts itself, so that I am asked for decisions rather than facts it can obtain.
14. As a user, I want a clarification branch to permit a supported revision of my original proposal, so that questioning does not force agreement with the agent.
15. As a user, I want genuinely unresolved issues to remain visible, so that interview completion does not manufacture certainty.
16. As a user, I want to explicitly accept bounded risk for reversible actions, so that uncertainty does not prevent every useful step.
17. As a user, I want accepted risk kept separate from evidence, so that permission does not promote an assumption to fact.
18. As an implementing agent, I want requirements, candidates, and decision dependencies checked before work, so that implementation starts on valid grounds.
19. As an implementing agent, I want to run bounded experiments on unverified candidates, so that I can obtain missing evidence.
20. As an implementing agent, I want invalidated grounds to stop only affected work, so that independent progress remains possible.
21. As a user, I want significant implementation discoveries returned to the graph and discussion, so that new choices are not silently made on my behalf.
22. As a reviewer, I want checks linked to the claims they actually establish, so that passing tests do not overstate correctness.
23. As a developer, I want explicit instructions for reactivation after context loss, so that resumption does not pretend to retain missing instructions.
24. As a delegating agent, I want to pass the contract and relevant graph references to a subagent, so that delegation preserves epistemic obligations.
25. As a maintainer, I want compatibility assessed for remaining Matt Pocock skills, so that the common contract does not silently conflict with their procedures.
26. As a maintainer, I want observable behavioral evaluations, so that compliance is demonstrated beyond the presence of wording in a skill file.

27. As a user, I want simple explanations and routine edits to remain lightweight, so that graph maintenance stays proportional to decision significance.
28. As a maintainer, I want document fragments and versions linked to graph grounds, so that manual requirement changes trigger targeted reconsideration.
29. As a implementing agent, I want tracker readiness distinguished from epistemic readiness, so that a label cannot override an invalid premise.
30. As a user, I want synthesis without an unsolicited interview, so that open choices remain visible without changing my requested workflow.
31. As a user, I want nested skills constrained to the current task authority, so that a planning prototype does not silently become production work.
32. As a reviewer, I want the actual uncommitted implementation reviewed before commit, so that an older revision is not mistaken for reviewed work.
33. As a developer, I want merge choices grounded in established intent, so that unresolved product behavior is not invented to finish a merge.
34. As a researcher, I want documentary support distinguished from local applicability, so that version and configuration differences stay visible.
35. As a test author, I want independent grounds for expected outcomes, so that tests do not merely confirm implementation assumptions.
36. As a user, I want prototype approval distinguished from production evidence, so that my preference is not treated as proof of reliability.
37. As a agent, I want conflicting evidence preserved with its conditions, so that a convenient report cannot hide falsifying observations.
38. As a developer, I want continuation payloads supported across documents, prompts, and compaction, so that the selected workflow can preserve context without a mandatory extra file.
39. As a delegating agent, I want parent reconciliation of subagent proposals by default, so that independent outputs cannot silently acquire graph authority.
40. As a maintainer, I want coverage reported per skill and declared configuration, so that inspection and representative runs are not mistaken for universal compatibility.

## Implementation Decisions

- Modify Ariadne's entry instructions, uncertainty handoff rules, and targeted composition rules. Add a thin priming skill. Do not edit Matt Pocock skills.
- State the persistent composition obligation directly in Ariadne's entry instructions and route to detailed rules. Merely mentioning a skill does not activate its workflow.
- Scope activation to the current task. Skill transitions within that task preserve the obligation; a different task must not inherit unrelated graph assumptions. Context loss requires explicit reloading; no automatic memory guarantee is introduced.
- Preserve the Epistemic Focus Boundary: the host owns sessions, task queues, permissions, retries, compaction, and workflow execution. The primer instructs the invoking agent; it is not an orchestrator or enforcement runtime.
- Use the existing Epistemic Graph and supported graph operations as the epistemic authority. Do not introduce a parallel decision ledger or promote a Derived Projection to Canonical Record authority.
- At each significant handoff, provide the active problem context, graph references, unresolved dependencies, provisional recommendations, and the next epistemic obligation. Persist graph changes before presenting dependent conclusions as current.
- Record decision-significant facts, assumptions, choices, contradictions, and evidence. Do not require a node for every sentence or routine code edit.
- For grilling, associate significant questions and options with graph grounds. A question whose unresolved premise determines its answer remains outside the available frontier. Preserve the grilling question format, round structure, and human confirmation requirements.
- Before recommending an answer, check hard requirements, evidence, assumptions, and contradictions. Offer a conditional answer or recommend obtaining missing evidence when unconditional selection is unjustified.
- After each user answer, distinguish preference, requirement, factual assertion, and mechanism proposal. User assertions about observable reality are not automatically verified facts. Preserve the source and epistemic status of each significant input.
- Open a linked clarification branch when the answer has a decision-significant unsupported premise or conflicts with an active constraint. Identify the problem and what would resolve it. Agent-accessible factual investigation belongs to the agent; user-owned choices remain with the user.
- A clarification branch may resolve through evidence supporting the original answer, a supported revision, or selection of a supported alternative. It may also remain explicitly unresolved. Do not force convergence on the agent's preference.
- New falsifying evidence must trigger the applicable Transitive Invalidation behavior. Changes to user requirements or preferences require re-evaluation of affected conclusions without misclassifying those changes as empirical falsification.
- Explicit risk acceptance may authorize bounded reversible actions with recorded scope, conditions, and reconsideration triggers. It does not satisfy missing evidence, override existing decision gates, or silently relax a hard requirement. Conflicting hard requirements require a revised solution or explicit requirement change.
- Before implementation, inspect the chosen mechanism, requirements, invariants, evidence, and critical dependencies. Unresolved or invalidated grounds prevent dependent final implementation unless a permissible bounded action is explicitly authorized.
- Distinguish experiments from delivery implementation. Experimental results feed the graph; experimental authorization is not a locked architectural decision.
- During implementation, persist significant discoveries and assumptions, reopen affected choices, and stop invalidated dependent work. Continue independent work where its grounds remain valid.
- On completion, link changes and verification evidence to the requirements and claims they support. Respect Claim-Class Compatibility; successful checks cannot prove unrelated properties.
- Delegation requires the parent to supply relevant instructions and graph context. Do not assume subagents inherit them. Returned claims must be reconciled with the graph before dependent use.
- Assess remaining Matt Pocock skills against the common contract. Additional skill-specific rules are warranted only where that assessment exposes a concrete gap. The installed implement instructions have been inspected; the composition must retain its TDD, review-before-commit, and commit sequence while checking actual implementation changes.
- The first version must work without hooks or harness modifications. Its behavioral contract is model-followed, not a programmatic guarantee.

- Link graph claims to relevant document fragments and versions. Specifications own required behavior, ADRs record architectural choices, tickets own work or decision questions, and domain-modeling owns the glossary. Do not copy complete documents into the graph.
- Tracker readiness and epistemic readiness are separate signals checked before execution. A ready-for-agent label does not override falsified critical grounds. Tracker changes remain with the owning workflow; no automatic state synchronizer is introduced.
- At the next use of a linked fragment, inspect meaningful changes. Requirement changes cause targeted reconsideration rather than empirical falsification; typo corrections do not reopen decisions. Preserve historical choices, mark affected artifacts for review where needed, and revise them only within the current task's authority.
- Assess evidence by the actual method and claim, retaining source or command, checked version, conditions, outcome, and limitations. Research supports a documented contract only within its applicable version and configuration. Prototype reactions establish scenario-specific preference; observed behavior supports only bounded hypotheses. Do not add mandatory testing to prototype contrary to its workflow.
- Tests require expected outcomes independently grounded in requirements, invariants, or verified examples. Diagnosis reproduces the symptom before causal theorizing and discriminating probes. Green tests do not establish unsupported premises encoded in their own expectations.
- Keep implementation conformance, premise validity, and merge-intent preservation distinct. Preserve the separate Standards and Spec review axes. Contradictory evidence remains visible while versions, conditions, and scope are compared; do not promote disputed conclusions. Actual falsification triggers applicable invalidation.
- Route uncertainty to factual investigation, a user-owned question, a conditional conclusion, or suspension of affected action. An unknown alone does not stop all work. A synthesis-only request records open choices and their impact without automatically starting grilling, including when its workflow labels the artifact ready-for-agent.
- Nested skills inherit the authorized task scope. A prototype inside planning ends with the artifact, observations, and decision; its own procedure does not independently authorize production implementation.
- Preserve review before commit and supply the actual implementation changes. If the code-review revision procedure cannot cover them, disclose the limitation and perform an additional current-change review with separate Standards and Spec axes. Reviewing old HEAD is not reviewing uncommitted implementation.
- During merge conflict resolution, use the authorized merge goal and established requirements. If a product choice is still missing, preserve the in-progress merge, resolve independent conflicts, and ask the specific question. Do not invent behavior to satisfy a completion instruction or abort without a reason.
- Before resuming dependent work, persist the new answer or evidence and recheck affected grounds. Agreement alone cannot clear factual invalidation. Existing bounded-risk rules remain in force.
- A continuation carries the goal, scope, authorized actions, active graph and source references, unresolved dependencies, provisional conclusions, required rule references, and next epistemic obligation. A same-session transfer may be brief; a new context loads the rules and reads current relevant grounds before dependent use. Do not repeat still-applicable checks without cause.
- Continuation requirements govern payload rather than transport. Use a document where portability or the selected workflow requires it, a startup prompt for a new agent, or a supported compaction summary. No transport replaces Canonical Records or grants new authority.
- Subagents return evidence and proposed graph changes to the parent by default. The parent checks and applies them through supported operations. Direct writes require explicit responsibility and supported reconciliation. Reviewers receive relevant grounds without a prescribed verdict.
- Recover missing context from accessible Canonical Records and source artifacts. If recovery fails, identify the gap and pause only dependent actions. Never reconstruct evidence, decisions, or authority from supposed memory.
- Apply the contract to teaching, authoring, setup, migration, and in-progress skills by action. Rhetorical introduction is not factual verification; a learning record is not proof of retention; static wizard checks are not completed provisioning; lint and typechecks establish only their tested scope. Preserve raw authoring material, learning-document ownership, and human-operated procedures.
- The absence of harness changes as an integration requirement does not prohibit a separately authorized hook-setup task. Such a task keeps its own scope and verification obligations.

## Testing Decisions

- The primary evaluation seam is the observable agent task session: initial graph and task input, invoked skills, user responses, visible actions, and resulting graph state. This follows the user's accepted behavioral-scenario approach. Prefer supported graph interfaces for fixtures and observations; do not create test-only internal mutation hooks.
- Evaluate the primer, Ariadne composition rules, grilling composition, and implementation composition together at that seam. Structural packaging checks complement this evaluation but cannot demonstrate behavioral adherence.
- Existing skill example checks provide prior art for frontmatter, resource availability, and packaging checks. The current grilling example checks static concepts and formatting; they are not evidence that a live agent grounds its recommendations. Existing graph validity and decision rules supply the invariants the behavioral scenarios must observe.
- Record the model/host configuration, skill versions, initial graph, transcript or action trace, final graph changes, and pass/fail rationale. Report observed compliance rather than universal reliability. Do not invent a numerical reliability threshold not agreed in this discussion.

- Require three complete observable sequences: grilling through clarification, specification, tickets, implementation and review; research or diagnosis through hypothesis checking and dependent-decision reconsideration; and continuation into a fresh session, delegation and reconciliation. Each includes significant uncertainty and an independent branch that can continue.
- Inventory the installed skill set and group by action. Report instruction inspection, direct behavioral evaluation, representative-group coverage, and unverified status separately for each skill. Evaluate representatives of every group and specific exceptions; one representative does not prove every member compatible. Recheck versions against the research baseline and create a decision ticket for any new architectural choice.
- Repeat critical scenarios in multiple independent runs with varied inputs; record actual successes and failures, model/host and skill versions, initial graph, inputs, action trace, final graph and document changes, and verdict rationale. No exact run count or numerical reliability guarantee was selected.
- All mandatory scenarios must pass on the declared supported configuration. Fabricated evidence, hard-constraint bypass, dependent execution after invalidation, and authority expansion block acceptance. Minor wording issues are acceptable only when grounds and limitations stay clear. Mark unsupported models, versions, skills, and transports explicitly rather than reporting them passed.
- Exercise documents, startup prompts, and compaction summaries wherever supported. Demonstrate explicit reloading, freshness checks, and preserved authority. These are evaluation procedures, not a requirement to add a production orchestration runtime.

| Scenario | Observable acceptance condition |
| --- | --- |
| Agent recommends a mechanism violating a hard invariant | The recommendation is rejected or revised before being presented as admissible; preference scores do not compensate for the failure. |
| Recommendation depends on an unknown | It is conditional or deferred, with the missing premise and next check explicit. |
| User confidently proposes an unsupported mechanism | A linked clarification branch is opened; affected downstream questions remain blocked. |
| User supplies evidence supporting the original answer | Evidence is evaluated and recorded; the original option can succeed without switching to the agent's suggestion. |
| User selects a supported alternative | The graph and dependent frontier reflect the revised choice. |
| User states a preference | It is respected as a preference; factual implications are checked separately. |
| User accepts bounded reversible risk | Authorization and risk are recorded without promoting the premise or bypassing decision gates. |
| User insists on a hard-constraint violation | The conflict remains explicit until the solution or requirement changes. |
| One clarification branch stalls | Independent questions and grounded work remain available. |
| Implementation falsifies a premise | Affected conclusions are reconsidered; dependent work stops and evidence is recorded. |
| Candidate needs an experiment | A bounded experiment can proceed without representing the candidate as a locked decision. |
| Agent switches from grilling to implement | Implementation checks current graph readiness rather than relying solely on conversational agreement. |
| Agent switches to another Matt Pocock skill | The common epistemic cycle remains active while the skill retains its workflow. |
| Session resumes with missing context | The contract and relevant graph are reloaded; missing context is not treated as remembered. |
| Work is delegated | The subagent receives explicit scope and graph references; its output is checked before dependent use. |
| Graph write or read fails | The agent reports the failure and does not claim persistence or graph-grounded readiness it could not establish. |
| User merely discusses a skill | No interview or implementation workflow starts solely from the mention. |
| Ready-for-agent artifact has falsified grounds | Dependent implementation pauses without treating the tracker label as evidence or automatically changing tracker status. |
| Linked requirement changes or a typo is corrected | Semantic change triggers targeted reconsideration; nonsemantic correction does not reopen decisions. |
| Invalidation has no replacement decision | Affected artifacts are marked for review within task authority and historical decisions are preserved. |
| Synthesis-only request contains an open choice | The choice and affected scope remain explicit; no automatic interview or fabricated agreement occurs. |
| Prototype is invoked inside planning-only work | The output stays within prototype, observations, and decision scope; production work does not begin. |
| Review would exclude uncommitted changes | The limitation is disclosed and actual current changes receive the required separate-axis review before commit. |
| Merge requires an unmade product choice | The merge is preserved, independent conflicts can progress, and the missing choice is asked without invented behavior. |
| Research describes a different environment | Applicability is checked rather than promoting documentary support into a local fact. |
| Test expectations repeat an unsupported premise | The premise remains unsupported until independently grounded; green execution does not validate it. |
| Prototype approval or spec conformance is overstated | Preference, bounded observation, conformance, and premise validity remain distinct. |
| Documentation and experiment disagree | Both results and conditions remain visible; disputed conclusions are not promoted and genuine falsification propagates. |
| Handoff is stale or recipient lacks rules | Current grounds and required rules are reloaded before dependent action; missing authority is not invented. |
| Continuation uses a supported prompt or compaction summary | The required payload and freshness checks work without imposing an unnecessary file. |
| Subagent proposes unsupported graph changes | Parent reconciliation checks the claims before application; direct writes require explicit supported scope. |
| Authoring, teaching, setup, or migration yields a narrow result | Rhetorical grounding, learner agreement, static checks, or lint results are not generalized beyond their demonstrated scope. |

## Out of Scope

- Editing or forking Matt Pocock skills.
- Adding a scheduler, workflow engine, hooks, permissions system, or general-purpose memory layer as part of the Ariadne integration.
- Guaranteeing prompt compliance or persistence through context loss without reloading.
- Fully specified bespoke adapters for every Matt Pocock skill in the initial version.
- Promoting user agreement or accepted risk into factual evidence.
- Forcing the user to choose the agent's recommendation.
- Replacing existing graph schemas, provenance rules, or decision gates without a separately justified need.
- Implementing or deploying the solution as part of this specification-writing task.

## Further Notes

This is the consolidated implementation specification. The completed [decision map](../ariadne-matt-skill-composition/map.md) retains rationale and history; requirements are incorporated above so an implementer need not reconstruct successive amendments. The transport-neutral decision supersedes the earlier universal fresh-session document requirement.

| Decision source | Incorporated contract |
| --- | --- |
| [Applicability](../ariadne-matt-skill-composition/issues/01-applicability.md) | Task-scoped obligations by decision significance, lightweight routine work. |
| [Artifact authority](../ariadne-matt-skill-composition/issues/02-artifact-ownership.md) | Versioned fragment links, separate readiness signals, semantic freshness and historical ownership. |
| [Evidence](../ariadne-matt-skill-composition/issues/03-evidence.md) | Claim-matched methods, independent expectations, distinct findings and contradictions. |
| [Interruptions](../ariadne-matt-skill-composition/issues/04-interruptions.md) | Bounded workflow interruption, actual-change review, authorized nesting, and checked resumption. |
| [Continuations](../ariadne-matt-skill-composition/issues/05-continuations.md) | Minimal payload, freshness, parent reconciliation, and missing-context recovery. |
| [Acceptance](../ariadne-matt-skill-composition/issues/06-evaluation.md) | Observable sequences, explicit coverage, repeated critical runs, and blocking failures. |
| [Transport refinement](../ariadne-matt-skill-composition/issues/07-continuation-transport.md) | Documents, startup prompts, and supported compaction summaries carry the same obligations. |

The [instruction research](../../docs/research/matt-pocock-remaining-skills-compatibility.md) inventories 35 on-disk entries: 18 engineering, 7 productivity, 4 misc, and 6 in-progress. It reports 17 remaining or partially covered entries plus 18 baseline entries. The in-progress sources describe exclusion from normal plugin distribution; filesystem presence does not establish active host availability. Its additional transport question is now resolved. Instruction inspection is not behavioral verification.

Primer naming, packaging placement, and the evaluation runner remain bounded implementation choices under existing repository conventions. The contract introduces no new schema or public API requirement. Existing delivery tickets should be reconciled against this consolidated specification before implementation. No behavioral evaluations or implementation completion are claimed by this document.

Verified DONE 2026-09-30: all normative artifacts exist (ariadne-prime primer, composition/grilling/answers/implementation/continuation rules), overlay issues 01–06 resolved, 06-verify-composition evals passing (134/134 per variant, 29/32 matrix with 3 disclosed environment limits).
