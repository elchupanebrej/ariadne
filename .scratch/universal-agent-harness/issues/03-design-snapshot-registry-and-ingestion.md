# Design snapshot registry and ingestion

Type: task
Status: resolved
Blocked by: 01-decide-runtime-stack-and-repo-placement
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: universal-harness-lead

## Question

How should the content-addressed immutable repository snapshot store and extensible framework registry be implemented to ingest `mattpocock/skills` and `backnotprop/pstack` without degrading 9p filesystem performance or polluting historical data?

## Context

ТЗ Section 3 and Section 6.1 specify:
- Configuration registry for framework sources (repo URL, branch/tag/commit SHA, adapter type).
- Initial two reference sources: `mattpocock/skills` and `backnotprop/pstack`.
- Eight more frameworks added via configuration alone, without code changes.
- Content-addressed snapshots linked to exact commit SHAs.
- Historical snapshots are immutable and stored separately from IR analysis results.
- Snapshot cache layout must respect the 9p mount constraints of the environment.

## Answer

The formal design specification, executable Zod 4 schemas, and verified test suite for snapshot registry and ingestion have been completed and linked as canonical assets:
- **Formal Specification Document**: [assets/03-snapshot-registry-and-ingestion-specification.md](../assets/03-snapshot-registry-and-ingestion-specification.md)
- **Executable Zod 4 Schema Suite**: [assets/03-snapshot-registry-and-ingestion-schemas.ts](../assets/03-snapshot-registry-and-ingestion-schemas.ts)
- **Verified Vitest Test Suite**: [assets/03-snapshot-registry-and-ingestion-schemas.test.ts](../assets/03-snapshot-registry-and-ingestion-schemas.test.ts) (8/8 tests green)

### Key Architectural Resolutions

1. **9p Filesystem Performance Mitigations**:
   - *Root Cause Solved*: Standard git porcelain (`status`, `checkout`, `update-index`) causes massive metadata roundtrip stalls (>30s to >300s) on 9p/drvfs mounts by statting thousands of files on entry.
   - *Bare Git Mirror Cache*: Repositories are cloned and updated exclusively as bare mirrors at `.harness-lab/cache/git/<slug>.git` (`git clone --bare --filter=blob:none`), maintaining zero tracked working trees and zero `.git/index` overhead.
   - *Targeted Plumbing Extraction*: Extraction never executes `git checkout`. Files matching `discovery_patterns` are streamed directly out of git object storage using `git archive --format=tar <sha> <pathspecs...> | tar -xf -` or `git cat-file -p <sha>:<path>`.
   - *Bounded Disk Stat Calls & Cache Short-Circuiting*: Any existing sealed snapshot at `.harness-lab/snapshots/<slug>/<commit_sha>/snapshot-manifest.json` short-circuits instantly (<5ms) with zero git operations.

2. **Extensible Framework Registry Contract (`registry.json`)**:
   - The registry is 100% declarative (`FrameworkRegistrySchema`), separating framework configuration from code.
   - *Two Initial Reference Frameworks*:
     1. `fmk:mattpocock-skills` (`agent-skills` adapter, discovers `skills/*/SKILL.md`, `skills/**/prompt.txt`, `package.json`).
     2. `fmk:backnotprop-pstack` (`pstack` adapter, discovers `pstack.yaml`, `prompts/**/*.md`, `roles/**/*.yaml`, `config.json`).
   - *Eight Configuration-Only Frameworks (Zero Code Edits)*:
     3. `fmk:crewai` (`crewai` adapter, tasks & agents YAML, crew routines).
     4. `fmk:langchain-core` (`langchain` adapter, tools & prompt templates).
     5. `fmk:microsoft-autogen` (`autogen` adapter, conversational agent configs).
     6. `fmk:claude-code-subsystem` (`claude-code` adapter, slash commands & hooks).
     7. `fmk:smolagents` (`smolagents` adapter, code agent action decorators).
     8. `fmk:openai-swarm` (`openai-swarm` adapter, routine handoffs).
     9. `fmk:gemini-cli-agent` (`gemini-cli` adapter, CLI commands & instructions).
     10. `fmk:confident-deepeval` (`deepeval` adapter, test cases & evaluation metrics).
   - Additional frameworks onboard by appending a JSON/YAML block matching `FrameworkSourceConfigSchema` without recompiling or altering the TypeScript engine.

