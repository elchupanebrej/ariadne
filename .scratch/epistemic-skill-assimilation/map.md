# Epistemic Skill Assimilation & Emulation Engine: Wayfinding Map

Labels: wayfinder:map

## Destination

Deliver an architectural specification (`spec.md`) and verified end-to-end design for the Epistemic Skill Assimilation & Emulation Engine. The system must ingest external skill packages, diff them against the Metis Substrate to extract shared cores and novel variations, execute any ingested source command via Proteus semantic routing over internal atomic skills, and dynamically re-weave the canonical optimal workflow ("Ariadne's Thread") using Moirai and Ariadne's evidentiary ladder upon every assimilation.

## Notes

- Domain: Epistemic Skill Digestion Substrate, Command Semantic Emulation, and Dynamic Pipeline Synthesis.
- Consult [CONTEXT.md](../../CONTEXT.md), [ADR 0017](../../docs/adr/0017-engine-only-imports.md), [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR 0026](../../docs/adr/0026-semantic-core-lossless-remainder.md), [ADR 0031](../../docs/adr/0031-model-invoked-reasoning.md), and [ADR 0033](../../docs/adr/0033-metis-daedalus-epistemic-skill-digestion-substrate.md).
- Adhere strictly to the Greek mythological taxonomy: Ariadne, Metis, Daedalus, Chimera, Proteus, Talos, and Moirai.
- Discussions in Russian; map artifacts, tickets, and specs in English.
- Use `grilling` and `domain-modeling` skills for each live decision ticket.
- Strictly adhere to git plumbing (`git add <explicit>`, `git write-tree`, `git commit-tree`, `git update-ref`); never run porcelain git commands (`status`, `diff`, `commit`).
- Plan, don't do: resolve decisions one ticket per session. Do not write implementation code until the way to the destination is charted and clear.

## Decisions so far

- [Substrate Diff and Equivalence Detection Protocol](issues/01-substrate-diff-and-equivalence.md): Established the 5-category semantic relation taxonomy, partitioned candidate batching, ADR-0031 external LLM adjudication, evidentiary exemplar promotion via Talos, and vendor quarantine for contradicting atoms.
- [External Source Command Surfaces and Invocation Inventory](issues/04-external-source-command-surfaces.md) — Categorized upstream commands into six universal execution archetypes and defined the Proteus 5-stage parameter binding and context pointer routing contract.
- [Proteus Command Emulation and Semantic Dispatch Schema](issues/02-proteus-command-emulation-schema.md): Established the canonical Zod projection table, 5-stage dispatch pipeline, typed Context Pointer Protocol, Daedalus Context Inferer, Talos invariant gates, and Virtual Command Facade bypass architecture.
- [Moirai Golden Path (Ariadne's Thread) Rebuilding Algorithm](issues/03-moirai-golden-path-rebuilding.md): Established the hierarchical FSM pipeline in `master-thread.json`, two-tiered hysteresis objective function (unconditional on higher Evidentiary Rung, 15% token savings gate via Context Pointer Protocol at parity), Talos shadow benchmark qualification in ephemeral worktrees, contract chainability invariant for dynamic phase evolution, and in-place replacement with Proteus transparent forwarding.
- [Micro-Skill Dependency Manifest and Intra-Skill Linkage](issues/05-micro-skill-dependency-manifest.md): Established Zod frontmatter schema for typed context contracts (`ContextPointerType`) and B1–B9 dependencies (`kind`, `mode`), Daedalus ingest-time AST namespace rewriting with aliases, hermetic local asset encapsulation prohibiting `../` parent traversal, and Talos Kahn DAG acyclicity and path integrity architecture tests.
- [Continuous Assimilation State Lifecycle and Drift Daemon](issues/06-continuous-assimilation-lifecycle.md): Established deterministic 9-state FSM (`IDLE` to `COMMITTED`), transactional staging area with zero-leak rollback, Talos 4-Gate Invariant Barrier, two-level Merkle provenance model dual-linked in `provenance.json` and `SKILL.md` frontmatter, and ADR-0031 resumption handshake CLI.

## Not yet specified

- **Runtime Host Pluggability**: Adapters for running the Proteus Command Dispatcher across different runtime environments (Claude Code hook/MCP, Gemini CLI sidecar, standalone terminal shell).
- **Emulation Fidelity Benchmarks**: Empirical validation suite verifying that commands executed via Proteus semantic routing match the behavioral outcomes of the original upstream monoliths.
- **Dynamic Telemetry & Human Preference Feedback**: Incorporating observed execution failure rates, human overrides, and latency metrics back into Ariadne's epistemic evidence graph to adjust Moirai weights.

## Out of scope

- Direct hosting or re-implementing of proprietary third-party API backends or remote cloud orchestration services.
- Preserving or executing un-decomposed monolithic skill scripts without mapping to Metis atomic components.
