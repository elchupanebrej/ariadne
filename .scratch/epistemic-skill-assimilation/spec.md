# Epistemic Skill Assimilation & Emulation Engine Specification

Status: ready-for-agent

## Problem Statement

Modern AI coding agents and reasoning harnesses are fragmented across dozens of competing, incompatible skill frameworks, plugins, and repositories (e.g. `mattpocock/skills`, `obra/superpowers`, `backnotprop/pstack`, and bespoke custom tools). Each external framework defines its own monolithic command syntax, hardcoded script conventions, relative asset paths, and contradictory behavioral assumptions. 

Engineers using Ariadne are faced with severe friction:
1. **Redundancy and Bloat**: Ingesting multiple frameworks causes prompt token bloat, duplicating overlapping concepts (such as multiple slightly different TDD rules or code review checklists) and overwhelming the LLM's context window.
2. **Fragility and Dangling References**: Third-party skills contain informal cross-references in prose, non-portable relative paths (`../../templates`), and assumption of proprietary external runtime backends that break when decoupled from their parent repos.
3. **Loss of Epistemic Rigor**: Ingesting external workflows blindly risks overwriting high-conviction verification practices (e.g., TDD red-green cycles, falsification predicates, architecture invariants) with inferior, untested heuristics.
4. **Maintenance Overhead and Upstream Drift**: Upstream packages evolve, fix bugs, and alter behavior. Manually reconciling changes against an internal tool suite is laborious, error-prone, and prone to breaking changes without an automated drift-detection and atomic promotion lifecycle.

## Solution

The Epistemic Skill Assimilation & Emulation Engine (powered by the Greek mythological architecture: **Metis**, **Daedalus**, **Chimera**, **Proteus**, **Talos**, and **Moirai**) provides an end-to-end, continuous assimilation and runtime emulation platform.

The system:
1. **Decomposes & Ingests (Daedalus)**: Parses disparate external skill packages into an invariant Canonical Basis (B1–B9) AST model, rewriting inter-skill references into hermetic local packages and canonical aliases.
2. **Diffs & Adjudicates (Metis)**: Classifies incoming skill atoms against an equivalence substrate using deterministic AST matching for intra-source updates and an external model-invoked judge (ADR-0031) for cross-source semantic relations (`IDENTICAL`, `EXTENSION`, `ALTERNATIVE_MODE`, `CONTRADICTION`, `NOVEL`).
3. **Synthesizes Modal Cores & Quarantines (Chimera)**: Reconciles competing behavioral policies into unified Modal Semantic Cores (`modes: [...]`), while isolating unresolvable contradictions in vendor quarantine namespaces.
4. **Emulates Commands via Facades (Proteus)**: Intercepts legacy external commands (e.g. `/gsd-fast`, `superpowers:code-review`) and transparently routes them to internal atomic micro-skills using a canonical Zod Projection Table, typed Context Pointer Protocol, and Daedalus Context Inferer, completely avoiding execution of upstream monolithic scripts.
5. **Dynamic Golden Path Re-weaving (Moirai)**: Automatically recalibrates the canonical engineering workflow ("Ariadne's Thread") using a two-tiered hysteresis objective function that unconditionally prioritizes higher Evidentiary Ladder rigor and enforces a 15% prompt token reduction threshold before displacing incumbents at parity.
6. **Continuous Lifecycle & Drift Protection (Talos & Drift Daemon)**: Monitors upstream git repositories for changes, executes assimilation transactions inside isolated staging environments, mandates a 4-Gate Invariant Barrier (Schema, Kahn DAG, B7 Tests, Architecture Oracles), and atomically promotes verified updates with zero-leak rollback safety.

---

## User Stories

