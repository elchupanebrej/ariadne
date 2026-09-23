# Claim/Evidence Coverage

## Decision to make

Add a coverage projection that answers, for every active claim or decision:
what supports it, whether the support meets its required evidence level, and
which explicit evidence obligation is still open.

## Why this improves the Epistemic Graph

Spec Kit makes requirements-to-delivery gaps inspectable. Ariadne can use the
same review affordance for epistemic gaps: decision or claim → evidence request
→ evidence result → required rung. This makes lack of support visible without
turning Ariadne into a requirements tracker or task manager.

## Repository basis

The graph already contains claims, decisions, evidence requests/results,
support edges, answer edges, and required evidence rungs. Continuation already
uses part of this information to block insufficient evidence. Coverage should
be a projection over the existing relation types before any schema expansion.

## Smallest slice

Produce a JSON/Markdown matrix for an explicit root: subject ID, support IDs,
required rung, observed highest answering rung, status, and next missing
obligation. Label absent edges as `unknown coverage`, not as an unsupported
claim, until the intended relations are available.

## Acceptance and falsification

Fixtures must distinguish supported, under-rung, open-request, and
unmodelled-coverage cases. The work fails if a raw count becomes a confidence
score, coverage causes automatic decision mutation, or external task IDs become
canonical graph nodes without an epistemic purpose.

## Sources

- [Landscape Spec Kit analysis](../agent-engineering-landscape-2026-09-11/workflow-projects.md#spec-kit-requirements-coverage-and-composable-workflows)
- [Spec Kit analysis template](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md)
