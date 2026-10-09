# Spec: Evidence Request Resolution

Status: resolved

Settles what closes an Evidence Request and makes every Derived Projection obey the same rule. Adheres to [ADR 0007](../../docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md), [ADR 0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md), and [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md). Uses the domain vocabulary from `CONTEXT.md` (Evidence Request, Evidence Result, Evidence Request Resolution, Rung Floor, Evidentiary Ladder, Derived Projection, Canonical Record, Continuation, Frame, Falsification, Transitive Invalidation, Test Seam).

## Problem Statement

An Evidence Request is designed to prove or falsify a specific claim, but the rule for closing one was never settled. Two projections each implement their own answer, and they disagree:

- The Continuation classifier counts a supported answer as closing the request but measures the Rung Floor against the highest rung of *any* answer, so a falsified high-rung result can make an under-rung request look satisfied. A mixed-verdict request (supported rung 3, falsified rung 8, required rung 5) is classified ready when no valid support clears the Rung Floor at all.
- The Claim/Evidence Coverage projection counts any non-falsified result as support, so an inconclusive benchmark at the required rung reports `status: "supported"` and closes the obligation while the Continuation still reports `blocked-evidence`.
- The two projections also link results to requests differently: one honours only `answers` edges, the other also honours the result's `evidence_request` reference field. The same graph can therefore yield two answers depending on which projection reads it.

A host agent resuming work cannot tell which source to trust, and a reviewer cannot tell whether "supported" means "backed by evidence" or "an inconclusive test was run".

## Solution

One rule — **Evidence Request Resolution** — governs whether an Evidence Request still needs evidence, and every projection consumes it:

- A **live** Evidence Result that answers a request with a **falsifying** verdict resolves it at **any** rung. Falsification is not rung-gated; a counterexample kills a claim regardless of the rigor tier at which it was found.
- A **live** Evidence Result with a **supporting** verdict resolves it only at or above the request's **Rung Floor**. This is the "reject any result that attempts to satisfy a request below the minimum rung" rule of ADR 0007, scoped to support.
- An **inconclusive** result never resolves a request. An unclear execution settles nothing.

Resolution settles the request, not the claim's support. Support is a separate notion: only live supporting evidence counts toward the observed rung and `status: "supported"`. A falsification resolves the obligation and cascades to the claim through Transitive Invalidation; it is not evidence *for* anything.

"Liveness" is one notion across projections: a result that is invalidated, removed, superseded, waived, stale, falsified, or awaiting revalidation resolves nothing and supports nothing. Linking is one notion: an `answers` edge or the result's `evidence_request` field, honoured identically by both projections.

## Gherkin Scenarios

```gherkin
Scenario: A falsifying answer resolves its Evidence Request at any rung
  Given an Evidence Request with a required rung of 5
  And a live Evidence Result with verdict FALSIFIED at rung 2 that answers it
  When the Continuation is built
  Then the request is not outstanding
  And the frame is not classified blocked-evidence

Scenario: An inconclusive answer never resolves its Evidence Request
  Given an Evidence Request with a required rung of 5
  And a live Evidence Result with verdict INCONCLUSIVE at rung 5 that answers it
  When the Continuation and the coverage report are built
  Then the request is outstanding in both
  And the coverage report does not claim status "supported"

Scenario: A mixed-verdict request stays blocked until valid support clears the floor
  Given an Evidence Request with a required rung of 5
  And a live Evidence Result with verdict SUPPORTED at rung 3 that answers it
  And a live Evidence Result with verdict FALSIFIED at rung 8 that answers it
  When the Continuation is built
  Then the request is outstanding with its under-rung diagnostic

Scenario: A falsification that does not answer the request leaves the Continuation unchanged
  Given an outstanding Evidence Request
  And a falsifier of an unrelated premise
  When the invalidation cascade runs
  Then the Continuation still reports blocked-evidence
  And the dependent decision is re-opened

Scenario: Coverage and Continuation agree on every authoring shape
  Given evidence linked to its request by an answers edge or by an evidence_request field
  When both projections are built
  Then they agree on whether the request needs more evidence
```

## User Stories

