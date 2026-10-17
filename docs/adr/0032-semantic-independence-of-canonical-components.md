# Semantic Independence of Canonical Components

**Status: accepted.**

**Date: 2026-10-13**

The first real-framework E2E interprets a “linearly independent basis” as a set of semantically non-redundant canonical components: each component contributes meaning not already represented by the others, and the complete set can reconstruct the source skills. B1–B9 remain classification dimensions and do not constitute a numerical vector space or prove independence by category assignment alone. The external LLM judges semantic coverage and non-redundancy with evidence; the deterministic CLI validates manifests, provenance, and reconstruction integrity. This preserves the user's semantic decomposition goal without introducing a numeric representation unsupported by the current IR.

## Considered Options

- **Treat B1–B9 as an algebraic vector basis:** Rejected because the current IR defines semantic categories, not vectors, scalar operations, or a vector-space equivalence relation.
- **Skip independence and check only reconstruction:** Rejected because it would permit redundant atoms and would not satisfy the requested basis decomposition.
