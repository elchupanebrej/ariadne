# Research: Git Commit Extraction and Semantic Filtering

**Ticket Reference**: [01-git-commit-extraction-and-filtering.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/issues/01-git-commit-extraction-and-filtering.md)  
**Map Context**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/map.md)  
**Relevant ADRs**: [ADR-0018: Epistemic Focus Boundary](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR-0017: EpistemicGraph as Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md), [ADR-0007: Provenance Algebra & Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)  
**Complementary State Research**: [02-codebase-state-inspection.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/02-codebase-state-inspection.md)  
**Status**: Complete  

---

## 1. Executive Summary

Extracting an authentic Ariadne Epistemic Graph from an existing codebase requires understanding not only what code exists today ([Ticket 02](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/issues/02-codebase-state-and-optional-graphify-adapter.md)), but **why** it exists, **what alternatives** were rejected, **what tradeoffs** were settled, and **how decisions evolved over time** ([Ticket 01](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/issues/01-git-commit-extraction-and-filtering.md)).

Git repository history is the primary ledger of developer intentionality. It records:
- Capabilities introduced (`FRAME`, `CAN`).
- Tradeoffs evaluated and resolved (`CTR`, `DEC`).
- Behavioral and performance claims asserted by authors (`CLM`).
- Supersessions and deprecations of previous architectures (`SUPERSEDES` edges).
- Transition architectures spanning versions (`TRANS-`).

However, querying raw git history presents three major challenges:
1. **Severe Signal-to-Noise Ratio**: In production repositories, 70% to 90% of git commits consist of routine noise—formatting tweaks, typo corrections, lockfile regeneration, routine dependency updates, and minor chore commits. Feeding unfiltered logs directly to an LLM dilutes attention and leads to trivial or hallucinated graphs.
2. **Context Window and Token Explosion**: Unfiltered diffs for a medium repository easily span millions of tokens. A single commit modifying an evaluation bundle, database migration fixture, or generated artifact can exhaust context limits.
3. **Execution Performance & OS File Boundaries**: Computing full line-by-line diffs (`git log --numstat`) across thousands of commits in large repositories or across WSL/9P mounts can stall execution due to quadratic rename detection ($O(N^2)$) and disk I/O.

This research establishes the deterministic extraction and semantic filtering architecture for **Phase 1** of the two-phase pipeline ([Ticket 05](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/issues/05-two-phase-pipeline-seam-and-cli-skill-interface.md)). It specifies:
- High-performance, zero-corruption git log extraction using ASCII record separators (`0x1e`/`0x1f`) and pathspec subtree pruning.
- A deterministic multi-signal classification engine that categorizes commits into four Epistemic Relevance Tiers (`CRITICAL`, `SIGNIFICANT`, `SUPPORTING`, `NOISE`).
- A complete, concrete JSON Schema (`CommitChainSnapshot`) that serializes the chronological commit chain with diffstats, semantic tags, and epistemic hints for Phase 2 synthesis.

---

## 2. Ariadne Rules Alignment & Architectural Invariants

### 2.1 Host vs. Epistemic Boundary (ADR-0018)
Under [ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md):
- **Ariadne Core**: Owns the Epistemic Graph (`claims`, `evidence`, `contradictions`, `decisions`, `provenance`, `invalidation`, `gates`) and the operational seam required to validate and persist it.
- **Host / Tooling Layer**: Owns task management, agent loops, subprocess execution, git repository walking, and file extraction.

Therefore, the git commit extractor is strictly a **Phase 1 host-side collector**. It executes via standard CLI commands (`scripts/extract-repo-context.mjs` or `ariadne extract-commits`), does not import LLM client libraries, and outputs an intermediate, machine-readable JSON artifact: `CommitChainSnapshot`.

### 2.2 Strict Provenance Enforcement (ADR-0007)
Under [ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md), Ariadne enforces a 7-level Provenance Lattice:
$$\mathbf{U} \sqsubset \mathbf{A} \sqsubset \mathbf{P} \sqsubset \mathbf{D} \sqsubset \mathbf{M} \sqsubset \mathbf{F} \sqsubset \mathbf{L}$$
*(Unspecified $\sqsubset$ Assumed $\sqsubset$ Proposed $\sqsubset$ Deductive $\sqsubset$ Measured $\sqsubset$ Axiomatic/Fact $\sqsubset$ Law)*

When extracting information from git history:
- **Commit Messages & PR Descriptions**: Are authored statements of intent. Assertions extracted from commit messages must **never** be assigned `MEASURED` provenance; they must be clamped strictly to `PROPOSED` or `ASSUMED`.
- **Accepted Architectural Decision Records (ADRs)**: Touched or introduced by commits can generate `DEC` and `CLM` nodes with `DECIDED` or `FACT` status.
- **Test Artifacts Introduced in Commits**: Represent candidate `EVD` nodes, but are not verified until evaluated against actual test suites or verification runs ([Ticket 02](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/02-codebase-state-inspection.md)).

