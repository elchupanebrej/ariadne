# Ariadne & Mythological Substrate Domain Context

## Greek Mythological Taxonomy & Architecture

### The Two-Tier Demarcation Principle
> **"Mythology is for skills, operational level is for CLI."**

- **Operational Level (CLI)**: All terminal commands are strictly functional, deterministic verbs and nouns under `ariadne metis <action>` (e.g. `compose`, `nav`, `status`, `resume-assimilation`, `sync`, `analyze`, `validate`). No mythological deities appear as CLI subcommands (no `daedalus`, `chimera`, `moirai`, or `talos` subcommands in the terminal).
- **Mythological Level (Skills & Cognitive Personas)**: The Greek pantheon (Ariadne, Metis, Daedalus, Chimera, Proteus, Talos, Moirai) belongs exclusively to agent skills (`.agents/skills/`), prompt roles, and conceptual domain documentation (`CONTEXT.md`).
- **Internal Engine Names**: Implementation classes retain mythological names matching their conceptual role (`ChimeraSynthesisEngine`, `ProteusCommandDispatcher`, `MoiraiThreadingEngine`, `TalosVerificationHarness`, `DaedalusContextInferer`).

### Mythological Roles & Personas
- **🧵 Ariadne (Ариадна)**: The epistemic navigation engine. Tracks decisions, evidence DAGs, and contradiction resolution across the labyrinth of skills and requirements.
- **🏛️ Metis (Метида — «Желудок»)**: The canonical knowledge reservoir, substrate, and CLI subcommand namespace (`ariadne metis`). Just as Zeus swallowed Metis to absorb her wisdom into his core, Metis digests external skills into an invariant B1–B9 basis, indexed equivalence classes, and physical runnable mirrors.
- **🔨 Daedalus (Дедал)**: The architect and engineer — an architectural analysis persona and cognitive skill, not a CLI binary. Decomposes multi-skill repositories into AST components, anchors modules by user intent, and maps structural dependencies.
- **🦁 Chimera (Химера — Движок синтеза)**: Synthesizes disparate skills into coherent hybrid modules with Modal Semantic Cores, reconciling conflicting policies into explicit execution modes.
- **🌊 Proteus (Протей — Реконструктор)**: The polymorphic projector. Compiles canonical IR into discrete micro-skills, state-machine macro-workflows, and platform configuration overlays (portable Agent Skills, Claude Code, Gemini CLI, OpenCode).
- **🛡️ Talos (Талос — Харнесс и Верификатор)**: The bronze automaton guard. Runs autonomous verification suites (B9 Verification) and architecture test oracles (`npm run test:arch`) to prevent regression.
- **✂️ Moirai (Мойры — Прядильщицы Пути)**: The adaptive pipeline synthesis and pruning mechanism. Evaluates epistemic evidence and resource trade-offs to weave and re-spin the canonical optimal workflow ("Ariadne's Thread") whenever new skill sources are assimilated.

---

## Epistemic Skill Digestion Substrate

### Substrate ("Metis")
The central canonical repository of digested agent skills, maintaining a dual representation:
1. **Substrate Index (IR Graph)**: A content-addressed canonical component graph (B1–B9 basis dimensions: Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification), equivalence classes, and lossless source remainder slices.
2. **Physical Generation Projection (ADR-0034)**: An immutable generation root (`.agents/generations/<gen_id>/`) containing shared executable bundles, source realizations, and empirical evidence receipts. Each physical bundle includes an autonomous verification suite (B9 Verification).

