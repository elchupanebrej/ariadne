# Universal Agent Harness - Snapshot Registry & Ingestion Specification

**Document Version:** 1.0.0  
**Registry Schema Version:** `1.0.0`  
**Snapshot Manifest Schema Version:** `1.0.0`  
**Reference Schema Implementation:** [03-snapshot-registry-and-ingestion-schemas.ts](./03-snapshot-registry-and-ingestion-schemas.ts)  
**Parent Ticket:** [03-design-snapshot-registry-and-ingestion.md](../issues/03-design-snapshot-registry-and-ingestion.md)

---

## 1. Executive Summary & Scope

The **Universal Agent Harness Metamodel & Evolution Lab** requires a deterministic, immutable, and performant substrate for acquiring external agent frameworks and skill libraries (specifically `mattpocock/skills`, `backnotprop/pstack`, and extensible to 10+ frameworks).

This specification resolves the design and technical requirements of **ТЗ Section 3 (Architecture & Modular Decomposition)** and **ТЗ Section 6.1 (Ingestion & Registry)**, specifically answering:
1. How to maintain a configuration-driven framework registry that supports arbitrary third-party repositories without code changes.
2. How to store content-addressed, immutable repository snapshots linked to exact commit SHAs.
3. How to guarantee zero pollution between raw source snapshots and downstream Canonical IR analysis artifacts.
4. How to completely mitigate 9p filesystem performance bottlenecks in WSL2/Windows host environments.

```mermaid
graph TD
    subgraph Registry Layer
        RegFile["registry.json"]
        RegVal["FrameworkRegistrySchema (Zod 4)"]
        Fmk1["fmk:mattpocock-skills"]
        Fmk2["fmk:backnotprop-pstack"]
        FmkExt["8+ Config-Only Frameworks"]
    end

    subgraph Ingestion Engine
        Resolver["Ref Resolver (git ls-remote)"]
        GitCache["Bare Git Mirror Cache (.harness-lab/cache/git/)"]
        Plumbing["Targeted Plumbing Extractor (git archive / cat-file)"]
        Hasher["SHA-256 Merkle Manifest Builder"]
    end

    subgraph Storage Layout (.harness-lab/)
        Snapshots[".harness-lab/snapshots/<slug>/<sha>/ (Immutable Read-Only)"]
        Manifest["snapshot-manifest.json"]
        RawFiles["Extracted Files (skills, prompts, configs)"]
        IRStore[".harness-lab/ir/<slug>/<sha>/canonical.json (Independent)"]
        Lineage[".harness-lab/lineage/<slug>/events.jsonl"]
    end

    RegFile --> RegVal
    RegVal --> Fmk1
    RegVal --> Fmk2
    RegVal --> FmkExt
    Fmk1 --> Resolver
    Fmk2 --> Resolver
    FmkExt --> Resolver
    Resolver --> GitCache
    GitCache --> Plumbing
    Plumbing --> Hasher
    Hasher --> Manifest
    Plumbing --> RawFiles
    RawFiles --> Snapshots
    Manifest --> Snapshots
    Snapshots -.-> IRStore
```

---

## 2. The 9p Filesystem Challenge & Performance Architecture

### 2.1 Root Cause of 9p Degradation
In modern cross-platform development (specifically WSL2 mounts on `/mnt/c` via 9p / `drvfs`):
- **Metadata Roundtrips**: Every `stat()`, `lstat()`, `open()`, and `readdir()` call incurs a network-style remote procedure call over the 9p virtualized bridge to the Windows NT kernel.
- **Git Porcelain Latency**: Standard git porcelain commands (`git status`, `git checkout`, `git diff`, `git update-index`) traverse the entire index and stat thousands of tracked files on entry. On large repositories or repositories with deep trees, porcelain operations block for 30s to >300s.
- **Index Lock Collisions**: Interrupted or timed-out git porcelain processes leave stale `.git/index.lock` locks that halt subsequent automation.

### 2.2 Mitigation Strategy & Invariants

To achieve sub-second ingestion and extraction over 9p mounts, the Evolution Lab establishes four mandatory architectural invariants:

1. **Bare Git Object Mirrors (No Checked-Out Working Trees)**:
   - External repositories are cloned and updated exclusively as bare mirrors:
     ```bash
     git clone --bare --filter=blob:none <repository_url> .harness-lab/cache/git/<slug>.git
     ```
   - No `.git/index` is maintained for tracked working files, completely eliminating index refresh overhead.

