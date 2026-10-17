Status: ready-for-agent

# Specification: Metis & Daedalus Epistemic Skill Digestion Substrate

## Problem Statement

When engineers and autonomous agents attempt to analyze, decompose, and synthesize multi-skill agent harnesses (such as `mattpocock/skills` and `obra/superpowers`), the current tooling produces monolithic, single-file hybrids exceeding 60,000 lines of markdown and 2.8 megabytes in size. This occurs because the decomposition engine collapses all discovered units in an ingested repository into a single root skill unit, and the reconstructor serializes all components and remainders into a single file.

Such monolithic skill outputs:
1. Instantly overwhelm the context windows of modern language models, degrading instruction adherence and triggering token exhaustion.
2. Force binary conflict suppression (e.g. "strictest-wins" or "first-wins"), discarding lightweight, fast-feedback developer workflows in favor of rigid ceremonies.
3. Lack a persistent canonical knowledge repository ("желудок"), forcing redundant re-parsing of repositories on every comparison.
4. Fail to separate granular operational micro-skills from end-to-end task macro-workflows, leaving agents without clear state transition guidelines.
5. Suffer from generic, uninspired naming that obscures the domain metaphors of epistemic reasoning, navigation, and skill transformation.

## Solution

The system introduces the **Metis & Daedalus Epistemic Skill Digestion Substrate**, anchored in Greek mythological domain concepts aligned with Ariadne:

1. **Metis (The Substrate / «Желудок»)**: A persistent, content-addressed knowledge repository maintaining a dual representation:
   - *Substrate Index (IR Graph)*: An indexed graph of Canonical Basis (B1–B9) components, semantic equivalence classes, and lossless source remainder slices.
   - *Physical Skill Cache*: A runnable filesystem mirror containing standalone, testable skill directories (`.harness-lab/substrate/skills/<slug>/`) where each physical skill contains an autonomous verification test suite (B7 Verification).
2. **Daedalus (The Decomposer & Architect)**: An AST-level decomposition engine that discovers natural skill boundaries using **Anchored Semantic Clustering**, using declared user intents and commands (`/tdd`, `/review`, `/diagnose`) as seed anchors and clustering component neighborhoods using natural language semantic classifications.
3. **Chimera (The Synthesis Engine)**: Reconciles conflicting policies into a **Modal Semantic Core**, extracting an invariant shared operational core and parameterizing divergent practices into explicit, user-selectable execution modes declared in YAML frontmatter (`modes: [standard, fast-inline, strict-isolated]`), evaluated under ADR-0031 compliant external agent judgment gates.
4. **Proteus (The Polymorphic Reconstructor)**: Compiles the digested substrate into a clean, two-level modular suite:
   - *Micro-skills*: Atomic, single-responsibility skill directories under `.agent/skills/<slug>/SKILL.md` (30–200 lines each) with operational scripts.
   - *Macro-workflows*: End-to-end lifecycle orchestrators under `.agent/workflows/<slug>.md` modeled as State Transition Matrices using Context Pointer Protocols.
   - *Platform Overlay*: Harness-specific configurations (Claude Code, Gemini CLI, OpenCode).
5. **Talos (The Verification Harness & Oracle)**: Executes autonomous behavioral test suites for individual skills and verifies repository architectural invariants (`npm run test:arch`).
6. **Unified CLI Ergonomics**: Accessible via the `ariadne` command suite (`ariadne metis`, `ariadne daedalus`, `ariadne chimera`, `ariadne proteus`, `ariadne talos`).

## User Stories

