# Decide the initial run budget and interpretation rules

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by: 01, 02, 03, 05

## Question

Given the selected execution conditions, corpus, and scoring, how many independent repetitions, what ordering, resource limits, and stopping rules make the first four-condition run useful and affordable? Define pairwise comparisons for Ariadne's contribution with and without Matt Pocock skills and how null, negative, incomplete, or uncertain outcomes affect next steps.

## Context

The earlier six-case, two-condition, two-repeat protocol contains 24 attempts. Extending that exact corpus to four conditions and two repeats would require 48 attempts; this is arithmetic, not an approved run budget. Preserve the original protocol's identity and explicitly record any new experimental design.

## Comments

### Run-design discussion started

The current maintainer session claimed this ticket after its prerequisites resolved. First-round proposals, not yet approved:

- Instantiate the accepted groups as twelve initial cases: six evidence-change cases, three engineering cases, and three dialogue/continuation probes. Two independent repetitions per case and condition yield 96 planned agent attempts; judge calls and infrastructure retries are counted separately.
- Execute matched four-condition blocks for each case/repetition, with condition order balanced across blocks and the schedule frozen before evaluation. Keep model, reasoning, task inputs, permissions, and within-case limits equal across conditions.
- Report Ariadne minus baseline and combined minus Matt as separate comparisons, broken down by case group and critical error category. More fully correct attempts without increased missed/false reconsideration provide a preliminary screening signal, not a reliability claim. Preserve ties, negative results, and inconclusive outcomes.

The preflight timings cover tiny development probes only and do not estimate full-case runtime or cost. Resource caps, retries, judge-call allocation, and stopping rules remain to be decided; no numeric spending authorization follows from these proposals.

### Accepted initial series and comparisons

The user accepted all three first-round proposals: twelve scenarios across the three groups, two independent repetitions in four conditions (96 planned agent attempts); matched four-condition blocks with balanced, frozen ordering and equal within-case limits; and separate Ariadne-versus-baseline and combined-versus-Matt comparisons, retaining group-level outcomes, critical errors, null, negative, and inconclusive results.

Judge calls, infrastructure retries, resource caps, and stopping rules remain unresolved. This acceptance does not establish a numeric spending cap or authorize unbounded retries.

## Answer

The user accepted the initial series design and then all proposed resource limits, retry rules, and stopping rules.

- Plan **96 agent attempts**: twelve scenarios (six evidence-change, three engineering, three dialogue/continuation), four conditions, and two independent repetitions. Judge calls and infrastructure retries are additional, separately counted operations within the shared spending limit.
- Use matched four-condition blocks for each scenario/repetition. Balance condition ordering across blocks and freeze the schedule before evaluation. Hold inputs, model settings, permissions, and within-scenario limits equal across conditions.
- Compare Ariadne versus baseline and combined versus Matt separately, with group-level results and separate critical error categories. More fully correct attempts without increased missed or false reconsideration constitute a preliminary screening signal, not a reliability or general-superiority claim. Preserve ties, negative results, and inconclusive outcomes.
- Each agent attempt is limited to **15 minutes and 100,000 cumulative API tokens**, including resent context and reasoning. Each judge attempt is limited to **5 minutes and 40,000 cumulative API tokens**. Check token consumption after each response; one in-flight request can overshoot the threshold. These are starting limits, not predicted consumption.
- Obtain one GLM judgment per usable trace. Permit one retry for an infrastructure failure of an agent attempt or judge call; do not automatically rerun task-solution errors. Preserve original and retry records. Human review handles disputed judgments.
- The shared series limit is **USD 25 as reported by the client**, including judge calls and retries. On reaching the limit, start no further requests; an in-flight request may overshoot. This is a client-accounted stopping threshold, not a guaranteed provider invoice ceiling.
- Pause for diagnosis after three consecutive technical failures. Do not stop or extend the series merely because Ariadne appears successful or unsuccessful.
- Record attempt-budget exhaustion as **not completed within budget**, distinct from infrastructure failure. Do not present a partially executed series as a completed comparison.

This decision authorizes the bounded initial series once the evaluation implementation is ready. It does not claim that the USD 25 threshold will fund all 96 planned attempts, or that smoke-test timings predict scenario costs. Previously recorded pending-choice comments are historical and superseded by this answer.
