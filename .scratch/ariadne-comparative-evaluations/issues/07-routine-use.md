# Decide when to rerun evaluations and how results affect Ariadne changes

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by: 04

## Question

Which changes trigger a targeted rerun or a full comparison, how are configuration and corpus revisions tracked, and what action follows regressions or inconclusive results? Decide whether the initial suite is advisory or a release gate, and how to keep held-out evaluation cases separate from examples used to tune Ariadne.

## Context

The destination includes using the working suite. Initial pilot outcomes cannot establish general superiority, and the USD 25 authorization covers the initial series rather than unlimited future reruns. Define a usable first policy without assuming results that have not been observed.

## Comments

### Routine-use discussion started

The current maintainer session claimed this ticket before work. First-round proposals, not yet accepted:

- Use the initial comparative suite as advisory evidence, not an automatic release gate. Confirmed critical failures require an explicit tracked response before claiming the affected behavior is supported; a noisy aggregate score alone must not authorize or block a release.
- Rerun affected scenarios in all four conditions after localized behavioral changes. Changes to the common epistemic contract, host, model/provider, reasoning settings, isolation, or broadly shared integration require preflight and a new full comparison. Pure formatting without behavioral impact needs no paid rerun. Judge/rubric-only changes can first re-score retained usable traces, with versioned results kept separate.
- Record failures and diagnose their causes before changing prompts or the corpus. Distinguish agent regressions, judge disagreements, and invalid experiments; retain negative and inconclusive results. Future paid series need their own explicit budget rather than inheriting unlimited authority from the initial USD 25 allowance.

Versioning, held-out case reuse, and disposition of result-dependent follow-up experiments remain to be settled after this round.

### Accepted rerun and response policy

The user accepted all three first-round recommendations:

- The initial suite is advisory, not an automatic release gate. Track and investigate confirmed critical failures before claiming the affected behavior is supported.
- Local behavioral changes trigger affected scenarios in all four conditions. Changes to the common contract, model/provider, reasoning, host, isolation, or broad integration trigger preflight and a full comparison. Pure formatting does not require a paid run. Judge/rubric-only changes may first re-score retained usable traces, preserving separate versioned results.
- Preserve and diagnose regressions, judging disagreements, and invalid experiments without tuning scenarios to improve scores. Subsequent paid series require a separately specified budget; the initial USD 25 does not grant unbounded future spending.

The ticket remains claimed for versioning, held-out reuse, and follow-up scope.

## Answer

The user accepted the rerun/response policy and then all recommendations on versioning, held-out cases, and follow-up scope.

- Treat the initial comparative suite as advisory evidence, not an automatic release gate. Track and investigate confirmed critical failures before claiming support for affected behavior. Do not let a noisy aggregate score alone approve or block a release.
- After local behavioral changes, rerun affected scenarios in all four conditions. Changes to the common epistemic contract, model/provider, reasoning settings, host, isolation, or broadly shared integration require preflight and a full comparison. Pure formatting without behavioral impact requires no paid rerun. Changes confined to the judge or rubric may first re-score retained usable traces.
- Preserve and diagnose negative results, distinguishing agent regressions, judge disputes, and invalid experiments. Do not modify scenarios just to improve reported scores. Inconclusive results remain explicit.
- Record versions and content hashes for Ariadne, skills, corpus, configuration, and rubric per run. Preserve prior results. Re-scoring a retained trace creates a new version of its evaluation rather than replacing the original judgment.
- If a held-out case is used to tune or repair Ariadne, reclassify it as a regression example. Add a new independently prepared, frozen case for independent evaluation; report regression and held-out results separately.
- After first delivery, capture newly observed gaps and proposed experiments as separate tasks. Their execution does not block first-delivery completion and requires its own budget. The initial USD 25 authorization is not standing authority for future paid series.

Historical pending-choice comments are superseded by this answer. This policy defines routine use; it does not claim that any comparative series has run or that an observed regression has been resolved.