3. **Content-Addressed Storage Layout & Merkle Sealing**:
   - Local directory layout under `.harness-lab/`:
     - `.harness-lab/snapshots/<slug>/<commit_sha>/raw/`: Raw extracted source files.
     - `.harness-lab/snapshots/<slug>/<commit_sha>/snapshot-manifest.json`: Cryptographic manifest containing per-file SHA-256 hashes, file sizes, git modes, and composite Merkle root `overall_sha256`.
     - Manifest marks `sealed: true` and sets file permissions to read-only (`0444`).
   - *Path Traversal Protection*: Strict regex and path token validation (`NormalizedRelativePathSchema`) rejects any leading slash, Windows backslash, or `..` directory traversal tokens.

4. **Zero Historical Pollution (Storage Decoupling)**:
   - Complete physical separation of concerns:
     - Raw snapshots: `.harness-lab/snapshots/<slug>/<commit_sha>/`.
     - Analysis results (Canonical IR): `.harness-lab/ir/<slug>/<commit_sha>/canonical.json`.
     - Evolution & drift events: `.harness-lab/lineage/<slug>/events.jsonl`.
   - Re-running analyzers or bumping basis/analyzer versions modifies or appends only to `.harness-lab/ir/` or `.harness-lab/lineage/`, leaving raw source snapshots bit-for-bit immutable.

5. **Deterministic Ingestion State Machine**:
   - Jobs progress through deterministic states: `pending -> resolving -> fetching -> extracting -> sealing -> completed (or failed)`.
   - Comprehensive performance metrics (`duration_ms`, `git_plumbing_calls`, `stat_calls_count`, `bytes_read`, `bytes_written`, `cache_hit`) are recorded directly in the snapshot manifest.

### Crystallized Gherkin Scenarios

```gherkin
Feature: Framework Snapshot Registry and Ingestion

  Scenario: Ingesting reference framework without 9p working-tree statting
    Given a framework registry entry for "fmk:mattpocock-skills" with repository "https://github.com/mattpocock/skills.git"
    When the ingestion engine runs for commit "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b"
    Then the repository objects are fetched into bare mirror ".harness-lab/cache/git/mattpocock-skills.git"
    And matching files are extracted directly via git plumbing without creating a git working tree
    And a sealed "snapshot-manifest.json" is created with overall Merkle root "overall_sha256"
    And the total disk stat calls are strictly bounded to the matched file count.

  Scenario: Configuration-only onboarding of third-party framework
    Given a running Evolution Lab installation without code modifications
    When a developer adds a new framework configuration for "fmk:superagent-protocol" to "registry.json"
    Then "FrameworkRegistrySchema.safeParse" validates the registry successfully
    And the framework is immediately available for ingestion and IR extraction.

  Scenario: Content-addressed cache hit short-circuit
    Given an existing sealed snapshot for "fmk:backnotprop-pstack" at commit "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
    When the CLI executes "evolution-lab sync --framework backnotprop-pstack --commit 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b"
    Then zero network calls and zero git subprocesses are spawned
    And the snapshot manifest is returned from disk in under 10 milliseconds with "cache_hit: true".

  Scenario: Rejection of malicious path traversal in source files
    Given an untrusted external repository defining a skill file with path "../../etc/shadow"
    When the snapshot manifest builder processes the file list
    Then validation fails with NormalizedRelativePathSchema error
    And the ingestion job aborts with status "failed" without writing files outside the snapshot sandbox.
```