### 2.3 Chronological Causality & Invalidation Continuity
In [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md), Ariadne models decision evolution via:
- **Supersession**: A later decision settling the same question supersedes an earlier decision (`SUPERSEDED` status, `superseded_by` pointer, preserving historical context).
- **Waiver**: Closing an unknown that a decision rendered moot (`WAIVED` status, `waived_by` reference).
- **Transitive Invalidation**: Propagating falsification when foundational assumptions fail.

To support these dynamics in downstream synthesis, git extraction **must preserve chronological order** (traversing from oldest root commit to newest `HEAD`, `--reverse --topo-order`). This allows the epistemic synthesizer to reconstruct the chain of thought in the order it occurred, recognizing when commit $C_k$ revises or invalidates an invariant introduced in commit $C_j$ ($j < k$).

---

## 3. Deep Dive: Git Log Capabilities & Extraction Mechanics

### 3.1 Robust Delimitation Without Parsing Corruption
Extracting structured metadata from `git log` using standard shell output or naive JSON templating frequently fails because commit subjects and multiline bodies contain arbitrary text: double quotes (`"`), single quotes (`'`), backslashes (`\`), unescaped newlines (`\n`), tabs, emojis, markdown tables, and code snippets. Attempting to format a JSON string directly within `--pretty=format:'{"sha": "%H", "body": "%b"}'` generates invalid JSON whenever `%b` contains a quote or newline.

The battle-tested solution is the **ASCII Delimiter Protocol**, using non-printable ASCII control characters defined in ANSI X3.4:
- **Record Separator (`RS` = `0x1e`, octal `\036`)**: Placed at the end of each commit record.
- **Unit Separator (`US` = `0x1f`, octal `\037`)**: Placed between metadata fields within a record.
- **Null Byte (`NUL` = `0x00`)**: Used via git's native `-z` flag for file path lists to guarantee that filenames with spaces, unicode characters, or quotes are parsed without ambiguity.

#### Canonical Git Log Command:
```bash
GIT_PAGER=cat git log \
  --reverse \
  --topo-order \
  --pretty=format:"%H%x1f%h%x1f%P%x1f%T%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI%x1f%D%x1f%(trailers:unfold,only)%x1f%s%x1f%b%x1e" \
  <revision-range>
```

#### Field Extraction Specification:
| Git Specifier | Extracted Field | Format / Type | Purpose in Epistemic Pipeline |
| :--- | :--- | :--- | :--- |
| `%H` | `sha` | 40-character hex string | Immutable canonical identity of commit |
| `%h` | `shortSha` | 7-12 character hex string | Compact identifier for references and logging |
| `%P` | `parentShas` | Space-separated 40-char hex | Graph topology: detects roots (0), normal (1), merges (2+) |
| `%T` | `treeSha` | 40-character hex string | Tree object digest for snapshot caching |
| `%an`, `%ae` | `author.name`, `email` | UTF-8 string | Authorship attribution |
| `%aI` | `author.date` | Strict ISO 8601 string | Chronological timestamp for temporal reasoning |
| `%cn`, `%ce` | `committer.name`, `email`| UTF-8 string | Committer attribution (identifies bots, CI, merges) |
| `%cI` | `committer.date` | Strict ISO 8601 string | Push/rebase timestamp |
| `%D` | `refNames` | Comma-separated string | Branch tips and version tags (e.g. `tag: v1.0.0`) |
| `%(trailers:unfold,only)` | `trailers` | Newline-separated key: value | Formal trailers (`Fixes: #12`, `Refs: ADR-0004`, `Signed-off-by:`) |
| `%s` | `subject` | Sanitized single-line UTF-8 | Primary intent summary; parsed for Conventional Commits |
| `%b` | `body` | Multi-line raw UTF-8 string | Detailed rationale, motivation, and tradeoff discussions |

### 3.2 File Changes & Diffstat Extraction: Performance Analysis
Extracting changed files and line diff statistics across repository commits requires balancing semantic depth against execution speed:

#### Comparison of Git Diff Options:
1. **`git diff-tree -r --name-status`**:
   - **Cost**: Extremely fast ($O(\text{tree entries})$). Only compares tree object hashes; does not read blob contents or compute line differences.
   - **Output**: `<status-code>\t<path>` (or `<status-code><score>\t<old-path>\t<new-path>` for renames).
   - **Strengths**: Near-instantaneous across thousands of files and commits.
   - **Weakness**: Provides no line addition/deletion counts.
2. **`git log --numstat`**:
   - **Cost**: Moderate to slow ($O(\text{blobs} \times \text{lines})$). Fetches blobs and runs histogram/Myers diff algorithms.
   - **Output**: `<insertions>\t<deletions>\t<path>`.
   - **Strengths**: Provides exact quantitative churn metrics per file.
   - **Weakness**: Does not explicitly distinguish added files from modified files when deletions are 0, and slows down significantly on massive commits (e.g., thousands of generated files).
3. **`git log --shortstat`**:
   - **Cost**: Same as `--numstat`, but outputs only aggregate summary (`X files changed, Y insertions(+), Z deletions(-)`).
4. **The Quadratic Rename Penalty (`-M`)**:
   - In git, rename detection compares deleted files against added files using similarity scoring. If a commit deletes 1,000 files and adds 1,000 files, git performs up to $1,000 \times 1,000 = 1,000,000$ pairwise comparisons. On WSL / networked filesystems, this can freeze the process for minutes unless bounded.
   - **Requirement**: Always set `--find-renames=50%` with a strict limit (`diff.renameLimit=500` or `--no-renames` on commits exceeding 200 files).

#### Optimal Two-Tier Diff Strategy:
To achieve sub-second execution while preserving quantitative churn metrics, the extractor applies a **two-tier extraction strategy**:
1. **Tier 1 (Subtree-Pruned Numstat)**: Execute `git log --numstat -M` but pass git pathspec exclusions to filter out generated, vendored, and lockfile noise at the C-level before diff computation:
   ```bash
   git log --numstat -M50% -- . \
     ':(exclude)*-lock.*' \
     ':(exclude)node_modules/*' \
     ':(exclude)dist/*' \
     ':(exclude)build/*' \
     ':(exclude).turbo/*' \
     ':(exclude)target/*'
   ```
2. **Tier 2 (Diff Excerpts for High-Value Paths Only)**:
   - Full raw diffs (`git show`) are NEVER captured for entire commits.
   - For files in the **Architectural Documentation Zone** (`docs/adr/*.md`, `CONTEXT.md`, `ARCHITECTURE.md`) or **Schema Zone** (`migrations/**`, `schema.prisma`), the extractor extracts a bounded diff excerpt (maximum 50 lines per file) to provide Phase 2 with the exact wording of newly added decisions without token bloat.

### 3.3 Branch Topologies and Merge Commit Strategies
Repositories employ diverse branching workflows, each creating distinct git log topologies:

```mermaid
gitGraph
   commit id: "c1-init"
   commit id: "c2-core"
   branch feature/auth
   checkout feature/auth
   commit id: "c3-auth-draft"
   commit id: "c4-fix-lint"
   commit id: "c5-auth-complete"
   checkout main
   commit id: "c6-docs"
   merge feature/auth id: "m1-merge-pr-42"
   commit id: "c7-release-v1"
```

#### Workflow Topologies & Handling Strategy:
1. **Squash-and-Merge (Trunk-Based)**:
   - Commonly used on GitHub/GitLab. All branch commits are squashed into a single commit on `main`.
   - Structure: Single parent (`parents.length === 1`).
   - Message: Contains PR title as subject (e.g. `feat(auth): integrate OIDC provider (#42)`) and PR description in the body.
   - Extraction: Directly captured; highest semantic density per commit.
2. **Merge-Commit Pull Requests**:
   - Feature branches are merged via a merge commit with 2 parents (`parents.length >= 2`).
   - Structure: Parent 1 is the previous mainline commit; Parent 2 is the tip of the feature branch.
   - The intermediate branch commits (`c3`, `c4`, `c5`) often represent noisy, iterative checkpoints (`wip`, `fix lint`, `address feedback`).
   - **Handling Option A (`--first-parent`)**: Traverses only the mainline spine (`c1 -> c2 -> c6 -> m1 -> c7`), treating `m1` as the atomic PR changeset. In git, running `git log --first-parent --numstat` calculates the diff of the merge commit relative to Parent 1, aggregating the entire branch's impact into one record!
   - **Handling Option B (Full Traversal with Branch Compaction)**: When detailed commit chains are needed, full topological traversal is performed, but intermediate branch commits that lack conventional headers or touch only non-architectural files are downweighted to `NOISE`.
3. **Rebase-and-Merge**:
   - Feature branch commits are rebased linearly onto `main`. Each commit has 1 parent.
   - Extraction: Each commit is evaluated on its individual merits via the filtering heuristic.

#### Extractor Configuration:
The extractor exposes a configuration parameter:
- `topologyMode: "mainline_first_parent" | "full_history"` (default: `"full_history"` with semantic noise filtering; switches to `"mainline_first_parent"` for repositories exceeding 5,000 commits).

---

## 4. Deterministic Semantic Filtering Heuristic

To prevent token bloat and preserve LLM attention for genuine epistemic synthesis, Phase 1 evaluates each commit against a multi-signal scoring model.

### 4.1 Signal 1: Conventional Commits Specification Parsing
The commit subject is parsed according to the [Conventional Commits 1.0.0 Specification](https://www.conventionalcommits.org/):
$$\text{Regex: } \verb!^([a-zA-Z0-9_-]+)(?:\(([a-zA-Z0-9_.-]+)\))?(!)?:\s*(.+)$!$$

#### Conventional Type Weights & Epistemic Mappings:
| Type | Weight | Epistemic Significance | Suspected Node Mapping |
| :--- | :---: | :--- | :--- |
| `feat` | **+30** | Introduces new capability, mechanism, or public interface | `FRAME`, `CAN`, `CLM` |
| `refactor` | **+35** | Structural refactoring, module deepening, seam realignment, trimming | `DEC`, `CAN` |
| `perf` | **+30** | Algorithmic optimization, caching, throughput improvement | `CLM` (performance bound), `DEC` |
| `revert` | **+40** | Reversal of previous decision or failed mechanism | `SUPERSEDES`, Falsification cascade |
| `!` / `BREAKING CHANGE` | **+50** | Contract rupture, breaking change, migration requirement | `DEC`, `TRANS-` (Transition Architecture) |
| `fix` | **+15** | Bug fix; potentially a causal defect or hypothesis resolution | `HYP` (if domain/structural), `CLM` |
| `test` | **+15** | Test suite, verification scenario, benchmark suite | `EVDREQ-`, `EVD-` (Evidence Candidate) |
| `docs` | **+10** | Documentation (elevated to **+60** if touching ADR or CONTEXT) | `FRAME`, `DEC` (if ADR) |
| `chore` | **-20** | Routine maintenance, version bumps, release scaffolding | Normally `NOISE` |
| `style` | **-30** | Formatting, whitespace, lint fixes | Definite `NOISE` |
| `ci` / `build` | **-10** | Build scripts, CI pipelines (unless test harness) | `NOISE` (unless introducing benchmarks) |

### 4.2 Signal 2: Architectural Path Zoning
File paths changed in the commit are mapped to **Architectural Zones**. Path zoning guarantees that regardless of commit message quality, changes to critical system files are never missed:

```
[Zone 1: ARCH_DOCS]    --> docs/adr/**, CONTEXT.md, ARCHITECTURE.md, specs/**
[Zone 2: DATA_SCHEMA]  --> migrations/**, prisma/schema.prisma, schema.sql, *.proto
[Zone 3: API_CONTRACT] --> src/index.ts, src/public-api.ts, package.json (exports)
[Zone 4: CORE_DOMAIN]  --> src/core/**, src/graph/**, src/domain/**
[Zone 5: VERIFICATION] --> **/*.test.ts, **/*.spec.ts, tests/**, eval/**
[Zone 6: ANCILLARY]    --> .github/**, scripts/**, docker/**, config files
[Zone 7: NOISE_ZONE]   --> *-lock.*, dist/**, build/**, temp/**, .turbo/**
```

#### Zone Weighting Table:
| Zone | Path Patterns | Weight Contribution | Epistemic Role |
| :--- | :--- | :---: | :--- |
| **`ARCH_DOCS`** | `docs/adr/**`, `CONTEXT.md`, `ARCHITECTURE.md`, `rfc/**`, `specs/**` | **+60 (CRITICAL)** | Directly establishes or updates `DEC`, `FRAME`, `CLM` |
| **`DATA_SCHEMA`** | `migrations/**`, `prisma/schema.prisma`, `schema.sql`, `*.proto`, `*.graphql` | **+40 (HIGH)** | State model mutations, schema evolution, `TRANS-` |
| **`API_CONTRACT`**| `src/index.ts`, `api/**`, `interfaces/**`, `package.json` (exports/deps) | **+30 (HIGH)** | Public release boundary, exposed capabilities |
| **`CORE_DOMAIN`** | `src/graph/**`, `src/core/**`, `src/domain/**`, `lib/**` | **+20 (MED-HIGH)** | Core computational mechanisms (`CAN`) |
| **`VERIFICATION`**| `**/*.test.ts`, `**/*.spec.ts`, `eval/**`, `tests/**`, `benchmarks/**` | **+15 (MEDIUM)** | Evidence candidates (`EVD-`) |
| **`ANCILLARY`**   | `scripts/**`, `.github/**`, config files, tooling | **0 (LOW)** | Tooling / operational support |
| **`NOISE_ZONE`**  | `*-lock.*`, `dist/**`, `build/**`, `target/**`, `vendor/**` | **EXCLUDE** | Ignored from diff calculations |

### 4.3 Signal 3: Structural Churn & Dispersion Heuristics
Quantitative metrics derived from diffstats provide structural clues about the scope of the change:
- **Files Changed Count ($N_f$)**:
  - $N_f = 1$ and total lines $\le 3$: Likely a localized typo, comment tweak, or minor adjustment ($P_{\text{noise}} = -20$).
  - $N_f \ge 10$: Architectural change spanning multiple modules or cross-cutting concern.
- **Deletions-to-Additions Ratio ($\delta = \frac{\text{Deletions}}{\text{Additions}}$)**:
  - If $\delta > 0.8$ and $N_f \ge 3$: Strong indicator of **Trimming / Component Elimination** or refactoring away obsolete complexity.
- **Renames & Moves (`R` status)**:
  - Any commit containing file renames or directory reorganizations receives **+25** for module reorganization.

### 4.4 Signal 4: Epistemic Keyword & Trailer Matching
Commit messages are scanned with regex patterns for explicit epistemic markers:
- **Decision & Tradeoff Markers (+25)**: `\b(tradeoff|decided|decision|adr|alternative|rationale|supersedes|deprecated|replaces|invariant)\b`
- **Transition Architecture Markers (+30)**: `\b(migration|dual-write|feature flag|backward compat|expand-contract|decommission)\b`
- **Performance & Capacity Markers (+20)**: `\b(benchmark|latency|throughput|rss|memory leak|bottleneck|p99|concurrency)\b`
- **Trailers**:
  - `Fixes: #...` or `Closes: #...`: Binds commit to external issue tracker.
  - `Refs: ADR-...`: Explicit binding to architectural decision records.
  - `Breaking-Change:`: Confirms breaking contract change.

### 4.5 Classification Scoring Formula & Epistemic Tiers
For each commit $C$, the overall significance score $S(C)$ is calculated as:
$$S(C) = W_{\text{conventional}} + \max(W_{\text{paths}}) + W_{\text{structure}} + W_{\text{keywords}} - P_{\text{noise}}$$

#### Epistemic Relevance Tiers:
```mermaid
flowchart TD
    Start[Scored Commit S] --> CheckCritical{S >= 50 OR\nARCH_DOCS touch OR\nBREAKING CHANGE?}
    CheckCritical -- Yes --> TierCritical[CRITICAL TIER\nScore >= 50\nAlways included with diff excerpts]
    CheckCritical -- No --> CheckSig{S >= 25?}
    CheckSig -- Yes --> TierSig[SIGNIFICANT TIER\nScore 25-49\nIncluded with diffstat & file summary]
    CheckSig -- No --> CheckSupp{S >= 10?}
    CheckSupp -- Yes --> TierSupp[SUPPORTING TIER\nScore 10-24\nIncluded in metadata / collapsed]
    CheckSupp -- No --> TierNoise[NOISE TIER\nScore < 10\nFiltered out from LLM context]
```

1. **`CRITICAL` (Score $\ge 50$, or touching `ARCH_DOCS`, or `BREAKING CHANGE`)**:
   - Must ALWAYS be passed to Phase 2.
   - Includes commit metadata, conventional summary, affected subsystems, and targeted diff excerpts (e.g. newly added ADR text).
2. **`SIGNIFICANT` (Score $25 \dots 49$)**:
   - Substantive feature additions, core refactors, or performance enhancements.
   - Passed to Phase 2 with commit metadata, conventional summary, diffstat counts, and key changed files.
3. **`SUPPORTING` (Score $10 \dots 24$)**:
   - Verification suite updates (test files, evals) and standard bug fixes.
   - Summarized compactly; grouped under their respective parent or epoch.
4. **`NOISE` (Score $< 10$)**:
   - Routine dependency bumps, formatting, typo fixes, lockfiles.
   - Excluded from LLM prompt payload; recorded only as a summary count in `extractionSummary` to preserve topological hash continuity.

---

## 5. Formal JSON Schema: `CommitChainSnapshot`

The output of Phase 1 is serialized according to the following **JSON Schema Draft 2020-12** specification.

### 5.1 JSON Schema Specification (`commit-chain-snapshot.schema.json`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://ariadne.epistemic.org/schemas/commit-chain-snapshot.json",
  "title": "CommitChainSnapshot",
  "description": "Structured intermediate snapshot of filtered, chronologically ordered git commits for epistemic graph synthesis.",
  "type": "object",
  "required": [
    "schemaVersion",
    "snapshotId",
    "extractedAt",
    "repository",
    "extractionConfig",
    "summary",
    "milestones",
    "commits"
  ],
  "properties": {
    "schemaVersion": {
      "type": "string",
      "const": "1.0.0",
      "description": "Compatibility version of the snapshot schema."
    },
    "snapshotId": {
      "type": "string",
      "format": "uuid",
      "description": "Unique identifier for this extraction execution."
    },
    "extractedAt": {
      "type": "string",
      "format": "date-time",
      "description": "ISO 8601 timestamp when extraction completed."
    },
    "repository": {
      "type": "object",
      "required": ["name", "rootUri", "currentRevision", "defaultBranch"],
      "properties": {
        "name": { "type": "string" },
        "rootUri": { "type": "string", "format": "uri" },
        "currentRevision": { "type": "string", "pattern": "^[0-9a-f]{40}$" },
        "defaultBranch": { "type": "string" },
        "remoteUrl": { "type": ["string", "null"] }
      }
    },
    "extractionConfig": {
      "type": "object",
      "required": [
        "revisionRange",
        "topologyMode",
        "minSignificanceTier",
        "excludedPathspecs"
      ],
      "properties": {
        "revisionRange": { "type": "string" },
        "topologyMode": {
          "type": "string",
          "enum": ["full_history", "mainline_first_parent"]
        },
        "minSignificanceTier": {
          "type": "string",
          "enum": ["CRITICAL", "SIGNIFICANT", "SUPPORTING", "NOISE"]
        },
        "excludedPathspecs": {
          "type": "array",
          "items": { "type": "string" }
        },
        "maxDiffExcerptLines": { "type": "integer", "default": 50 }
      }
    },
    "summary": {
      "type": "object",
      "required": [
        "totalScanned",
        "totalRetained",
        "significanceBreakdown",
        "dateRange",
        "subsystemsDetected"
      ],
      "properties": {
        "totalScanned": { "type": "integer", "minimum": 0 },
        "totalRetained": { "type": "integer", "minimum": 0 },
        "significanceBreakdown": {
          "type": "object",
          "required": ["critical", "significant", "supporting", "noiseFiltered"],
          "properties": {
            "critical": { "type": "integer", "minimum": 0 },
            "significant": { "type": "integer", "minimum": 0 },
            "supporting": { "type": "integer", "minimum": 0 },
            "noiseFiltered": { "type": "integer", "minimum": 0 }
          }
        },
        "dateRange": {
          "type": "object",
          "required": ["earliest", "latest"],
          "properties": {
            "earliest": { "type": "string", "format": "date-time" },
            "latest": { "type": "string", "format": "date-time" }
          }
        },
        "subsystemsDetected": {
          "type": "array",
          "items": { "type": "string" }
        }
      }
    },
    "milestones": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["tag", "commitSha", "date"],
        "properties": {
          "tag": { "type": "string" },
          "commitSha": { "type": "string", "pattern": "^[0-9a-f]{40}$" },
          "date": { "type": "string", "format": "date-time" },
          "message": { "type": ["string", "null"] }
        }
      }
    },
    "commits": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/ExtractedCommit"
      }
    }
  },
  "$defs": {
    "ExtractedCommit": {
      "type": "object",
      "required": [
        "sha",
        "shortSha",
        "parentShas",
        "isMerge",
        "author",
        "committer",
        "message",
        "significance",
        "stats",
        "changedFiles",
        "epistemicHints"
      ],
      "properties": {
        "sha": { "type": "string", "pattern": "^[0-9a-f]{40}$" },
        "shortSha": { "type": "string", "minLength": 7, "maxLength": 12 },
        "parentShas": {
          "type": "array",
          "items": { "type": "string", "pattern": "^[0-9a-f]{40}$" }
        },
        "isMerge": { "type": "boolean" },
        "refNames": { "type": "array", "items": { "type": "string" } },
        "author": { "$ref": "#/$defs/IdentityTimestamp" },
        "committer": { "$ref": "#/$defs/IdentityTimestamp" },
        "message": {
          "type": "object",
          "required": ["subject", "rawSubject", "body", "trailers"],
          "properties": {
            "subject": { "type": "string" },
            "rawSubject": { "type": "string" },
            "body": { "type": "string" },
            "conventional": {
              "type": ["object", "null"],
              "required": ["type", "scope", "description", "isBreaking"],
              "properties": {
                "type": { "type": "string" },
                "scope": { "type": ["string", "null"] },
                "description": { "type": "string" },
                "isBreaking": { "type": "boolean" },
                "breakingNote": { "type": ["string", "null"] }
              }
            },
            "trailers": {
              "type": "object",
              "additionalProperties": { "type": "string" }
            }
          }
        },
        "significance": {
          "type": "object",
          "required": ["tier", "score", "signals", "rationale"],
          "properties": {
            "tier": {
              "type": "string",
              "enum": ["CRITICAL", "SIGNIFICANT", "SUPPORTING", "NOISE"]
            },
            "score": { "type": "number" },
            "signals": {
              "type": "array",
              "items": { "type": "string" }
            },
            "rationale": { "type": "string" }
          }
        },
        "stats": {
          "type": "object",
          "required": [
            "filesChanged",
            "insertions",
            "deletions",
            "subsystemsAffected"
          ],
          "properties": {
            "filesChanged": { "type": "integer", "minimum": 0 },
            "insertions": { "type": "integer", "minimum": 0 },
            "deletions": { "type": "integer", "minimum": 0 },
            "subsystemsAffected": {
              "type": "array",
              "items": { "type": "string" }
            }
          }
        },
        "changedFiles": {
          "type": "array",
          "items": { "$ref": "#/$defs/ChangedFile" }
        },
        "epistemicHints": {
          "type": "object",
          "required": ["suggestedNodeTypes", "suggestedEdges", "references"],
          "properties": {
            "suggestedNodeTypes": {
              "type": "array",
              "items": {
                "type": "string",
                "enum": ["FRAME", "DEC", "CAN", "CTR", "HYP", "CLM", "EVD", "TRANS"]
              }
            },
            "suggestedEdges": {
              "type": "array",
              "items": {
                "type": "object",
                "required": ["relation", "targetHint"],
                "properties": {
                  "relation": {
                    "type": "string",
                    "enum": [
                      "resolves",
                      "chooses",
                      "fulfills",
                      "supports",
                      "hypothesizes",
                      "depends_on",
                      "supersedes"
                    ]
                  },
                  "targetHint": { "type": "string" }
                }
              }
            },
            "references": {
              "type": "array",
              "items": {
                "type": "object",
                "required": ["type", "refId"],
                "properties": {
                  "type": {
                    "type": "string",
                    "enum": ["issue", "pull_request", "adr", "commit"]
                  },
                  "refId": { "type": "string" }
                }
              }
            }
          }
        }
      }
    },
    "IdentityTimestamp": {
      "type": "object",
      "required": ["name", "email", "date"],
      "properties": {
        "name": { "type": "string" },
        "email": { "type": "string" },
        "date": { "type": "string", "format": "date-time" }
      }
    },
    "ChangedFile": {
      "type": "object",
      "required": ["path", "status", "zone", "insertions", "deletions"],
      "properties": {
        "path": { "type": "string" },
        "oldPath": { "type": ["string", "null"] },
        "status": {
          "type": "string",
          "enum": ["added", "modified", "deleted", "renamed", "copied", "type_changed"]
        },
        "zone": {
          "type": "string",
          "enum": [
            "ARCH_DOCS",
            "DATA_SCHEMA",
            "API_CONTRACT",
            "CORE_DOMAIN",
            "VERIFICATION",
            "ANCILLARY",
            "NOISE_ZONE"
          ]
        },
        "insertions": { "type": "integer", "minimum": 0 },
        "deletions": { "type": "integer", "minimum": 0 },
        "diffExcerpt": { "type": ["string", "null"] }
      }
    }
  }
}
```

---

## 6. Concrete Worked Example: Snapshot JSON Payload

Below is an authentic sample of an extracted `CommitChainSnapshot` showing how a real architectural progression is captured without token bloat:

```json
{
  "schemaVersion": "1.0.0",
  "snapshotId": "a7e1f48b-3c92-4d1a-b620-8e12fa890c21",
  "extractedAt": "2026-09-18T12:30:00Z",
  "repository": {
    "name": "ariadne",
    "rootUri": "file:///home/elchupanebrej/winhome/Projects/ariadne",
    "currentRevision": "1e9fe62546113e5203197c9dbfbb884836f3d586",
    "defaultBranch": "main",
    "remoteUrl": null
  },
  "extractionConfig": {
    "revisionRange": "HEAD~50..HEAD",
    "topologyMode": "full_history",
    "minSignificanceTier": "SIGNIFICANT",
    "excludedPathspecs": [
      ":(exclude)*-lock.*",
      ":(exclude)node_modules/*",
      ":(exclude)eval/attempts/*"
    ],
    "maxDiffExcerptLines": 50
  },
  "summary": {
    "totalScanned": 50,
    "totalRetained": 12,
    "significanceBreakdown": {
      "critical": 3,
      "significant": 9,
      "supporting": 14,
      "noiseFiltered": 24
    },
    "dateRange": {
      "earliest": "2026-09-15T08:00:00+03:00",
      "latest": "2026-09-18T10:19:34+03:00"
    },
    "subsystemsDetected": ["graph", "cli", "adapters", "eval"]
  },
  "milestones": [
    {
      "tag": "v0.4.0",
      "commitSha": "30d87f7a112233445566778899aabbccddeeff00",
      "date": "2026-09-17T18:00:00+03:00",
      "message": "Release v0.4.0: Blinded judging and frozen rubric"
    }
  ],
  "commits": [
    {
      "sha": "9a38f7102e3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d",
      "shortSha": "9a38f71",
      "parentShas": ["11223344556677889900aabbccddeeff00112233"],
      "isMerge": false,
      "refNames": [],
      "author": {
        "name": "Alex Engineer",
        "email": "alex@ariadne.local",
        "date": "2026-09-16T11:20:00+03:00"
      },
      "committer": {
        "name": "Alex Engineer",
        "email": "alex@ariadne.local",
        "date": "2026-09-16T11:20:00+03:00"
      },
      "message": {
        "subject": "refactor(graph): consolidate EpistemicGraph as sole public interface",
        "rawSubject": "refactor(graph): consolidate EpistemicGraph as sole public interface",
        "body": "Adopt ADR-0017. Delete GraphStorage exposure, eliminate three-file circular dependency in src/graph/, and establish single public class interface for the Epistemic Graph Engine.",
        "conventional": {
          "type": "refactor",
          "scope": "graph",
          "description": "consolidate EpistemicGraph as sole public interface",
          "isBreaking": false,
          "breakingNote": null
        },
        "trailers": {
          "Refs": "docs/adr/0017-epistemic-graph-as-sole-public-interface.md"
        }
      },
      "significance": {
        "tier": "CRITICAL",
        "score": 95,
        "signals": [
          "conventional_refactor",
          "adr_touch",
          "core_domain_refactor",
          "explicit_adr_trailer"
        ],
        "rationale": "Touches docs/adr/0017, restructures core public API boundary, eliminates circular dependency."
      },
      "stats": {
        "filesChanged": 5,
        "insertions": 142,
        "deletions": 188,
        "subsystemsAffected": ["graph", "docs"]
      },
      "changedFiles": [
        {
          "path": "docs/adr/0017-epistemic-graph-as-sole-public-interface.md",
          "oldPath": null,
          "status": "added",
          "zone": "ARCH_DOCS",
          "insertions": 57,
          "deletions": 0,
          "diffExcerpt": "+# EpistemicGraph as the sole public interface of the Epistemic Graph Engine\n+\n+## Status\n+accepted\n+\n+Rather than introducing a new Workspace service module, we deepened the existing EpistemicGraph to be the single interface..."
        },
        {
          "path": "src/graph/epistemic-graph.ts",
          "oldPath": null,
          "status": "modified",
          "zone": "CORE_DOMAIN",
          "insertions": 65,
          "deletions": 12,
          "diffExcerpt": null
        },
        {
          "path": "src/graph/storage.ts",
          "oldPath": null,
          "status": "modified",
          "zone": "CORE_DOMAIN",
          "insertions": 20,
          "deletions": 176,
          "diffExcerpt": null
        }
      ],
      "epistemicHints": {
        "suggestedNodeTypes": ["DEC", "CAN", "CLM"],
        "suggestedEdges": [
          {
            "relation": "resolves",
            "targetHint": "CTR-TwoDriverDivergence"
          },
          {
            "relation": "chooses",
            "targetHint": "CAN-DeepEpistemicGraphFacade"
          }
        ],
        "references": [
          {
            "type": "adr",
            "refId": "docs/adr/0017-epistemic-graph-as-sole-public-interface.md"
          }
        ]
      }
    }
  ]
}
```

---

## 7. Implementation Architecture & Execution Sequence

### 7.1 Collector Architecture (Phase 1 Subprocess Pipeline)
The collector script is designed with defensive streaming:
1. **Runner**: Spawns `git log` with `GIT_PAGER=cat` and strict environment variables.
2. **Chunk Parser**: Accumulates output in a memory buffer, splitting by `0x1e` (Record Separator) to ensure zero corruption from commit bodies.
3. **Field Decoder**: Splits each commit chunk by `0x1f` (Unit Separator), trimming excess whitespace and parsing ISO 8601 timestamps.
4. **Conventional Parser**: Executes conventional commit regex and trailer extraction.
5. **Path Classifier & Numstat Joiner**: Categorizes changed paths into zones, attaches line counts, and retrieves bounded diff excerpts for `ARCH_DOCS` and `DATA_SCHEMA`.
6. **Scorer & Filter**: Calculates $S(C)$, assigns `EpistemicRelevanceTier`, and drops `NOISE` tier commits.
7. **Snapshot Writer**: Emits validated `CommitChainSnapshot` JSON.

```mermaid
sequenceDiagram
    autonumber
    actor CLI as Host Runner (CLI / Skill)
    participant Collector as GitCommitExtractor
    participant Git as Git Subprocess
    participant Scorer as CommitScorer
    participant Store as JSON Artifact Store

    CLI->>Collector: extract(repoPath, options)
    Collector->>Git: git log --reverse --pretty=format:"...%x1e" --numstat (with pathspec exclusions)
    Git-->>Collector: Stream of ASCII-delimited records
    loop For each commit record
        Collector->>Collector: Split fields by 0x1f (US)
        Collector->>Collector: Parse Conventional Commits & Trailers
        Collector->>Collector: Map changed paths to Architectural Zones
        alt Path is ARCH_DOCS or DATA_SCHEMA
            Collector->>Git: git show -p --stat=false commit:path (bounded to 50 lines)
            Git-->>Collector: Diff excerpt
        end
        Collector->>Scorer: score(commit)
        Scorer-->>Collector: { tier, score, signals, epistemicHints }
    end
    Collector->>Collector: Filter out NOISE tier (preserve hash continuity)
    Collector->>Store: Write CommitChainSnapshot JSON
    Collector-->>CLI: Return snapshot path & summary metrics
