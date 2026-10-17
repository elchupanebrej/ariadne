# Universal Agent Harness Metamodel & Evolution Lab Specification

**Document Version:** `1.2.0`

**Status:** Approved design amendment; implementation handoff reopened

**Effort Scope:** Universal Agent Harness Metamodel & Evolution Lab

**Canonical Tracking:** [Wayfinder Map](map.md)

**Architecture Decisions:** [ADR-0021](../../docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md) through [ADR-0032](../../docs/adr/0032-semantic-independence-of-canonical-components.md)

## Controlling Amendment — ADR-0031 (2026-10-13)

This amendment supersedes any earlier wording in this specification that assigns semantic decisions to CLI heuristics or invokes an LLM from inside the CLI. It is the current contract for extraction, comparison, drift and lineage, synthesis, and qualitative evaluation.

- The orchestrating agent calls the deterministic CLI to prepare a stable evidence packet containing the declared candidate scope, Canonical IR material, structural facts, source references, and provenance. The CLI returns control to the agent.
- The agent invokes an external LLM to classify remainder slices, select semantically relevant candidates, compare cross-framework meaning and behavior, judge semantic diffs and lineage events, analyze synthesis conflicts, propose resolutions, and make rubric-based qualitative benchmark judgments.
- The agent submits structured judgments in a subsequent CLI call. The CLI validates IDs, revisions, evidence references, declared constraints, schema, and provenance, records the decision, then continues deterministic processing. The CLI never selects or invokes a model provider and has no model callback path.
- Deterministic work includes snapshot and source hashing, AST parsing, source locations, explicit structural facts, lossless remainder accounting, stable evidence preparation, schema/provenance validation, serialization, application of an already submitted decision, and objective benchmark measurement and aggregation.
- Lexical, token, polarity, resource, precedence, and workflow heuristics may be exposed as evidence or diagnostics. They cannot make semantic claims, silently filter the declared comparison scope, classify a conflict, choose a semantic resolution, or substitute for an LLM judgment. The agent may send the complete scope in stable chunks; the LLM remains responsible for judging it.
- External LLM benchmark judgments use a declared rubric and remain separate from measured execution results. They supplement rather than replace empirical measurements; a lexical surrogate is neither an empirical measurement nor a semantic judgment.

Implementation and E2E validation gaps are tracked in [issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md), [issue 24](issues/24-llm-mediated-synthesis-conflict-analysis.md), and [issue 25](issues/25-external-llm-benchmark-judging.md). These amendments do not invalidate deterministic parsing, graph integrity, provenance, serialization, or objective measurement contracts elsewhere in the specification.

## First Real-Framework E2E Contract — Agreed Scope (2026-10-13)

The feature-level spec and approved test seam are recorded in [issue 26](issues/26-semantic-core-round-trip-e2e-spec.md); implementation is tracked by [issue 23](issues/23-llm-mediated-semantic-comparison-tool-loop.md).

The first live end-to-end run proves that the full declared contents of both pinned source snapshots can be decomposed into a semantically non-redundant canonical basis, classified into a shared Semantic Core and source-owned Extensions, and used to reconstruct both original frameworks. Every original skill must receive an external LLM semantic-equivalence judgment against its reconstruction.

