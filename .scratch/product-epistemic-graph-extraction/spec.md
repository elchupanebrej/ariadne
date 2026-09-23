# Specification: Product Epistemic Graph Extraction

**Status**: Ready for Implementation  
**Created**: 2026-09-18  
**Effort Slug**: `product-epistemic-graph-extraction`  
**Map**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/map.md)  
**Governing Documents**:
- [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)
- [ADR-0007: Deterministic Provenance Algebra and Claim-Class Compatibility Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)
- [ADR-0014: Three-Way Branch Epistemic Merge](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0014-three-way-branch-epistemic-merge.md)
- [ADR-0016: Decision-Based Closure and Supersession](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md)
- [ADR-0017: EpistemicGraph as Sole Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)
- [ADR-0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)

---

## 1. Executive Summary & Problem Statement

Extracting an authentic [Ariadne Epistemic Graph](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md) from an existing codebase requires understanding two complementary dimensions:
1. **The Historical Trajectory**: Git commits, developer intentionality, architectural decisions, tradeoffs, and supersessions.
2. **The Current Substrate**: Manifests, entrypoints, exported APIs, module boundaries, architectural hubs ("god nodes"), and test suites.

A naive approach of dumping raw git logs and source trees directly into an LLM fails due to context explosion, high noise-to-signal ratio, hallucinated evidence, and violation of the Epistemic Focus Boundary ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)).

This specification establishes a **two-phase hybrid architecture**:
- **Phase 1 (Deterministic Collector)**: A fast, zero-external-dependency CLI tool that extracts and semantically filters Git history and current codebase state into a normalized `ProductContextBundle` JSON.
- **Phase 2 (Agentic Synthesizer)**: A specialized agent skill that performs semantic reasoning, derives architectural frames, candidate mechanisms, technical contradictions, and decisions, binds empirical evidence from test suites, and commits the resulting epistemic graph atomically via `EpistemicGraph.batch()`.

---

## 2. Architectural Boundary & Guarantees

```
┌─────────────────────────────────────────────────────────────────────────┐
│ HOST / EXTRACTION LAYER (Outside Ariadne Core)                          │
│                                                                         │
│  Phase 1: Deterministic Collector CLI                                   │
│  ┌───────────────────────┐         ┌─────────────────────────────────┐ │
│  │ Git Repository        │         │ Codebase State                  │ │
│  │ (log, numstat, diff)  │         │ (graphify-out / Fallback Scan)  │ │
│  └──────────┬────────────┘         └────────────────┬────────────────┘ │
│             │                                       │                   │
│             └───────────────────┬───────────────────┘                   │
│                                 ▼                                       │
│                   ProductContextBundle (JSON)                           │
│                                 │                                       │
│  Phase 2: Agentic Synthesizer Skill (.agents/skills/product-graph/)     │
│  ┌──────────────────────────────┴────────────────────────────────────┐  │
│  │ LLM Semantic Synthesis: FRAME, CAN, CTR, DEC, CLM, EVD           │  │
│  │ Strict Provenance Lattice Clamping (ADR-0007)                    │  │
│  │ Evolutionary Decision Supersession (ADR-0016)                    │  │
│  └──────────────────────────────┬────────────────────────────────────┘  │
└─────────────────────────────────┼───────────────────────────────────────┘
                                  │ Atomic Events Batch
┌─────────────────────────────────▼───────────────────────────────────────┐
│ ARIADNE CORE ENGINE                                                     │
│                                                                         │
│  EpistemicGraph.batch() (ADR-0017)                                      │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ • Schema Validation (NodeSchema, EdgeSchema)                      │  │
│  │ • Deductive DAG & Cycle Integrity Checks                          │  │
│  │ • 5-Phase Journal Sync & Append-Only History                      │  │
│  │ • Derived Projections Refresh (.ariadne/cards/, index, report)    │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Architectural Guarantees
1. **Epistemic Focus Boundary ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md))**:
   The core `ariadne` package contains **no** LLM client dependencies, git scrapers, or file-walking engines. The extraction pipeline lives strictly in host tooling (`scripts/` and `.agents/skills/`).
2. **Single Public Graph Seam ([ADR-0017](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md))**:
   Mutations are applied through `EpistemicGraph.batch()`, guaranteeing atomic append-only persistence to the journal.
3. **Strict Provenance Lattice ([ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md))**:
   Assertions from commit messages are clamped to `PROPOSED` or `ASSUMED`. No claim receives `MEASURED` provenance without verified test targets.

---

## 3. Data Contracts & Schemas

### 3.1 `CommitChainSnapshot` Schema (Phase 1)

Defines the filtered, chronologically ordered sequence of repository commits:

```typescript
export type EpistemicRelevanceTier = "CRITICAL" | "SIGNIFICANT" | "SUPPORTING" | "NOISE";

