# Spec: Validated Learning Projection

Status: ready-for-agent

Implements [Rationale 10](../../docs/research/epistemic-focus-improvements/10-validated-learning-projection.md) and promotes [candidate issue 10](../epistemic-focus-improvements/issues/10-validated-learning-projection.md). Adheres to [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR 0007](../../docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md), and [ADR 0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md). Uses the domain vocabulary from `GLOSSARY.md` (Derived Projection, Decision Scope, Evidentiary Ladder, Potentially Stale Support, Canonical Record).

## Problem Statement

A host agent starting related work can reuse a well-supported decision only if it finds that decision together with the evidence that justified it and a signal that the evidence is still current. Ariadne records decisions, evidence, support relations, and source freshness, but exposes them as separate projections (`coverage`, `freshness`, `node`). No single read shows the decisions that are both live and supported, what supports each one, and whether that support still matches its declared sources. Copying conclusions into prose loses the canonical pointers and turns a lesson into a memory of conclusions stripped of the facts that made them valid.

## Solution

A read-only, FRAME-scoped Derived Projection — `ariadne learning <FRAME-id>` — that exports each live decision whose evidence coverage is `supported` as a lesson. Each lesson carries the decision's canonical id, statement, decision scope, status, and the supporting evidence ids with verdict, rung, and source freshness. Markdown is the default human-readable form; `--format json` emits a deterministic schema. Stale support keeps the lesson but marks it `stale` with `requires_revalidation` and the changed source paths. Unknown source identity is reported as `unknown`, never as fresh.

## User Stories

1. As a host agent starting a related task, I want to list the supported decisions under a FRAME root, so that I can reuse settled knowledge instead of re-deriving it.
2. As a host agent, I want every exported lesson to cite the canonical decision id, so that I can retrieve the full record.
3. As a host agent, I want each lesson to cite the supporting evidence ids and verdicts, so that I can judge the strength of the claim before relying on it.
4. As a reviewer, I want the decision scope and status on each lesson, so that I know where the decision applies and whether it is locked or provisional.
5. As a reviewer, I want lessons whose evidence no longer matches its declared sources to be marked stale, so that I do not treat outdated support as current.
6. As a reviewer, I want stale lessons to list the concrete source paths that changed, so that I know what to revalidate.
7. As a host agent, I want evidence with no declared source identity reported as unknown rather than fresh, so that absence of proof is not mistaken for proof.
8. As a maintainer, I want decisions with no live support omitted from the export, so that the artifact contains only validated lessons.
9. As a maintainer, I want an explicit summary when nothing qualifies, so that an empty result is distinguishable from a failure.
10. As a tool integrator, I want a stable JSON form, so that another program can consume lessons without parsing prose.
11. As a tool integrator, I want deterministic ordering, so that repeated runs over an unchanged graph produce identical output.
12. As a security-conscious operator, I want the command to be strictly read-only, so that exporting lessons cannot mutate canonical history or authorize a decision.
13. As a maintainer of the epistemic model, I want the projection to reuse the existing coverage and freshness rules, so that "supported" and "fresh" have one definition each.
14. As an operator on a non-default workspace, I want to select the storage root, so that the command behaves like the other read projections.

## Implementation Decisions

- A new pure projection lives in the Epistemic Graph Engine: `readValidatedLearning(graph, frameId, currentObservations)` returns a report. It is exposed through the existing public read surface of the engine (ADR 0017). No new mutation or storage surface is introduced.
- Selection reuses the claim/evidence coverage projection: only `DEC` subjects with coverage status `supported` become lessons. Inactive, waived, superseded, and under-rung decisions are excluded, and the coverage rules are not duplicated.
- "Decision scope" is metadata: the `decision_scope` field is copied when present and never used as a filter. The FRAME root is the selection boundary.
- "Live" decisions and "live" evidence use the existing domain predicates that coverage and freshness already use; the projection does not invent a parallel notion of liveness.
- Evidence freshness comes from the existing source-freshness projection for the same FRAME, keyed by evidence id. The CLI supplies current source observations by reading the working tree, as `ariadne freshness` does; the domain function stays pure.
- Lesson freshness is the worst state among its supporting evidence (`stale` over `unknown` over `current`). `requires_revalidation` is true when any supporting evidence requires it.
- A stale lesson remains in the export with the changed source paths. No falsifier link is fabricated, because a digest mismatch is not a falsification record.
- The JSON schema is `frame_id`, `lessons[]`, and `summary`. Each lesson has `decision_id`, `statement`, `decision_scope`, `status`, `coverage`, `freshness`, `requires_revalidation`, and `evidence[]`. Each evidence entry has `evidence_id`, `verdict`, `rung`, `freshness`, `requires_revalidation`, and `sources[]`. The summary carries the reachable decision count, coverage counts, and freshness counts.
- Markdown renders one section per lesson: decision id and statement as the heading, scope and status as metadata, evidence as a list with verdict, rung, and freshness, changed paths for stale support, and a final summary. Zero lessons prints an explicit "No validated lessons" line plus the summary.
- The CLI is `ariadne learning <FRAME-id> [--storage <path>] [--format (json|markdown)]`. Markdown is the default. An unknown FRAME fails closed the way the coverage command does.
- Ordering is deterministic: lessons by decision id, evidence by evidence id, sources by path.
- The projection is strictly read-only: it writes no files, appends no journal records, and grants no authority to act on a decision.
- No new ADR is needed: the feature follows ADR 0018 (derived projection, host-owned memory), ADR 0007 (evidentiary ladder), and ADR 0017 (engine-only imports).

