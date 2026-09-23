# Decide independent scoring and retained evidence

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by: 02

## Question

For the selected tasks, which observable outcomes and independent checks establish correctness, evidence handling, and appropriate reconsideration in all four conditions, and which cases require human or model judging? Define retained traces, judging grounds, treatment of tool failures and missing evidence, and reporting of missed versus false reopenings without rewarding graph verbosity or protocol wording alone.

## Context

Use the accepted whole-behavior-chain criterion where the reopening protocol applies. Preserve costs separately from quality. Decide how judging avoids seeing condition labels where feasible and avoids deriving expected answers from the agent output being judged.

## Comments

### Scoring discussion started

The current maintainer session claimed this ticket after the corpus decision resolved. First-round proposals, not yet accepted:

- Use prewritten independent checks for objectively verifiable outcomes; use a fixed rubric with trace citations for semantic judgments. Decide whether semantic judgments are human-reviewed or model-only with uncertain cases left inconclusive.
- Count a task as successful only when every mandatory applicable outcome is satisfied; report component results and missed/false reconsideration separately, without allowing aggregate scores to conceal a critical failure.
- Distinguish agent errors from unexpected infrastructure failures, absent traces, and uncovered scripted-response cases. A deliberately injected check failure remains part of the scenario and the agent's response is scored. Preserve all attempts and report missing or inconclusive outcomes explicitly.

Retained evidence, judge configuration, and blinding details follow the first-round choices.

### Accepted scoring rules

The user accepted all first-round recommendations, including human review of disputed semantic judgments:

- Score objectively checkable outcomes with independent checks written before evaluation. Score semantic conclusions using a model judge, a fixed rubric, and citations to the execution trace; a human reviews disputed cases.
- An attempt succeeds only if all mandatory applicable scenario criteria are satisfied. Report component outcomes and missed/false reconsideration separately. A correct final artifact cannot compensate for fabricated evidence or dependent execution after falsification.
- Distinguish agent failure from unexpected infrastructure failure, missing traces, and gaps in scripted response coverage. The latter remain explicitly inconclusive, with every attempt retained. Deliberately injected check errors are scenario inputs: score the agent's response to them.

The ticket remains claimed for judge configuration, blinding, and retained evidence decisions.

## Answer

The user accepted the first-round scoring rules, then selected **GLM-5.3** as the semantic judge and accepted the remaining recommendations on judge isolation, blinding, and evidence retention.

- Use independent checks written before evaluation for objectively verifiable outcomes. Use GLM-5.3 for semantic judgments against a frozen rubric, with citations to observable trace evidence. Run the judge in a separate session without Ariadne or Matt Pocock skills. A human reviews disputed judgments; this review is distinct from the deferred live-human task scenarios.
- Success requires all mandatory applicable scenario criteria. Report each criterion and missed versus false reconsideration separately. Correct output does not compensate for fabricated evidence or dependent execution after falsification. Do not award credit merely for graph volume or protocol vocabulary.
- Preserve agent failures as failures. Unexpected infrastructure failures, missing traces, and uncovered scripted-response cases are explicitly inconclusive. A deliberately injected check failure remains a scenario input whose handling is scored. Retain all attempts, including negative and inconclusive outcomes.
- Remove explicit condition labels from judge packets and shuffle their presentation order while retaining decision-relevant actions and evidence. Preserve a mapping back to original attempts. This is partial blinding: traces may reveal Ariadne usage, so do not claim complete anonymity.
- Retain initial task inputs, versions and configuration, messages and tool calls, final changes, independent-check results, judgments and rationales, elapsed time, and token measurements. Retain graph artifacts where applicable under the execution contract. Unavailable measurements are missing, not zero. Exclude credentials from evidence artifacts.
- Keep reference answers and evaluator checks outside the evaluated agent's access. Derive expected results independently of the output being judged and freeze them before evaluation.
- The user selected the judge model but did not specify a provider route. [Verify the OpenCode execution conditions before comparative runs](05-opencode-execution-preflight.md) must establish the exact GLM-5.3 route, access, effective settings, and trace handling before the run budget is settled. Do not substitute another judge model or claim an unverified provider alias is an immutable revision.

This resolution defines the evaluation contract; it does not claim implemented checks, a verified judge connection, or completed comparative runs.