export interface CommitRecord {
  sha: string;                      // Full 40-character hex SHA
  shortSha: string;                 // 7-character abbreviated SHA
  parents: string[];                // Parent commit SHAs
  author: string;                   // Author identity
  date: string;                     // ISO-8601 timestamp
  subject: string;                  // Subject line
  body: string;                     // Message body
  tier: EpistemicRelevanceTier;     // Computed relevance tier
  type: string;                     // Conventional commit type (feat, refactor, etc.)
  diffstat?: {
    filesChanged: number;
    insertions: number;
    deletions: number;
  };
  changedFiles?: Array<{
    path: string;
    status: "A" | "M" | "D" | "R";
    zone: "ARCH_DOCS" | "DATA_SCHEMA" | "DOMAIN_CORE" | "TESTS" | "OTHER";
  }>;
  epistemicHints?: {
    suggestedNodeTypes: Array<"FRAME" | "DEC" | "CAN" | "CTR" | "HYP" | "CLM" | "EVD" | "TRANS">;
    suggestedEdges: string[];
    supersedesCandidate?: string;
  };
}

export interface CommitChainSnapshot {
  schemaVersion: "ariadne-commit-chain-v1";
  repository: {
    root: string;
    defaultBranch: string;
    currentHead: string;
  };
  summary: {
    totalScanned: number;
    retainedCommits: number;
    tierCounts: Record<EpistemicRelevanceTier, number>;
  };
  commits: CommitRecord[];
}
```

#### Extraction Delimiter Protocol
To prevent parsing corruption on arbitrary commit messages, `git log` must be invoked using non-printable ASCII delimiters:
```bash
git log --format="%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e"
```
- Field Separator: `0x1f` (`%x1f`)
- Record Separator: `0x1e` (`%x1e`)
- Subtree Pathspec Exclusion: `:(exclude)node_modules/* :(exclude)dist/* :(exclude)*-lock.*`

---

### 3.2 `ProjectStateSnapshot` Schema (Phase 1)

Defines the current state of the codebase, integrating with `graphify-out/` when available:

```typescript
export interface SubsystemCommunity {
  name: string;
  memberCount: number;
  keySymbols: string[];
}

export interface GodNodeInfo {
  id: string;
  label: string;
  sourceFile: string;
  degree: number;
}

export interface EvidentiaryCandidate {
  filePath: string;
  testRunner: "vitest" | "pytest" | "cargo" | "jest" | "custom";
  evidentiaryRung: number; // 1 to 9 (ADR-0007)
  category: "FunctionalBehavior" | "ConcurrencyInvariance" | "ThroughputCapacity" | "FaultResilience";
}

export interface ProjectStateSnapshot {
  schemaVersion: "ariadne-project-state-v1";
  hasGraphify: boolean;
  packageInfo?: {
    name?: string;
    version?: string;
    scripts: string[];
  };
  subsystems: SubsystemCommunity[];
  godNodes: GodNodeInfo[];
  evidenceCandidates: EvidentiaryCandidate[];
  existingDocs: Array<{
    path: string;
    type: "ADR" | "CONTEXT" | "README" | "SPEC";
    title: string;
  }>;
  extractedAt: string;
}
```

#### Graphify Adapter & Fallback Degradation
- **Primary Mode (`hasGraphify: true`)**:
  Reads `graphify-out/graph.json` directly (0 token cost AST extraction). Extracts communities via `community_name`, god nodes via degree centrality $d(v) = \text{in} + \text{out}$, filtering out file nodes and built-in noise labels (`Error`, `String`, `Promise`).
- **Fallback Mode (`hasGraphify: false`)**:
  Parses `package.json`, `Cargo.toml`, `pyproject.toml`, derives subsystems from top-level directory names under `src/`, god nodes from static import frequencies, and test suites from file globs (`**/*.test.*`, `tests/**`).

---

### 3.3 `ProductContextBundle` Schema

The combined envelope produced by Phase 1:
```json
{
  "schemaVersion": "ariadne-product-context-v1",
  "workspaceRoot": "/path/to/project",
  "currentHead": "1e9fe62546113e5203197c9dbfbb884836f3d586",
  "commitChain": { /* CommitChainSnapshot */ },
  "projectState": { /* ProjectStateSnapshot */ }
}
```

---

## 4. Formal Epistemic Mapping Rules (Phase 2)

Phase 2 maps entities from the context bundle to the canonical Ariadne schema:

| Context Entity | Ariadne Node Type | Provenance | Target Edge & Direction | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| Subsystem / Community | `FRAME` | `PROPOSED` | — | Defines capability domains and problem boundaries. |
| God Node / Core Export | `CAN` | `PROPOSED` | `CAN` $\xrightarrow{\text{fulfills}}$ `FRAME` | Represents the active architectural mechanism implementing the domain frame. |
| Tradeoff / Refactor Commit | `CTR` | `PROPOSED` | — | Captures technical contradiction between two opposing parameters (ADR-0006). |
| Architectural Decision | `DEC` | `DECIDED` | `DEC` $\xrightarrow{\text{resolves}}$ `CTR`<br>`DEC` $\xrightarrow{\text{chooses}}$ `CAN` | Authoritative policy choice settling a contradiction and selecting mechanisms. |
| Asserted Capability | `CLM` | `PROPOSED` / `ASSUMED` | `CLM` $\xrightarrow{\text{depends_on}}$ `CAN` | Invariant or property asserted by commit message or documentation. |
| Verified Test Suite | `EVD` | `MEASURED` | `EVD` $\xrightarrow{\text{supports}}$ `CLM` | Empirical evidence backed by passing test suite path and test runner. |
| Breaking Architecture Change | `TRANS-` | `PROPOSED` | `TRANS-` $\xrightarrow{\text{transitions_to}}$ `CAN` | Represents temporary transition mechanism across major version bumps. |

### Strict Provenance Lattice Invariant
Under [ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md):
$$\mathbf{U} \sqsubset \mathbf{A} \sqsubset \mathbf{P} \sqsubset \mathbf{D} \sqsubset \mathbf{M} \sqsubset \mathbf{F} \sqsubset \mathbf{L}$$
1. Commit message text is authored intent $\implies$ provenance is strictly clamped to $\mathbf{P}$ (`PROPOSED`) or $\mathbf{A}$ (`ASSUMED`).
2. $\mathbf{M}$ (`MEASURED`) is granted **only** if backed by an `EVD` node referencing an existing, valid test fixture.

---

## 5. Incremental Lifecycle, Revision Tracking & Supersession

### 5.1 Extraction State Manifest (`.ariadne/extract-manifest.json`)
Tracks the current extraction frontier:
```json
{
  "last_extracted_revision": "1e9fe62546113e5203197c9dbfbb884836f3d586",
  "branch": "main",
  "extracted_at": "2026-09-18T12:00:00.000Z",
  "revision_chain": [
    "c0ffee1...",
    "1e9fe62..."
  ]
}
```

### 5.2 Linear Fast-Forward vs. Diverged History
Before running an incremental extraction:
```bash
git merge-base --is-ancestor <last_extracted_revision> HEAD
```
- **Exit Code 0 (Ancestor)**: Linear progression. Extractor queries only `<last_extracted_revision>..HEAD`.
- **Exit Code 1 (Not Ancestor)**: History was rebased, squashed, or force-pushed.
  - **Policy**: Incremental delta is aborted with `DIVERGED_HISTORY`.
  - **Action**: Mandatory `--full-rebuild` to avoid invalidating the causal DAG.

### 5.3 Supersession Protocol ([ADR-0016](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md))
When a newer commit replaces an existing architectural mechanism:
1. Emits `ariadne supersede <old-dec-id> <new-dec-id> --reason "<commit message>"`.
2. The old decision node transitions to `SUPERSEDED`, recording `superseded_by: <new-dec-id>`.
3. An edge of type `supersedes` is established between the new and old decisions.
4. The superseded decision remains in graph history to preserve the "why" of product evolution.

### 5.4 Potentially Stale Support ([ADR-0014](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0014-three-way-branch-epistemic-merge.md))
When an existing test file bound to an `EVD` node is deleted or substantially rewritten:
1. The evidence node is flagged as `POTENTIALLY_STALE`.
2. Dependent `CLM` nodes are flagged as requiring re-verification.
3. Does not crash or delete graph history; alerts host orchestrator to run `ariadne submit-evidence` or `ariadne gate`.

---

## 6. Execution Seams & Tool Contracts

### 6.1 Phase 1 CLI Tool Contract
- **Command**: `node scripts/extract-product-context.mjs [options]`
- **Arguments**:
  - `--workspace <dir>`: Workspace directory root (default: current directory).
  - `--since <rev>`: Optional base revision for incremental extraction.
  - `--until <rev>`: Head revision (default: `HEAD`).
  - `--limit <num>`: Maximum commits to scan (default: 100).
  - `--output <path>`: Destination path (default: `.ariadne/extract/context-bundle.json`).
- **Exit Codes**:
  - `0`: Success.
  - `1`: Git execution error.
  - `2`: Diverged history requiring full rebuild.

### 6.2 Phase 2 Agent Skill Contract
- **Skill Path**: `.agents/skills/product-graph/SKILL.md`
- **Trigger**: Invoked by user (`/extract-product-graph`) or automated workflow.
- **Input**: Reads `.ariadne/extract/context-bundle.json`.
- **Output**: Generates atomic batch payload and executes `EpistemicGraph.batch()`.
- **Verification**: Executes `ariadne status` and `ariadne report` to confirm graph validity.

---

## 7. Acceptance Criteria & Quality Gates

1. **Extraction Determinism & Performance**:
   - Running Phase 1 on a repository with 1,000 commits completes in $< 5.0$ seconds.
   - Zero corruption from commit message multiline text or special characters.
2. **Epistemic Invariant Validation**:
   - `ariadne status` confirms zero unvalidated schemas.
   - All `MEASURED` claims cite valid, reachable test files.
   - All `DEC` nodes reference valid `CAN` mechanisms and/or `CTR` contradictions.
3. **Supersession Integrity**:
   - Replaced architectural decisions are marked `SUPERSEDED`, never deleted from history.
   - Linear ancestry checks prevent corrupted incremental updates on rebased branches.
4. **Degradation Mode Invariance**:
   - Operates identically whether `graphify-out/` is present or absent (falling back to directory/manifest scanner).
