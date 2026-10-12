# Universal Agent Harness - Foundation CLI Grammar & Synthetic Fixtures Specification

**Document Version:** 1.0.0  
**Schema Version:** `1.0.0`  
**Metamodel Version:** `1.0.0`  
**Basis Version:** `1.0.0`  
**Analyzer Version:** `1.0.0`  
**Reference Schema Implementation:** [05-cli-grammar-and-synthetic-fixtures-schemas.ts](./05-cli-grammar-and-synthetic-fixtures-schemas.ts)  
**Reference Test Suite:** [05-cli-grammar-and-synthetic-fixtures.test.ts](./05-cli-grammar-and-synthetic-fixtures.test.ts)  
**Parent Ticket:** [05-specify-foundation-cli-grammar-and-synthetic-fixtures.md](../issues/05-specify-foundation-cli-grammar-and-synthetic-fixtures.md)  

---

## 1. Executive Summary & Architecture

The **Universal Agent Harness Metamodel & Evolution Lab** provides a robust, multi-stage automated platform for analyzing, decomposing, comparing, reconstructing, and tracking the evolutionary drift of AI-agent harness frameworks and skill libraries.

This specification formalizes the foundational contract for **Stage 1 (Foundation CLI Grammar & Synthetic Drift Fixtures)**, resolving **ТЗ Section 13 (Automation & CLI)**, **Section 14.1 (14 Synthetic Drift Fixtures)**, and **Section 15 (Stage 1 Delivery)**:

1. **Foundational CLI Grammar**: Formal syntax, flags, argument schemas, execution lifecycle, exit status semantics, and structured JSON envelopes for the four core automation primitives:
   - `sync`: Content-addressed Git snapshot synchronization and Merkle sealing.
   - `discover`: Adapter-hinted unit classification into 8 discrete categories (`skill`, `command`, `agent_definition`, `workflow`, `configuration`, `policy`, `script`, `dependency`).
   - `analyze`: Two-tiered extraction execution producing canonical intermediate representation (`CanonicalIRDocument`) with deterministic stable IDs, source provenance bindings, and lossless remainder accounting.
   - `validate`: Multi-level schema validation, relationship endpoint invariant enforcement, cryptographic slice verification, and remainder byte-conservation checking.
2. **The 14 Synthetic Drift Fixtures**: An exhaustive benchmark suite of 14 controlled ground-truth test scenarios spanning base states ($V_1$) and modified states ($V_2$), isolating the 15 historical drift categories, 10 entity lineage events, and independent coordinate bumps (`basis-drift` and `analyzer-drift` without source changes).
3. **9p-Safe Deterministic Execution**: POSIX exit semantics (`0` = Success, `1` = Validation/User Error, `2` = System/Fatal Error), sub-millisecond cache short-circuiting, and plumbing-based Git isolation.

```mermaid
graph TD
    subgraph CLI Execution Grammar
        Sync["sync --framework <slug> --ref <sha>"]
        Discover["discover --framework <slug> --commit <sha>"]
        Analyze["analyze --framework <slug> --deterministic-only"]
        Validate["validate --framework <slug> --strict --check-provenance"]
    end

    subgraph Core Automation Pipeline
        SnapStore[".harness-lab/snapshots/ (Merkle Sealed)"]
        DiscMan[".harness-lab/discovery/ (Unit Manifests)"]
        CanonicalIR[".harness-lab/ir/ (Canonical IR Document)"]
        ValidationOracle["Validation Engine (Invariants, Provenance, Slices)"]
    end

    subgraph Synthetic Drift Fixture Suite
        F01["01: Phrasing Change (source-drift)"]
        F02["02: Modality Shift must->should (contract/policy-drift)"]
        F03["03: Rule Relocation (moved lineage)"]
        F04["04: Skill Rename (renamed lineage)"]
        F05["05: Skill Split (split lineage)"]
        F06["06: Skill Merge (merged lineage)"]
        F07["07: Workflow Reordering (workflow-drift)"]
        F08["08: Policy Precedence (policy-drift)"]
        F09["09: Alternative Branch (workflow-drift)"]
        F10["10: Shared Principle Blast Radius (trait-drift)"]
        F11["11: Missing Adapter (runtime-drift)"]
        F12["12: Unknown Component Emergence (created lineage)"]
        F13["13: Basis Version Bump (basis-drift)"]
        F14["14: Analyzer Version Bump (analyzer-drift)"]
    end

    Sync --> SnapStore
    Discover --> DiscMan
    Analyze --> CanonicalIR
    Validate --> ValidationOracle
    SyntheticDriftFixtureSuite -.-> |Exercises & Verifies| CLIExecutionGrammar
```