1. As a host agent, I want the coverage report and the Continuation to agree on whether an Evidence Request still needs evidence, so that my two sources of truth never contradict each other.
2. As a host agent, I want a live falsifying Evidence Result to resolve its Evidence Request at any rung, so that a Falsification is a resolution and not a lingering obligation.
3. As a host agent, I want a live supporting Evidence Result to resolve its request only at or above the Rung Floor, so that under-rung work is never mistaken for satisfaction.
4. As a host agent, I want an inconclusive Evidence Result never to resolve its request, so that an unclear test cannot close an obligation.
5. As a reviewer, I want the coverage report to claim support only from live supporting evidence, so that an inconclusive benchmark cannot read as "supported".
6. As a reviewer, I want the observed rung to reflect supporting evidence only, so that the reported rigor is the rigor that actually backs the claim.
7. As a reviewer, I want falsified claims out of the coverage subject list, so that the report never tells me to gather evidence for a dead hypothesis.
8. As a graph author, I want to link an Evidence Result to its request by an `answers` edge or by its `evidence_request` field, so that either authoring convention is honoured identically.
9. As a host agent, I want one liveness notion across projections, so that a stale result resolves nothing in one projection without silently resolving it in another.
10. As a host agent, I want the Continuation to keep reporting blocked-evidence when a falsifier attacks a premise instead of answering the request, so that the outstanding obligation is not papered over.
11. As a host agent, I want a Falsification that answers the request to lift the blocked-evidence classification, so that the Continuation moves when the epistemic work is genuinely done.
12. As a maintainer, I want the resolution rule in one shared place, so that the projections cannot drift apart again.
13. As a maintainer, I want the epistemic gate to keep judging evidence adequacy rather than closure, so that its diagnostics keep one meaning each.
14. As a future reader, I want the rule and its rejected alternatives recorded as an ADR, so that nobody "fixes" the asymmetry back into strict fail-closed.
15. As a CLI user, I want `ariadne coverage` and the Continuation output to name the same outstanding request, so that I never chase an obligation one projection says is open.
16. As a graph author, I want a resolved-by-falsification request to stop demanding evidence, so that the frontier lists only work that is still worth doing.

## Implementation Decisions

- **Evidence Request Resolution** is the glossary term and the normative rule: a live answering result with a falsifying verdict resolves the request at any rung; a live answering result with a supporting verdict resolves it only at or above the Rung Floor; an inconclusive result never resolves it.
- **Support** is `live AND SUPPORTED`. Inconclusive evidence contributes to neither the observed rung nor the `supported` classification. Falsified evidence is not support in any projection.
- **Live** means the result is not invalidated, removed, superseded, waived, stale, falsified, or awaiting revalidation. This is the evidence-validity set the coverage projection already uses; the continuation side currently omits the staleness entries, and that gap closes here.
- **Linking** accepts an `answers` edge from result to request or the result's `evidence_request` reference field. Both projections use one linking rule.
- The liveness, resolution, and linking predicates live in the graph domain layer as pure predicates — the layering precedent of the merge-contradiction predicates applies: pure node predicates belong in the domain layer, never in a projection.
- The continuation classifier and the coverage obligation computation consume those predicates; neither keeps a private verdict filter. The Rung Floor comparison is expressed once.
- The epistemic gate does **not** encode Resolution. Its verdict-agnostic diagnostics stay: `INSUFFICIENT_EVIDENCE` states a rung shortfall and does not claim the request is open, and `MISSING_EVIDENCE_RESULT` states absence. The gate judges evidence adequacy; the projections judge closure.
- Coverage subjects exclude falsified claims: falsified joins invalidated, removed, superseded, and waived outside the "active subject" set.
- The coverage status vocabulary is unchanged — `supported`, `under_rung`, `open_request`, `unknown_coverage` and no fifth value. A claim whose requests are all resolved without support falls through to `unknown_coverage` if it is still an active subject.
- No Release Compatibility ceremony: the package is at `0.2.0` with its packaging gates still open, so nothing is contracted yet. The tightening is recorded in the new ADR instead.
- Where this spec and the Claim/Evidence Coverage spec's "Evidence resolution" wording disagree, this spec is authoritative; that wording is corrected by the tracker-text ticket below.

## Testing Decisions

- Tests exercise external behaviour only, through the **Test Seam**: establish a Canonical Record (a graph), observe a Derived Projection (the Continuation or the coverage report). The shared predicates are internal and are never asserted on directly.
- What makes a good test here: one fixture graph with one specific answer shape, one assertion on the projection's classification or obligation field. The case matrix is the verdict-by-rung combinations: falsifying at any rung resolves; supporting at or above the Rung Floor resolves; supporting below does not; inconclusive at or above does not; liveness violations resolve nothing.
- Modules tested: the continuation classifier and the coverage projection, driven through the engine's public projection surface and cross-checked at the CLI acceptance layer.
- Prior art: the continuation suite's seed fixtures (under-rung and answered cases), the coverage suite's "ignores falsified and invalidated evidence" case, and the coverage-acceptance cross-projection agreement checks that already pin both projections to the same obligation.
- The mixed-verdict regression (supported rung 3 plus falsified rung 8 against a required rung 5) is mandatory — it is the reported defect.
- A field-linked fixture must accompany every edge-linked fixture in the agreement checks, so the two authoring shapes cannot diverge unnoticed.

## Out of Scope

- Encoding Resolution in the epistemic gate's diagnostics.
- New coverage status values or changes to the coverage report's data shape.
- Per-obligation diffs in the resume briefing (change detection by digest only).
- Git-based history point locators in the decision/support delta projection.
- Creating an `evidenced_by` relation — it does not exist and is not being added.
- An `options` parameter on the coverage read; the signature stays single-argument.
- Prioritising or implementing the unrelated ready-for-agent backlog.

## Implementation Tickets

- `01-shared-evidence-predicates-and-resolution-aware-continuation`
- `02-coverage-report-follows-resolution-and-strict-support`
- `03-falsification-demo-answering-shape-fixture`
