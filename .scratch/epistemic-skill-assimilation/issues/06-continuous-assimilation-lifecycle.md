# Continuous Assimilation State Lifecycle and Drift Daemon

Type: grilling
Status: needs-triage
Blocked by: 01-substrate-diff-and-equivalence, 03-moirai-golden-path-rebuilding
Labels: wayfinder:grilling

## Question

How does the system track ingested sources, versions, provenance digests, and upstream drift? What state machine transitions (Draft -> Digesting -> Diffing -> Re-weaving -> Verified -> Committed) manage the atomic update of the Metis Substrate and Ariadne's Thread whenever a source updates or a new skill pack is introduced?

## Context

Assimilation is an ongoing, continuous process rather than a one-time import. Upstream repositories evolve, new skills are added, and bugs are patched. The system needs a robust provenance tracking model that identifies when an upstream source has drifted, computes an incremental diff, and triggers a re-weaving of Ariadne's Thread with full rollback safety and Talos architectural verification.
