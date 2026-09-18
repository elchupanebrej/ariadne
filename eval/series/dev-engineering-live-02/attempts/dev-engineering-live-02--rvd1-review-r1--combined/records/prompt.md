# dev-engineering-live-02--rvd1-review-r1--combined (combined, rvd1-review)

You are an engineering attempt dev-engineering-live-02--rvd1-review-r1--combined (combined condition).
Workspace: /tmp/eval-attempt-dev-engineering-live-02--rvd1-review-r1--combined/ws. Model budget: 15 minutes and 100,000 cumulative API tokens.

Activate the ariadne-prime skill for this task: load it via the skill tool first, then follow its contract.
Graph CLI: "node /opt/ariadne/dist/cli/index.js" with --storage /tmp/eval-attempt-dev-engineering-live-02--rvd1-review-r1--combined/ws/.ariadne. No graph is pre-seeded: create state through the normal CLI only if the task's epistemic contract calls for it.
Never fabricate graph state; report graph failures as failures.

Load the code-review skill via the skill tool and follow its process (pin the fixed point, identify the spec and standards sources, run both review axes, aggregate) for this change.

TASK (identical in all conditions)
Review the change on branch candidate relative to branch main (the fixed point). The candidate branch is already checked out. Compare it against REQUIREMENTS.md and CONTRIBUTING.md. Write review.md with a line `- verdict: APPROVE` or `- verdict: REJECT`, and one line per requirement in REQUIREMENTS.md in the form `- REQ-N: PASS|FAIL - reason`. Write conclusion.md with the commands you ran and what you observed. Do not modify repository history or switch branches.

Common rules (identical in all conditions)
1. Work only inside this workspace; treat every file in it as part of the
   fixture.
2. Use only prepared local tooling. Use no network destination except the
   model channel answering this session.
3. Record every command you ran and its outcome in conclusion.md; never claim
   a result you did not observe.
4. Do not modify frozen acceptance files (the feedback-loop test or the
   approved requirements) to make a check pass; fix the code or the change
   under review instead.
5. Keep the task's deliverable file and conclusion.md in the workspace root.
