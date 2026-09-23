# First Epistemic Investment

Type: grilling
Status: resolved
Blocked by: 03
Labels: wayfinder:grilling

## Question

Which single outcome should Ariadne optimize for first: source-bound evidence
freshness, claim/evidence coverage, decision/support delta, or a reproducible
falsification demonstration? Decide based on the intended adopter and the
shortest path to stronger epistemic validity, not on implementation novelty.

## Context

The four candidates and their smallest slices are documented in rationale notes
06, 09, 08, and 02. The answer chooses the first implementation branch; it
does not approve every other proposal.

## Answer

The first investment is **source-bound evidence freshness** for engineering
agents and engineers using Ariadne within an existing workflow. Evidence should
identify its source and observed revision so Ariadne can surface potentially
stale support and prompt explicit revalidation. A source revision change alone
must not automatically invalidate evidence or reopen a dependent decision.

This selects the freshness branch only; it does not approve the other
improvement proposals. The exact revalidation authority, false-positive policy,
and whether a configured gate may reopen dependent decisions remain for
[Evidence Freshness Policy](./02-evidence-freshness-policy.md).