1. As a software engineer, I want to register external agent skill repositories in a central registry, so that the engine can systematically track and ingest upstream capabilities.
2. As a software engineer, I want Daedalus to decompose external Markdown and TypeScript skill packages into Canonical Basis (B1–B9) atoms, so that monolithic frameworks are factored into composable, single-responsibility components.
3. As an autonomous agent, I want Metis to detect identical AST components across snapshot updates at zero LLM inference cost, so that routine maintenance does not waste token budget.
4. As an autonomous agent, I want Metis to partition candidate cross-source components by intent anchors and basis dimensions, so that semantic comparison batches are compact and computationally focused.
5. As an autonomous agent, I want the engine to emit structured candidate batches for ADR-0031 external LLM adjudication, so that the core CLI remains deterministic and free of embedded heuristics.
6. As a developer or orchestrating agent, I want to submit structured semantic judgments back to the CLI via a resumption handshake, so that suspended assimilation sessions can deterministically advance.
7. As an autonomous agent, I want Chimera to synthesize competing valid behaviors into a Modal Semantic Core with explicit execution modes, so that alternative working styles (e.g. `fast-inline` vs `strict-isolated`) coexist coherently.
8. As a project lead, I want contradictory components that violate project invariants to be isolated in a vendor quarantine namespace, so that they cannot corrupt the canonical substrate or Golden Path.
9. As an autonomous agent, I want atoms that demonstrate superior evidentiary verification suites to be promoted to Canonical Exemplars, so that the physical runtime mirror always reflects the highest-conviction implementation.
10. As a software engineer, I want Daedalus to rewrite external namespace prefixes (e.g. `superpowers:*`) into canonical substrate aliases, so that imported skills refer to unified internal primitives.
11. As a software engineer, I want all physical micro-skills to be hermetically self-contained without parent directory traversal (`../`), so that they can be relocated or executed independently without broken dependencies.
12. As a platform maintainer, I want Talos to enforce a Kahn DAG acyclicity gate over declared micro-skill dependencies, so that cyclical dependency deadlocks are rejected before commit.
13. As an autonomous agent, I want Proteus to intercept third-party command invocations and route them to Metis atomic micro-skills, so that existing developer habits and tool integrations continue working seamlessly.
14. As an autonomous agent, I want external command parameters and prompt blobs to be translated into lightweight typed Context Pointers, so that downstream models preserve up to 90% of their context window.
15. As an autonomous agent, I want the Daedalus Context Inferer to automatically deduce missing Context Pointers from Git topography and workspace inspections, so that commands invoked without flags execute successfully.
16. As an autonomous agent, I want interactive disambiguation prompts when missing context cannot be inferred safely, so that destructive actions are never executed on ambiguous inputs.
17. As an agent harness, I want Virtual Command Facades installed in host command directories, so that native slash commands transparently trigger internal semantic routing.
18. As a software engineer, I want Moirai to represent Ariadne's Thread as a hierarchical Finite State Machine with explicit typed input and output handshake contracts, so that end-to-end workflows are structured and predictable.
19. As a software engineer, I want Moirai to evaluate workflow candidates using a two-tiered hysteresis objective function, so that higher Evidentiary Ladder rank always displaces weaker heuristics unconditionally.
20. As a software engineer, I want a 15% token reduction hysteresis threshold at evidentiary parity, so that the canonical workflow does not churn or flap over minor cosmetic differences.
21. As a platform maintainer, I want Talos to execute Shadow Benchmark Trials in ephemeral worktrees, so that workflow candidates are verified against golden fixtures before touching the master manifest.
22. As a platform maintainer, I want Talos to verify the Contract Chainability Invariant, so that dynamic phase mutations never break transitive context pointer availability between adjacent lifecycle phases.
23. As a software engineer, I want every micro-skill and workflow phase to be linked to a tamper-evident Merkle provenance chain, so that any rule or behavior can be traced back to its upstream Git commit and source line range.
24. As a software engineer, I want physical `SKILL.md` frontmatter to declare its primary provenance and lineage sources, so that physical skill files are completely self-describing.
25. As a system operator, I want a background Drift Daemon to poll upstream repositories and detect new commits, so that skills are kept continuously up to date without manual polling.
26. As a system operator, I want the Drift Daemon to execute fast-path autonomous assimilation for purely non-divergent updates, so that routine upstream updates land without human intervention.
27. As an orchestrator, I want assimilation sessions to execute within isolated staging directories, so that failures or invalid candidates never corrupt the active runtime substrate.
28. As a system operator, I want stale session locks to be detected and reclaimed automatically via heartbeats and TTLs, so that crashed processes do not permanently block the assimilation pipeline.
29. As a platform maintainer, I want Talos to enforce the 4-Gate Invariant Barrier (Schema, Kahn DAG, B7 Tests, Architecture Oracles) before staging promotion, so that broken code never reaches the canonical substrate.
30. As a system administrator, I want failed assimilation sessions to roll back instantaneously with zero residue, so that system stability is mathematically guaranteed.
31. As a compliance auditor, I want every lifecycle transition, candidate classification, and promotion event logged to an append-only audit ledger, so that the evolution history of the substrate is fully auditable.
32. As a software developer, I want all substrate commits to be generated via Git plumbing, so that executions on slow filesystems or virtualized mounts (WSL/9p) never hang.