## Testing Decisions

- Test external behavior only: the public engine read method and the CLI command. Do not assert private helpers or storage internals.
- One seam: `EpistemicGraph.readValidatedLearning(frameId, observations)` using in-memory graphs, as in the coverage engine tests. The CLI is covered through `runCli` against a seeded temporary workspace, as in the coverage and delta CLI tests.
- Fixtures must cover: a supported live decision; an unknown-coverage decision; an under-rung decision; a superseded or waived decision; a stale source; an unknown source identity; a decision with `decision_scope`; and an empty frame.
- Determinism test: two runs over an unchanged graph and observations produce byte-identical output.
- Read-only test: running the command adds no files and no journal records.
- Behavioral scenarios, mapped to CLI tests:

```gherkin
Feature: Validated learning projection
  Scenario: Export a supported decision
    Given a FRAME root with a live DEC supported by SUPPORTED evidence at the required rung
    When the host runs "ariadne learning <FRAME-id>"
    Then one lesson is printed for that decision
    And it cites the decision id, evidence id, and declared source paths

  Scenario: Omit an unsupported decision
    Given a FRAME root whose DEC has no live supporting evidence
    When the host runs "ariadne learning <FRAME-id>"
    Then no lesson is printed for that decision
    And the summary reports it as unknown_coverage

  Scenario: Mark stale support
    Given a supported decision whose evidence declares a source with a mismatched digest
    When the host runs "ariadne learning <FRAME-id>"
    Then the lesson is printed with freshness "stale" and requires_revalidation
    And it lists the changed source path

  Scenario: Preserve unknown source identity
    Given a supported decision whose evidence declares no sources
    When the host runs "ariadne learning <FRAME-id> --format json"
    Then the lesson reports freshness "unknown" and an empty sources list

  Scenario: Explain an empty result
    Given a FRAME root with no supported decisions
    When the host runs "ariadne learning <FRAME-id>"
    Then the command exits 0
    And the summary reports zero lessons and coverage counts
```

- Prior art: the coverage engine and CLI suites, the source-freshness suite, and the delta CLI suite.

## Out of Scope

- Vector stores, embeddings, retrieval services, ranking, or automatic context injection.
- General chat memory or a second authoritative ledger.
- Authorizing, reopening, or superseding decisions from the export.
- Persistent lesson files or regeneration hooks in `merge-sync`.
- Grouping lessons by decision scope.
- Exporting `VAL-SELECT`, `CLM`, or `HYP` nodes.
- Listing falsified or inconclusive evidence in a lesson.
- Whole-graph export without a FRAME root, and cross-frame deduplication.
- Writing new source bindings or crawling sources.
- Changing coverage, freshness, delta, or gate behavior.

## Further Notes

- Current workspace reality: the active storage graph contains one FRAME, one DEC with unknown coverage, and two evidence results without source bindings. The first live run will legitimately export zero lessons; the empty-result summary is the expected demonstration until the graph accumulates supported decisions.
- The older graph under `.ariadne/` is not the active storage root; counts quoted from it must not be used as acceptance evidence.
- Candidate issue 10 remains the historical input. This spec is the canonical artifact for implementation.
- The `lessons/` directory at the repository root contains teaching pages and is unrelated to this projection. The projection is named "learning" to avoid that collision.