---

## 2. Foundational CLI Grammar Specification

### 2.1 Process Execution Model & Exit Codes

All CLI commands adhere to deterministic POSIX exit status semantics:

| Exit Code | Name | Trigger Condition |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Successful execution; all requested snapshots synchronized, units discovered, IR analyzed, or schema validated without defects. |
| `1` | `VALIDATION_ERROR` | Semantic validation failure (e.g. invariant violation, missing required adapter, strict remainder threshold exceeded, invalid configuration options). |
| `2` | `SYSTEM_ERROR` | Fatal system or operational failure (e.g. Git network failure, corrupted disk object, unhandled exception). |

### 2.2 Unified JSON Execution Envelope

When executed with `--json`, all CLI commands emit a unified `CliExecutionEnvelope` to standard output:

```json
{
  "command": "sync | discover | analyze | validate",
  "exit_code": 0,
  "timestamp": "2026-10-12T00:00:00.000Z",
  "execution_time_ms": 14.8,
  "data": { ... }
}
```

---

### 2.3 Core Command Specifications

#### 1. `evolution-lab sync`
Synchronizes remote or local framework repositories declared in `registry.json` into the content-addressed immutable store.

* **Signature**: `evolution-lab sync [--framework <slug>] [--all] [--ref <sha|branch|tag>] [--registry <path>] [--store <path>] [--force] [--json]`
* **Options**:
  - `--framework <slug>`: Specific framework to synchronize (e.g. `mattpocock/skills`, `backnotprop/pstack`).
  - `--all`: Synchronizes all frameworks configured in `registry.json`.
  - `--ref <ref>`: Specific branch, tag, or 40-character commit SHA (defaults to registry definition).
  - `--store <path>`: Base storage root (defaults to `.harness-lab/`).
  - `--force`: Bypasses existing `snapshot-manifest.json` and forces re-download and re-sealing.
* **Result Data**: `SyncResult` containing an array of `SyncedSnapshotRecord` records (commit SHA, file count, Merkle SHA-256 root, cache hit status).

#### 2. `evolution-lab discover`
Scans an ingested snapshot and indexes all discoverable units into the 8 discrete kinds without parsing AST or invoking LLM models.

* **Signature**: `evolution-lab discover --framework <slug> [--commit <sha>] [--store <path>] [--output <path>] [--adapter <type>] [--json]`
* **Options**:
  - `--framework <slug>`: Registered framework identifier.
  - `--commit <sha>`: Commit SHA (defaults to latest synced snapshot).
  - `--adapter <type>`: Overrides default adapter hint (e.g. `agent-skills`, `pstack`).
  - `--output <path>`: Target output path for `discovery-manifest.json`.
* **Result Data**: `DiscoverResult` containing discovered unit counts, categorized unit records (`DiscoveredUnit`), paths, and manifest digest.

#### 3. `evolution-lab analyze`
Executes the two-tiered extraction pipeline (Tier 1 deterministic AST parser + optional Tier 2 structured LLM) to construct the canonical IR document.

* **Signature**: `evolution-lab analyze --framework <slug> [--commit <sha>] [--store <path>] [--deterministic-only] [--llm-provider <mock|openai|anthropic>] [--metamodel-version <semver>] [--basis-version <semver>] [--analyzer-version <semver>] [--output <path>] [--metrics] [--json]`
* **Options**:
  - `--deterministic-only`: Flags Tier 1 offline AST execution only (zero network/LLM calls; essential for CI and reproducible synthetic fixtures).
  - `--metamodel-version`: Enforces metamodel schema version (defaults to `"1.0.0"`).
  - `--basis-version`: Coordinates canonical basis taxonomy version (defaults to `"1.0.0"`).
  - `--analyzer-version`: Governs extraction engine version (defaults to `"1.0.0"`).
* **Result Data**: `AnalyzeResult` containing entity counts (skills, components, relationships, artifacts, workflows), remainder byte ratio, coverage metrics, and output SHA-256 digest.

#### 4. `evolution-lab validate`
Performs comprehensive structural, invariant, cryptographic, and remainder audits on Canonical IR artifacts.

