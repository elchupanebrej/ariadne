# Specification: Ariadne User Challenge Delivery

Status: Ready for Implementation
**Created**: 2026-10-02  
**Effort Slug**: `ariadne-user-challenge-delivery`  
**Originating Spec**: [spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/ariadne-user-challenge/spec.md)  
**Map**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/ariadne-user-challenge/map.md)  
**Governing Documents**:
- [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)
- [ADR-0007: Deterministic Provenance Algebra and Claim-Class Compatibility Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)
- [ADR-0010: Operational Notice Signaling and Transition Lifecycle](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0010-operational-notice-signaling-and-transition-lifecycle.md)
- [ADR-0017: EpistemicGraph as Sole Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)
- [ADR-0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)

---

## Executive Summary & Objective

This effort implements the approved User Challenge contract in the Ariadne skill: Ariadne questions the user's request where its premises, constraints, or methods are unsupported or inconsistent, signals the inconsistency across three mandatory observable channels (clarification branch, execution hold, user-facing dialogue), and treats overcoming such obstacles as its primary epistemic task.

The implementation preserves all accepted constraints:
1. No modifications to installed Matt Pocock skills.
2. Manual priming without host harness changes.
3. Common contract across all skills bound by decision significance.
4. Substantive rules reside within Ariadne instructions.
5. The Epistemic Focus Boundary holds: host owns workflow and artifacts, Ariadne owns epistemic validity.

See the complete originating specification at [.scratch/ariadne-user-challenge/spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/ariadne-user-challenge/spec.md).