1. As an agent developer, I want to ingest an external skills repository via a single CLI command (`ariadne digest <source>`), so that all its skills are automatically digested into the canonical Substrate.
2. As an agent developer, I want multi-skill repositories to be automatically partitioned into discrete micro-skills, so that I do not end up with an unmanageable monolithic file.
3. As an autonomous coding agent, I want each micro-skill to be concise and focused (under 300 lines), so that it fits comfortably within my active context window without crowding out task details.
4. As an autonomous coding agent, I want operational shell scripts to be extracted into dedicated executable files (`scripts/*.sh`), so that I can execute them directly without copy-pasting code blocks from markdown.
5. As an agent developer, I want the Substrate (Metis) to store a dual representation (content-addressed IR graph + physical filesystem cache), so that I can both run graph-level diffs and test skills physically in execution harnesses.
6. As a test harness engineer, I want each physical skill in the Substrate to include an autonomous verification test suite (B7 Verification), so that I can benchmark skills in complete isolation.
7. As an agent developer, I want the decomposition engine (Daedalus) to use user intents and command declarations as seed anchors, so that skills are clustered around meaningful capabilities rather than arbitrary syntactic splits.
8. As an agent developer, I want Daedalus to leverage natural language semantic classification, so that related markdown sections across nested directories coalesce into the correct skill boundary.
9. As an agent developer, I want 100% of the ingested source bytes and components to be conserved (lossless remainder), so that no developer knowledge or nuances are dropped during digestion.
10. As a software architect, I want overlapping skills (e.g. `mattpocock:tdd` and `superpowers:test-driven-development`) to merge into a single Modal Semantic Core, so that agents have a unified understanding of core practices like Red-Green-Refactor.
11. As a developer on a small bugfix, I want to invoke `tdd` with `mode: fast-inline`, so that I get immediate test feedback without the ceremony of git worktree creation and subagent dispatch.
12. As a developer on a complex cross-module refactor, I want to invoke `tdd` with `mode: strict-isolated`, so that work is safely quarantined in an isolated git worktree with full subagent review.
13. As an agent developer, I want skill execution modes to be declared cleanly in YAML frontmatter (`modes: [...]`), so that agents can inspect and select modes programmatically.
14. As an architect, I want conflict reconciliation in Chimera to be non-compensatory and verified by an external agent under ADR-0031, so that no hidden model calls or hallucinations compromise engine integrity.
15. As an autonomous coding agent, I want macro-workflows (e.g. `feature-delivery-pipeline.md`) to be structured as State Transition Matrices, so that I always know the exact next skill to invoke given my current state.
16. As an autonomous coding agent, I want macro-workflows to communicate via Context Pointers (file paths, ticket IDs, commit SHAs), so that inter-agent communication does not duplicate state in the prompt.
17. As an agent harness user, I want the polymorphic reconstructor (Proteus) to emit skill suites compatible with Claude Code, Gemini CLI, and OpenCode, so that I can use the synthesized library across any tool.
18. As a quality engineer, I want the verification harness (Talos) to run structural fidelity oracles, so that any orphan component or missing remainder slice immediately fails the build.
19. As a quality engineer, I want Talos to verify cross-cutting architectural invariants (`test:arch`), so that internal engine layers remain strictly decoupled.
20. As a system operator, I want to query the status and contents of the Metis Substrate (`ariadne metis status`), so that I can see the inventory of digested skills, equivalence classes, and components.
21. As a system operator, I want to compare a newly ingested skill against the existing Substrate (`ariadne metis diff <source>`), so that I can see exactly what new capabilities or conflicts it introduces.
22. As an agent developer, I want to project a custom subset of skills (e.g. only testing and debugging tools) using Proteus, so that I can assemble lightweight specialized agent personas.
23. As a developer, I want all domain vocabulary and tooling names to reflect Greek mythology (Ariadne, Metis, Daedalus, Chimera, Proteus, Talos), so that the system possesses a coherent, elegant, and memorable conceptual model.
24. As an offline evaluator, I want all semantic judgments to be recordable and replayable offline, so that continuous integration runs deterministically without network dependencies.
25. As a maintainer, I want the issue tracker and triage labels (`ready-for-agent`) to govern the implementation tickets, so that subagents can independently implement and verify the system in parallel.

## Implementation Decisions

### 1. Architectural Subsystems & Roles

The system is decomposed into five coordinated subsystems operating under the governance of Ariadne:
- **Metis Engine**: Owns the Substrate Index (`.harness-lab/substrate/index.json`) and physical skill filesystem mirror (`.harness-lab/substrate/skills/`). Manages content-addressed component storage, deduplication by SHA-256 signature, and equivalence class registry.
- **Daedalus Extractor**: Replaces the monolithic extraction pass with Anchored Semantic Clustering. Detects root intent declarations (commands, primary skill files) and groups AST tokens and components by topological reachability and natural language classifications.
- **Chimera Synthesizer**: Implements dialectical policy reconciliation. Given competing implementations of an equivalence class, it extracts the invariant core statements and parameterizes conflicting policies into named modes with condition predicates. Emits structured `JudgmentRequest` artifacts for ADR-0031 evaluation.
- **Proteus Reconstructor**: Multi-unit emission engine. Replaces single-file bundling with two-level folder reconstruction (`.agent/skills/<slug>/` and `.agent/workflows/<slug>.md`).
- **Talos Harness**: Verification runner executing isolated B7 tests for individual physical skills and asserting structural fidelity against canonical IR documents.

