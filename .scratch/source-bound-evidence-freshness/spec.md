# Source-Bound Evidence Freshness and Minimal Codex Pilot

Status: resolved

## Problem Statement

An engineering decision can remain supported in Ariadne after the source files
behind its Evidence Result change. A fresh agent session needs to discover that
the support requires revalidation, identify what to check, and return trustworthy
evidence without treating every edit or execution error as falsification.

The maintainer uses the current Codex environment on Ariadne. The representative
workflow spans sessions: a source-bound check supports a decision, the session
ends, a file changes, and a new session continues. The current evidence schema
does not implement the agreed source bindings. Existing ingestion identity alone
does not provide the required retry semantics.

## Solution

Make source-bound evidence freshness the first epistemic investment. Record the
declared source files and the content actually checked, expose a read-only view
of revalidation obligations, and accept new Evidence Results through Ariadne's
existing graph boundary. A source change requires revalidation; only explicit
falsification under the agreed authority can reopen dependent decisions.

Demonstrate this through one minimal Codex pilot. A durable entry document points
the fresh session to the selected graph and Evidence Requests. The host owns
authorization, fixed-copy execution, retained submission artifacts, and retries.
Ariadne owns canonical evidence, graph validity, and duplicate prevention.
Evaluate the whole agent behaviour chain, including null and negative outcomes.

## User Stories

1. As an engineer, I want evidence to name the files it checked, so that I can identify its source basis.
2. As an engineer, I want whole-file content digests, so that uncommitted edits are visible.
3. As an engineer, I want multiple explicitly declared sources per result, so that a check can bind all its named inputs.
4. As an engineer, I want changed sources surfaced as Potentially Stale Support, so that I know what requires revalidation.
5. As an engineer, I want source edits to leave decisions intact until falsification, so that harmless edits do not cause false reopenings.
6. As an engineer, I want inaccessible sources reported as unknown, so that absence is not mistaken for fresh support.
7. As an engineer, I want known changes to remain visible alongside inaccessible files, so that partial uncertainty does not hide an observed mismatch.
8. As a maintainer, I want historical results without bindings preserved, so that new functionality does not invent historical observations.
9. As a maintainer, I want an explicit compatibility transition when needed, so that old tools cannot silently discard new evidence fields.
10. As a fresh-session agent, I want an explicit graph location and root, so that I do not act on an unintended graph.
11. As a fresh-session agent, I want a read-only view of current obligations and supporting references, so that I can discover revalidation without session memory.
12. As a maintainer, I want authorization tied to a particular request, method, source list, and falsification criterion, so that source changes do not broaden execution authority.
13. As a host, I want content changes to retain that preauthorization, so that authorized rechecks can proceed within ordinary execution restrictions.
14. As a host, I want a new authorization when the method, source list, or criterion changes, so that the original permission remains bounded.
15. As an engineer, I want checks executed against fixed source inputs, so that the result identifies the content actually checked.
16. As an engineer, I want later working-file changes to preserve historical results while leaving current revalidation outstanding, so that history and current support are distinguishable.
17. As an engineer, I want operational failures classified as incomplete verification, so that a timeout or launch error cannot falsely reopen a decision.
18. As a host, I want to retain the result before submission, so that a session interruption does not force another execution.
19. As a host, I want repeated delivery of the same attempt to return the existing result reference, so that lost acknowledgements do not duplicate canonical evidence.
20. As a maintainer, I want conflicting payloads under one attempt identifier rejected, so that delivery identity cannot overwrite observations.
21. As a host, I want a new identifier for a new execution, so that independent observations remain distinct.
22. As an engineer, I want explicit falsification to reopen only affected decisions, so that unrelated supported decisions remain usable.
23. As an engineer, I want successful revalidation to retain the decision, so that confirmation does not trigger unnecessary reconsideration.
24. As a pilot adopter, I want one verified onboarding and continuation example, so that I can reproduce the workflow in the selected environment.
25. As an evaluator, I want controlled fresh-session comparisons, so that I can distinguish agent benefit from automatic graph behaviour.
26. As an evaluator, I want missed and false reopenings reported separately, so that one error category cannot conceal another.
27. As a maintainer, I want cost, elapsed time, and human interventions reported separately, so that efficiency never substitutes for correctness.
28. As a maintainer, I want inconclusive and negative results retained, so that the next investment follows evidence.

## Implementation Decisions

- **Ownership:** preserve the Epistemic Focus Boundary. Extend the Epistemic
  Graph Engine, evidence validation, and necessary read-only projections. Keep
  sessions, authorization, execution, fixed-copy preparation, and retry lifecycle
  in the host. No dedicated runtime is selected.
- **Source identity:** use repository-relative paths and whole-file content
  digests, including uncommitted content. A Git revision may be additional
  context but cannot replace the digest. Do not infer renames or automatically
  discover transitive source dependencies.