### Semantic Unit Disambiguation (ADR-0034)
- **Semantic Atom**: A fine-grained, source-bound AST component capturing a single meaning or constraint (across B1–B9: Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification); not required to be independently executable.
- **Executable Bundle**: A discrete, runnable micro-skill packaging a single operational responsibility, its required atoms, localized scripts, templates, and dependencies.
- **Source Realization**: A compiled executable representation of an original source skill constructed from shared bundle definitions plus source-specific recipes, deltas, and mode bindings.
- **Original Source Archive**: A byte-accurate, hash-verified restoration of source files preserving exact permissions and symlink targets.
- **Ariadne's Thread (Master Thread)**: The analyzed canonical workflow graph and state transition matrix, evaluated against empirical evidence and Pareto resource efficiency, interpreted by the host agent.
- **Platform Overlay**: Harness-specific configuration adapters (hooks, command aliases, environments) for specific host platforms.
- **Evidence Method / Rung**: Discrete rungs on the Evidentiary Ladder (e.g. AST structural checks vs external LLM semantic judgment vs host behavioral execution vs differential fidelity) bound to specific falsifiable claims.
- **Evidence Request Resolution**:
  A request is resolved only by a live Evidence Result linked to it. `isLiveEvidence` defines live explicitly: a result is not live when it is tombstoned, invalidated, removed, superseded, waived, stale, falsified, or awaiting revalidation/revaluation. A supporting result must meet the request's Rung Floor; a live falsifying result resolves at any rung; inconclusive results never resolve.
- **Completion**: The strict conjunction of all mandatory requirements (R01–R10); missing evidence or partial progress cannot report overall synthesis completion.

### Skill Digestion
The automated pipeline that ingests external agent skill repositories, extracts AST-level structures, decomposes them into Canonical Basis (B1–B9) components without information loss, identifies equivalence classes against the existing Substrate, and records newly discovered extensions.

### Anchored Semantic Clustering
The method of discovering skill boundaries within a multi-skill repository by identifying root user intents and command declarations as seed anchors (e.g., `/tdd`, `/review`, `/diagnose`) and clustering AST component neighborhoods using natural language semantic abstractions evaluated by an LLM classifier, preventing over-fragmentation and hairball coupling.

### Modal Semantic Core (Ядро + Режимы)
An architectural synthesis pattern where conflicting or alternative behaviors across skills are reconciled not by pruning, but by extracting an invariant shared operational core (Semantic Core) and parameterizing variations into explicit execution modes (e.g., `inline-fast` vs `isolated-worktree`).
- **Declaration**: Declared in YAML frontmatter via `modes: [standard (default), fast, paranoid]` with conditional execution sections in the markdown body.
- **Evaluation**: Every synthesized candidate is evaluated through LLM semantic judges and Ariadne epistemic gates.

### Two-Level Reconstruction & Macro-Workflows (Proteus)
The output projection structure consisting of:
- **Micro-skills**: Atomic, single-responsibility operational instructions.
- **Macro-workflows**: End-to-end task lifecycle orchestrators that coordinate micro-skills via a State Transition Matrix (Given-When-Then / finite state machine) and Context Pointer Protocol, preserving the model context window.
- **Platform Overlay**: Harness-specific configuration adapters (hooks, aliases, environment settings for Claude Code, Gemini CLI, OpenCode).

### Proteus Command Dispatcher
The runtime semantic routing layer that intercepts invocations of commands defined in external frameworks (e.g. `/gsd-fast`, `superpowers:code-review`) and transparently translates them into the corresponding canonical micro-skill or macro-workflow in Metis with appropriate execution modes (`fast-inline`, `standard`, `strict-isolated`), without loading or executing the original third-party monolithic codebase.

### Proteus Command Projection Table (Таблица проекций команд)
The canonical registry (`.ariadne/metis/substrate/projections/commands.json`) defining the mapping between external framework command invocations, flags, and arguments to internal Metis atomic micro-skills, execution modes, and Context Pointer bindings.

### Virtual Command Facade (Виртуальный фасад команды)
A lightweight host-native command manifest (`.claude/commands/<cmd>.md`, `.agents/skills/<cmd>/SKILL.md`) that replaces upstream monolithic vendor scripts, instructing the host agent to bind CLI arguments into typed Context Pointers and delegate execution to the internal Metis micro-skill runtime.

### Context Pointer Protocol (Протокол указателей контекста)
The typed parameter binding protocol that replaces unstructured prompt tokens with lightweight filesystem and git references (`TASK_PROMPT`, `DIFF_RANGE`, `PLAN_POINTER`, `TARGET_PATHS`, `WORKTREE_ROOT`, `DOMAIN_CONTEXT`), keeping host model context windows small and focused.

