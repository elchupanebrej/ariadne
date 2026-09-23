# Research: Codebase State Inspection and Optional Graphify Adapter

**Ticket Reference**: [02-codebase-state-and-optional-graphify-adapter.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/issues/02-codebase-state-and-optional-graphify-adapter.md)  
**Map Context**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/map.md)  
**Relevant ADRs**: [ADR-0018: Epistemic Focus Boundary](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR-0017: EpistemicGraph as Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md), [ADR-0007: Provenance Algebra & Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)  
**Status**: Complete  

---

## 1. Executive Summary

Extracting an authentic Ariadne Epistemic Graph from an arbitrary codebase requires inspecting two complementary facets of truth:
1. **The Historical Trajectory**: Git commits, authorial intent, commit message rationale, diffs, and supersessions (Ticket 01).
2. **The Current Substrate**: Manifests, entrypoints, exported symbols, module boundaries, architectural hubs ("god nodes"), test suites, and documentation/ADRs (Ticket 02).

Without a structured snapshot of the current substrate, an epistemic synthesis engine risks hallucinating nonexistent entrypoints, mistaking obsolete historical claims for active invariants, and failing to bind empirical evidence (`EVD` nodes) to actual passing test suites.

This research defines how an extractor inspects an arbitrary repository. When [graphify](file:///home/elchupanebrej/.gemini/config/skills/graphify/SKILL.md) has analyzed the project (producing `graphify-out/graph.json`), the extractor leverages its AST-extracted call graph, Louvain/Leiden community detection, and degree-ranked god nodes. When graphify is absent, the extractor gracefully degrades to a deterministic, zero-external-dependency **Fallback Scanner** that derives entrypoints from package manifests, architectural communities from directory hierarchies, god nodes from static import-frequency analysis, and evidentiary candidates from test suites and ADR directories.

Both execution paths converge on a normalized, strictly typed **`ProjectStateSnapshot`** schema, which serves as the deterministic input to the epistemic synthesis pipeline.

---

## 2. Ariadne Adapter Architecture and Rules Alignment

### 2.1 Adapter Structure in Ariadne
Ariadne's existing adapters under [src/adapters/](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/) establish three foundational architectural conventions:

1. **Lifecycle Machine & Pointer Schemes** ([src/adapters/lifecycle.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/lifecycle.ts)):
   - Adapters implement `OwnerAdapter<TStartRequest, TReceipt>` exposing `capabilities()`, `start()`, `resume()`, `cancel()`, and `events()`.
   - All inputs, receipts, and artifacts are addressed via uniform URI pointers (`file://`, `workspace://`, `adapter://`, `contract://`, `ariadne://`).
   - Mutation outcomes track `effectState` (`committed`, `no_effect`, `ambiguous`).

2. **Environment & Shadow State Detection** ([src/adapters/gsd/detector.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/gsd/detector.ts)):
   - Workspace detection operates non-destructively: it inspects disk markers (e.g. `.planning/` or `graphify-out/`), returns typed environment records (`GsdEnvironment`), and enforces strict shadow-state boundaries (`assertNoShadowState`).
   - Similarly, the `GraphifyAdapter` must inspect the workspace without altering existing repository state.

3. **Artifact Normalization & Ingest Translation** ([src/adapters/matt/ingest.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/matt/ingest.ts)):
   - External inputs (e.g., test outputs, research notes) are parsed defensively into canonical Ariadne nodes ([NodeSchema](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts)).
   - Distinguishes verdict strings (`SUPPORTED`, `FALSIFIED`, `INCONCLUSIVE`) and maps executed test results to `MEASURED` provenance.

### 2.2 Host vs. Epistemic Boundary (ADR-0018)
Under [ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md), Ariadne owns only the Epistemic Graph (claims, evidence, contradictions, decisions, invalidation, gates). File walking, AST parsing, subprocess execution, and LLM calls belong to the **host/agent layer**. 
Therefore:
- The `GraphifyAdapter` and fallback scanner reside in the host extraction pipeline or a dedicated ingest adapter.
- The output of the inspection is a pure data artifact: `ProjectStateSnapshot`.
- The snapshot contains no mutating methods or LLM prompts—only verified structural facts.

### 2.3 Graphify Knowledge Graph Rules
According to [.agents/rules/graphify.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/rules/graphify.md) and [SKILL.md](file:///home/elchupanebrej/.gemini/config/skills/graphify/SKILL.md):
- When `graphify-out/graph.json` exists, tools should query the graph directly (`query_graph`, `god_nodes`, `get_community`, `shortest_path`).
- AST extraction in graphify is deterministic, AST-only, and token-free (`cost.json` confirms 0 input / 0 output tokens for code extraction).
- `GRAPH_REPORT.md` provides human-readable architectural summaries, while `graph.json` provides machine-readable NetworkX JSON.

---

## 3. Deep Dive: `graphify-out/graph.json`

### 3.1 NetworkX Node-Link Schema
Direct inspection of [graphify-out/graph.json](file:///home/elchupanebrej/winhome/Projects/ariadne/graphify-out/graph.json) shows that it serializes a NetworkX node-link structure:

```json
{
  "directed": false,
  "multigraph": false,
  "graph": {},
  "nodes": [
    {
      "id": "graph_epistemic_graph_epistemicgraph",
      "label": "EpistemicGraph",
      "norm_label": "epistemicgraph",
      "source_file": "graph/epistemic-graph.ts",
      "source_location": "L45",
      "community": 1,
      "community_name": "Core Epistemic Types",
      "file_type": "code",
      "_callable": true,
      "_callable_class": true,
      "_origin": "ast",
      "confidence": "EXTRACTED"
    }
  ],
  "links": [
    {
      "source": "cli_commands_gate_rungate",
      "target": "graph_epistemic_graph_epistemicgraph",
      "relation": "calls",
      "_origin": "ast",
      "confidence": "EXTRACTED",
      "confidence_score": 1.0,
      "context": "call",
      "source_file": "cli/commands/gate.ts",
      "source_location": "L88",
      "weight": 1.0,
      "type_only": false
    }
  ]
}
```

#### Node Properties
| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique scoped identifier, e.g. `<dir>_<file>_<symbol>` |
| `label` | `string` | Symbol name (e.g. `EpistemicGraph`, `Node`, `AriadneError`) |
| `norm_label` | `string` | Lowercase normalized string for matching |
| `source_file` | `string` | Relative path from project root (e.g. `graph/epistemic-graph.ts`) |
| `source_location` | `string` | Line anchor (e.g. `L45`, `L100-L120`) |
| `community` | `number` | Integer community identifier (0-indexed by size) |
| `community_name` | `string` | Curated architectural label (e.g. "Core Epistemic Types") |
| `file_type` | `string` | Categorization: `"code"`, `"document"`, `"paper"`, `"image"` |
| `_callable` | `boolean` | `true` if symbol is a function, method, or class constructor |
| `_callable_class` | `boolean` | `true` if symbol is a class or interface |
| `_origin` | `string` | Source of extraction: `"ast"` (deterministic) or `"semantic"` (LLM) |
| `confidence` | `string` | Honesty rating: `"EXTRACTED"`, `"INFERRED"`, `"AMBIGUOUS"` |

#### Link Properties
| Field | Type | Description |
|---|---|---|
| `source` | `string` | Source Node ID |
| `target` | `string` | Target Node ID |
| `relation` | `string` | Relation type: `calls`, `indirect_call`, `imports`, `imports_from`, `re_exports`, `references`, `inherits`, `implements`, `method`, `contains`, `dynamic_import` |
| `confidence` | `string` | `"EXTRACTED"`, `"INFERRED"`, or `"AMBIGUOUS"` |
| `confidence_score`| `number` | Float [0.0, 1.0] (1.0 for EXTRACTED AST relations) |
| `source_file` | `string` | Relative file path where edge originates |
| `source_location` | `string` | Line anchor where edge is initiated |
| `type_only` | `boolean` | `true` for TypeScript `import type` or interface-only dependencies |
| `weight` | `number` | Edge traversal weight |

### 3.2 Extracting Subsystems and Communities
In graphify, clustering partitions the graph into cohesive subgraphs using the Louvain or Leiden modularity optimization algorithm:
1. **Direct Node Attribute Reading**: Every node in `graph.json` contains `community` (integer ID) and `community_name` (curated label).
2. **Grouping Algorithm**:
   ```typescript
   function extractCommunities(graphJson: GraphifyJson): Map<number, CommunityData> {
     const communities = new Map<number, CommunityData>();
     for (const node of graphJson.nodes) {
       const cid = node.community ?? -1;
       if (!communities.has(cid)) {
         communities.set(cid, {
           id: cid,
           name: node.community_name || `Community ${cid}`,
           nodes: [],
           files: new Set<string>(),
         });
       }
       const comm = communities.get(cid)!;
       comm.nodes.push(node);
       if (node.source_file) comm.files.add(node.source_file);
     }
     return communities;
   }
   ```
3. **Inter-Community Flow**: By iterating through `links`, edges crossing community boundaries ($C(source) \ne C(target)$) form the macro architectural dependency DAG.

### 3.3 Extracting "God Nodes" (Architectural Anchors)
In graphify's analytical engine (`graphify.analyze.god_nodes`), God Nodes represent the central abstractions of the codebase. They are calculated by:
1. Computing total node degree $d(v) = \text{in-degree}(v) + \text{out-degree}(v)$.
2. Filtering out noise nodes using `_is_file_node(G, node_id)`:
   - File-level containers: node label matches the filename basename (e.g. `index.ts`, `migration.ts`).
   - Method stubs: label starts with `.` and ends with `()` (e.g. `.constructor()`, `.addEdge()`).
   - Structurally isolated functions: ends with `()` and $d(v) \le 1$.
   - Built-in noise symbols: matches `_BUILTIN_NOISE_LABELS` (`Error`, `String`, `Promise`, `Mock`, `Dict`, `List`, `Path`, `os`, `json`, etc.).
   - Concept and JSON-key synthetic nodes.
3. Sorting the remaining nodes by degree descending. In Ariadne, this isolates:
   - `AriadneError` (56 edges)
   - `syntaxError()` (55 edges)
   - `Node` (38 edges)
   - `GraphStorage` (36 edges)
   - `resolveCliWorkspace()` (34 edges)
   - `migrateWorkspace()` (34 edges)
   - `assertMigrationPath()` (33 edges)
   - `reconcileMergeContradiction()` (33 edges)
   - `validateGraph()` (31 edges)
   - `AriadneTeachingSession` (30 edges)

These God Nodes indicate the core abstractions that must receive prominent representation in the Epistemic Graph as primary `CLM` or `FRAME` nodes.

### 3.4 Cycle and Anomaly Detection
Graphify flags architectural circularities in `GRAPH_REPORT.md` (e.g. `graph/recovery.ts -> graph/storage.ts -> graph/storage-driver.ts -> graph/recovery.ts`). The `GraphifyAdapter` extracts these cycles directly, recording them as architectural friction points that often correlate with historical refactorings or latent contradictions (`CTR`).

---

## 4. Design of the Zero-Dependency Fallback Scanner

When `graphify-out/` is absent, the extractor cannot assume graphify or NetworkX is installed. It must execute a fast, deterministic scan using Node.js standard libraries (`node:fs`, `node:path`, `node:child_process`).

### 4.1 Ecosystem & Manifest Discovery
The scanner detects project type and builds metadata by querying standard manifest files:

| Ecosystem | Manifest File | Parsed Fields |
|---|---|---|
| **Node / TypeScript** | `package.json`, `tsconfig.json` | `name`, `version`, `main`, `module`, `exports`, `scripts` (`test`, `build`, `lint`), `dependencies`, `devDependencies`, `workspaces` |
| **Python** | `pyproject.toml`, `setup.cfg`, `requirements.txt` | `[project.name]`, `[project.scripts]`, `[tool.pytest]`, dependencies |
| **Rust** | `Cargo.toml` | `[package.name]`, `[lib]`, `[[bin]]`, `[dependencies]`, `[workspace.members]` |
| **Go** | `go.mod` | `module`, `go` version, `require` directives |

### 4.2 Entrypoint and Public Surface Detection
To locate entrypoints without AST graphs:
1. **Manifest Directives**: Read `exports`, `main`, and `bin` fields from `package.json` or `Cargo.toml`.
2. **Conventional Paths**:
   - `src/index.ts`, `src/index.js`, `src/main.ts`, `src/lib.rs`, `src/main.rs`, `main.go`, `app.py`.
   - CLI commands: directory scanning under `src/cli/commands/`, `cmd/`, `bin/`.
3. **Regex-Based Export Scanner**:
   - For TypeScript/JavaScript:
     - `export\s+(?:default\s+)?(?:async\s+)?(?:class|function|interface|type|const|enum)\s+([A-Za-z0-9_$]+)`
     - `export\s*\{\s*([^}]+)\s*\}`
     - `export\s*\*\s*from\s*['"]([^'"]+)['"]`
   - For Rust: `pub\s+(?:fn|struct|enum|trait|type|mod)\s+([A-Za-z0-9_]+)`
   - For Python: `__all__\s*=\s*\[([^\]]+)\]` or top-level un-indented `def ([a-zA-Z0-9_]+)` / `class ([a-zA-Z0-9_]+)`.

### 4.3 Directory-Based Subsystem Heuristic
When community detection is unavailable, directory hierarchy serves as the natural proxy for modular boundaries:
1. Identify source roots: `src/`, `lib/`, `pkg/`, `internal/`.
2. Map immediate subdirectories under source roots to architectural subsystems:
   - E.g., for Ariadne:
     - `src/adapters/` $\to$ Subsystem: `adapters`
     - `src/cli/` $\to$ Subsystem: `cli`
     - `src/core/` $\to$ Subsystem: `core`
     - `src/gates/` $\to$ Subsystem: `gates`
     - `src/graph/` $\to$ Subsystem: `graph`
     - `src/harness/` $\to$ Subsystem: `harness`
     - `src/merge/` $\to$ Subsystem: `merge`
3. Count code files and compute inter-module imports:
   - Scan top-of-file imports (e.g. `import ... from '../graph/...'`).
   - Construct a directed adjacency matrix between subsystems.

### 4.4 Test Suites & Evidentiary Candidates
Ticket 03 and [ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md) require binding claims to verified empirical evidence (`EVD` nodes). The fallback scanner discovers tests and classifies them into the Ariadne Evidentiary Ladder:

```
Rung 1: Unit assertions, mocks, pure logic checks
Rung 3: Integration tests, multi-component lifecycle
Rung 5: Concurrency invariance, race condition stress, worker pools
Rung 8: Throughput benchmarks, load testing, performance profiling
Rung 9: Formal verification, exhaustive model checks
```

#### Test Discovery Patterns:
- **Files**: `*.test.ts`, `*.spec.ts`, `*_test.go`, `test_*.py`, `tests/*.rs`.
- **Directories**: `test/`, `tests/`, `__tests__/`, `spec/`, `benchmark/`, `benches/`.
- **Classification Heuristics**:
  - Contains `bench`, `perf`, `criterion`, `benchmark` $\to$ Rung 8 (`ThroughputCapacity`).
  - Contains `worker`, `thread`, `lock`, `concurrency`, `race`, `parallel` $\to$ Rung 5 (`ConcurrencyInvariance`).
  - Contains `integration`, `e2e`, `harness`, `lifecycle` $\to$ Rung 3 (`FunctionalBehavior`).
  - Default unit test $\to$ Rung 1 (`UnitAssertion`).

### 4.5 Decision Records and Specification Documents
Locating existing decisions prevents epistemic extraction from reinventing or contradicting historical rationale:
1. **ADR Directories**: `docs/adr/`, `doc/adr/`, `.adr/`, `architecture/decisions/`.
   - Scan for numbered markdown files (e.g., `0018-epistemic-focus-and-host-owned-operations.md`).
   - Extract Title, Status (`accepted`, `proposed`, `superseded`), Context, Decision, Consequences.
2. **Context and Architecture Specs**:
   - `CONTEXT.md`, `ARCHITECTURE.md`, `README.md`, `AGENTS.md`, `CLAUDE.md`.
   - `.planning/`, `.scratch/` tracker issues.
   - Extract section headings (`#`, `##`) to identify explicit domain terms.

### 4.6 Fallback God Node Heuristic (Import Frequency)
Without an AST call-graph:
1. Grep all files in the repository for import statements matching project-local paths.
2. Maintain an in-degree counter for imported modules and symbols:
   - Count how many files import `core/errors.js` or `graph/epistemic-graph.js`.
   - Count exported symbol occurrences across the codebase.
3. The top 10 most imported local symbols serve as the fallback "God Nodes".

---

## 5. Formal Schema: `ProjectStateSnapshot`

The unified output of both the Graphify adapter and the Fallback Scanner is a `ProjectStateSnapshot`.

### 5.1 TypeScript / Zod Definitions

```typescript
import { z } from "zod";

export const ExtractionModeSchema = z.enum([
  "graphify_full",
  "graphify_ast_only",
  "fallback_static",
  "hybrid",
]);

export const EvidentiaryRungSchema = z.union([
  z.literal(1), // UnitAssertion
  z.literal(2), // StatefulComponent
  z.literal(3), // IntegrationLifecycle
  z.literal(4), // SubsystemBoundary
  z.literal(5), // ConcurrencyInvariance
  z.literal(6), // FaultTolerance
  z.literal(7), // ResourceBound
  z.literal(8), // ThroughputBenchmark
  z.literal(9), // FormalVerification
]);

export const ProjectEcosystemSchema = z.object({
  primary_language: z.string(),
  languages: z.array(z.string()),
  package_manager: z.string().optional(),
  manifest_path: z.string().optional(),
  build_tool: z.string().optional(),
  test_framework: z.string().optional(),
});

export const SubsystemCommunitySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  source: z.enum(["graphify_community", "directory_heuristic"]),
  cohesion_score: z.number().min(0).max(1).nullable().optional(),
  root_paths: z.array(z.string()),
  member_files: z.array(z.string()),
  exported_symbols: z.array(z.string()).optional(),
  dependencies: z.array(z.string()),
});

export const CoreAbstractionNodeSchema = z.object({
  id: z.string(),
  name: z.string(),
  source_file: z.string(),
  source_location: z.string().optional(),
  subsystem_id: z.string(),
  kind: z.enum(["class", "interface", "function", "type", "module", "constant"]),
  degree: z.number().nonnegative(),
  summary: z.string().optional(),
});

export const PublicEntrypointSchema = z.object({
  file: z.string(),
  kind: z.enum(["library", "cli", "service", "binary", "plugin"]),
  exported_symbols: z.array(
    z.object({
      name: z.string(),
      kind: z.string().optional(),
      line: z.number().optional(),
    }),
  ),
});

export const TestEvidenceCandidateSchema = z.object({
  test_file: z.string(),
  test_type: z.enum(["unit", "integration", "benchmark", "concurrency", "e2e", "fuzz"]),
  target_subsystems: z.array(z.string()),
  estimated_rung: EvidentiaryRungSchema,
  test_framework: z.string().optional(),
  test_count: z.number().int().nonnegative().optional(),
});

export const DecisionDocumentSchema = z.object({
  file: z.string(),
  doc_type: z.enum(["adr", "spec", "context", "readme", "rfc"]),
  identifier: z.string().optional(), // e.g. "ADR-0018"
  title: z.string(),
  status: z.enum(["accepted", "proposed", "superseded", "rejected", "active", "draft"]).optional(),
  summary: z.string().optional(),
  decisions: z.array(z.string()).optional(),
  supersedes: z.string().optional(),
  superseded_by: z.string().optional(),
});

export const ModuleTopologyEdgeSchema = z.object({
  source: z.string(),
  target: z.string(),
  relation: z.string(),
  weight: z.number().positive(),
  confidence: z.enum(["EXTRACTED", "INFERRED", "AMBIGUOUS"]).optional(),
});

export const ProjectStateSnapshotSchema = z.object({
  schema_version: z.literal("1.0.0"),
  project_name: z.string(),
  root_uri: z.string(),
  scanned_at: z.string().datetime({ offset: true }),
  extraction_mode: ExtractionModeSchema,
  ecosystem: ProjectEcosystemSchema,
  subsystems: z.array(SubsystemCommunitySchema),
  core_abstractions: z.array(CoreAbstractionNodeSchema),
  entrypoints: z.array(PublicEntrypointSchema),
  evidence_candidates: z.array(TestEvidenceCandidateSchema),
  decision_documents: z.array(DecisionDocumentSchema),
  topology_edges: z.array(ModuleTopologyEdgeSchema),
  detected_cycles: z.array(z.array(z.string())).optional(),
}).meta({ title: "ProjectStateSnapshot" });

export type ProjectStateSnapshot = z.infer<typeof ProjectStateSnapshotSchema>;
```

### 5.2 Complete JSON Schema (Draft 2020-12)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "ProjectStateSnapshot",
  "type": "object",
  "required": [
    "schema_version",
    "project_name",
    "root_uri",
    "scanned_at",
    "extraction_mode",
    "ecosystem",
    "subsystems",
    "core_abstractions",
    "entrypoints",
    "evidence_candidates",
    "decision_documents",
    "topology_edges"
  ],
  "properties": {
    "schema_version": { "type": "string", "const": "1.0.0" },
    "project_name": { "type": "string" },
    "root_uri": { "type": "string", "pattern": "^(file|workspace)://" },
    "scanned_at": { "type": "string", "format": "date-time" },
    "extraction_mode": {
      "type": "string",
      "enum": ["graphify_full", "graphify_ast_only", "fallback_static", "hybrid"]
    },
    "ecosystem": {
      "type": "object",
      "required": ["primary_language", "languages"],
      "properties": {
        "primary_language": { "type": "string" },
        "languages": { "type": "array", "items": { "type": "string" } },
        "package_manager": { "type": "string" },
        "manifest_path": { "type": "string" },
        "build_tool": { "type": "string" },
        "test_framework": { "type": "string" }
      }
    },
    "subsystems": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "name", "source", "root_paths", "member_files", "dependencies"],
        "properties": {
          "id": { "type": "string" },
          "name": { "type": "string" },
          "description": { "type": "string" },
          "source": { "type": "string", "enum": ["graphify_community", "directory_heuristic"] },
          "cohesion_score": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
          "root_paths": { "type": "array", "items": { "type": "string" } },
          "member_files": { "type": "array", "items": { "type": "string" } },
          "exported_symbols": { "type": "array", "items": { "type": "string" } },
          "dependencies": { "type": "array", "items": { "type": "string" } }
        }
      }
    },
    "core_abstractions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "name", "source_file", "subsystem_id", "kind", "degree"],
        "properties": {
          "id": { "type": "string" },
          "name": { "type": "string" },
          "source_file": { "type": "string" },
          "source_location": { "type": "string" },
          "subsystem_id": { "type": "string" },
          "kind": { "type": "string", "enum": ["class", "interface", "function", "type", "module", "constant"] },
          "degree": { "type": "number", "minimum": 0 },
          "summary": { "type": "string" }
        }
      }
    },
    "entrypoints": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["file", "kind", "exported_symbols"],
        "properties": {
          "file": { "type": "string" },
          "kind": { "type": "string", "enum": ["library", "cli", "service", "binary", "plugin"] },
          "exported_symbols": {
            "type": "array",
            "items": {
              "type": "object",
              "required": ["name"],
              "properties": {
                "name": { "type": "string" },
                "kind": { "type": "string" },
                "line": { "type": "integer" }
              }
            }
          }
        }
      }
    },
    "evidence_candidates": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["test_file", "test_type", "target_subsystems", "estimated_rung"],
        "properties": {
          "test_file": { "type": "string" },
          "test_type": { "type": "string", "enum": ["unit", "integration", "benchmark", "concurrency", "e2e", "fuzz"] },
          "target_subsystems": { "type": "array", "items": { "type": "string" } },
          "estimated_rung": { "type": "integer", "minimum": 1, "maximum": 9 },
          "test_framework": { "type": "string" },
          "test_count": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "decision_documents": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["file", "doc_type", "title"],
        "properties": {
          "file": { "type": "string" },
          "doc_type": { "type": "string", "enum": ["adr", "spec", "context", "readme", "rfc"] },
          "identifier": { "type": "string" },
          "title": { "type": "string" },
          "status": { "type": "string", "enum": ["accepted", "proposed", "superseded", "rejected", "active", "draft"] },
          "summary": { "type": "string" },
          "decisions": { "type": "array", "items": { "type": "string" } },
          "supersedes": { "type": "string" },
          "superseded_by": { "type": "string" }
        }
      }
    },
    "topology_edges": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["source", "target", "relation", "weight"],
        "properties": {
          "source": { "type": "string" },
          "target": { "type": "string" },
          "relation": { "type": "string" },
          "weight": { "type": "number", "exclusiveMinimum": 0 },
          "confidence": { "type": "string", "enum": ["EXTRACTED", "INFERRED", "AMBIGUOUS"] }
        }
      }
    },
    "detected_cycles": {
      "type": "array",
      "items": {
        "type": "array",
        "items": { "type": "string" }
      }
    }
  },
  "additionalProperties": false
}
```

---

## 6. Concrete `GraphifyAdapter` Interface

The `GraphifyAdapter` implements the detection, extraction, and fallback degradation loop.

### 6.1 TypeScript Interface Specification

```typescript
export interface GraphifyEnvironment {
  hasGraphifyOut: boolean;
  graphPath?: string;
  reportPath?: string;
  manifestPath?: string;
  hasGraphifyCli: boolean;
}

