# Spec: Decision/Support Delta Projection

Status: resolved

Implements the Decision/Support Delta capability charted in [Wayfinder Map](./map.md), fulfilling [Rationale 08](../../docs/research/epistemic-focus-improvements/08-decision-support-delta.md) and adhering to [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md) and [ADR 0017](../../docs/adr/0017-engine-only-imports.md). Uses the domain vocabulary from `CONTEXT.md` (Derived Projection, Decision/Support Delta, Canonical Record).

## Problem Statement

Ariadne's append-only canonical journal records fine-grained epistemic history (evidence additions, falsification cascades, supersessions, and waivers). However, reviewers and autonomous agents currently have no native way to compare two explicit points in graph history to answer semantic questions:
- What new evidence arrived since a previous review?
- What foundational assumptions were falsified, and which decisions were reopened as a result?
- Which decisions were superseded or waived?
- Which downstream claims and decisions are now invalidated or require review?

Today, human reviewers must manually diff raw `GRAPH.jsonl` lines or re-inspect the entire graph. Tools like `git diff` only reflect text changes without epistemic semantics (e.g., they cannot compute transitive invalidation paths or distinguish between a non-breaking note update and a falsifying evidence verdict).

## Solution

Provide a deterministic, read-only Derived Projection — `ariadne delta <from> [<to>]` — that computes a semantic delta between two explicit journal history points.

The projection:
1. Resolves history point locators (journal sequence integers or SHA-256 payload digests) without requiring git.
2. Replays the append-only journal in memory to reconstruct graph states at points `<from>` and `<to>` in a single pass.
3. Classifies changes into five typed sections:
   - **`evidence`**: Added, removed, or updated evidence nodes (observed digest, verdict, source).
   - **`support`**: Added or severed epistemic relationships (`supports`, `falsifies`, `answers`, `supersedes`).
   - **`decisions`**: Lifecycle transitions (`ACCEPTED`, `SUPERSEDED`, `WAIVED`, `FALSIFIED`, `RE-OPENED`, `NEEDS_REVIEW`).
   - **`downstream_impact`**: Transitive dependency traversal identifying downstream nodes affected by changed evidence or invalidated support, including the causal reason.
   - **`obligations`**: Changes in unresolved evidence requests and source-bound freshness status.
4. Preserves boundary-aware scoping: optional `--root <FRAME-id>` or `--node <id>` scopes output to a problem tree while preserving external falsifications that reach the scoped entity.
5. Emits concise human-readable Markdown by default and machine-readable JSON via `--format json`.

## Gherkin Scenarios

### Scenario 1: Falsification cascade delta between two journal sequences
```gherkin
Given a canonical graph at sequence 4 with an accepted decision DEC-1 supported by hypothesis HYP-1
When a falsifying evidence record EVD-1 is appended at sequence 5, marking HYP-1 FALSIFIED and DEC-1 RE-OPENED
And the user runs "ariadne delta 4 5 --format json"
Then the output contains:
  | section           | item   | details                                                      |
  | evidence.added    | EVD-1  | verdict: falsified                                           |
  | decisions.changed | DEC-1  | previous_status: ACCEPTED, current_status: RE-OPENED         |
  | downstream_impact | DEC-1  | reason: invalidation_cascade, root_cause: EVD-1              |
And the exit code is 0
```

### Scenario 2: Defaulting to latest sequence
```gherkin
Given a canonical graph with 10 committed journal records
When the user runs "ariadne delta 7"
Then the command compares sequence 7 to sequence 10
And the exit code is 0
```

### Scenario 3: Scoped query preserving external falsification
```gherkin
Given a frame FRAME-1 containing decision DEC-1 depending on shared assumption ASM-COMMON
And ASM-COMMON is defined outside FRAME-1
When evidence EVD-EXT arrives falsifying ASM-COMMON
And the user runs "ariadne delta 10 12 --root FRAME-1"
Then downstream_impact includes DEC-1 with reason "invalidation_cascade" via ASM-COMMON
```

### Scenario 4: Invalid history points fail closed
```gherkin
Given a canonical graph with 5 journal records
When the user runs "ariadne delta 4 99"
Then the command exits with code 1
And prints a diagnostic with code "INVALID_HISTORY_POINT"
And the workspace and graph files remain byte-for-byte unchanged
```

## User Stories