---

## Implementation Decisions

### 1. Architectural Representation and Decomposition (Daedalus & Metis)
- Multi-skill repositories are decomposed into the nine Canonical Basis dimensions (B1 Adapters, B2 Workflows, B3 Policies, B4 Traits, B5 Operations, B6 Contracts, B7 Verification, B8 State, B9 Artifacts).
- Substrate maintains a dual representation: a content-addressed Canonical IR Graph index and a physical filesystem mirror containing runnable, hermetic micro-skill bundles.
- Ingest-time AST namespace rewriting maps vendor prefixes (e.g. `superpowers:*`, `gsd:*`) into internal canonical slugs (`substrate:*`), preserving alias maps for backward compatibility.
- Relative asset paths (`references/`, `scripts/`, `templates/`) are localized directly within each micro-skill directory; parent directory traversal (`../`) is strictly prohibited and rejected by validation oracles.

### 2. Equivalence Taxonomy and Adjudication Protocol (ADR-0031)
- Intra-source deduplication uses deterministic SHA-256 canonical AST content hashes computed over normalized dimensions, names, normative statements, and attributes.
- Cross-source candidate extraction operates in two deterministic phases: semantic grouping by Daedalus intent anchors and B1–B9 dimensions, followed by Top-K diagnostic scoring (token overlap / Jaccard / BM25).
- Following ADR-0031, the core engine never asserts cross-source semantic conclusions internally. It emits a candidate batch artifact (`adjudication-request.json`) and suspends execution.
- External LLM judges classify candidate pairs into the normative 5-category taxonomy:
  - `IDENTICAL`: Deduplicated into an existing Equivalence Class; triggers Canonical Exemplar evaluation.
  - `EXTENSION`: Indexed as a specialized child atom linked via relationship edges.
  - `ALTERNATIVE_MODE`: Synthesized by Chimera into a Modal Semantic Core with explicit `modes: [...]` declarations.
  - `CONTRADICTION`: Quarantined in an isolated vendor namespace (`vendor:<source>:<slug>`), excluded from the Canonical Core and Golden Path, but available for legacy command facades.
  - `NOVEL`: Indexed as a new autonomous micro-skill.

### 3. Proteus Command Emulation and Context Pointer Protocol
- External commands are intercepted via Virtual Command Facades (thin markdown manifests in host command paths) that instruct the host agent to bind CLI arguments into typed Context Pointers and delegate execution to the Metis runtime.
- The Proteus Projection Table defines the canonical Zod schema mapping external command names, flags, and arguments to internal micro-skills, execution modes, and Context Pointer bindings.
- The Context Pointer Protocol defines a closed enumeration of typed references (`TASK_PROMPT`, `DIFF_RANGE`, `PLAN_POINTER`, `TARGET_PATHS`, `WORKTREE_ROOT`, `DOMAIN_CONTEXT`), replacing raw prompt text with lightweight filesystem and git references.
- The Daedalus Context Inferer implements a 3-tier cascade to resolve missing context: Tier 1 (Git topography), Tier 2 (Workspace inspection), Tier 3 (Interactive HitL disambiguation).