export interface InspectionOptions {
  /** Maximum number of top god nodes to extract (default: 10) */
  topGodNodes?: number;
  /** Whether to attempt running `graphify update .` if graphify CLI is available and graph.json is missing */
  allowAutoBuild?: boolean;
  /** Test file glob patterns override */
  testGlobs?: string[];
  /** Documentation/ADR directory paths override */
  docPaths?: string[];
}

export interface ICodebaseStateAdapter {
  detect(workspaceRoot: string): Promise<GraphifyEnvironment>;
  inspect(workspaceRoot: string, options?: InspectionOptions): Promise<ProjectStateSnapshot>;
}

export class CodebaseStateAdapter implements ICodebaseStateAdapter {
  private fallbackScanner: FallbackScanner;

  constructor(fallbackScanner?: FallbackScanner) {
    this.fallbackScanner = fallbackScanner ?? new FallbackScanner();
  }

  async detect(workspaceRoot: string): Promise<GraphifyEnvironment> {
    const graphDir = join(workspaceRoot, "graphify-out");
    const graphJson = join(graphDir, "graph.json");
    const hasGraphifyOut = existsSync(graphJson);
    const hasGraphifyCli = await checkBinaryExists("graphify");

    return {
      hasGraphifyOut,
      graphPath: hasGraphifyOut ? graphJson : undefined,
      reportPath: existsSync(join(graphDir, "GRAPH_REPORT.md")) ? join(graphDir, "GRAPH_REPORT.md") : undefined,
      manifestPath: existsSync(join(graphDir, "manifest.json")) ? join(graphDir, "manifest.json") : undefined,
      hasGraphifyCli,
    };
  }