### 2. Prototype Schemas & Interfaces

```typescript
// Prototype: Declarative Mode Specification in Portable Skills Frontmatter
interface ModalSkillManifest {
  name: string;
  description: string;
  version: "1.0.0";
  modes?: Array<{
    name: string;
    description: string;
    default?: boolean;
    condition_predicate?: string;
  }>;
  tools: string[];
  compatibility: Array<"claude-code" | "gemini-cli" | "opencode">;
  canonical_basis_dimensions: Array<
    "Adapters" | "Workflows" | "Policies" | "Traits" | "Operations" | "Contracts" | "Verification" | "State" | "Artifacts"
  >;
}

// Prototype: State Transition Matrix for Macro-Workflows
interface MacroWorkflowTransition {
  phase: string;
  current_state: string;
  trigger_event: string;
  target_skill: string;
  skill_mode?: string;
  next_state: string;
  required_context_pointers: string[];
}
```

### 3. Modularity and File Layout

- Discrete micro-skills are strictly isolated into `.agent/skills/<slug>/SKILL.md` with accompanying `.agent/skills/<slug>/scripts/*.sh`.
- Macro-workflows are placed in `.agent/workflows/<name>.md`.
- No single reconstructed `SKILL.md` may exceed 500 lines or 30 kilobytes, preventing the monolithic bloat of prior versions.
- Shared platform adapters (e.g. `CLAUDE.md`, `.agent/rules/`, git hooks) are segregated into a dedicated `platform-overlay` layer.

## Testing Decisions

### 1. Testing Philosophy
- **Seam Selection**: Testing will be anchored at the highest possible public seam: the CLI command boundary (`ariadne digest`, `ariadne metis`, `ariadne proteus`, `ariadne talos`) and the programmatic engine facades (`MetisSubstrate`, `DaedalusEngine`, `ProteusReconstructor`).
- **Behavioral Focus**: Tests assert observable outcomes: directory structures created, component coverage ratios, structural pass/fail verdicts, and mode execution validity. Tests never mock internal AST walkers or private helper functions.

### 2. Verification Oracles
- **Structural Fidelity Oracle**: Reconstructed skill files must achieve a `PASS` verdict with 100% component retention score and 100% byte conservation ratio.
- **Modularity Assertion**: Tests verify that multi-skill repositories produce $>1$ distinct skill directories and zero monolithic files exceeding size thresholds.
- **Architectural Invariant Oracle (`npm run test:arch`)**: Validates that all new modules under `src/` preserve strict ADR-0017 import isolation.
- **Autonomous B7 Unit Verification**: Each physical skill emitted into the Substrate must pass its embedded smoke/behavioral test.

### 3. Prior Art in Codebase
- `tests/evolution-lab/reconstruction.test.ts` (Structural fidelity oracle and portable skills compilation).
- `tests/evolution-lab/synthesis.test.ts` (Component hybridization and conflict arbitration).
- `tests/architecture/engine-only-imports.test.ts` (Cross-cutting architectural invariants).

## Out of Scope

- Hardcoding proprietary LLM API client calls into compiler internals (prohibited by ADR-0031).
- Building a continuous long-running background daemon process that manages OS worker threads.
- Creating a graphical desktop application or browser GUI (visualization is limited to self-contained HTML reports via existing visualizers).
- Automatic publishing or pushing to external remote package registries without explicit human authorization.

## Further Notes

- Governed by Epistemic Node `DEC-digestive-substrate` and [ADR-0033](docs/adr/0033-epistemic-skill-digestion-and-synthesis-substrate.md).
- Implementation tickets will be filed in `.scratch/metis-daedalus-skill-substrate/issues/` numbered sequentially from `01`.
