# Recommendation Ranking and Tie-Breaking Contract

Type: grilling
Status: resolved

## Question

When multiple gate-approved skills are viable, how should the navigator order them across task fit, contract compatibility, runtime compatibility, and verification evidence? Decide which factors exclude a candidate and which rank eligible candidates. The handling of unresolved ties is already settled: explain the basis and show a shortlist when ambiguity could affect the user's choice.

## Notes

- Consult the confirmed contract in [Confirmed Navigator and Master Path Contract](01-confirmed-navigator-contract.md), the project's evidence model in ../../../CONTEXT.md, and the upstream [Substrate Diff and Equivalence Detection Protocol](../../epistemic-skill-assimilation/issues/01-substrate-diff-and-equivalence.md).
- Use the grilling and domain-modeling skills for the live decision.
- Do not reopen the already-settled gate eligibility rule or invent a second evidence ladder.

## Answer

- The settled gate rule remains the eligibility boundary: recommend only skills that have passed their gates.
- Among gate-approved candidates, exclude a skill only for a hard mismatch: it cannot meaningfully address the task, violates an explicit task or skill-contract requirement, or requires runtime capabilities the host does not have. Partial task fit and soft contract or runtime differences remain comparison criteria. Weak verification evidence alone does not disqualify a gate-approved skill.
- Compare the remaining candidates on task fit, contract compatibility, runtime compatibility, and available verification evidence as separate criteria. Do not impose a lexicographic priority or combine the criteria into one score. Candidate A ranks above candidate B when A is no worse on any applicable criterion and is better on at least one. If the criteria trade off and no candidate clearly dominates, explain the trade-off and show a shortlist; ask a targeted question only if the answer could change the recommendation.
- Use the project's existing 10-rung Evidentiary Ladder to describe verification evidence. Do not create a recommendation-specific evidence scale or map the upstream protocol's coarse `MEASURED` / `TESTED`, `PREDICTED`, and `ASSERTED` labels onto the 10 rungs without an established mapping; those labels describe canonical-exemplar promotion, not navigator ranking.
- The user accepted this Ariadne-style multi-criteria approach during the live grilling exchange.

## Comments

The user accepted hard-mismatch exclusions, then accepted the Ariadne-style comparison policy after clarifying the meaning of lexicographic ordering.