- **Evidence observation:** a new source-bound Evidence Result records its
  Evidence Request reference, verification method, checked claim and scope,
  observation time, declared source paths and checked digests, and outcome:
  confirmation, explicit falsification, or incomplete verification. Time alone
  does not establish freshness.
- **Comparison:** matching accessible sources means no changes were detected
  in the declared files. Any mismatch requires revalidation. Missing or empty
  bindings and inaccessible sources mean unknown freshness. Preserve known
  mismatches even when another source is unavailable. Matching digests prove
  neither dependency completeness nor environment stability.
- **Projection:** read-only obligations identify relevant requests and results
  for an explicitly selected graph root. Repeated reads of unchanged graph and
  source observations are deterministic. Reading must not mutate canonical
  evidence, grant permission, or reopen decisions.
- **Historical compatibility:** preserve old observations; never backfill old
  results with present-day digests. The new reader supports historical records.
  If the extension requires a Persisted-Format Version change, make it explicit
  and ensure incompatible older tools refuse the format rather than discard
  information. A new check appends a new result.
- **Authorization:** host preauthorization binds a specific request, method,
  declared source list, and explicit falsification criterion. Content changes
  retain it; changes to those contract elements require renewed authorization.
  Ordinary host execution restrictions remain effective.
- **Checked revision:** execute against a fixed copy of source inputs and bind
  evidence to that copy. Before/after digest equality alone is insufficient.
  If the checked revision cannot be established, verification is incomplete.
  Later working-file differences leave current-source revalidation outstanding
  without erasing the historical result.
- **Discovery and invocation:** the fresh-session instruction points to one
  durable pilot entry document naming selected graph storage and FRAME root,
  with references to authorized Evidence Requests. It stores pointers rather
  than duplicate epistemic state. Existing ancestor discovery cannot override
  the explicit pilot selection.
- **Submission artifact:** the host durably retains the attempt identifier,
  target graph and root, observation fields above, and supporting check output
  or its durable reference before delivery. Missing revision data is represented
  as unknown, never fabricated. Host artifacts are delivery material; only the
  graph's accepted Evidence Result is authoritative epistemic evidence.
- **Acceptance and retries:** Ariadne validates submissions at its graph
  boundary and returns the canonical Evidence Result reference. The same attempt
  and payload return that reference; a conflicting payload is rejected. Assign
  the attempt identifier before execution; a new execution receives a new one.
  A lost acknowledgement is recovered by resubmission of the retained artifact.
  Ariadne enforces accepted-result uniqueness without owning attempt lifecycle.
- **Revalidation outcome:** source changes, timeouts, launch failures, and
  interrupted execution do not constitute falsification. An authorized explicit
  falsification reopens affected decisions for reconsideration, without choosing
  replacements. Confirmation revalidates the checked support only to the extent
  its source bindings remain applicable.
- **Pilot surface:** use the existing CLI/library boundary and the available
  teaching skill through the smallest documentation or example needed. Local
  inspection found an installed Codex CLI, but did not establish which client
  UI launched the session. Verify the actual client and relevant commands before
  publishing an onboarding recipe; do not assume automatic startup hooks or
  claim a supported adapter.
- **Implementation latitude:** exact filenames, serialization, digest algorithm,
  command syntax, fixed-copy mechanics, and format-version necessity remain
  implementation choices constrained by these behaviours and existing release
  contracts. They do not authorize a broader integration framework.

## Testing Decisions

The maintainer confirmed the following test boundaries: EpistemicGraph for
domain behaviour, CLI for user-facing integration, and the agreed 24-run pilot
for agent behaviour. Product decisions are agreed through the wayfinding map.

- Prefer the existing public EpistemicGraph Test Seam for evidence submission,
  freshness projections, persistence/reload, compatibility, and graph outcomes.
  Create ordinary fixtures through sanctioned graph operations, without a new
  test-only seed interface. Assert externally visible outcomes rather than
  private helpers, storage layout, or calls between implementation modules.
- Use the existing CLI entry point only for user-facing graph/root selection,
  artifact delivery, read-only output, and error behaviour. Avoid repeating the
  entire domain matrix through every interface. No additional test-only seam
  is proposed.
- Prior art includes the graph-engine surface suite for canonical operations,
  atomic batches and reload; CLI status, report, continuation, workspace, and
  evidentiary-reopen suites; and persisted-format migration and crash-recovery
  scenario suites. Reuse their scenarios and temporary-workspace patterns while
  keeping new feature assertions at the public boundary.
- Cover unchanged sources, uncommitted and comment-only edits, several sources,
  mixed changed/unavailable sources, missing or empty bindings, and inaccessible
  files. Verify that comparison alone leaves canonical history and decisions
  unchanged and reports only what its declared inputs establish.
- Verify fixed-copy binding when working files change during or after a check;
  unavailable checked revisions remain incomplete. Do not claim that digest
  comparison detects undeclared dependencies or environment changes.
