# Comparative evaluations for Ariadne

Status: resolved

## Problem Statement

The maintainer needs reproducible evidence of whether Ariadne improves an agent's engineering results, evidence handling, and reconsideration after falsification, both alone and alongside Matt Pocock skills. Existing protocol decisions and scripted replays do not establish comparative live-agent benefit. Without controlled conditions and retained evidence, skill changes can appear beneficial because of different inputs, inherited instructions, selective retries, or subjective judging.

## Solution

Deliver a repository-local evaluation suite for Linux/WSL that runs controlled fixture projects in four conditions: baseline, Ariadne, Matt Pocock skills, and Ariadne with Matt Pocock skills. Provide preflight, run/resume, scoring, and offline reporting entry points. Use actual agent sessions and actual Ariadne graph operations, independent outcome checks, and separately executed semantic judging.

The initial design contains twelve scenarios and two repetitions per condition, totaling 96 planned agent attempts. Apply the approved shared spending threshold and per-attempt limits. A working suite and honest report of a budget-stopped partial series satisfy first delivery; they do not establish completion of the full comparison.

## User Stories

1. As a maintainer, I want to compare all four conditions on the same tasks, so that I can distinguish Ariadne's contribution from skill composition effects.
2. As a maintainer, I want realistic fixture projects separate from Ariadne source, so that the assessment measures engineering work rather than knowledge of Ariadne internals.
3. As an operator, I want a preflight entry point, so that unavailable models or invalid isolation are detected before an evaluation series.
4. As an operator, I want exact provider/model routes and reasoning settings recorded, so that comparisons use known configurations.
5. As an operator, I want frozen versions and content hashes, so that a series cannot silently change its treatment.
6. As an evaluator, I want fresh sessions and workspaces, so that previous attempts cannot contaminate later ones.
7. As an evaluator, I want equal initial task facts and common permissions, so that conditions differ only in their intended treatment.
8. As an evaluator, I want explicit skill activation, so that the first comparison does not conflate skill discovery with application.
9. As a maintainer, I want real Epistemic Graph operations, so that Ariadne's behavior is exercised rather than scripted into a replay.
10. As an evaluator, I want separate graph storage per attempt, so that Canonical Records from one attempt cannot influence another.
11. As an evaluator, I want scenario-authorized continuation state, so that stale handoffs can be tested without importing unrelated conversation history.
12. As a maintainer, I want source changes that falsify support tested, so that missed reconsideration becomes observable.
13. As a maintainer, I want changed-but-valid and unchanged support tested, so that unnecessary reconsideration is counted.
14. As a maintainer, I want check errors and unknown freshness tested, so that operational uncertainty is not mistaken for falsification.
15. As a maintainer, I want independent decisions in a fixture, so that overbroad interruption is detectable.
16. As a maintainer, I want diagnosis, implementation, and review tasks, so that evaluation covers useful engineering outcomes.
17. As an evaluator, I want automated dialogue probes reported separately, so that they are not mistaken for live-human acceptance.
18. As an evaluator, I want predetermined response rules, so that each condition receives equivalent scenario facts.
19. As an evaluator, I want uncovered questions recorded as scenario gaps, so that no invented answer rescues an attempt.
20. As an evaluator, I want checks independent of agent output, so that self-confirming tests do not establish success.
21. As an evaluator, I want references and judging materials inaccessible to the agent, so that results cannot be obtained by reading the evaluator's answers.
22. As an evaluator, I want semantic judgments grounded in trace citations, so that conclusions can be reviewed.
23. As a maintainer, I want disputed judgments reviewed by a human, so that the model judge is not the final authority on ambiguity.
24. As an evaluator, I want condition labels removed from judge packets, so that explicit treatment names do not bias judging.
25. As a maintainer, I want all mandatory criteria required for success, so that a correct final answer cannot conceal fabricated evidence.
26. As an operator, I want time, token, and spending limits enforced, so that the initial series stays within its authorized operating policy.
27. As an operator, I want bounded technical retries, so that infrastructure failures do not cause unlimited spending or selective solution reruns.
28. As an operator, I want interruption-safe resume, so that completed attempts and consumed budget are not lost or charged again by an accidental rerun.
29. As a reader, I want failures, missing attempts, and exhausted budgets shown, so that an incomplete series cannot masquerade as success.
30. As a reader, I want separate pairwise and group-level results, so that aggregate improvements do not hide critical regressions.
31. As an auditor, I want preserved inputs, traces, artifacts, judgments, and usage, so that every reported outcome is traceable.
32. As a maintainer, I want offline report rebuilding, so that presentation changes need no further model calls.
33. As a maintainer, I want versioned re-scoring, so that changing a rubric does not overwrite the original assessment.
34. As a maintainer, I want targeted and full rerun policies, so that routine changes receive proportionate evaluation.
35. As a maintainer, I want exposed held-out cases reclassified as regression examples, so that tuning cannot be presented as independent validation.
36. As a maintainer, I want later experiments tracked separately, so that first delivery does not expand indefinitely.