2. **Targeted Plumbing Extraction via Streaming Pipes**:
   - Extraction never executes `git checkout`.
   - Files matching `discovery_patterns` are extracted directly from the bare object database using `git archive` or `git cat-file`:
     ```bash
     git archive --format=tar <commit_sha> <pathspecs...> | tar -xf - -C <target_snapshot_dir>
     ```
   - For single-file or sparse queries, `git show <commit_sha>:<path>` is streamed into memory with zero disk statting.

3. **Strict Bounds on Disk Stat Calls**:
   - Ingestion jobs measure and report `stat_calls_count` and `git_plumbing_calls`.
   - Rather than recursive directory walks, the engine relies on the pre-computed file list in `snapshot-manifest.json` for all subsequent operations.

4. **Content-Addressed Cache Short-Circuiting**:
   - Before any network or git operation, the engine checks for the existence of:
     `.harness-lab/snapshots/<slug>/<commit_sha>/snapshot-manifest.json`
   - If present and `sealed: true`, the snapshot is immediately returned with `cache_hit: true` in <5 milliseconds.

---

## 3. Extensible Framework Registry Architecture

### 3.1 Declarative Configuration Contract
Framework onboarding is 100% configuration-driven. No TypeScript code changes, adapter recompilations, or parser rewrites are needed to register new agent harnesses.

The registry is formalized in [03-snapshot-registry-and-ingestion-schemas.ts](./03-snapshot-registry-and-ingestion-schemas.ts) as `FrameworkRegistrySchema`.

```json
{
  "registry_version": "1.0.0",
  "updated_at": "2026-10-12T00:00:00Z",
  "frameworks": [
    {
      "framework_id": "fmk:mattpocock-skills",
      "name": "Matt Pocock Agent Skills",
      "slug": "mattpocock-skills",
      "description": "Standardized agent skills collection...",
      "repository_url": "https://github.com/mattpocock/skills.git",
      "default_ref": "main",
      "pinned_commit_sha": "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b",
      "adapter_type": "agent-skills",
      "discovery_patterns": ["skills/*/SKILL.md", "skills/**/prompt.txt", "package.json"],
      "exclude_patterns": ["node_modules/**", ".git/**", "dist/**"],
      "shallow_depth": 1,
      "max_file_size_bytes": 5242880,
      "tags": ["reference", "anthropic", "claude-code"],
      "enabled": true
    }
  ]
}
```

### 3.2 Reference Framework Configurations (The 10 Canonical Targets)

The registry ships with 10 reference configurations across the entire landscape of modern agent harness architectures:

| # | Framework ID | Slug | Adapter Type | Primary Discovery Patterns | Architectural Role |
|---|---|---|---|---|---|
| 1 | `fmk:mattpocock-skills` | `mattpocock-skills` | `agent-skills` | `skills/*/SKILL.md`, `skills/**/prompt.txt` | **Primary Reference**: Canonical Markdown skill definitions with YAML frontmatter |
| 2 | `fmk:backnotprop-pstack` | `backnotprop-pstack` | `pstack` | `pstack.yaml`, `prompts/**/*.md`, `roles/**/*.yaml` | **Primary Reference**: Multi-agent YAML orchestration & role workflows |
| 3 | `fmk:crewai` | `crewai` | `crewai` | `**/crew.py`, `**/tasks.yaml`, `**/agents.yaml` | Extended (Config-Only): Role-playing multi-agent team hierarchies |
| 4 | `fmk:langchain-core` | `langchain-core` | `langchain` | `libs/core/**/prompts/**/*.py`, `libs/core/**/tools/**/*.py` | Extended (Config-Only): Tool schemas, prompt templates, runnable DAGs |
| 5 | `fmk:microsoft-autogen` | `microsoft-autogen` | `autogen` | `python/packages/autogen-core/**/*.py`, `**/agentchat/**/*.py` | Extended (Config-Only): Conversational patterns & group chat managers |
| 6 | `fmk:claude-code-subsystem` | `claude-code-subsystem` | `claude-code` | `.claude/commands/*.md`, `CLAUDE.md`, `.claude/settings.json` | Extended (Config-Only): Slash commands, user guardrails, and repo hooks |
| 7 | `fmk:smolagents` | `smolagents` | `smolagents` | `src/smolagents/**/*.py`, `examples/**/*.py` | Extended (Config-Only): Executable Python code actions and tool decorators |
| 8 | `fmk:openai-swarm` | `openai-swarm` | `openai-swarm` | `swarm/**/*.py`, `examples/**/*.py` | Extended (Config-Only): Lightweight client-side agent handoff routines |
| 9 | `fmk:gemini-cli-agent` | `gemini-cli-agent` | `gemini-cli` | `commands/**/*.md`, `GEMINI.md`, `skills/**/*.md` | Extended (Config-Only): Antigravity / Gemini CLI instruction sets & tools |
| 10 | `fmk:confident-deepeval` | `confident-deepeval` | `deepeval` | `deepeval/**/*.py`, `benchmarks/**/*.json` | Extended (Config-Only): Evaluation suites, LLM assertions, synthetic test cases |