1. As a reviewer reviewing a pull request or branch update, I want to compare the starting and ending journal sequences, so that I can see the exact epistemic changes introduced by the branch.
2. As an autonomous agent resuming work, I want to query `ariadne delta <last_seen_seq>`, so that I know what evidence or decisions changed since my last session.
3. As a developer, I want to supply record SHA-256 digests when sequence numbers are not immediately at hand, so that I can compare known checkpoints flexibly.
4. As an engineer auditing a specific feature frame, I want to run `ariadne delta <from> --root FRAME-1`, so that I see only changes relevant to that frame without noise from unrelated components.
5. As a reviewer auditing an external falsification, I want the scoped delta to retain external evidence changes that break my scoped frame, so that I am never blinded to external invalidations.
6. As a CI check, I want deterministic JSON output with clear exit codes, so that automated pipelines can enforce epistemic review gates.

## Implementation Decisions

- **Product boundary (ADR 0018):** Strictly a Derived Projection. Zero write mutations to `GRAPH.jsonl` or workspace. No persistence of review cursors, approvals, or reviewer assignment states.
- **Engine seam (ADR 0017):** The capability is implemented in `src/graph/` and exposed via the `EpistemicGraph` public class (e.g. `graph.computeHistoryDelta(options)`).
- **History coordinates:**
  - Integer sequence numbers (`1..N`) are canonical.
  - SHA-256 `payloadDigest` hex strings (or unique 8+ character prefixes) are resolved against the journal index.
  - If `<to>` is omitted, default to the latest sequence in the journal.
  - If `from > to`, throw `AriadneError("INVALID_HISTORY_POINT", "Start sequence must be <= end sequence")`.
- **Replay strategy:**
  - Read `GRAPH.jsonl` under root read lock (`withRootLock`).
  - Single-pass replay: replay records 1..`from` to construct `Graph A`. Clone in-memory state. Replay records `from + 1`..`to` on the clone to construct `Graph B`.
  - In-memory diff compares nodes, edges, and statuses between `Graph A` and `Graph B`.
  - Transitive downstream impact is calculated using reverse topological traversal on `Graph B`.
- **Zod Schema:** Define `DecisionSupportDeltaSchema` in `src/graph/domain.ts` or `src/graph/delta-projection.ts`, ensuring strict type validation and JSON serializability.
- **CLI Command:**
  - Add `src/cli/commands/delta.ts`.
  - Signature: `ariadne delta [options] <from> [to]`.
  - Options: `--from <point>`, `--to <point>`, `--root <FRAME-id>`, `--node <id>`, `--format <text|json>`.
- **Formatting:**
  - Text format: Clean Markdown with summary line, table of node status changes, and list of affected downstream obligations.
  - JSON format: Matches `DecisionSupportDeltaSchema`.

## Testing Decisions

- **Test Seam:** Exercise through `runCli` end-to-end tests with temporary workspaces and real persisted journals, matching prior art in `evidentiary-reopen.test.ts` and `freshness-command.test.ts`.
- **Unit/Domain test:** Direct invocation of `EpistemicGraph.computeHistoryDelta()` asserting the exact typed structure.
- **Scenarios covered:**
  1. Additive changes: new claims, hypotheses, evidence without invalidation.
  2. Falsification cascade: evidence falsifies an assumption, causing transitive reopen of decisions.
  3. Supersession & waiver: old decision marked `SUPERSEDED`, new edge `supersedes` added, dependents marked `NEEDS_REVIEW`.
  4. Scoped filtering: `--root` filtering ignores unrelated subtrees but includes external invalidations propagating into the root.
  5. Error cases: non-existent sequences, non-existent digests, reversed sequences (`from > to`), non-existent root id.
  6. Idempotence & determinism: multiple consecutive runs produce byte-identical JSON.
- **Architecture test:** Must pass `npm run test:arch` without violating engine-only imports.

## Out of Scope

- Review workflow engine, approval state tracking, or reviewer assignments (host responsibility).
- Automatic decision mutation or graph repairs triggered by running delta.
- Terminal UI (TUI) or web diff viewer.
- Arbitrary textual git diffing of files outside Ariadne's graph storage.

## Implementation Tickets

1. [Minimal End-to-End Sequence Delta](issues/06-minimal-end-to-end-sequence-delta.md) (`06`) — Unblocked.
2. [Full Domain Taxonomy and Invalidation Cascade](issues/07-full-domain-taxonomy-and-invalidation-cascade.md) (`07`) — Blocked by 06.
3. [Flexible Locators and Markdown Formatter](issues/08-flexible-locators-and-markdown-formatter.md) (`08`) — Blocked by 07.
4. [Boundary-Preserving Scoping](issues/09-boundary-preserving-scoping.md) (`09`) — Blocked by 07.
