# Specification: Product Epistemic Graph Extraction

**Status**: Ready for Implementation  
**Created**: 2026-09-18  
**Effort Slug**: `product-epistemic-graph-extraction-delivery`  
**Originating Spec**: [spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/spec.md)  
**Map**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/map.md)  
**Governing Documents**:
- [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)
- [ADR-0007: Deterministic Provenance Algebra and Claim-Class Compatibility Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)
- [ADR-0014: Three-Way Branch Epistemic Merge](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0014-three-way-branch-epistemic-merge.md)
- [ADR-0016: Decision-Based Closure and Supersession](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md)
- [ADR-0017: EpistemicGraph as Sole Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)
- [ADR-0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)

---

## 1. Executive Summary & Problem Statement

Extracting an authentic [Ariadne Epistemic Graph](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md) from an existing codebase requires understanding two complementary dimensions:
1. **The Historical Trajectory**: Git commits, developer intentionality, architectural decisions, tradeoffs, and supersessions.
2. **The Current Substrate**: Manifests, entrypoints, exported APIs, module boundaries, architectural hubs ("god nodes"), and test suites.

This specification establishes a **two-phase hybrid architecture**:
- **Phase 1 (Deterministic Collector)**: A fast, zero-external-dependency CLI tool that extracts and semantically filters Git history and current codebase state into a normalized `ProductContextBundle` JSON.
- **Phase 2 (Agentic Synthesizer)**: A specialized agent skill that performs semantic reasoning, derives architectural frames, candidate mechanisms, technical contradictions, and decisions, binds empirical evidence from test suites, and commits the resulting epistemic graph atomically via `EpistemicGraph.batch()`.

See full architectural details, schemas, and mapping tables in the originating specification at [spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/spec.md).