* **Signature**: `evolution-lab validate [--ir <path>] [--framework <slug>] [--commit <sha>] [--strict] [--check-provenance] [--check-invariants] [--json]`
* **Options**:
  - `--strict`: Fails if unnormalized remainder ratio > 0.0 or extraction confidence < 1.0.
  - `--check-provenance`: Physically recomputes SHA-256 slice digests against raw source files.
  - `--check-invariants`: Validates non-reflexivity and relationship endpoint type compatibility across all 18 relationship kinds.
* **Result Data**: `ValidateResult` returning boolean `valid`, list of `errors`, `warnings`, and summary statistics.

---

## 3. The 15 Drift Categories and 10 Lineage Lifecycle Events

To detect, classify, and track evolution across commit histories, the lab standardizes 15 discrete drift categories and 10 entity lineage events:

### 3.1 The 15 Drift Categories (ТЗ Section 8, 9, 15)

1. `source-drift`: Textual changes in comments, whitespace, or non-normative phrasing where underlying semantic obligations remain invariant.
2. `structural-drift`: Topological reorganization of skills, folders, components, splits, merges, or renames.
3. `semantic-drift`: Modifications to normative obligations, prompt instructions, or behavioral intent.
4. `contract-drift`: Alterations in preconditions, postconditions, capability invariants, or modality (`MUST` vs `SHOULD`).
5. `operation-drift`: Additions, deletions, parameter mutations, or reordering of executable tools/commands.
6. `workflow-drift`: Modifications to execution DAG pipelines, phase ordering, or conditional branching.
7. `trait-drift`: Adjustments to behavioral persona, cognitive style, verbosity, or operational principles.
8. `policy-drift`: Updates to guardrails, safety constraints, permission boundaries, or precedence rules.
9. `artifact-drift`: Alterations to input/output document schemas, markdown templates, or asset types.
10. `state-drift`: Variations in scratchpad memory, session variables, or caching scope.
11. `dependency-drift`: Mutations in external tool requirements, package dependencies, or imports.
12. `behavioral-drift`: Empirical divergence in agent task execution outcomes or benchmark trajectories.
13. `basis-drift`: Evolutionary bumps to the 9D Canonical Basis taxonomy schema without source modifications.
14. `analyzer-drift`: Evolutionary bumps to extraction heuristics or parser implementations without source modifications.
15. `runtime-drift`: Mismatches or version incompatibilities with host platform adapters (`claude-code`, `gemini-cli`).

### 3.2 The 10 Entity Lineage Lifecycle Events

- `created`: Net novel component introduced without historical predecessors.
- `modified`: In-place mutation of attributes, modality, or source references.
- `removed`: Explicit deletion of an entity.
- `renamed`: Relabeling or renaming of a component while preserving constituent operations.
- `moved`: Relocation of an entity between files or directories with continuous identity.
- `split`: Decomposition of a monolithic entity into multiple discrete target entities.
- `merged`: Consolidation of multiple source entities into a unified target entity.
- `specialized`: Subclassing or tailoring a generic component for a specific domain.
- `deprecated`: Active retention with explicit retirement advisory flags.
- `reintroduced`: Restoration of a previously deleted entity.

---

## 4. The 14 Synthetic Drift Fixtures Specification (Stage 1)

Each fixture defines a self-contained, reproducible micro-repository state comparison ($V_1 \rightarrow V_2$), isolating exactly one primary evolution mechanism:

### Fixture Matrix

| # | Fixture ID | Title | Primary Drift | Secondary Drift | Lineage Event | Semantic Delta |
| :-: | :--- | :--- | :--- | :--- | :--- | :-: |
| **01** | `fix-01-phrasing-change` | Phrasing change without semantic change | `source-drift` | None | `modified` | No |
| **02** | `fix-02-modality-change` | Modality change from must to should | `contract-drift` | `policy-drift`, `semantic-drift` | `modified` | Yes |
| **03** | `fix-03-rule-relocation` | Relocating a rule between files | `structural-drift` | `source-drift` | `moved` | No |
| **04** | `fix-04-skill-rename` | Renaming a skill | `structural-drift` | None | `renamed` | No |
| **05** | `fix-05-skill-split` | Splitting one skill into two | `structural-drift` | `workflow-drift` | `split` | Yes |
| **06** | `fix-06-skill-merge` | Merging two skills into one | `structural-drift` | None | `merged` | No |
| **07** | `fix-07-reorder-workflow-operations` | Reordering operations in a workflow | `workflow-drift` | `operation-drift` | `modified` | Yes |
| **08** | `fix-08-change-policy-precedence` | Changing policy precedence | `policy-drift` | `semantic-drift` | `modified` | Yes |
| **09** | `fix-09-add-alternative-workflow-branch`| Adding an alternative workflow branch | `workflow-drift` | `structural-drift` | `modified` | Yes |
| **10** | `fix-10-change-shared-principle-across-skills` | Changing a shared principle across multiple skills | `trait-drift` | `semantic-drift` | `modified` | Yes |
| **11** | `fix-11-missing-adapter` | Missing supported environment adapter | `runtime-drift` | `dependency-drift` | `modified` | Yes |
| **12** | `fix-12-unknown-component-emergence` | Emergence of a previously unknown component | `structural-drift` | None | `created` | Yes |
| **13** | `fix-13-basis-version-bump` | Basis version bump with unchanged source | `basis-drift` | None | None | No |
| **14** | `fix-14-analyzer-version-bump` | Analyzer version bump with unchanged source | `analyzer-drift` | None | None | No |

