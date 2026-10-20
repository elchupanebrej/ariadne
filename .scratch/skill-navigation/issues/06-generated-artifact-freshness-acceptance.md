# Generated Artifact Freshness Acceptance Criteria

Type: grilling
Status: resolved
Blocked by: 05-generated-skill-projection-ownership-and-reconciliation

## Question

What observable acceptance criteria establish that each generated navigation artifact is fresh and consistent with the approved canonical substrate after rebuilds, promotions, demotions, and rollback? Specify the reference inputs and which stale, missing, or conflicting outputs block acceptance.

## Notes

- Consult [Recommendation and Route Evaluation Contract](04-recommendation-and-route-evaluation.md), which leaves generated-artifact freshness coverage open pending the projection ownership and reconciliation decision.
- Resolve after [Generated Skill Projection Ownership and Reconciliation](05-generated-skill-projection-ownership-and-reconciliation.md); derive checks from that contract rather than reopening it.
- Use the grilling and domain-modeling skills for the live decision. Keep this map planning-only.

## Answer

- Define freshness against a specific approved canonical-substrate snapshot, its approval/gate state, declared overlays, and a generation manifest describing the expected managed outputs and their digests.
- The generated Master Path, universal navigator, and accepted-skill projections must match a reproducible projection of those inputs. Their provenance and skill references must resolve to the same approved snapshot. Rebuilding without input changes must produce the same managed output set and contents.
- Use a versioned, fixed conformance set. Every required assertion must pass; no aggregate score can offset a failure. Missing, stale, unexpected, source- or provenance-mismatched outputs, unresolved slug conflicts, and undeclared local edits block acceptance. Declared overlays are included as inputs; local edits must be surfaced and never silently overwritten.
- A failed promotion or rollback must preserve the previous committed output set byte-for-byte. Demotion removes only verified, unchanged managed outputs; changed or unmanaged files are preserved and surfaced as conflicts.
- The user confirmed these criteria during the live decision exchange.

## Comments

The user confirmed the recommended freshness acceptance criteria.