### Daedalus Context Inferer (Инферер контекста Дедала)
A cascading three-tier context resolution mechanism (Git topography $\to$ Workspace inspection $\to$ HitL interactive disambiguation) that automatically reconstructs missing Context Pointers when commands are invoked without explicit flags.

### Ariadne's Thread (Golden Path)
The canonical, self-optimizing master workflow that represents the highest-conviction path for executing software engineering and agentic reasoning tasks. Derived deterministically by evaluating competing workflow steps against Ariadne's epistemic evidence ladder (falsification predicates, test evidence > heuristics) and Pareto resource efficiency (Context Pointer Protocol, token and transition counts).

### Continuous Skill Assimilation Loop
The iterative learning cycle triggered whenever a new skill source is introduced:
1. **Digestion & Decomposition (Daedalus)**: Parse external skill ASTs into Canonical Basis (B1–B9) atoms.
2. **Substrate Comparison (Metis)**: Diff incoming atoms against existing equivalence classes to isolate novel policies, contracts, and operations.
3. **Modal Core Synthesis (Chimera)**: Merge divergent variations into unified modal cores (`modes: [...]`).
4. **Command Projection Update (Proteus)**: Generate dispatch mappings so legacy source commands route to internal atoms.
5. **Golden Path Recalibration (Moirai & Ariadne)**: Recompute Ariadne's Thread, replacing weaker or higher-friction transitions with empirically superior approaches from the new source.

When external adjudication is required during the loop, the process pauses in `AWAITING_ADJUDICATION` and is resumed via `npm run assimilate --resume <session-id> --submission <judgment.json>`.

### Equivalence Class (Класс эквивалентности)
A content-indexed cluster of semantically identical B1–B9 component atoms originating across diverse frameworks, sharing a single Canonical Exemplar while preserving original AST remainder slices in Content-Addressed Storage (CAS) for lossless round-trip reconstruction.

### Canonical Exemplar (Канонический образец)
The highest-evidence member atom within an Equivalence Class whose normative statement and verification suite are rendered into the physical mirror (`SKILL.md`) and Proteus runtime projections. Automatically promoted when an incoming atom presents higher evidentiary rank (B9 autonomous test suite passing Talos oracles) than the incumbent.

### Vendor Quarantine Namespace (Вендорный карантин)
An isolated storage namespace for contradictory skill atoms that violate core project or substrate invariants. Preserves legacy execution fidelity for Proteus command emulation while preventing Golden Path and Canonical Core contamination.

### Semantic Relation Taxonomy
The normative 5-category classification (`IDENTICAL`, `EXTENSION`, `ALTERNATIVE_MODE`, `CONTRADICTION`, `NOVEL`) assigned by an external LLM judge under ADR-0031 to determine whether an incoming skill atom deduplicates an existing component, introduces an execution mode, triggers quarantine, or defines a new micro-skill.

### Master Thread Manifest (Манифест Нити)
The canonical, versioned artifact stored at `.ariadne/metis/substrate/thread/master-thread.json` containing the ordered sequence of engineering phases, typed `ContextPointer` handshake contracts, active micro-skill identifiers, evidentiary rungs, and finite state transition matrix (FSM) governing Ariadne's Thread.

### Master Path
The framework-neutral derived navigation projection compiled from the gate-approved skill catalog and Master Thread Manifest. It makes declared phases and skill references available to any host; Ariadne's Thread remains the canonical workflow, and the Master Thread Manifest remains its canonical record.

### Hysteresis Objective Function (Целевая функция с гистерезисом)
The deterministic displacement scoring rule utilized by Moirai:
1. **Unconditional Epistemic Gate**: If an incoming candidate demonstrates higher Evidentiary Ladder rank ($\text{Rung}_{candidate} > \text{Rung}_{incumbent}$) and 100% Talos B9 Verification pass rate, displacement is unconditional.
2. **Hysteresis Efficiency Gate ($\Delta \ge 15\%$)**: At equal Evidentiary Rungs, an incoming candidate displaces an incumbent only if it achieves at least 15% reduction in prompt token overhead via the Context Pointer Protocol, preventing churn and flapping on marginal differences.