  async inspect(workspaceRoot: string, options: InspectionOptions = {}): Promise<ProjectStateSnapshot> {
    const env = await this.detect(workspaceRoot);

    if (env.hasGraphifyOut && env.graphPath) {
      return this.inspectFromGraphify(workspaceRoot, env, options);
    }

    if (options.allowAutoBuild && env.hasGraphifyCli) {
      const built = await runCommand("graphify . --no-viz", { cwd: workspaceRoot });
      if (built.exitCode === 0) {
        const refreshedEnv = await this.detect(workspaceRoot);
        if (refreshedEnv.hasGraphifyOut && refreshedEnv.graphPath) {
          return this.inspectFromGraphify(workspaceRoot, refreshedEnv, options);
        }
      }
    }

    // Graceful degradation to pure fallback scanner
    return this.fallbackScanner.scan(workspaceRoot, options);
  }

  private async inspectFromGraphify(
    workspaceRoot: string,
    env: GraphifyEnvironment,
    options: InspectionOptions,
  ): Promise<ProjectStateSnapshot> {
    const graphRaw = JSON.parse(await readFile(env.graphPath!, "utf8"));
    const reportText = env.reportPath ? await readFile(env.reportPath, "utf8") : "";

    // 1. Extract communities & subsystems
    const subsystems = this.extractSubsystems(graphRaw, reportText);

    // 2. Extract God Nodes with noise and file-node filters
    const coreAbstractions = this.extractGodNodes(graphRaw, options.topGodNodes ?? 10);

    // 3. Extract entrypoints & manifests
    const ecosystem = await this.fallbackScanner.scanEcosystem(workspaceRoot);
    const entrypoints = await this.fallbackScanner.scanEntrypoints(workspaceRoot, ecosystem);

    // 4. Scan evidence candidates & documents
    const evidenceCandidates = await this.fallbackScanner.scanEvidenceCandidates(workspaceRoot);
    const decisionDocuments = await this.fallbackScanner.scanDecisionDocuments(workspaceRoot);

    // 5. Aggregate topology edges and cycles
    const { edges, cycles } = this.extractTopology(graphRaw, reportText);

    return {
      schema_version: "1.0.0",
      project_name: ecosystem.manifestPath ? basename(workspaceRoot) : "unknown-project",
      root_uri: `file://${resolve(workspaceRoot)}`,
      scanned_at: new Date().toISOString(),
      extraction_mode: "graphify_full",
      ecosystem,
      subsystems,
      core_abstractions: coreAbstractions,
      entrypoints,
      evidence_candidates: evidenceCandidates,
      decision_documents: decisionDocuments,
      topology_edges: edges,
      detected_cycles: cycles,
    };
  }

