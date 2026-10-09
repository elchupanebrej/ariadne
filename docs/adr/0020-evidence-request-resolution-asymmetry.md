# Evidence Request Resolution Asymmetry

**Status: accepted.**

Ariadne defines the lifecycle and closing rules for an Evidence Request (`EVDREQ-`) through an epistemically asymmetric model: falsifying evidence resolves a request at any Evidentiary Ladder rung, while supporting evidence resolves it only when meeting or exceeding the declared Rung Floor (`minimum_rung` / `required_rung`). Inconclusive or non-live evidence never resolves an Evidence Request.

## Context and Decision

An Evidence Request (`EVDREQ-`) formalizes the epistemic contract for proving or falsifying an assumption, claim, or hypothesis. When evaluating whether an Evidence Request is closed or resolved by candidate Evidence Results (`EVD-`), our evaluation model must handle different verdicts (`SUPPORTED`, `FALSIFIED`, `INCONCLUSIVE`) and varying degrees of empirical rigor across the 10-rung Evidentiary Ladder.

We established the following resolution asymmetry:

1. **Live Falsifying Answer Resolves at Any Rung**:
   A live Evidence Result that answers an Evidence Request with a `FALSIFIED` verdict definitively resolves the request at any rung. Falsification is logically definitive: a reproducible counterexample refutes an assumption immediately. Trapping falsification behind an artificial rung threshold would force engineering into false rigor and delay recognizing invalid paths.

2. **Live Supporting Answer Resolves Only at or Above Rung Floor**:
   A live Evidence Result that answers an Evidence Request with a `SUPPORTED` verdict resolves the request only if its rung meets or exceeds the Rung Floor (`minimum_rung` / `required_rung`). Affirmative verification carries an inductive burden: lower-tier evidence (such as static analysis or isolated unit mocks) cannot satisfy an obligation contracted for higher empirical rigor (such as integration testing or real-world observability).

3. **Inconclusive Answers Never Resolve**:
   An inconclusive answer (`INCONCLUSIVE` verdict) provides neither refutation nor adequate affirmative verification, and thus never resolves the request.

4. **Non-Live Evidence Never Resolves**:
   Stale, invalidated, tombstoned, waived, or superseded evidence never resolves the request. Only evidence qualifying as live under `isLiveEvidence` participates in resolution evaluation.

5. **Epistemic Gate Deliberately Does Not Encode Resolution**:
   The epistemic gate (`ariadne gate`) checks graph invariants and monotonicity (e.g., cycle avoidance, valid schema fields, absence of broken references). It deliberately does not encode dynamic query-level resolution or block merges based on unresolved Evidence Requests directly. Epistemic gates remain neutral with respect to resolution; resolution is an epistemic evaluation concern projected by `status`, `continuation`, and `coverage`. Merges and graph updates proceed without obstruction, while unresolved requests surface in domain projections to guide ongoing inquiry.

6. **Zero Release-Compatibility Ceremony at Pre-1.0**:
   Current package version is 0.x (pre-1.0). Consequently, breaking schema or algorithmic changes do not require multi-version deprecation ceremonies or backward-compatibility migrations.

## Considered Options

- **Strict Fail-Closed**: Rejected. Under strict fail-closed, any evidence result that fails to clear the Rung Floor (regardless of whether it is supporting or falsifying) would be rejected from resolving the request. This was rejected because falsification is logically definitive; requiring a high experimental rung to notice an outright refutation traps engineering in false rigor. Any valid, live counterexample definitively refutes the hypothesis.
- **Symmetric Rung-Gating**: Rejected. Imposing identical rung thresholds on both `SUPPORTED` and `FALSIFIED` verdicts treats affirmative proof and refutation as symmetrical operations. This was rejected because equating evidentiary burdens violates the fundamental Popperian asymmetry; refuting an assumption only needs a reproducible counterexample, whereas affirmative verification requires meeting the pre-agreed methodological rigor floor.
- **Ungated Closure**: Rejected. Permitting any answering evidence (such as low-rung support or inconclusive runs) to close an Evidence Request regardless of rigor. This was rejected because allowing any answering evidence (even low-rung support or inconclusive runs) to resolve the request eviscerates the Rung Floor.

## Consequences

- Projections such as `readCoverage` (`ariadne coverage`), `continuation`, and `status` evaluate resolution deterministically through the pure domain predicates `isEvidenceRequestResolved` and `evidenceResolvesRequest`.
- Mixed-verdict scenarios require affirmative support to clear the Rung Floor before the request is resolved.
- Graph storage and `ariadne gate` maintain their lightweight, monotonic nature without coupling git merge blocking to active empirical exploration.
- The glossary entry in `CONTEXT.md` explicitly defines live evidence, enumerating non-live states (`tombstoned`, `invalidated`, `removed`, `superseded`, `waived`, `stale`, `falsified`, or awaiting revalidation/revaluation) in alignment with `isLiveEvidence`.