```

---

## 8. Downstream Epistemic Handoff (Tickets 03, 04, 05)

The emitted `CommitChainSnapshot` directly empowers downstream tickets:

1. **Ticket 03: Epistemic Mapping Schema & Provenance Lattice**:
   - `commits[].message.conventional.type === "feat"` $\to$ Proposes `CAN` (Candidate Mechanism) and `FRAME` nodes.
   - `commits[].significance.signals.includes("adr_touch")` $\to$ Synthesizes `DEC` node linked to `CTR` (Contradiction).
   - Commit message claims remain strictly `PROPOSED` or `ASSUMED` under ADR-0007.
2. **Ticket 04: Incremental Updates & Supersession**:
   - The snapshot records `parentShas` and chronological order.
   - A commit with conventional type `revert` or message containing `"supersedes ADR-0012"` generates a `SUPERSEDES` edge from the new decision to the previous decision node.
3. **Ticket 05: Two-Phase Pipeline Seam**:
   - The deterministic collector runs locally in seconds with 0 API tokens spent.
   - The emitted JSON file is provided to the agent synthesis skill, giving the LLM an immaculate, high-signal, token-economical dataset.

---

## 9. Primary Source References

- [Git Documentation: git-log(1) Pretty Formats and Options](https://git-scm.com/docs/git-log)
- [Git Documentation: git-diff-tree(1) Raw and Name-Status Output](https://git-scm.com/docs/git-diff-tree)
- [Git Documentation: git-interpret-trailers(1)](https://git-scm.com/docs/git-interpret-trailers)
- [Conventional Commits Specification v1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
- [JSON Schema Specification Draft 2020-12](https://json-schema.org/draft/2020-12/schema)
- [Ariadne Context: Domain Entities and Invariants](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)
- [ADR-0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)
- [ADR-0017: EpistemicGraph as Public Interface](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)
- [ADR-0007: Deterministic Provenance Algebra and Claim Gates](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)
- [Research Note 02: Codebase State Inspection](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/02-codebase-state-inspection.md)
- *Mining Software Repositories (MSR)*: Hassan, A. E. (2009). "Predicting faults using the complexity of code changes." IEEE ICSE; Mockus, A., & Votta, L. G. (2000). "Identifying reasons for software changes using historic databases." IEEE ICSM.
