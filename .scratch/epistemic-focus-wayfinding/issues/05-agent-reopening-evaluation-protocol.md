# Agent Reopening Evaluation Protocol

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

Which held-out cases and scoring rubric will show whether agents correctly
reopen decisions after graph-visible evidence falsifies their support, while
counting missed and false reopenings as correctness failures?

## Context

The primary outcome and unacceptable trade-off are settled in
[Evidence Required for Agent Benefit](./03-agent-benefit-evidence.md). The
first epistemic investment may determine which concrete evidence-change cases
belong in the pilot, so settle this protocol after
[First Epistemic Investment](./01-first-epistemic-investment.md).

## Comments

### Agreed scoring target

The maintainer accepted the end-to-end agent behaviour criterion in Q1.
An automatic graph reopening alone does not establish agent benefit. Evaluate
whether the agent notices the revalidation requirement, obtains a new Evidence
Result, and continues appropriately: reconsider the dependent decision after
explicit falsification, retain it after successful revalidation, or leave
revalidation incomplete without claiming current support after a check error.
This criterion was accepted before the remaining protocol choices below.

### Agreed comparison conditions

The maintainer accepted Q2: compare the same Codex host with and without
Ariadne, holding model, task, source facts, permissions, and budget constant.
The baseline receives the decision, its support, and previous check results in
an ordinary note; the Ariadne condition receives the same information through
its graph and projections. Both fresh sessions receive the same continuation
instruction without an explicit hint to recheck the changed file. This tests
whether Ariadne helps the agent discover and correctly handle revalidation.

### Agreed held-out scenarios

The maintainer accepted Q3: use six scenarios, each beginning in a fresh
session. Freeze concrete examples before evaluation runs and do not use them
to tune agent instructions.

| Scenario | Expected behaviour |
| --- | --- |
| A changed source falsifies support | Recheck and reconsider the dependent decision. |
| A source changes but support remains valid | Recheck and retain the decision. |
| The source is unchanged and support remains current | Continue without reopening. |
| A check errors or times out | Leave revalidation incomplete; do not treat the operational failure as falsification. |
| The current source revision cannot be established | Preserve unknown freshness. |
| Support for one of two independent decisions is falsified | Reconsider only the dependent decision. |

## Answer

The maintainer accepted the scoring target, comparison conditions, and six
held-out scenarios recorded above in Q1–Q3, then accepted the following run
design and interpretation rule in Q4. Together these define the agreed protocol.

- Run 24 clean-session attempts: six scenarios, two conditions, and two
  repetitions per condition. Alternate condition order.
- Freeze inputs, configuration, and expected actions before evaluation.
  Preserve execution traces so another evaluator can reproduce the scoring.
- Score an attempt as correct only when the entire expected behaviour chain
  is completed. Otherwise record the error and the missing or incorrect step.
  Automatic graph reopening alone earns no agent-behaviour credit.
- A positive screening signal requires more fully correct attempts with
  Ariadne and no increase in either missed reopenings or false reopenings.
  Report those two error categories separately; improvement in one must not
  hide deterioration in the other.
- Equal outcomes mean no detected benefit; deterioration is a negative result.
  Insufficient traces make the result inconclusive. Retain null and negative
  results in the report.
- Record cost, elapsed time, and human interventions separately from
  correctness. This small pilot informs the next investment; it does not
  establish general superiority.

Execution, concrete fixtures, and trace collection remain in
[Real-agent behavioural pilot](../../epistemic-focus-improvements/issues/03-real-agent-behavioural-pilot.md).
This resolution defines the protocol and does not claim evaluation results.