---

### Detailed Fixture Profiles

#### Fixture 01: Phrasing change without semantic change (`fix-01-phrasing-change`)
* **Objective**: Ensure rephrasing does not pollute semantic basis or trigger false positive contract drifts.
* **$V_1$ Source**: `The agent MUST verify branch safety before merging pull requests.`
* **$V_2$ Source**: `Prior to merging any pull request, the agent MUST verify branch safety.`
* **Expected Invariants**:
  - `source_drift_detected == true` (line slice SHA-256 changes).
  - `semantic_drift_detected == false` (modality is `must`, action is `verify branch safety`).
  - Stable ID `cmp:fmk:Contracts:guardrails:branch-safety` preserved.

#### Fixture 02: Modality change from `must` to `should` (`fix-02-modality-change`)
* **Objective**: Detect relaxing or tightening of normative obligations.
* **$V_1$ Source**: `The agent MUST run architecture tests on every code change.`
* **$V_2$ Source**: `The agent SHOULD run architecture tests on every code change.`
* **Expected Invariants**:
  - Flags `contract-drift`, `policy-drift`, and `semantic-drift`.
  - Severity attribute downgrades from `mandatory` to `advisory`.

#### Fixture 03: Relocating a rule between files (`fix-03-rule-relocation`)
* **Objective**: Track entity continuity across repository reorganization.
* **$V_1$ Path**: `rules/scm.md`
* **$V_2$ Path**: `policies/scm/safety.md`
* **Expected Invariants**:
  - Lineage event `moved` emitted with `previous_path` and `new_path`.
  - Zero semantic drift; stable entity identity preserved.

#### Fixture 04: Renaming a skill (`fix-04-skill-rename`)
* **Objective**: Distinguish skill identity rename from deletion and recreation.
* **$V_1$ Entity**: `skl:fmk:git-helper`
* **$V_2$ Entity**: `skl:fmk:scm-assistant`
* **Expected Invariants**:
  - Lineage event `renamed` emitted linking `git-helper` to `scm-assistant`.
  - Child components and operations retain continuous relationship mappings.

#### Fixture 05: Splitting one skill into two (`fix-05-skill-split`)
* **Objective**: Correctly track 1-to-N decomposition of skills.
* **$V_1$ Entity**: `skl:fmk:dev-ops` (Docker deployment + Kubernetes management).
* **$V_2$ Entities**: `skl:fmk:docker-deploy` and `skl:fmk:k8s-cluster`.
* **Expected Invariants**:
  - Lineage event `split` emitted (`source_ids: [dev-ops]`, `target_ids: [docker-deploy, k8s-cluster]`).

#### Fixture 06: Merging two skills into one (`fix-06-skill-merge`)
* **Objective**: Correctly track N-to-1 consolidation of skills.
* **$V_1$ Entities**: `skl:fmk:code-format` and `skl:fmk:code-lint`.
* **$V_2$ Entity**: `skl:fmk:code-quality`.
* **Expected Invariants**:
  - Lineage event `merged` emitted (`source_ids: [code-format, code-lint]`, `target_ids: [code-quality]`).

#### Fixture 07: Reordering operations in a workflow (`fix-07-reorder-workflow-operations`)
* **Objective**: Detect changes in execution sequence and dependency topology.
* **$V_1$ Workflow**: `compile -> test -> lint`
* **$V_2$ Workflow**: `lint -> compile -> test`
* **Expected Invariants**:
  - Flags `workflow-drift` and `operation-drift`.
  - `precedes` relationship matrix reordered.

