# ariadne-reasoning

Ariadne is a focused epistemic graph and reasoning layer for engineering agents
and engineers. It maintains an append-only graph of propositions, evidence,
decisions, and contradictions, then projects their validity, frontier, and—for
a selected root—the next epistemic operation.

## Table of Contents

- [Product boundary](#product-boundary)
- [Install](#install)
- [Canonical Use Cases](#canonical-use-cases)
- [Usage](#usage)
  - [CLI](#cli)
  - [Falsification demonstration](#falsification-demonstration)
  - [Library](#library)
  - [Local benchmark preflight](#local-benchmark-preflight)
- [Documentation](#documentation)
- [License](#license)

## Product boundary

Ariadne owns the graph and the rules that keep claims, evidence, decisions, and
invalidation coherent. It supplies the narrow operational seam needed to read
that graph and return a continuation.

The invoking host owns task management, delivery plans, agent loops, sessions,
permissions, retries, compaction, snapshots, and general-purpose long-term
memory. Ariadne does not execute project work or replace a workflow engine. It
can be used inside one when the workflow needs to decide what evidence supports
an engineering decision. The durable scope decision is recorded in
[ADR 0018](./docs/adr/0018-epistemic-focus-and-host-owned-operations.md).

## Install

```sh
npm install ariadne-reasoning
```

The package ships prebuilt JavaScript and TypeScript declarations, with zero
install-time scripts (works under npm 12, pnpm ≥ 10, and Yarn ≥ 4.14 defaults).

## Canonical Use Cases

Ariadne establishes five canonical use cases designed for autonomous AI coding agents
operating alongside human reviewers (**Profile D: Dual Focus**). Each use case directly
neutralizes a known generative failure mode of raw LLM agents (shotgun debugging,
compromise-settling on contradictions, permanent migration debt, stale context amnesia,
and mock-test false rigor) using deterministic graph invariants and ergonomic CLI tools:

1. **[UC-01: Root-Cause Diagnosis of Intermittent Concurrency Flakes](./docs/use-cases.md#uc-01-root-cause-diagnosis-of-intermittent-concurrency-flakes)**:
   Differential diagnosis DAGs and falsification predicates prevent shotgun timeout bumping and false-pass commits on intermittent Heisenbugs.
2. **[UC-02: Architectural Contradiction Resolution via Separation Principles](./docs/use-cases.md#uc-02-architectural-contradiction-resolution-via-separation-principles)**:
   TRIZ separation principles and non-compensatory filtering resolve conflicting trade-offs rather than settling for naive dirty caching or premature infrastructure bloat.
3. **[UC-03: Zero-Downtime State Evolution with Decommissioning Contracts](./docs/use-cases.md#uc-03-zero-downtime-state-evolution-with-decommissioning-contracts)**:
   A formal 6-state `TRANS` lifecycle and mandatory cleanup verification tests prevent big-bang breakages and abandoned dual-write shims.
4. **[UC-04: Source-Bound Evidence Freshness & Invalidation in Branch Work](./docs/use-cases.md#uc-04-source-bound-evidence-freshness--invalidation-in-branch-work)**:
   Cryptographic SHA-256 digests and preflight freshness assertions prevent stale context amnesia when resuming tasks across branches.
5. **[UC-05: Pre-Commit Epistemic Quality Gate & False Rigor Defense](./docs/use-cases.md#uc-05-pre-commit-epistemic-quality-gate--false-rigor-defense)**:
   Deterministic claim-class compatibility gates reject trivial mocked unit tests when verifying high-stakes SLAs and distributed safety guarantees.

For full Mermaid architecture diagrams, step-by-step CLI transcripts with ergonomic commands (`ariadne template diagnose`, `ariadne transition advance`, `ariadne freshness --assert-clean`), and human review checklists, see the **[Canonical Use Cases Guide](./docs/use-cases.md)**.

## Usage

### CLI

```sh
ariadne init                          # scaffold a project graph
ariadne status                        # graph health and frontier
ariadne status FRAME-id               # continuation for a root node
ariadne report FRAME-id --format json # graph report with that continuation
ariadne gate <name>                   # run a validation gate
```

`FRAME-id` is a graph node ID, normally a `FRAME-*` root. Without it, `status`
and `report` describe the graph but do not choose a continuation.

### Falsification demonstration

A self-contained, executable walkthrough of the epistemic transition that
distinguishes Ariadne — evidence change, decision reopen, changed projection —
lives in [`examples/falsification-demo/`](./examples/falsification-demo/README.md).

### Library

```ts
import { runCli, EpistemicGraph, EpistemicGateEngine } from "ariadne-reasoning";
```

The root entry point exposes the intentional public surface: core node and edge
schemas, the deep `EpistemicGraph` engine, `EpistemicGateEngine`, method contract
validation, and `runCli`. Internal storage drivers, adapter internals, and speculative
controllers are private implementation details.

### Local benchmark preflight

Before waiting for CI, run the same ceiling corpus locally with a conservative
screen:

```sh
npm run benchmark:local
```

When the repository's npm/node shim is unavailable, invoke the supported Node
22 or Node 24 binary directly:

```sh
/absolute/path/to/node --import tsx/esm scripts/run-local-preflight.mjs
```

The command performs five isolated runs with seed 42, 20 fast samples, 10 standard
samples, and 5 batch samples. It applies 75% of the release thresholds by default
and writes `LOCAL-BENCH-PREFLIGHT.json`. A `likely-pass` is useful preparation for
CI, not authoritative evidence: a slower machine can produce a false negative,
and a faster machine cannot guarantee a CI pass. Use a supported Node 22 or Node
24 binary; other runtimes are reported as uncertain.

## Documentation

- **[Canonical Use Cases Guide](./docs/use-cases.md)**: Public-facing, comprehensive guide to the five canonical use cases with Mermaid diagrams, step-by-step CLI walkthroughs, and human review checklists.
- **[ADR 0018: Epistemic Focus and Host-Owned Operations](./docs/adr/0018-epistemic-focus-and-host-owned-operations.md)**: Product boundary and architectural governance.
- **[CONTEXT.md](./CONTEXT.md)**: Repository domain model, terminology, and operational concepts.
- **[Falsification Demonstration](./examples/falsification-demo/README.md)**: Executable walkthrough of evidence invalidation and decision reopening.

## License

[MIT](./LICENSE)