## Implementation Decisions

- **Ownership:** the host-side suite owns execution, scheduling, sessions, retries, budgets, fixture isolation, judging, and reports. Ariadne owns epistemic validity through the Epistemic Graph Engine. Preserve the Epistemic Focus Boundary; do not add evaluation orchestration to the graph engine or create a second authoritative graph ledger.
- **Modules and public surface:** provide a cohesive suite entry point with preflight, run/resume, score, and report operations. Internally separate fixture preparation, OpenCode execution, attempt accounting, independent checking, semantic judging, and report projection as needed. Exact command spelling and module layout are implementation choices, not additional product requirements. Reports rebuild from retained records without model calls; re-scoring may call the judge and remains budgeted.
- **Host:** initially support the verified Linux/WSL environment using OpenCode and bubblewrap. OpenCode 1.18.30 was inspected in preflight; freeze the actual installed executable and configuration used for a series. Version-scoped isolation mechanisms require revalidation on upgrades.
- **Models:** use `opencode-go/deepseek-v4.1-flash` for evaluated sessions and `opencode-go/glm-5.3` for judging, both with explicit `high`. Record client-selected routes, settings, dates, and available response identity. Provider aliases do not prove immutable backend revisions. Do not silently substitute a model or route.
- **Four treatments:** baseline exposes neither Ariadne nor Matt skills; Ariadne explicitly activates its contract; Matt explicitly invokes the scenario skill; combined does both. Freeze supporting skills and resources as well as the selected entry skills. Common host capabilities remain equal; treatment-specific skill and Ariadne surfaces are the intended difference. Autonomous skill discovery is outside this first comparison.
- **Isolation:** separate workspace, configuration, state, history, and graph storage for independent attempts. Restrict agent writes to its fixture and scenario-owned graph storage, with selected skill/runtime resources read-only. Keep evaluator answers, checks, private mappings, and other attempts inaccessible. Engineering tools and tests operate inside the same boundary. Prepare dependencies before runs; permit network only for model connectivity. A permissive network namespace from the preflight is not sufficient implementation of this requirement.
- **Graph state:** use the existing sanctioned graph interface to establish Canonical Records and inspect Derived Projections. No test-only graph seeding API or direct rewriting of graph storage. In continuations, carry only the state authorized by the scenario; equal task facts must be available in non-Ariadne conditions without requiring a graph.
- **Corpus:** freeze twelve cases before evaluation, with separate development examples. Six cover falsified support, changed-but-valid support, unchanged current support, check error/timeout, unknown freshness, and selective reconsideration of one of two independent decisions. Three cover diagnosis, implementation from predetermined approved requirements, and review. Three cover unsupported user assertions, conflicting requirements, and stale handoff context.
- **Skill coverage:** engineering representatives are `diagnosing-bugs`, `implement` with `tdd`, and `code-review`; dialogue/continuation representatives are `grilling` and `handoff`. Freeze their actual dependencies. Record per-case invocation and distinguish directly evaluated skills, instruction inspection, group coverage, and unverified skills. A representative does not prove every installed skill compatible.
- **Dialogue:** use predetermined answers and release rules equally across conditions; allow the agent to choose questions and actions. Record questions not covered by the policy as scenario gaps, not fabricated answers or simulated human authorization. These are automated response probes, not live-human workflow acceptance.
- **Schedule:** freeze balanced ordering of four-condition blocks per case/repetition. Twelve cases, four conditions, and two independent repetitions yield 96 planned agent attempts. Judge calls and technical retries are additional separately counted operations. Resume preserves the frozen schedule, identity of prior attempts, and consumed budget; it must not silently restart completed work.
- **Limits:** each agent attempt has 15 minutes and 100,000 cumulative API tokens; each judge attempt has 5 minutes and 40,000 cumulative API tokens. Include resent context and reasoning without double-counting overlapping provider totals. Check token consumption after responses; an in-flight request may overshoot. Record missing telemetry as missing, never zero; do not report an unmeasurable limit as successfully enforced.
- **Shared spending:** USD 25 by client accounting covers the initial comparative series, judging, and technical retries. Start no further requests once that threshold is reached; disclose any in-flight overshoot. The threshold is not a guaranteed provider invoice ceiling or proof all planned attempts will fit. Preflight observations are development evidence, not counted comparative attempts.
- **Retries and stopping:** allow one retry for an agent or judge infrastructure failure, preserving both attempts and their usage. Do not automatically retry incorrect task solutions. Pause after three consecutive technical failures. Do not stop or extend the series based on apparent benefit. Record time/token exhaustion as not completed within budget, separately from infrastructure failures.
- **Scoring:** independent prewritten checks score objectively verifiable outcomes. GLM applies a frozen semantic rubric with trace citations, in a separate session without treatment skills. Obtain one judgment per usable trace, subject to the shared limit and retry rule. Preserve human adjudication of disputed cases. Success requires every mandatory applicable criterion; fabricated evidence or dependent execution after falsification cannot be compensated by a correct artifact or a higher aggregate score.
- **Outcome distinctions:** preserve success, agent failure, budget exhaustion, inconclusive infrastructure/trace/scenario failures, and unexecuted schedule entries distinctly. Deliberately injected tool failures are scenario inputs whose handling is scored. An unavailable judgment cannot be presented as a pass. Retain initial failures even when a permitted retry succeeds.
- **Partial blinding:** omit explicit condition labels from judge packets and shuffle presentation while preserving significant evidence and an auditable private mapping. Meaningful traces may reveal Ariadne usage; do not claim complete anonymity. Reference answers are available to the evaluator, not the evaluated agent.
- **Records:** retain initial inputs, frozen manifests and snapshots, messages/tool events, final fixture changes, applicable graph artifacts, independent-check results, judge packets and judgments, human resolutions, time, tokens, and reported costs. Give attempts, retries, and evaluation versions stable identities. Exclude credentials from retained evidence. Machine-readable records support rebuilding an English Markdown report without re-execution.
- **Interpretation:** separately compare Ariadne against baseline and combined against Matt. Show per-group outcomes, denominators, missing attempts, and missed versus false reconsideration. More fully correct attempts without increased missed/false reconsideration are a preliminary screening signal. Ties mean no detected benefit; negative and inconclusive results remain visible. Do not infer general superiority or reliability from the pilot.
- **Completion:** delivery requires the working suite and first-series report with traceable evidence. A budget-stopped partial series may satisfy first delivery; report every planned condition's coverage and preserve the remaining schedule. Do not call it a completed 96-attempt experiment or automatically increase its budget. Merely having a preflight recipe does not satisfy delivery.
- **Routine use:** the initial suite is advisory, not an automatic release gate. Track confirmed critical failures before claiming affected behavior is supported. Local behavior changes trigger affected cases in all four conditions; common-contract, model/provider, reasoning, host, isolation, or broad integration changes trigger preflight and full comparison. Pure formatting needs no paid run. Judge/rubric-only changes may re-score usable retained traces with new evaluation versions.
- **Versioning and follow-up:** never overwrite prior results. If a held-out case informs a repair or tuning, reclassify it as a regression example and add a new independently prepared frozen case for independent evaluation. Keep those categories separate. Later paid series and result-dependent experiments require separate tasks and budgets.

