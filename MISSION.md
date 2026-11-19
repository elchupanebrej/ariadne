# Mission: Extract a Portable Core from Two Agent Frameworks

## Why
I want to compare two agent frameworks and identify which verified behavior can live in a portable shared core while framework-specific runtime details remain in adapters.

## Success looks like
- Map both pinned framework snapshots to the same B1–B9 canonical basis with source provenance.
- Distinguish equivalent behavior from similar names, partial overlap, framework-specific extensions, and policy conflicts.
- Produce an evidence-backed core/adapters boundary and a synthesis recipe that preserves source lineage.

## Constraints
- Teach from this repository's Metis specifications and Ariadne rules.
- Comparison, composition, and navigation are exposed through `ariadne metis` and implemented under `src/metis/`.

## Out of scope
- Claiming a synthesized framework is behaviorally equivalent without matching evidence.