  // ... helper parsing methods for God Nodes, Communities, and Topology
}
```

### 6.2 Graceful Degradation Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Pipeline as Epistemic Synthesis Pipeline
    participant Adapter as CodebaseStateAdapter
    participant FS as File System
    participant Graphify as Graphify Engine
    participant Fallback as FallbackScanner

    Pipeline->>Adapter: inspect(workspaceRoot)
    Adapter->>FS: check graphify-out/graph.json
    alt graphify-out/graph.json exists
        FS-->>Adapter: Found graph.json & GRAPH_REPORT.md
        Adapter->>Adapter: Parse communities, god nodes, call-edges
        Adapter->>Fallback: Scan tests & ADRs (evidence & decisions)
        Fallback-->>Adapter: Test & doc inventory
        Adapter-->>Pipeline: ProjectStateSnapshot (graphify_full)
    else graph.json missing but allowAutoBuild=true & graphify CLI installed
        Adapter->>Graphify: run `graphify . --no-viz` (AST pass)
        Graphify-->>Adapter: Built graphify-out/
        Adapter-->>Pipeline: ProjectStateSnapshot (graphify_full)
    else graph.json missing and no auto-build
        Adapter->>Fallback: scan(workspaceRoot)
        Fallback->>FS: Scan manifests, entrypoints, directory trees
        Fallback->>FS: Grep import statements (approximate degree)
        Fallback->>FS: Classify test files into rungs 1-9
        Fallback->>FS: Parse docs/adr/ (titles, statuses, decisions)
        Fallback-->>Adapter: Assembled state
        Adapter-->>Pipeline: ProjectStateSnapshot (fallback_static)
    end
```