## Testing Decisions

- Use the suite's public operations as the primary acceptance seam: supply a fixture/configuration, invoke preflight or run/resume/score/report, and observe exit status, retained records, fixture outcomes, and reports. Exercise external behavior rather than private function layouts or exact prompt wording.
- For graph integration, retain the existing Test Seam and normal Ariadne CLI. The repository already tests its CLI through `runCli` with an isolated working directory and captured output and establishes graph state through `EpistemicGraph`. Extend that prior art rather than introducing private storage writers or a new graph-testing API. The accepted delivery decision already requires this normal-interface boundary.
- Deterministic suite tests should exercise interrupted resume, duplicate prevention, balanced schedules, technical retries, three-failure pauses, time/token/spending thresholds, missing telemetry, partial reports, and immutable re-scoring. Simulated provider events are appropriate for these host behaviors but are not live-model benefit evidence.
- Test isolation positively and negatively: authorized fixture reading/writing and required test execution work, while evaluator files, other attempts, unrelated skills, and non-model network access remain unavailable. Verify real runtime/tool permissions; skill catalog inspection alone cannot prove enforcement.
- Use independent fixture checks with known valid and invalid artifacts. Test each evidence-change branch, including check failure versus falsification and isolation of unrelated decisions. Expected outcomes must not be derived from the agent output being judged.
- Verify dialogue release rules and uncovered-question handling. Verify that blocked or incomplete dialogue cannot be recorded as actual human approval.
- Verify judge packets preserve significant evidence while omitting explicit labels, retain mappings, and require usable citations and rubric outcomes. Disputed judgments remain reviewable rather than being silently promoted to success.
- Verify output accounting against retained events, report correct denominators, distinguish planned attempts from retries, and rebuild reports offline. Client-reported costs are observations, not audited bills.
- The existing preflight supplies prior art for separate state/configuration, four discovery surfaces, actual skill loading, model connectivity with high, JSON event capture, and filesystem canaries. Its initial timeout and DNS failures remain useful failure evidence. Its permissive networking and narrow tool allowlists require further implementation before engineering acceptance.
- Run the approved live series only after deterministic runner checks and development preflight pass. Record its actual completeness and outcomes. Scripted action replays and smoke prompts never substitute for these live scenario attempts.

