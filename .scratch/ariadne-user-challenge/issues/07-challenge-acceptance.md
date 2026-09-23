# 07 — What is the acceptance bar for the User Challenge contract

Type: grilling

**Blocked by:** 02 — What form does a User Challenge take; 03 — How is a signaled inconsistency recorded and referenced.

**Status:** ready-for-agent

## Question

Decide the acceptance bar for the User Challenge contract: which scenarios must pass, at what repetition, under which mandatory criteria — and what stays advisory.

## Context

- Builds on tickets 02 and 03 and the overlay-06 verification precedent: a 32-scenario coverage matrix with per-scenario observable results, configuration and skill-version context, graph evidence, and pass/fail rationale; unresolved failures surfaced, never labeled compliant.
- The approved direction: `da1-unsupported` becomes a mandatory regression marker (it must pass); mandatory scenarios must pass on the declared configuration; no universal reliability is inferred from the results.
- Open sub-questions: the full mandatory list beyond da1 (dh1? dc1? new insistence variants?); repetition counts for flaky-prone dialogue behavior; how disputed judgments are handled for challenge scenarios (adjudication vs inconclusive); what evidence counts as "challenge happened" (graph branch, explicit question, blocked dependent work).