### Contract Chainability Invariant (Инвариант непрерывности контрактов)
The strict type transitivity constraint governing dynamic phase evolution (addition, modification, or removal of macro-phases) within Ariadne's Thread, requiring that the output context pointers of any preceding phase transitively satisfy the required input context pointers of the succeeding phase ($\text{Output}(P_i) \supseteq \text{Input}(P_{i+1})$).

### Talos Shadow Benchmark Trial (Теневой бенчмарк Талоса)
The empirical pre-qualification harness executing candidate micro-skills or workflow mutations in an isolated Git worktree (`.agents/worktrees/talos-eval-<id>`) against synthetic golden fixtures, verifying 100% B9 test assertions and zero architectural invariant violations (`npm run test:arch`) before Moirai updates the Master Thread Manifest.

### Micro-Skill Dependency Manifest (Манифест зависимостей микро-скилла)
The structured YAML frontmatter schema within physical `SKILL.md` files defining typed input/output context pointer contracts (`context_in`, `context_out`), multi-lifecycle dependencies (`dependencies: [...]`), and canonical aliases, ensuring standalone execution and workflow composability.

### Hermetic Skill Bundle (Герметичный бандл скилла)
An autonomous physical skill directory (`.ariadne/metis/substrate/skills/<slug>/`) where operational scripts (`scripts/`) and reference documents (`references/`) are strictly localized, prohibiting unverified `../` cross-skill parent path traversal.

### Kahn DAG Invariant Gate (Шлюз ацикличности Кана)
The topological cycle detection and context type chainability oracle executed by Talos during assimilation and within `npm run test:arch`, guaranteeing that all reconstructed micro-skill graphs form verifiable, acyclic DAGs.

### Continuous Assimilation State Machine (Стейт-машина непрерывной ассимиляции)
The finite state machine (`IDLE` $\to$ `DETECTED` $\to$ `DIGESTING` $\to$ `DIFFING` $\to$ `AWAITING_ADJUDICATION` $\to$ `RE_WEAVING` $\to$ `VERIFYING` $\to$ `COMMITTED`, with failure branches `ROLLED_BACK` and `QUARANTINED`) governing atomic updates to the Metis Substrate and Ariadne's Thread whenever upstream repositories drift or new skill packs are ingested.

### Talos 4-Gate Invariant Barrier (Четырехступенчатый барьер инвариантов Талоса)
The non-compensatory verification suite executed by Talos against the staging area before permitting transition to `COMMITTED`: (1) Schema & AST Gate, (2) Kahn DAG & Context Chainability Gate, (3) B9 Autonomous Verification Suites (100% pass), and (4) Architecture Oracle & Shadow Benchmark (`npm run test:arch` and Moirai hysteresis threshold).

### Provenance Merkle Tree & Dual-Linking (Древовидная модель происхождения)
The tamper-evident hierarchical provenance model linking upstream Git commits (`registry.json`) down to atomic B1–B9 AST content hashes (`canonical_ast_hash`), dual-linked via central index (`provenance.json`) and physical `SKILL.md` frontmatter, and referenced within `master-thread.json` phase digests.

### Assimilation Staging Area & Atomic Swap (Staging-область и атомарный своп)
The isolated transactional directory (`.ariadne/metis/staging/<session-id>/`) where decomposition, diffing, synthesis, and Talos verification occur, promoted into the canonical Metis Substrate via POSIX rename swap and git plumbing upon 100% verification pass, or cleanly purged on rollback.

### Resumption Handshake Protocol (Протокол возобновления судейства)
The deterministic CLI interface (`npm run assimilate --resume <session-id> --submission <judgment.json>`) allowing external LLM judges under ADR-0031 to submit structured semantic relation verdicts (`IDENTICAL`, `EXTENSION`, `ALTERNATIVE_MODE`, `CONTRADICTION`, `NOVEL`) for pending candidate batches, advancing the state machine from `AWAITING_ADJUDICATION` to `RE_WEAVING`.

