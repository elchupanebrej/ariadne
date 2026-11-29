# Universal Agent Harness Metamodel & Evolution Lab Architecture

**Status: accepted.**

The Universal Agent Harness Metamodel & Evolution Lab is co-located as a first-class TypeScript subsystem under `src/evolution-lab/` in the Ariadne repository, sharing the core toolchain (Node.js 24 or 26, ESM, TypeScript 5.9, Zod 4, Vitest 4), complying with `test:arch` invariants, and providing both a standalone executable CLI (`evolution-lab`) and an optional command bridge within `ariadne`.

## Context and Decision

As AI-agent frameworks, harness architectures, and skill libraries proliferate (e.g., `mattpocock/skills`, `backnotprop/pstack`, OpenAI Operator, Anthropic Computer Use, AutoGPT, LangGraph, CrewAI), practitioners face fragmentation, untracked behavioral drift, vendor lock-in, and lack of empirical rigor. A system is required to analyze, decompose, reconstruct, compare, track evolution, synthesize, and empirically evaluate agent harnesses across heterogeneous frameworks.

We evaluated architectural hosting strategies across three candidate options:
1. Standalone external repository.
2. Independent npm package in a multi-package monorepo workspace.
3. Co-located TypeScript subsystem under `src/evolution-lab/` sharing the root toolchain.

We decided to implement the Evolution Lab as a co-located subsystem under `src/` (working directory `src/evolution-lab/`). It produces a standalone CLI binary (`evolution-lab`) with its own entrypoint and grammar, while exposing an optional programmatic bridge into Ariadne (`ariadne lab ...`).

Furthermore, in accordance with the Wayfinder planning contract (Decision 5.B), this effort strictly separates architectural planning from implementation execution: all design choices, formal metamodel schemas, drift categories, and acceptance criteria are locked into a decision-complete specification (`spec.md`) and verified schema suite before implementation execution begins.

## Considered Options

- **Standalone External Repository**: Rejected. Creating a distinct repository would duplicate toolchain configuration (TypeScript, ESLint, Prettier, Vitest, CI workflows), sever direct access to Ariadne's epistemic reasoning models and graph primitives, and create cross-repo synchronization overhead during rapid iteration.
- **Lerna / PNPM Monorepo Workspace**: Rejected. Splitting the repository into multiple workspace packages introduces symlink resolution issues, complex tsconfig project references, and package build step latency on 9p/WSL mounts without providing modularity benefits beyond directory-level encapsulation.
- **Direct Ariadne Command Extension Only**: Rejected. Forcing the harness lab to exist exclusively as a subcommand of `ariadne` would conflate the domain models, burden the core epistemic graph engine with third-party framework AST parsers, and restrict the Evolution Lab's utility for users seeking an independent harness analysis and synthesis tool.

## Consequences

- The Evolution Lab resides under `src/evolution-lab/` with modular internal boundaries (`registry/`, `ingestion/`, `parsers/`, `extractor/`, `metamodel/`, `basis/`, `mapper/`, `ir-store/`, `lineage/`, `comparator/`, `reconstructor/`, `evaluator/`, `synthesizer/`, `visualizer/`, `cli/`, `daemon/`).
- The subsystem shares Node.js 24 or 26, ESM, TypeScript 5.9, and Zod 4 for runtime schema enforcement, ensuring zero toolchain divergence.
- External runtime storage is confined to `.harness-lab/` (excluded from Git tracking via `.gitignore`), organizing raw bare git mirrors and content-addressed canonical IR artifacts.
- Subsystem imports adhere to architectural constraints enforced by `npm run test:arch`.
