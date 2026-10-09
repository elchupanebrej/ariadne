# Spec: Claim/Evidence Coverage Projection

Status: resolved

Implements the Claim/Evidence Coverage capability fulfilling [Rationale 09](../../docs/research/epistemic-focus-improvements/09-claim-evidence-coverage.md) and adhering to [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR 0007](../../docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md), and [ADR 0017](../../docs/adr/0017-engine-only-imports.md). Uses the domain vocabulary from `CONTEXT.md` (Derived Projection, Evidentiary Ladder, Claim-Class Compatibility Gate, Evidence Request, Evidence Result, Canonical Record).

## Problem Statement

Engineering decisions and causal claims in Ariadne require empirical proof adhering to the Evidentiary Ladder (ADR-0007). While Ariadne's epistemic gates block invalid evidence submissions and continuation flags outstanding evidence requests, there is no root-scoped projection that allows a human reviewer or host agent to inspect the overall evidence coverage of a problem tree at a glance:
- Which claims and decisions are adequately supported by evidence meeting their required ladder rung?
- Which claims have evidence that falls short of the required rung (under-rung)?
- Which claims have an explicit, unresolved evidence obligation (open request)?
- Which claims lack any modelled evidence relations or explicit requests (unknown coverage)?

Today, reviewers must manually trace individual nodes and edges or run separate commands without a comprehensive coverage matrix. Furthermore, absence of relations must be reported as unknown coverage rather than silently assumed to be supported or falsified.

## Solution

Provide a deterministic, read-only Derived Projection — `ariadne coverage <FRAME-id> [--format json]` — that computes and displays a claim/evidence coverage matrix for all active claims and decisions reachable from an explicit FRAME root.

The projection:
1. Identifies all active subject nodes (claims `CLM-*`, causal hypotheses `HYP-*`, decisions `DEC-*`) reachable from the selected `FRAME` root. Falsified claims leave the active subject list (alongside invalidated, removed, superseded, or waived subjects).
2. Resolves each subject's required evidentiary rung using explicit properties (`required_rung`, `minimum_rung`) or its derived claim class mapping per ADR-0007.
3. Examines incoming/outgoing support edges, `answers` edges, and `evidence_request` reference fields to identify connected live Evidence Results (`EVD-*`) and their observed rungs.
4. Classifies each subject into one of four mutually exclusive coverage states:
   - **`supported`**: Answering evidence exists and meets or exceeds the required rung (`observed_rung >= required_rung`).
   - **`under_rung`**: Answering evidence exists, but the highest observed rung is below the required rung (`observed_rung < required_rung`).
   - **`open_request`**: An explicit Evidence Request (`EVDREQ-*`) is attached to the subject but has no answering Evidence Result.
   - **`unknown_coverage`**: The subject has no connected evidence requests and no supporting evidence (unmodelled coverage). The absence of relations is reported as unknown coverage, never invented proof.
5. Surfaces connected support IDs and the next unresolved evidence obligation (e.g. `EVDREQ-123 (requires Rung 5)`).
6. Computes aggregate summary counts (`total`, `supported`, `under_rung`, `open_request`, `unknown_coverage`).
7. Emits concise human-readable Markdown table by default and machine-readable JSON via `--format json`.

## Non-goals

- No confidence scores, percentages masquerading as certainty, or probability heuristics (ADR-0018, CONTEXT.md Epistemic State).
- No automatic decision mutation, state transitions, or invalidation triggered by reading coverage.
- No general task tracker, external ticketing system integration, or ingestion of task IDs lacking epistemic content.
- No interactive TUI or GUI viewer.

## User Stories

1. As an engineer reviewing a problem frame, I want a single command (`ariadne coverage <FRAME-id>`) that shows me the evidence coverage status of all claims and decisions, so that I can immediately identify gaps in empirical proof.
2. As a host agent, I want structured JSON output (`--format json`) classifying each subject as `supported`, `under_rung`, `open_request`, or `unknown_coverage`, so that I can prioritize verification actions.
3. As a reviewer, I want to see the required rung alongside the observed highest rung, so that I understand why an under-rung claim is insufficient.
4. As a system maintaining epistemic rigor, I want absent relations to be explicitly classified as `unknown_coverage` rather than presumed proof or disproof, preserving epistemic honesty.
5. As an orchestrator, I want coverage outputs to agree with continuation's evidence-blocking behavior where both apply, ensuring consistent diagnostics across projections.

## Implementation Decisions

- **Domain boundary (ADR-0018):** The coverage matrix is a pure, rebuildable Derived Projection of the canonical Epistemic Graph. It performs no disk writes, mutates no nodes or edges, and leaves workflow tracking to the host.
- **Engine interface (ADR-0017):** Expose `readCoverage(frameId: string): Promise<CoverageReport>` (single-argument signature, no `options` parameter) as a method on `EpistemicGraph` (implemented as `readClaimEvidenceCoverage(frameId: string)`).
- **Subject identification:** Reachable nodes from `FRAME` with types `CLM`, `HYP`, and `DEC` that are active (status is not `FALSIFIED`, `INVALIDATED`, `REMOVED`, `SUPERSEDED`, or `WAIVED`). Falsified claims leave the active subject list and are excluded from coverage.
- **Rung determination:** Follow ADR-0007 and existing `claimClassOf` logic from `src/gates/epistemic-gate.ts`. Default to Rung 1 if unspecified and unclassified.
- **Evidence resolution:** Traverse `supports` and `answers` edges, or resolve the result's `evidence_request` reference field (no third evidence relation exists in the schema). Follows the canonical Evidence Request Resolution rule: a live answering result with a falsifying verdict resolves the request at any rung; a live answering result with a supporting verdict resolves it only at or above the Rung Floor; an inconclusive result never resolves a request. Support requires `live AND SUPPORTED`; inconclusive results never count as support. The observed rung is `max(evidentiary_rung)` among live supporting evidence nodes.
- **Determinism:** Repeated reads on unchanged graph state return byte-identical JSON. Sorting of subjects is canonical (by subject ID).

## Verification Plan

- **Classification tests:** Unit and integration fixtures covering all 4 classification states (`supported`, `under_rung`, `open_request`, `unknown_coverage`).
- **Continuation agreement:** Fixture where continuation blocks on an under-rung or open evidence request verifies that the coverage projection identifies the exact same subject and missing obligation.
- **Falsification & guardrail tests:** Verify that:
  - Absent edges yield `unknown_coverage`, never `supported`.
  - Output contains no confidence/probability score fields.
  - Running coverage does not mutate graph journal or canonical records.
- **Architectural test:** `npm run test:arch` passes, confirming no engine-internal leakages or ADR violations.

## Comments

> *This was generated by AI during triage.*

Amended against shipped implementation:
- Corrected evidence-resolution wording: name relations that actually exist (`answers` edge and `evidence_request` field; dropped nonexistent legacy relations).
- Stated the canonical Evidence Request Resolution rule: a live falsifying answer resolves an Evidence Request at any rung, an inconclusive result never resolves a request, and a supporting result resolves only at or above the Rung Floor. Support requires `live AND SUPPORTED`.
- Updated subject identification filter: falsified claims leave the active subject list (falsified exclusion).
- Specified coverage read signature as single-argument `readCoverage(frameId)` with no options parameter.