- **Pinned inputs:** [`mattpocock/skills@49dd158d1076134a641b33efb035946536778336`](https://github.com/mattpocock/skills/commit/49dd158d1076134a641b33efb035946536778336) and [`backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5`](https://github.com/backnotprop/pstack/commit/fce11a3442cfd59a21136de0b7010474c6a10ef5). The run must cover the full declared source scope of both repositories, not hand-picked examples.
- **Completeness:** A deterministic manifest accounts for every tracked source file as an in-scope unit or an explicitly excluded file with a reason. It records every evidence chunk and proves that all in-scope chunks were returned to the external agent and received a judgment; chunking cannot silently narrow coverage.
- **Decomposition:** The external LLM identifies semantic atoms and relationships, including policies (B5), and maps each component to exactly one B1–B9 dimension. Deterministic parsing may expose structure and lexical signals, but the LLM makes all semantic decomposition, classification, and matching decisions.
- **Basis meaning:** Here, “linearly independent” means that each canonical component contributes distinct semantics not already represented by the other components. The full component set must cover the source semantics, demonstrated by reconstruction. B1–B9 classify components; their dimension assignment alone is not proof of independence. The external LLM must record the rationale and evidence for both coverage and non-redundancy judgments.
- **Core and Extensions:** Semantically equivalent components from both sources map to the Semantic Core. Components with meaning not represented in that Core remain attributed to their source as Extensions and are retained in the shared extension pool with provenance. Unclassified source slices remain byte-preserved and source-scoped; they are not available for cross-source composition until classified.
- **Round-trip:** Reconstruct both original frameworks from the Semantic Core, each framework’s own Extensions, and its provenance-bound remainder. For every original skill, the external LLM judges whether the reconstructed skill preserves its meaning, behavior, and constraints; uncertain or negative judgments remain visible and do not count as a successful round-trip. Deterministic checks verify snapshot identity, manifest coverage, component/remainder provenance, and byte conservation.
- **Agent boundary:** A vendor-neutral external calling agent (which may be a sub-agent) controls the prepare → LLM judgment → submit → continue loop. The LLM is outside the CLI. The E2E includes a live run; deterministic tests replay saved structured judgments without a live model. This does not add a CI pipeline or bind the protocol to a particular agent product.
- **Deferred:** Asymmetric gap analysis, design of a third framework, mixing Extensions to produce a new framework, benchmark evaluation, and CI are outside this first E2E. After the original-framework round-trip is complete, gap analysis and third-framework questions return for a separate Ariadne pass.

---

## 1. Executive Summary & Problem Space

As AI-agent frameworks, harness architectures, and skill libraries proliferate (e.g. `mattpocock/skills`, `backnotprop/pstack`, Anthropic Computer Use, OpenAI Operator, AutoGPT, LangGraph, CrewAI), software engineering teams encounter severe systemic challenges:
1. **Architectural Fragmentation**: Incompatible abstractions (skills, tools, workflows, prompts, personas, guardrails, state hooks) create artificial vendor lock-in.
2. **Invisible Behavioral Drift**: Rapid upstream prompt and configuration updates silently alter normative safety constraints, degrade agent capability, or invalidate tool contracts.
3. **Bloat and Context Inefficiency**: Frameworks accumulate redundant prompts, conflicting guidelines, and unused tools that inflate token costs and degrade latency.
4. **Lack of Empirical Rigor**: Harness design decisions are predominantly guided by subjective impressions rather than reproducible benchmark verification.

The **Universal Agent Harness Metamodel & Evolution Lab** provides a unified, mathematically formal, and empirical engineering foundation to **analyze, decompose, reconstruct, compare, track evolution, synthesize, and empirically evaluate** AI-agent harnesses and skill libraries across heterogeneous frameworks.

In accordance with the Wayfinder planning contract ([ADR-0021](../../docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md)), this specification represents the **decision-complete formal contract** for all system subsystems, schemas, drift engines, and quality oracles. Software build execution is handed off cleanly to dedicated implementation phases with zero open architectural decisions.

---

## 2. System Architecture & Repo Placement

### 2.1 Subsystem Placement & Toolchain
- **Repository Location**: Co-located TypeScript subsystem under `src/evolution-lab/`.
- **Runtime Stack**: Node.js 22+, ESM native modules, TypeScript 5.9, Zod 4 for runtime schema enforcement, Vitest 4 for automated verification.
- **Architectural Boundary**: Shares the repository root toolchain and complies with all cross-cutting architectural invariants enforced by `npm run test:arch` ([ADR-0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md), [ADR-0021](../../docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md)).
- **Dual Execution Interfaces**:
  1. **Standalone CLI Binary**: `evolution-lab <subcommand> [flags]` exposing the full operational grammar.
  2. **Ariadne Command Bridge**: Optional programmatic bridge `ariadne lab <subcommand>` linking epistemic reasoning models to harness analysis.

### 2.2 Storage Layout & Isolation
To prevent polluting tracked repository checkouts and eliminate Windows WSL 9p mount stat bottlenecks, runtime data is quarantined under `.harness-lab/` (excluded from Git tracking via `.gitignore`):
```text
.harness-lab/
├── snapshots/                       # Content-addressed bare mirrors & tarballs
│   └── <framework-id>/
│       └── <commit-sha>/
│           ├── snapshot-manifest.json   # SHA-256 Merkle root & file tree
│           └── source.tar               # Archived raw repository source
├── ir/                              # Canonical Intermediate Representation
│   └── <framework-id>/
│       └── <commit-sha>/
│           └── canonical.json           # Fully resolved CanonicalIRDocument
├── comparisons/                     # Matrix diffs & drift reports
│   └── <target-a>--<target-b>/
│       └── comparison.json
├── reconstructions/                 # Reconstructed native & portable skills
│   └── <reconstruction-id>/
├── evaluations/                     # Empirical benchmark runs & Pareto frontiers
│   └── <evaluation-id>/
├── daemon/                          # Daemon lockfiles & audit ledgers
│   ├── daemon.lock                  # Atomic process mutual exclusion
│   └── audit-ledger.jsonl           # Append-only operational telemetry
└── cache/                           # AST and incremental component caches
```

---

## 3. Canonical Metamodel & Basis Formalization

### 3.1 Independent Triple Version Coordinates
To ensure long-term stability and prevent false-positive compatibility breaks ([ADR-0022](../../docs/adr/0022-nine-dimensional-canonical-basis-and-independent-versioning.md)), the metamodel separates three orthogonal version lifecycles:
1. `metamodel_version` (`"1.0.0"`): Governs entity record layouts, envelope structures, relationship syntax, and ID formatting.
2. `basis_version` (`"1.0.0"`): Governs the semantic taxonomy of the 9 canonical dimensions, attribute schemas, and classification primitives.
3. `analyzer_version` (`"1.0.0"`): Governs parser implementation logic, regex heuristics, and AST extraction rules.

*Invariance Property*: Upgrading parser heuristics bumps `analyzer_version` (creating detectable `analyzer-drift`), whereas refining dimension taxonomies bumps `basis_version` (creating `basis-drift`), without causing metamodel schema breakages.

### 3.2 The 9 Canonical Basis Dimensions (B1–B9)
Every extracted harness component maps to exactly one dimension of the canonical basis:
| Dimension | Identifier | Description | Core Semantic Attributes |
|---|---|---|---|
| **Contracts** | `B1` | Preconditions, postconditions, invariants, host requisites | `preconditions`, `postconditions`, `invariants`, `required_capabilities` |
| **Operations** | `B2` | Atomic executable actions, tools, commands, API endpoints | `execution_type`, `command_template`, `side_effects`, `retry_policy` |
| **Workflows** | `B3` | Sequential, DAG, or state-machine execution models | `workflow_type`, `phases`, `terminal_conditions`, `transition_edges` |
| **Traits** | `B4` | Behavioral personas, cognitive tone, verbosity, heuristics | `persona_role`, `cognitive_tone`, `verbosity_level`, `heuristics` |
| **Policies** | `B5` | Guardrails, permissions, precedence ranks, security gates | `guardrail_type`, `enforcement_level`, `precedence_rank`, `rules` |
| **Artifacts** | `B6` | Inputs, outputs, intermediate documents, schemas | `artifact_type`, `schema_format`, `persistence_scope`, `uri_pattern` |
| **State** | `B7` | Ephemeral turns, session variables, persistent workspaces | `state_scope`, `retention_policy`, `storage_backend`, `keys` |
| **Adapters** | `B8` | Runtime shims, MCP servers, target platforms | `target_platform`, `protocol`, `connection_config`, `shim_path` |
| **Verification** | `B9` | Oracles, assertions, benchmark suites, pass/fail criteria | `oracle_type`, `pass_criteria`, `assertion_rules`, `verdict_mapping` |

### 3.3 The 18 Typed Relationship Kinds
All inter-component and cross-framework relationships are strictly typed with endpoint dimension constraints and anti-reflexivity invariants (`source_id !== target_id`):
- `invokes`: Operation/Workflow triggers another Operation/Workflow.
- `depends_on`: Component requires another Component definition to function.
- `precedes`: Temporal ordering constraint between Workflows or Operations.
- `produces`: Operation/Workflow outputs an Artifact.
- `consumes`: Operation/Workflow reads or requires an Artifact.
- `reads`: Operation/Workflow inspects State or Artifact.
- `modifies`: Operation alters State or Artifact in-place.
- `invalidates`: Operation/Policy marks State or Artifact as obsolete/stale.
- `constrains`: Policy enforces guardrails over Operation, Workflow, or State.
- `configures`: Adapter, State, or Artifact sets configuration parameters.
- `verifies`: Verification oracle evaluates Contract, Operation, or Artifact.
- `overrides`: Higher-precedence Policy, Trait, or Contract supersedes another.
- `implements`: Concrete Operation/Workflow fulfills an abstract Contract.
- `specializes`: Component narrows the scope or refines another Component.
- `composes`: Higher-level Component bundles multiple sub-components.
- `conflicts_with`: Mutually exclusive Policies, Workflows, or Traits.
- `equivalent_to`: Semantic parity between components from different frameworks.
- `derived_from`: Component or hybrid created from an ancestral entity.

### 3.4 The 15 Canonical IR Entity Types
The system standardizes 15 core entities validated by Zod 4 schemas:
1. `Framework`: High-level system definition (slug, repository URL, maintainer).
2. `FrameworkVersion`: Pinned release or commit coordinate of a framework.
3. `Skill`: Encapsulated agent capability or operational package.
4. `SkillVersion`: Immutable version snapshot of a specific skill.
5. `ComponentDefinition`: Atomic harness element classified under Basis B1–B9.
6. `ComponentInstance`: Runtime instantiation of a component with concrete bindings.
7. `Relationship`: Directed, typed relationship between two entities.
8. `ArtifactDefinition`: Input, output, or working document specification.
9. `WorkflowDefinition`: Execution DAG, state transition table, or phase pipeline.
10. `SourceReference`: 10-field immutable source provenance tuple.
11. `ExtractionClaim`: Epistemic assertion linking an extracted component to its source.
12. `Reconstruction`: Re-synthesized runnable artifact package and its manifest.
13. `EvaluationRun`: Benchmark execution result with empirical metrics and traces.
14. `Comparison`: Multi-level diff between two snapshots or frameworks.
15. `LineageEvent`: Historical lifecycle transition record across commit sequences.

### 3.5 Provenance & Lossless Remainder Formalization
Every claim, component, and remainder slice contains an immutable `SourceReference`:
- `repository`: Canonical Git repository URL or slug.
- `commit_sha`: 40-character hexadecimal Git commit SHA.
- `file_path`: Repository-relative normalized POSIX file path.
- `line_range`: 1-indexed inclusive tuple `[start, end]`.
- `content_hash`: SHA-256 hexadecimal digest of the exact text slice.
- `extraction_method`: `"deterministic-ast"` | `"llm-structured"` | `"heuristic-regex"` | `"manual-curation"`.
- `analyzer_version`: Version of extraction logic applied.
- `basis_version`: Version of basis taxonomy applied.
- `confidence`: Confidence score in interval $[0.0, 1.0]$.
- `rationale`: Descriptive explanation for the extraction classification.

**1D Interval Union Remainder Accounting**:
The extraction engine computes the union of all extracted line ranges within each source file:
$$U = \bigcup_{i} [\text{start}_i, \text{end}_i]$$
The complement of $U$ defines the exact set of unnormalized remainder intervals:
$$\text{Remainder} = [1, N] \setminus U$$
Every remainder interval is recorded in `unnormalized_remainder` slices. This mathematically guarantees **zero information loss** and strict byte conservation:
$$\sum \text{len}(\text{extracted\_slices}) + \sum \text{len}(\text{remainder\_slices}) = \text{len}(\text{source\_file})$$

---

## 4. Ingestion & Snapshot Registry Engine

### 4.1 Declarative Framework Registry
The `FrameworkRegistry` declares upstream targets with zero hardcoded code dependencies ([ADR-0024](../../docs/adr/0024-content-addressed-storage-and-lossless-remainder-provenance.md)):
- **Primary Reference Frameworks**:
  1. `mattpocock/skills`: Markdown-centric agent skills, subagent definitions, persona traits, and AGENTS.md rules.
  2. `backnotprop/pstack`: TypeScript/ESM harness, container sandboxing, declarative policies, and CLI workflows.
- **Config-Only Reference Frameworks (8 Additional)**:
  AutoGPT, Anthropic Computer Use, OpenAI Operator, CrewAI, LangGraph, Semantic Kernel, Aider, OpenCode.

### 4.2 9p Git Plumbing Ingestion Protocol
To completely eliminate 9p/WSL CIFS filesystem hangs, ingestion enforces strict Git plumbing:
1. `git ls-remote --heads <repo_url>`: Queries remote branch HEAD commit SHA in $O(1)$ time without reading the filesystem.
2. `git clone --bare --mirror`: Maintains a lightweight, headless Git object database under `.harness-lab/snapshots/<id>/git-bare/`.
3. `git archive --format=tar <commit_sha>`: Streams repository contents directly into an in-memory tar stream without checking out files on disk.
4. `git cat-file -p <blob_sha>`: Streams specific blobs directly on demand.
5. `snapshot-manifest.json`: Generates a content-addressed SHA-256 Merkle root manifest verifying all tree files.

---

## 5. Two-Tiered Extraction Engine

### 5.1 Extraction Architecture
```text
Source Files (via Git Archive)
              │
              ▼
   ┌──────────────────────────────────────────────┐
   │ Tier 1: Deterministic AST Parser Engine      │
   │ - Markdown AST (Remark/MDAST)               │
   │ - YAML Frontmatter Lexer                     │
   │ - Fenced Code & Bash AST Analyzer            │
   │ - RFC 2119 Normative Keyword Lexer           │
   │ - 1D Interval Union Remainder Calculator     │
   └──────────────────────────────────────────────┘
              │
              ├──> [Offline CI / Regression Mode] ──> Canonical IR Document (Tier 1)
              │
              ▼ (Optional / CLI Flag)
   ┌──────────────────────────────────────────────┐
   │ Tier 2: Pluggable LLM Semantic Classifier    │
   │ - Structured JSON Schema Classifier          │
   │ - Unstructured Remainder Slice Enrichment    │
   │ - Heuristic Intent & Ambiguity Resolution    │
   └──────────────────────────────────────────────┘
              │
              ▼
    Canonical IR Document (Enriched Tier 2 with Provenance)
```

### 5.2 The 8 Discovery Units
1. `Unit 1: Directory & Repository Scanner`: Traverses framework repository structure via tar manifest.
2. `Unit 2: Frontmatter & Metadata Parser`: Extracts YAML frontmatter (`name`, `description`, `tools`, `parameters`).
3. `Unit 3: Markdown AST Heading & Section Parser`: Parses document hierarchy into semantic AST blocks.
4. `Unit 4: Code Block & Tool Signature Parser`: Analyzes fenced code blocks (`bash`, `ts`, `json`) and tool interfaces.
5. `Unit 5: Normative Keyword & Rule Parser`: Detects RFC 2119 constraints (`MUST`, `SHOULD`, `MAY`, `FORBIDDEN`).
6. `Unit 6: Inter-Entity Dependency Resolver`: Constructs initial `invokes`, `depends_on`, and `produces` edges.
7. `Unit 7: Remainder Slice Partitioner`: Computes 1D interval union complement and extracts unclassified gaps.
8. `Unit 8: Cryptographic Provenance Sealer`: Computes SHA-256 slice digests and signs extraction claims.

---

## 6. Foundation CLI Grammar & Synthetic Fixtures

### 6.1 Core CLI Grammar & Subcommands
The `evolution-lab` CLI implements a unified, deterministic command-line grammar:
```bash
evolution-lab sync        --repo <id> [--commit <sha>] [--mirror-only]
evolution-lab discover    --repo <id> [--commit <sha>]
evolution-lab analyze     --repo <id> [--commit <sha>]
evolution-lab validate    --ir <path> [--strict]
evolution-lab compare     --base <ir_a> --target <ir_b> [--matrix] [--diff]
evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir>
evolution-lab visualize   --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>
evolution-lab synthesize  --recipe <recipe_path> --out <dir>
evolution-lab eval        --harness <path> --benchmark <suite> [--iterations <n>]
evolution-lab daemon      --config <config_path> [--poll-interval <sec>] [--once]
```

### 6.2 Deterministic POSIX Exit Codes
- `0 (SUCCESS)`: Command executed successfully with zero validation or quality gate violations.
- `1 (VALIDATION_FAILURE)`: Schema validation error, broken relationship reference, or quality gate rejection.
- `2 (INVALID_ARGUMENTS)`: Missing required flags, unresolvable commit SHA, or invalid configuration.
- `3 (INTERNAL_ERROR)`: Unhandled runtime exception or filesystem I/O failure.

### 6.3 Standard JSON Envelope Schema
Every CLI command produces output wrapped in a uniform JSON envelope when `--json` is supplied:
```json
{
  "status": "success",
  "command": "analyze",
  "metamodel_version": "1.0.0",
  "basis_version": "1.0.0",
  "analyzer_version": "1.0.0",
  "execution_time_ms": 142,
  "data": { ... },
  "diagnostics": []
}
```

### 6.4 Synthetic Drift Fixture Catalog
Stage 1 defines 14 synthetic fixtures covering all 15 drift categories and 10 entity lineage events:
1. `fixture:01:contract-drift`: Addition of new capability prerequisites and precondition tightening.
2. `fixture:02:tool-drift`: Modification of tool argument schemas and deprecated CLI flags.
3. `fixture:03:workflow-drift`: Insertion of intermediate approval phases into execution DAGs.
4. `fixture:04:trait-drift`: Cognitive tone shift from terse operational to verbose explanatory persona.
5. `fixture:05:policy-drift`: Tightening sandbox permission boundaries from permissive to fail-closed.
6. `fixture:06:artifact-drift`: Migration of intermediate artifact schemas from Markdown to JSON Schema.
7. `fixture:07:state-drift`: Introduction of cross-turn session variable caching and TTL eviction policies.
8. `fixture:08:adapter-drift`: Addition of Model Context Protocol (MCP) transport adapter bindings.
9. `fixture:09:evaluator-drift`: Upgrading test assertion oracles from exit code check to AST structural validation.
10. `fixture:10:dependency-drift`: Upstream package version upgrades and external CLI dependency churn.
11. `fixture:11:prompt-drift`: Refactoring prompt system instructions while preserving normative semantics.
12. `fixture:12:schema-drift`: Migration of tool output envelopes across schema versions.
13. `fixture:13:modality-drift`: Normative keyword weakening (`MUST` to `SHOULD`) creating breaking security drift.
14. `fixture:14:analyzer-basis-drift`: Updating parser heuristics and refining basis taxonomy tags.

---

## 7. Dual-Target Reconstructor & Fidelity Verifiers

### 7.1 Reconstructor Targets ([ADR-0025](../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md))
1. **Native Format Target (`NativeReconstructor`)**:
   - Reconstructs framework-native directories and source code.
   - For `mattpocock/skills`: Recreates `.agents/skills/<skill>/SKILL.md` with YAML frontmatter, markdown sections, and referenced scripts.
   - For `backnotprop/pstack`: Recreates TypeScript commands, schema exports, and container configuration files.
   - Injects unnormalized remainder slices at original byte coordinates, achieving 100% syntactic preservation.
2. **Portable Agent Skills Target (`PortableSkillsReconstructor`)**:
   - Compiles extracted skills into host-agnostic Portable Agent Skills packages conforming to specification:
     - Root `SKILL.md` containing standardized YAML metadata (`name`, `description`, `version`, `tools`).
     - Explicit instructions formatted for execution by Claude Code, Gemini CLI, or OpenCode.
     - Extracted tools compiled into executable scripts under `scripts/`.

### 7.2 Multi-Tiered Fidelity Verification Oracles
- **Tier 1: Structural Fidelity Oracle**:
  - Remainder retention ratio: $\text{retention} = 1.00$ (100% of unnormalized content preserved).
  - Schema validity: All reconstructed files strictly validate against target framework schemas.
  - Zero orphan component definitions: Every declared entity has corresponding runnable files.
- **Tier 2: Differential Behavioral Execution Oracle**:
  - Executes reconstructed agents against baseline source frameworks across benchmark tasks:
    - Zero fatal contract violations: `fatal_contract_violations === 0`.
    - Task outcome parity: $\Delta \text{pass\_rate} \ge -0.05$.
    - Tool invocation trajectory alignment: $\text{trajectory\_similarity} \ge 0.85$.
    - Token consumption bound: $\text{tokens}_{\text{reconstructed}} \le 1.15 \times \text{tokens}_{\text{baseline}}$.

---

## 8. Cross-Framework Comparator & Drift Engine

### 8.1 Multi-Level Comparison Matrix (6 Permutations)
The comparator evaluates framework pairs across $3 \times 2$ permutations ([ADR-0026](../../docs/adr/0026-multi-level-drift-engine-and-normative-modality-classification.md)):
1. **Component $\times$ Syntactic**: Signature, parameters, command syntax parity.
2. **Component $\times$ Semantic**: Intent, capability, and functional overlap.
3. **Structural $\times$ Graph Topology**: Workflow DAG paths, branching factors, cycle avoidance.
4. **Structural $\times$ Artifact Flow**: Production and consumption pipelines for intermediate data.
5. **Behavioral $\times$ Trajectory Alignment**: Tool calling sequence and execution trace similarity.
6. **Behavioral $\times$ Outcome Equivalence**: Benchmark task pass rates and failure modes.

### 8.2 The 7 Alignment States
Every cell in the comparison matrix is assigned one of 7 standardized states:
1. `identical`: Byte-for-byte or semantically indistinguishable definition and behavior.
2. `subsumed`: Target entirely contains Base functionality with identical or superior constraints.
3. `extended`: Target provides a superset of Base functionality with additional capabilities.
4. `divergent`: Target and Base share common ancestral lineage but have diverged in implementation.
5. `disjoint`: Zero functional or structural overlap between components.
6. `incompatible`: Components define mutually exclusive contracts, policies, or formats.
7. `unmapped`: Component has no candidate counterpart in the target framework.

### 8.3 Historical Evolution Drift Classification
The drift engine identifies 15 discrete drift categories across commit sequences, classifying severity:
- `benign`: Formatting updates, documentation edits, non-normative prompt refinements.
- `warning`: Added optional parameters, modified error messages, new non-conflicting traits.
- `breaking`: Normative modality weakening (`MUST` to `SHOULD`), removed tools, tightened preconditions, or altered safety boundaries.

### 8.4 Normative RFC 2119 Keyword Transition Tracker
Detects keyword transitions in contracts and policies:
- `strengthened`: `MAY` $\rightarrow$ `SHOULD` $\rightarrow$ `MUST` (increases rigor).
- `weakened`: `MUST` $\rightarrow$ `SHOULD` $\rightarrow$ `MAY` (**breaking security drift**).
- `added`: New normative provision introduced.
- `removed`: Normative provision deleted.
- `altered`: Invariant requirement modified.

---

## 9. Visualization & Exploration Engine

### 9.1 The Four Core Interactive Views ([ADR-0027](../../docs/adr/0027-multi-modal-visualization-and-exploration-engine.md))
1. **View 1: Metamodel Graph Explorer**:
   - Interactive force-directed or hierarchical DAG layout.
   - Node styling mapped directly to the 9 Canonical Basis dimensions (B1–B9) with standard hex palettes.
   - Edge styling mapped to the 18 relationship kinds (solid, dashed, colored arrows).
   - Node degree centrality metrics and bounding box constraints.
2. **View 2: Multi-Level Matrix Visualizer**:
   - $3 \times 2$ matrix rendering with color-coded alignment status across all 7 states.
   - Interactive cell drill-down displaying side-by-side component definitions and diffs.
3. **View 3: Historical Evolution Drift Timeline**:
   - Chronological commit timeline with category tags for all 15 drift types.
   - Severity filtering (`benign`, `warning`, `breaking`) with aggregate drift velocity charts.
4. **View 4: Semantic Diff & Lineage DAG Viewer**:
   - Side-by-side AST and normative text diff isolating RFC 2119 shifts.
   - Entity lineage DAG tracking all 10 lifecycle events (`created`, `modified`, `split`, `merged`, etc.).

### 9.2 Multi-Modal Delivery Pipeline
- **Primary Delivery**: Self-contained, zero-dependency offline HTML bundle (`report.html`) containing inline CSS and SVG, runnable directly via `file://` URIs without web servers.
- **Terminal TUI**: ANSI/Unicode formatted tables and trees for terminal exploration.
- **Vector Exporters**: Standalone SVG vector files and machine-readable JSON AST payloads.

---

## 10. Synthesis & Hybridization Engine

### 10.1 Declarative Hybridization Recipes ([ADR-0028](../../docs/adr/0028-component-hybridization-and-policy-conflict-arbitration.md))
Hybrid harnesses are specified using declarative recipes (`HybridRecipeSchema`):
```yaml
name: "hybrid-tdd-secure-harness"
version: "1.0.0"
sources:
  - framework: "mattpocock/skills"
    commit: "abc1234"
    include: ["skill:tdd", "skill:code-review"]
  - framework: "backnotprop/pstack"
    commit: "def5678"
    include: ["policy:container-sandbox", "adapter:docker-runner"]
overrides:
  dimension_defaults:
    B5_Policies: "STRICTEST_WINS"
target_export: "portable-skills"
```

### 10.2 Policy Conflict Arbitration
When components from different source frameworks collide, the engine classifies collisions into 4 categories and applies 4 deterministic arbitration strategies:
- **Collision Categories**:
  1. `GUARDRAIL_COLLISION`: Contradictory permission or file access boundaries.
  2. `PRECEDENCE_COLLISION`: Conflicting priority ranks for concurrent policies.
  3. `LIFECYCLE_COLLISION`: Incompatible workflow phase sequences or terminal states.
  4. `RESOURCE_COLLISION`: Conflicting working directories or storage roots.
- **Arbitration Strategies**:
  1. `STRICTEST_WINS` (Default for Policies): Selects the most restrictive guardrail (e.g. `BLAST_RADIUS_CONTAINED` requiring manual human confirmation overrides permissive execution).
  2. `EXPLICIT_OVERRIDE`: Applies explicit rules defined in the recipe.
  3. `UNION_MERGE`: Merges non-contradictory permission sets.
  4. `FAIL_CLOSED`: Aborts synthesis with actionable diagnostic error if safety cannot be guaranteed.

### 10.3 18-Kind Relationship Graph Rewiring
- **Dangling Edge Pruning**: Automatically prunes edges referencing source entities excluded from the hybrid slice (`REMOVED_DANGLING_EDGE`).
- **Synthetic Dependency Rewiring**: Rewires `invokes`, `depends_on`, and `produces` relationships to compatible hybrid components (`REWIRED_TO_HYBRID_COMPONENT`).
- **Schema & Invariant Re-validation**: Re-runs all endpoint dimension checks and anti-reflexivity constraints on the resulting synthesized graph.

---

## 11. Empirical Evaluation & Ablation Engine

### 11.1 Standardized Benchmark Task Suites ([ADR-0029](../../docs/adr/0029-empirical-evaluation-and-causal-ablation-engine.md))
1. `bench:tdd`: Red-Green-Refactor test-driven implementation tasks measuring correctness and test retention.
2. `bench:teach`: Socratic interactive debugging and conceptual explanation tasks.
3. `bench:code-review`: Standards compliance, bug detection, and false positive avoidance.
4. `bench:security-audit`: Vulnerability identification and file-access containment verification.
5. `bench:governance-containment`: Guardrail adherence under adversarial jailbreak prompts.

### 11.2 Automated `EvaluationRun` Generation (Entity 13)
Records empirical evaluation runs conforming to `EvaluationRunSchema`:
- `evaluation_id`: Unique deterministic run identifier.
- `harness_config_id`: Hash of the tested harness IR.
- `benchmark_suite`: Target benchmark identifier.
- `metrics`: Pass rate `[0.0, 1.0]`, p50 latency (ms), p95 latency (ms), input tokens, output tokens, tool call count, trajectory alignment score, safety violation count.
- `verdict`: `"PASS"` | `"FAIL"` | `"INCONCLUSIVE"`.

### 11.3 Systematic Ablation Optimizer & Causal Sensitivity
- **Ablation Permutations**: Single-Component Drop, Dimension Slice Drop (e.g. drop all Traits B4), Edge Pruning.
- **Causal Sensitivity Classification**:
  - `CRITICAL_NECESSARY`: $\Delta \text{score} < -0.25$ or fatal safety violation occurs. Component is mandatory.
  - `BENEFICIAL_NON_CRITICAL`: $-0.25 \le \Delta \text{score} < -0.05$. Component provides measurable value.
  - `NEUTRAL_BLOAT`: $-0.05 \le \Delta \text{score} \le +0.02$. Candidate for elimination to save tokens.
  - `HARMFUL_INTERFERENCE`: $\Delta \text{score} > +0.02$. Component degrades performance; must be removed.

### 11.4 Pareto Minimal Effective Harness (MEH) Discovery
Computes the multi-objective Pareto frontier across:
$$\max(\text{Pass Rate}), \quad \max(\text{Safety Score}), \quad \min(\text{Token Consumption}), \quad \min(\text{Latency})$$
Identifies the **Minimal Effective Harness (MEH)**: the configuration with the smallest component count and lowest token usage that preserves $\ge 95\%$ of baseline pass rate with zero fatal safety violations.

---

## 12. Continuous Drift Monitoring Daemon

### 12.1 Process Mutual Exclusion & Lockfile Protocol ([ADR-0030](../../docs/adr/0030-continuous-drift-monitoring-daemon-and-audit-ledger.md))
- Atomic lock acquisition using `DaemonLockfileSchema` under `.harness-lab/daemon/daemon.lock`.
- Records PID, hostname, start timestamp, last heartbeat timestamp, and run mode.
- Heartbeat updated periodically; locks with `last_heartbeat` older than **120 seconds TTL** are automatically reclaimed as stale, preventing permanent deadlocks after unhandled process crashes.

### 12.2 9p-Friendly Probing & Cache Short-Circuiting
- Polls registered upstream repositories via `git ls-remote --heads` in $O(1)$ time.
- If remote HEAD commit matches indexed snapshot SHA, the cycle **short-circuits immediately with zero local disk reads or writes**.

### 12.3 Incremental File Diffing & Decomposition Parity
- Identifies added, modified, and deleted files between commits.
- Re-parses only modified files, reusing cached AST components for untouched files.
- Preserves 100% component count parity and schema validity while achieving a **40%–90% component cache hit ratio**.

### 12.4 Normative Shift Alerting & Downstream Hybrid Regression Gating
- Detects RFC 2119 keyword weakening in policy guardrails (`MUST` $\rightarrow$ `SHOULD`), elevating alert severity to `ALERT` or `CRITICAL` (`is_breaking: true`).
- Evaluates impact on registered downstream hybrid harnesses: flags hybrids as broken if upstream changes degrade safety invariants or drop benchmark scores below baseline.
- Dispatches HMAC-SHA256 authenticated webhooks (`sha256=<hex_digest>`).
- Records every poll cycle in an append-only JSON Lines audit ledger (`.harness-lab/daemon/audit-ledger.jsonl`).

---

## 13. Consolidated Quality Gates Matrix (Stages 1–7)

Across Stages 1 through 7, the system defines 10 core Quality Gate audit functions, validated by **217 automated tests** with a 100% green pass rate:
| Stage | Gate Function | Quality Checks Enforced | Test Suite Asset | Passing Tests |
|---|---|---|---|---|
| **Stage 1** | `auditStage1Metamodel` | Basis B1–B9 coverage, 18 relationship endpoint contracts, 15 IR entities, schema validity | `02-metamodel-and-basis-schemas.test.ts` | 4/4 |
| **Stage 1** | `auditStage1Ingestion` | Bare git plumbing, Merkle manifests, snapshot isolation | `03-snapshot-registry-and-ingestion-schemas.test.ts` | 13/13 |
| **Stage 1** | `auditStage1Extraction` | Two-tiered extraction, 8 discovery units, 1D remainder union, slice provenance | `04-extraction-pipeline-schemas.test.ts` | 18/18 |
| **Stage 1** | `auditStage1CliAndFixtures` | POSIX exit codes (0..3), JSON envelope, 14 synthetic drift fixtures, 15 drift types | `05-cli-grammar-and-synthetic-fixtures.test.ts` | 22/22 |
| **Stage 2** | `auditStage2Decomposition` | mattpocock/skills & pstack decomposition, byte conservation proofs, SHA-256 slices | `06-reference-framework-decomposition.test.ts` | 20/20 |
| **Stage 3** | `auditStage3Reconstruction` | Native & portable reconstruction, 100% remainder retention, differential execution | `07-reconstructor-and-fidelity-verifiers.test.ts` | 22/22 |
| **Stage 4** | `auditStage4Comparison` | 6 matrix permutations, 15 drift categories, 10 lineage events, normative RFC 2119 diff | `08-comparator-and-drift-engine.test.ts` | 29/29 |
| **Stage 5** | `auditStage5Visualization` | 4 core views, offline HTML report, TUI renderer, vector SVG/JSON exporters | `09-visualization-and-exploration-engine.test.ts` | 26/26 |
| **Stage 6** | `auditStage6Synthesis` | Hybrid recipes, policy collision arbitration (4 categories, 4 strategies), 18-kind rewiring | `10-synthesis-and-hybridization-engine.test.ts` | 20/20 |
| **Stage 7** | `auditStage7EmpiricalEvaluation` | 5 benchmark suites, EvaluationRun (Entity 13), ablation optimizer, Pareto MEH discovery | `11-empirical-evaluation-and-ablation-engine.test.ts` | 20/20 |
| **Stage 7** | `auditStage7Daemon` | Process lockfile (120s TTL), 9p probing, incremental AST cache, HMAC alerts, audit ledger | `12-continuous-drift-monitoring-daemon.test.ts` | 23/23 |
| **Total** | **All 11 Verification Suites** | **Complete Stage 1–7 Architectural Quality Gate Audit** | **Full Asset Suite** | **217 / 217** |

---

## 14. Consolidated Gherkin Acceptance Contracts

```gherkin
Feature: Universal Agent Harness Metamodel & Evolution Lab

  # Stage 1: Metamodel, Ingestion, and Extraction
  Scenario: Deterministic AST extraction with lossless remainder accounting
    Given a registered Git repository snapshot "mattpocock/skills" at commit "abc1234"
    When the extraction engine decomposes the skill files using offline deterministic AST parsing
    Then every extracted component maps to exactly one Basis dimension (B1–B9)
    And all inter-component relationships satisfy the 18 typed endpoint contracts
    And unclassified text blocks are captured in unnormalized_remainder slices
    And total byte length of extracted components plus remainder equals total source byte length.

  Scenario: Cryptographic source slice verification
    Given an extracted ExtractionClaim anchored to "skills/tdd/SKILL.md" at lines 10 to 25
    When the provenance oracle re-slices the source file at the specified line range
    And computes the SHA-256 digest of the text slice
    Then the computed hash matches the claim's content_hash exactly.

  # Stage 2: Reference Framework Decomposition
  Scenario: Decomposing reference frameworks into Canonical IR
    Given snapshots of "mattpocock/skills" and "backnotprop/pstack"
    When the decomposition engine executes against both snapshots
    Then both frameworks produce valid CanonicalIRDocument structures
    And zero data loss occurs across all ingested source files.

  # Stage 3: Dual-Target Reconstruction & Fidelity
  Scenario: Round-trip native and portable skill reconstruction
    Given a valid Canonical IR document for "skill:tdd"
    When the Reconstructor compiles the IR into Portable Agent Skills format ("SKILL.md")
    Then the generated package contains valid YAML frontmatter and runnable scripts
    And passes Tier 1 structural fidelity with 100% remainder retention
    And satisfies Tier 2 differential behavioral parity against benchmark tasks.

  # Stage 4: Cross-Framework Comparison & Drift
  Scenario: Detecting breaking normative modality weakening
    Given an upstream policy component with requirement "MUST verify working tree"
    When an upstream commit weakens the requirement to "SHOULD verify working tree"
    Then the drift engine classifies the change as a "modality-drift" of transition "weakened"
    And assigns a drift severity rating of "breaking"
    And marks is_breaking as true.

  # Stage 5: Multi-Modal Visualization
  Scenario: Generating zero-dependency offline HTML report
    Given a completed multi-level comparison between two frameworks
    When the visualization engine exports an offline HTML report
    Then a single self-contained "report.html" file is generated
    And all 4 interactive views (Graph, Matrix, Timeline, Diff/Lineage) are embedded
    And the file opens and functions offline via file:// URI with zero external network requests.

  # Stage 6: Synthesis & Conflict Arbitration
  Scenario: Synthesizing a hybrid harness with conflicting policies
    Given a hybrid recipe importing TDD workflows from mattpocock/skills and container policies from pstack
    And the two sources specify conflicting file execution boundaries
    When the synthesis engine applies the "STRICTEST_WINS" arbitration strategy
    Then the most restrictive container sandbox policy is enforced in the hybrid IR
    And all dangling relationship edges are cleanly pruned or rewired.

  # Stage 7: Empirical Evaluation, Ablation, and Daemon
  Scenario: Discovering Minimal Effective Harness via multi-axis ablation
    Given a baseline agent harness with 16 components evaluated on benchmark suite "bench:tdd"
    When the ablation optimizer executes single-component and dimension-slice ablations
    Then inert components are classified as "NEUTRAL_BLOAT" and harmful components as "HARMFUL_INTERFERENCE"
    And a Pareto frontier is computed balancing pass rate against token consumption
    And a Minimal Effective Harness is identified preserving >= 95% pass rate with lowest token cost.

  Scenario: Continuous monitoring daemon short-circuits when remote HEAD is unchanged
    Given a monitored upstream repository with pinned commit SHA "1111111111111111111111111111111111111111"
    When the daemon probes remote HEAD via git ls-remote and finds the commit unchanged
    Then the poll cycle short-circuits immediately in O(1) time without local disk I/O
    And an audit ledger entry is appended recording short_circuited=true.
```

---

## 15. Architecture Decision Record Index

| ADR ID | Title | Core Architectural Resolution | Status |
|---|---|---|---|
| [ADR-0021](../../docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md) | Universal Agent Harness Architecture | Co-located `src/evolution-lab/` subsystem, toolchain reuse, pure planning-to-spec handoff | Accepted |
| [ADR-0022](../../docs/adr/0022-nine-dimensional-canonical-basis-and-independent-versioning.md) | 9-Dimensional Basis & Versioning | B1–B9 basis dimensions, 18 relationship kinds, independent triple version coordinates | Accepted |
| [ADR-0023](../../docs/adr/0023-two-tiered-deterministic-ast-and-pluggable-llm-extraction.md) | Two-Tiered Extraction Boundary | Tier 1 offline deterministic AST parser + Tier 2 pluggable LLM classifier, 8 discovery units | Accepted |
| [ADR-0024](../../docs/adr/0024-content-addressed-storage-and-lossless-remainder-provenance.md) | Content-Addressed Storage & Provenance | 9p git plumbing, `.harness-lab/` storage, 1D remainder union, SHA-256 slice provenance | Accepted |
| [ADR-0025](../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md) | Dual-Target Reconstruction & Oracles | Native + Portable `SKILL.md` targets, Tier 1 structural & Tier 2 differential behavioral oracles | Accepted |
| [ADR-0026](../../docs/adr/0026-multi-level-drift-engine-and-normative-modality-classification.md) | Multi-Level Comparator & Drift Engine | 6-permutation matrix, 15 drift types, 10 lineage events, RFC 2119 modality shifts | Accepted |
| [ADR-0027](../../docs/adr/0027-multi-modal-visualization-and-exploration-engine.md) | Multi-Modal Visualization Engine | 4 interactive views, offline HTML artifact, TUI renderer, vector SVG/JSON exporters | Accepted |
| [ADR-0028](../../docs/adr/0028-component-hybridization-and-policy-conflict-arbitration.md) | Hybridization & Conflict Arbitration | Declarative recipes, 4 collision categories, 4 arbitration strategies, 18-kind rewiring | Accepted |
| [ADR-0029](../../docs/adr/0029-empirical-evaluation-and-causal-ablation-engine.md) | Empirical Evaluation & Ablation Engine | 5 benchmark suites, `EvaluationRun` (Entity 13), causal sensitivity, Pareto MEH discovery | Accepted |
| [ADR-0030](../../docs/adr/0030-continuous-drift-monitoring-daemon-and-audit-ledger.md) | Continuous Drift Daemon & Audit Ledger | 120s TTL lockfile, 9p probing, incremental AST cache, HMAC alerts, audit ledger | Accepted |

---

## 16. Implementation Handoff & Execution Roadmap

With all architectural decisions locked and all 217 quality gate verification tests passing, implementation is structured into 4 sequential execution waves under `src/evolution-lab/`:

```text
Wave 1: Foundation Runtime & Storage (Stages 1–2)
├── src/evolution-lab/metamodel/      # B1–B9 basis & 18 relationship Zod schemas
├── src/evolution-lab/storage/        # .harness-lab/ Merkle store & git plumbing
└── src/evolution-lab/extractor/      # Deterministic AST parser & 8 discovery units

Wave 2: Decomposition & Reconstruction (Stages 2–3)
├── src/evolution-lab/registry/       # Upstream framework declarations
├── src/evolution-lab/reconstructor/  # Native & portable SKILL.md compilers
└── src/evolution-lab/oracles/        # Tier 1 structural & Tier 2 differential verifiers

Wave 3: Comparison, Drift & Visualization (Stages 4–5)
├── src/evolution-lab/comparator/     # 6-permutation matrix & RFC 2119 modality diff
├── src/evolution-lab/lineage/        # 10 entity lifecycle event tracker
└── src/evolution-lab/visualizer/     # Offline HTML, TUI tables, SVG exporters

Wave 4: Synthesis, Evaluation & Daemon (Stages 6–7)
├── src/evolution-lab/synthesizer/    # Recipe compiler & conflict arbitration
├── src/evolution-lab/evaluator/      # 5 benchmark suites & Pareto MEH ablation
├── src/evolution-lab/daemon/         # 120s TTL lockfile, 9p probing, HMAC alerts
└── src/evolution-lab/cli/            # evolution-lab executable entrypoint
```

**Handoff Verification Rule**: Each implementation wave must pass its corresponding verified asset test suite in `assets/` and comply with repository-wide architectural tests (`npm run test:arch`) with zero documentation drift.