### 4. Moirai Golden Path (Ariadne's Thread) Re-weaving
- Ariadne's Thread is structured as a hierarchical Finite State Machine defined centrally in the Master Thread Manifest.
- Workflow transitions are evaluated using the Two-Tiered Hysteresis Objective Function:
  - **Tier 1 (Non-Compensatory Epistemic Gate)**: Candidate must satisfy $\text{Rung}(C) \ge \text{Rung}(I)$ and 100% Talos B7 pass rate. If $\text{Rung}(C) > \text{Rung}(I)$, displacement is unconditional.
  - **Tier 2 (Hysteresis Efficiency Gate)**: At evidentiary parity ($\text{Rung}(C) = \text{Rung}(I)$), displacement requires prompt token reduction $\Delta \ge 15\%$ via the Context Pointer Protocol.
- Dynamic phase evolution is governed by the Contract Chainability Invariant: preceding phase output context pointers must transitively satisfy succeeding phase input context pointers ($\text{Output}(P_i) \supseteq \text{Input}(P_{i+1})$).
- Pre-qualification requires executing the candidate in an isolated ephemeral worktree against synthetic golden fixtures with 100% test assertions passing and zero architectural violations.

### 5. Continuous Assimilation State Lifecycle and Staging Isolation
- The continuous assimilation lifecycle is governed by a 9-state Finite State Machine:
  `IDLE` $\to$ `DETECTED` $\to$ `DIGESTING` $\to$ `DIFFING` $\to$ `AWAITING_ADJUDICATION` $\to$ `RE_WEAVING` $\to$ `VERIFYING` $\to$ `COMMITTED`, with failure branches `ROLLED_BACK` and `QUARANTINED`.
- All mutations occur inside an isolated staging directory (`.harness-lab/staging/<session-id>/`).
- Concurrency and lock protection are enforced via `SessionManifestSchema` containing heartbeat timestamps and TTL-based stale lock eviction.
- The resumption handshake allows paused sessions in `AWAITING_ADJUDICATION` to resume via CLI (`npm run assimilate --resume <session-id> --submission <judgment.json>`) following schema and candidate hash validation.
- Transition from `VERIFYING` to `COMMITTED` is guarded by the Talos 4-Gate Invariant Barrier:
  1. *Schema & AST Gate*: Zod validation of all frontmatter, schemas, and source files.
  2. *Kahn DAG Gate*: Topological sort verifying acyclicity and context chainability.
  3. *B7 Verification Gate*: 100% pass on all local autonomous test suites in staging.
  4. *Architecture Oracle Gate*: Zero violations in `npm run test:arch` and satisfaction of Moirai hysteresis gates.
- Promotion to production uses atomic POSIX file renames and Git plumbing (`write-tree`, `commit-tree`, `update-ref`), bypassing porcelain commands to prevent WSL/9p filesystem hangs.
- Rollback cleanly unlinks the staging directory with zero mutations to the canonical substrate and appends a structured error entry to the audit ledger.

### 6. Provenance Merkle Architecture and Dual-Linking
- Provenance is organized as a tamper-evident hierarchy: upstream Git commit SHA $\to$ source file AST $\to$ canonical AST hash (`SHA256`).
- Dual-linking is enforced:
  - Centralized index records global revisions, commit SHAs, and component mapping.
  - Physical `SKILL.md` frontmatter embeds canonical AST hashes, primary source coordinates, and lineage relations.
  - Master Thread Manifest maps phase IDs to active skill IDs, canonical AST hashes, and source commit SHAs.

---

## Testing Decisions

### What Makes a Good Test
Tests in this engine must strictly test **external, observable behavioral outcomes**, never private internal variables, helper methods, or ephemeral in-memory state. Tests must verify:
- Given an upstream skill repository snapshot, does the public CLI/facade produce the correct staging artifacts, frontmatter contracts, and projection tables?
- When an upstream update occurs, does the state machine progress through the correct transitions, emit adjudication requests when divergent, and promote or roll back cleanly?
- Do emulated commands execute their bound micro-skills and produce expected filesystem effects when invoked through Proteus routing?
- Are architectural constraints (ADR-0017 engine-only imports, Kahn DAG acyclicity) maintained without regression?

