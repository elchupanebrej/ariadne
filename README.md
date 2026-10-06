# ariadne-reasoning

Ariadne is a focused epistemic graph and reasoning layer for engineering agents
and engineers. It maintains an append-only graph of propositions, evidence,
decisions, and contradictions, then projects their validity, frontier, and—for
a selected root—the next epistemic operation.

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

## License

[MIT](./LICENSE)