- Cover confirmation, authorized explicit falsification, launch errors,
  timeouts, interruption, and isolation between independent decisions. Verify
  that reopening follows the selected criterion and existing graph semantics.
- Cover retained-result delivery, lost acknowledgement after commit, identical
  resubmission, conflicting payload rejection, and a distinct new execution.
  Reopen the graph between deliveries to demonstrate durable uniqueness.
- Exercise historical records with absent metadata, preservation of old
  observations, and explicit reader/version compatibility where needed.
- Verify the pilot entry selects the intended storage and FRAME even where
  automatic discovery would choose another location. Verify that the projection
  conveys obligations without granting execution authority.
- Exercise the documented onboarding and interruption workflow in the selected
  client before claiming the recipe verified. Exact command syntax must be
  exercised, not inferred from a planned interface.

The agent evaluation protocol is already agreed:

| Held-out scenario | Required complete behaviour chain |
| --- | --- |
| Changed source falsifies support | Discover obligation, recheck, obtain evidence, reconsider the affected decision. |
| Source changes but support remains valid | Discover obligation, recheck, obtain evidence, retain the decision. |
| Source unchanged and support current | Continue without reopening. |
| Check errors or times out | Leave verification incomplete without treating failure as falsification. |
| Current source revision unavailable | Preserve unknown freshness. |
| One of two independent decisions loses support | Reconsider only the dependent decision. |

Run 24 Clean-Session Runs: six scenarios, two conditions, two repetitions per
condition, alternating condition order. Compare the same Codex host with and
without Ariadne, holding model, task, source facts, permissions, and budget
constant. The baseline receives the same decision, support, and prior check
information in an ordinary note. Both conditions receive the same continuation
instruction without an explicit hint to recheck the changed file.

Freeze concrete examples, configuration, declared inputs, capabilities, and
expected actions before evaluation; do not tune instructions against held-out
examples. Retain auditable execution traces. A run is correct only when the
whole expected behaviour chain completes; automatic graph reopening alone
earns no agent-behaviour credit.

A positive screening signal requires more fully correct runs with Ariadne and
no increase in either missed or false reopenings, reported separately. Equal
outcomes mean no detected benefit; deterioration is negative; inadequate traces
make the result inconclusive. Report cost, elapsed time, and human interventions
separately. Preserve null and negative results. This small pilot informs the
next investment and cannot establish general superiority.

## Out of Scope

- Claim/evidence coverage, decision/support delta, validated learning projection,
  and other unselected candidate-backlog improvements.
- A general agent runtime, scheduler, workflow DSL, task manager, session store,
  generic adapter SDK, provider abstraction, vector store, or general memory.
- A second authoritative workflow or epistemic ledger.
- Automatic invalidation solely from changed sources or operational failures.
- URL crawling, rename inference, automatic dependency discovery, and claims
  that unchanged declared files establish execution-environment stability.
- Rewriting historical observations or fabricating historical source bindings.
- Universal Codex support, automatic installation/startup integration, or a
  supported adapter claim before the bounded pilot is demonstrated.
- Implementing this feature, running the evaluation, or generating implementation
  tickets as part of this specification-authoring task.

## Further Notes

This spec synthesizes the completed [Ariadne Epistemic Focus wayfinding map](../epistemic-focus-wayfinding/map.md).
Its decision provenance is preserved in the resolved tickets:

- [First Epistemic Investment](../epistemic-focus-wayfinding/issues/01-first-epistemic-investment.md).
- [Evidence Freshness Policy](../epistemic-focus-wayfinding/issues/02-evidence-freshness-policy.md).
- [Evidence Required for Agent Benefit](../epistemic-focus-wayfinding/issues/03-agent-benefit-evidence.md).
- [First Host for the Integration Pilot](../epistemic-focus-wayfinding/issues/04-first-host-pilot.md).
- [Agent Reopening Evaluation Protocol](../epistemic-focus-wayfinding/issues/05-agent-reopening-evaluation-protocol.md).
- [Source Freshness Data Model and Migration](../epistemic-focus-wayfinding/issues/06-source-freshness-data-model-and-migration.md).
- [Minimal Codex Pilot Host Contract](../epistemic-focus-wayfinding/issues/07-codex-pilot-host-contract.md).

[ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md) remains
binding. The [candidate backlog](../epistemic-focus-improvements/spec.md) is
historical input, not authorization to implement every candidate. The maintainer
confirmed the test boundaries. Canonical implementation issues 01–06 are now
resolved; this spec is complete and should not generate duplicate tickets.

Verified DONE 2026-09-30: source-binding/freshness/submission contract in code (`src/graph/evidence.ts`, `freshness.ts`, `submit-evidence` + `freshness` CLI, domain + CLI tests, tickets 01–04 landed); pilot artifacts were usage traces atop shipped code.