---

## 7. Downstream Epistemic Handoff (Tickets 03, 04, 05)

The emitted `ProjectStateSnapshot` directly feeds the subsequent phases of the product epistemic graph extraction:

1. **Ticket 03: Epistemic Mapping & Provenance Rules**:
   - `decision_documents`: ADRs marked `accepted` generate `DEC` and `CLM` nodes with `DECIDED` or `FACT` provenance. Proposed ADRs generate `PROPOSED` claims.
   - `core_abstractions` (God Nodes): Generate foundational `CLM` nodes (e.g. `CLM-EngineStorageArchitecture`).
   - `evidence_candidates`: Test files link directly to claims via `EVD` nodes. If tests pass, their claims achieve `MEASURED` provenance at the designated rung (e.g., Concurrency test $\to$ Rung 5).
   - `subsystems`: Seed the initial `FRAME` nodes that partition the conceptual graph.

2. **Ticket 04: Incremental Updates & Supersession**:
   - When a commit modifies an ADR or deletes an entrypoint, the snapshot's previous state is diffed against the new state.
   - `supersedes` / `superseded_by` attributes in ADRs trigger automatic `SUPERSEDES` edge creation in Ariadne's graph.

3. **Ticket 05: Two-Phase Pipeline Seam**:
   - The inspection step is strictly Phase 1 (deterministic).
   - It outputs `ProjectStateSnapshot` as a JSON artifact into `.scratch/` or `.ariadne/ingest/`.
   - Phase 2 (LLM synthesis) receives this JSON artifact alongside the filtered git commit chain from Ticket 01, requiring zero token bloat from scanning the raw file system.

---

## 8. Primary Source References

- [Ariadne Context: Domain Entities and Invariants](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)
- [ADR-0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)
- [ADR-0017: EpistemicGraph as Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)
- [ADR-0007: Deterministic Provenance Algebra and Claim Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)
- [Ariadne Adapter Lifecycle Definitions](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/lifecycle.ts)
- [Ariadne GSD Environment Detector](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/gsd/detector.ts)
- [Ariadne Matt Ingest Adapter](file:///home/elchupanebrej/winhome/Projects/ariadne/src/adapters/matt/ingest.ts)
- [Graphify Out Manifest](file:///home/elchupanebrej/winhome/Projects/ariadne/graphify-out/manifest.json)
- [Graphify Out Report](file:///home/elchupanebrej/winhome/Projects/ariadne/graphify-out/GRAPH_REPORT.md)
- [Graphify Out Graph JSON](file:///home/elchupanebrej/winhome/Projects/ariadne/graphify-out/graph.json)
- [Graphify Skill Specification](file:///home/elchupanebrej/.gemini/config/skills/graphify/SKILL.md)