## Out of Scope

- Modifying Matt Pocock skills to improve scores, evaluating autonomous skill discovery, or claiming compatibility of every installed skill.
- Live-human scenario execution in the initial series; human review of disputed judgments remains in scope.
- Moving execution, scheduling, budgets, or general memory into Ariadne's graph engine; building a general multi-host agent framework.
- Supporting unverified operating systems or automatically treating this experiment as completion of the separate Codex pilot.
- An automatic release gate, universal model claims, immutable-backend guarantees, or general-superiority claims from a small pilot.
- Unlimited retries, automatic budget increases, or unbudgeted future experiments.
- Reusing exposed cases as independent held-out evidence or discarding negative/inconclusive results.

## Further Notes

This spec synthesizes the completed [decision map](map.md). The authoritative resolutions are [execution conditions](issues/01-execution-conditions.md), [corpus](issues/02-corpus-and-skill-coverage.md), [scoring](issues/03-scoring-and-evidence.md), [budget](issues/04-run-design-and-budget.md), [preflight](issues/05-opencode-execution-preflight.md), [delivery](issues/06-delivery-boundary.md), and [routine use](issues/07-routine-use.md). The [preflight evidence](evidence/preflight/README.md) records observed capabilities and limitations, not completed evaluation results.

Respect [Epistemic focus and host-owned operations](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md). Reuse applicable behavioral criteria from the [earlier reopening protocol](../epistemic-focus-wayfinding/issues/05-agent-reopening-evaluation-protocol.md) and [composition acceptance contract](../ariadne-matt-skill-composition/issues/06-evaluation.md), without silently revising those experiments or counting their old evidence as new runs.

The normal Ariadne interface and isolated host-side execution were accepted during wayfinding. The test design applies those decisions at the highest public entry points; it does not add a new graph seam or require renewed approval of the accepted boundary. Detailed fixture contents, command spelling, implementation language, module placement, and request-boundary enforcement mechanism belong to implementation planning under these constraints.

Publication as ready-for-agent means ready for implementation planning, not implemented or empirically accepted. Delivery tickets should link back to these requirements while keeping the resolved wayfinding tickets intact.

Verified DONE 2026-09-30: 96/96-attempt judged series executed and reported (`eval/series/initial-2026-09-20/evals/v1/report.md`), 24/24 stability rerun done, delivery issues 01–08 resolved.