### Modules to be Tested
1. **End-to-End Assimilation Seam (`runEvolutionLabCli(["assimilate", ...])` / `assimilateFramework`)**:
   - Ingestion of single and multi-skill framework repositories.
   - Deterministic AST deduplication and candidate batch generation.
   - Resumption handshake validation and transition to re-weaving.
   - Staging directory isolation, atomic promotion, and zero-leak rollback on failure.
2. **Proteus Semantic Dispatch Seam (`runProteusDispatch`)**:
   - Command argument parsing and parameter translation to Context Pointers.
   - Daedalus Context Inferer 3-tier cascade and fallback behavior.
   - Mode parameter routing (`fast-inline`, `standard`, `strict-isolated`).
3. **Moirai Golden Path Synthesis (`reweaveAriadneThread`)**:
   - Two-tiered hysteresis objective function evaluation (unconditional on rung upgrade, 15% token savings gate at parity).
   - Contract chainability invariant validation.
4. **Talos 4-Gate Invariant Barrier (`runTalosVerificationBarrier`)**:
   - AST and frontmatter Zod schema validation.
   - Topological Kahn DAG cycle detection.
   - Autonomous B7 verification runner execution.
   - Architecture oracle verification (`npm run test:arch`).

### Prior Art in the Codebase
- `tests/evolution-lab/cli-integration.test.ts`: Integration testing of CLI envelopes, argument parsing, exit codes, and isolated filesystem fixtures.
- `tests/evolution-lab/daemon.test.ts`: Background polling, lockfile lifecycle, and audit ledger append verification.
- `tests/evolution-lab/substrate.test.ts`: Physical skill cache synchronization and equivalence class indexing.
- `tests/evolution-lab/synthesis.test.ts`: Modal core synthesis and frontmatter generation.
- `tests/evolution-lab/talos.test.ts`: Verification runner execution against test suites.
- `tests/architecture/engine-only-imports.test.ts`: AST-based scanning enforcing ADR-0017 boundaries and import whitelists.

---

## Out of Scope

- Direct hosting, running, or re-implementing of proprietary third-party remote API services or closed cloud orchestration backends.
- Preserving or executing raw, un-decomposed monolithic upstream scripts without decomposition into Metis Canonical Basis atoms.
- Dynamic interactive GUI components or web browser-based visual graph editors (the engine operates strictly via deterministic CLI, file artifacts, and agent hooks).
- Automated git pushing or remote repository creation (all Git operations are strictly local plumbing commits).
- Relaxing the Kahn DAG acyclicity invariant or supporting circular micro-skill dependency loops.

---

## Further Notes

- **Language Policy**: In accordance with project conventions, code, schemas, architectural tickets, and specification artifacts are maintained in English; conversational deliberations and grilling interviews are conducted in Russian.
- **Git Plumbing Mandate**: Due to WSL/9p filesystem performance characteristics, porcelain Git commands (`git status`, un-cached `git diff`, `git commit`, `git update-index --refresh`) must never be used. All automated commits must execute via the plumbing recipe (`git add <explicit>`, `git write-tree`, `git commit-tree`, `git update-ref`).
- **Related ADRs**:
  - `docs/adr/0017-engine-only-imports.md` (Architectural isolation of engine storage internals)
  - `docs/adr/0018-epistemic-focus-and-host-owned-operations.md` (Epistemic boundaries)
  - `docs/adr/0026-semantic-core-lossless-remainder.md` (Core vs remainder decomposition)
  - `docs/adr/0031-model-invoked-reasoning.md` (External LLM judge boundary for semantic decisions)
  - `docs/adr/0033-metis-daedalus-epistemic-skill-digestion-substrate.md` (Substrate foundations)