---

## 4. Content-Addressed Storage Layout & Immutability Guarantees

### 4.1 Storage Topology
All runtime data is organized under `.harness-lab/` (excluded from git tracking via `.gitignore`):

```
.harness-lab/
├── registry.json                                  # Active FrameworkRegistry configuration
├── cache/
│   └── git/
│       ├── mattpocock-skills.git/                 # Bare git mirror (objects & refs only)
│       └── backnotprop-pstack.git/
├── snapshots/
│   ├── mattpocock-skills/
│   │   └── 9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b/
│   │       ├── snapshot-manifest.json             # Merkle root, file digests, metadata
│   │       └── raw/                               # Immutable raw source files
│   │           ├── skills/
│   │           │   └── tdd/
│   │           │       └── SKILL.md
│   │           └── package.json
│   └── backnotprop-pstack/
│       └── 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b/
│           ├── snapshot-manifest.json
│           └── raw/
│               ├── pstack.yaml
│               └── prompts/
├── ir/                                            # SEPARATE Canonical IR Analysis Store
│   ├── mattpocock-skills/
│   │   └── 9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b/
│   │       └── canonical.json                     # CanonicalIRDocumentSchema
│   └── backnotprop-pstack/
│       └── 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b/
│           └── canonical.json
└── lineage/                                       # Drift & Evolution Event Stream
    ├── mattpocock-skills/
    │   └── events.jsonl
    └── backnotprop-pstack/
        └── events.jsonl
```

### 4.2 Zero Historical Pollution & Immutability Rules
1. **Separation of Raw vs Analyzed Data**: Raw snapshots under `.harness-lab/snapshots/` are strictly separated from `.harness-lab/ir/`. An IR analysis job reads from snapshots but never writes to or modifies the snapshot directory.
2. **Cryptographic Sealing**: When a snapshot is generated, `snapshot-manifest.json` calculates a SHA-256 hash for every file and a composite Merkle root `overall_sha256`. The manifest sets `sealed: true`.
3. **Read-Only Enactment**: On POSIX filesystems, raw files and the manifest are set to `0444` (read-only). If the underlying source repository moves its branch pointer, existing commit SHA directories are untouched. Re-ingesting creates a new sibling directory for the new commit SHA.

---

## 5. Ingestion State Machine & Pipeline

An ingestion request moves through a strict 6-stage lifecycle:

```
[ pending ]
     │
     ▼
[ resolving ]  ──> Resolve branch/tag to 40-char SHA via git ls-remote / git rev-parse
     │
     ▼
[ fetching ]   ──> Fetch objects into bare mirror (.harness-lab/cache/git/<slug>.git)
     │
     ▼
[ extracting ] ──> Stream matching files via git archive into .harness-lab/snapshots/<slug>/<sha>/raw/
     │
     ▼
[ sealing ]    ──> Calculate SHA-256 digests, compute overall Merkle root, write snapshot-manifest.json
     │
     ▼
[ completed ]  ──> Return SnapshotManifest; notify downstream IR extraction queue
```

### Failure Handling & Resilience
- **Network / Remote Unreachable**: If `git ls-remote` or `git fetch` fails, and a cached commit SHA already exists locally, the engine falls back to the local mirror and logs a network warning.
- **Path Traversal Protection**: Every relative file path is strictly validated against `NormalizedRelativePathSchema`. Any attempt to escape the snapshot root (`../`, `/`, `\`) results in immediate job abortion with status `failed`.
- **Max File Size Guard**: Files exceeding `max_file_size_bytes` (default 5MB) are skipped from raw extraction with an exclusion log entry in the manifest, preventing memory exhaustion from accidental large binary assets.

---

## 6. Verification & Test Evidence

The schema and operational contracts are verified by automated Vitest suites:
- **Test Asset**: [assets/03-snapshot-registry-and-ingestion-schemas.test.ts](./03-snapshot-registry-and-ingestion-schemas.test.ts)
- **Suite Results**: 8/8 tests passing (100% green)
  - Registry schema validation across all 10 reference frameworks.
  - Zero-code extensibility (dynamically registering an 11th framework).
  - Snapshot manifest Merkle digest calculation and file byte accounting.
  - Path sanitization and directory traversal attack rejection.
  - 9p-isolated directory resolution and lineage path routing.
  - Lifecycle state machine transitions.