#### Fixture 08: Changing policy precedence (`fix-08-change-policy-precedence`)
* **Objective**: Track overrides and conflict-resolution hierarchy changes.
* **$V_1$**: Policy A (precedence 10), Policy B (precedence 20) $\rightarrow$ B overrides A.
* **$V_2$**: Policy A (precedence 30), Policy B (precedence 20) $\rightarrow$ A overrides B.
* **Expected Invariants**:
  - Flags `policy-drift` and `semantic-drift`.
  - Inverts active policy enforcement arbitration.

#### Fixture 09: Adding an alternative workflow branch (`fix-09-add-alternative-workflow-branch`)
* **Objective**: Detect emerging conditional branches in DAG workflows.
* **$V_1$ Workflow**: Linear pipeline (`prepare -> build -> publish`).
* **$V_2$ Workflow**: Conditional branch (`if canary then publish_canary else publish`).
* **Expected Invariants**:
  - Flags `workflow-drift` and `structural-drift`.
  - Cyclomatic complexity metric increases.

#### Fixture 10: Changing a shared principle across multiple skills (`fix-10-change-shared-principle-across-skills`)
* **Objective**: Quantify cross-skill blast radius of foundational trait modifications.
* **$V_1$ Trait**: Concise communication (responses under 3 lines).
* **$V_2$ Trait**: Comprehensive communication (responses with full step-by-step evidence).
* **Expected Invariants**:
  - Flags `trait-drift` and `semantic-drift`.
  - Blast radius impacts all dependent skills.

#### Fixture 11: Missing supported environment adapter (`fix-11-missing-adapter`)
* **Objective**: Validate error handling when components require unsupported runtimes.
* **$V_1$ Adapter**: `claude-code` (supported).
* **$V_2$ Adapter**: `unknown-proprietary-daemon-v99` (unsupported).
* **Expected Invariants**:
  - `validate` command exits with code `1` (`VALIDATION_ERROR`).
  - Reports `UNSUPPORTED_ADAPTER_ERROR`.

#### Fixture 12: Emergence of a previously unknown component (`fix-12-unknown-component-emergence`)
* **Objective**: Identify net additions without historical predecessors.
* **$V_1$**: Standard skill suite.
* **$V_2$**: Adds `HeartbeatWatcher` supervisor component.
* **Expected Invariants**:
  - Lineage event `created` emitted with `source_ids: []`.
  - Net increase in entity count.

#### Fixture 13: Basis version bump with unchanged source (`fix-13-basis-version-bump`)
* **Objective**: Verify that upgrading the canonical metamodel taxonomy does not trigger false positive source drifts.
* **$V_1$ State**: Source commit `sha-1`, `basis_version: "1.0.0"`.
* **$V_2$ State**: Source commit `sha-1` (identical), `basis_version: "1.1.0"`.
* **Expected Invariants**:
  - `source_drift_detected == false`.
  - Flags `basis-drift` only.

#### Fixture 14: Analyzer version bump with unchanged source (`fix-14-analyzer-version-bump`)
* **Objective**: Verify that upgrading parser extraction logic does not trigger false positive source drifts.
* **$V_1$ State**: Source commit `sha-1`, `analyzer_version: "1.0.0"`.
* **$V_2$ State**: Source commit `sha-1` (identical), `analyzer_version: "1.0.1"`.
* **Expected Invariants**:
  - `source_drift_detected == false`.
  - Flags `analyzer-drift` only.

---

## 5. Validation Engine Rules & Invariant Oracles

The `validate` CLI command and test oracles enforce four rigorous verification categories:

1. **Schema Integrity**: Every document validates against `CanonicalIRDocumentSchema` (Zod 4 / JSON Schema Draft 2020-12).
2. **Relationship Invariants**:
   - *Non-Reflexivity*: Rejects any relationship where `source_id === target_id` with rule `NON_REFLEXIVE_RELATIONSHIP`.
   - *Referential Integrity*: Rejects dangling `source_id` or `target_id` that do not resolve to known entities.
   - *Endpoint Contracts*: Enforces source and target dimension compatibility across all 18 relationship kinds (e.g. `invokes` must originate from `Operations`, `Workflows`, or `Skill` and target `Operations` or `Workflows`).
3. **Cryptographic Slice Verification**:
   - Re-slices raw source snapshot files at `line_start..line_end` and verifies that `sha256(slice) === content_hash`.
4. **Remainder Byte Conservation**:
   - Enforces that `extracted_covered_bytes + unnormalized_remainder_bytes === total_source_bytes`.
   - When `--strict` is enabled, flags any document where `unnormalized_remainder_ratio > 0.0`.
