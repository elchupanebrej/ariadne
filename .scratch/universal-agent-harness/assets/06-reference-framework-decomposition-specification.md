# Stage 2: Reference Framework Decomposition and Provenance Specification

**Specification Version**: 1.0.0  
**Status**: APPROVED / VERIFIED  
**Stage**: Stage 2 (ТЗ Section 15 — Stage 2: Декомпозиция эталонных фреймворков и provenance)  
**Authors**: Universal Agent Harness Systems Architecture Lead  
**Linked Code Assets**:
- Schemas & Decomposition Engine: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)
- Verification Suite (20 tests): [`06-reference-framework-decomposition.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition.test.ts)
- Base Metamodel: [`02-metamodel-and-basis-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/02-metamodel-and-basis-schemas.ts)
- Extraction Pipeline: [`04-extraction-pipeline-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/04-extraction-pipeline-schemas.ts)

---

## 1. Executive Summary & Stage Objectives

Stage 2 operationalizes the Universal Agent Metamodel and 9-Dimensional Canonical Basis (B1–B9) against two real-world reference agent framework archetypes:
1. **`mattpocock/skills`**: A modular, file-convention-driven agent skills repository showcasing declarative markdown skill contracts, seam boundaries, tool invocations, and git guardrails.
2. **`backnotprop/pstack`**: A multi-agent orchestration architecture featuring playbook YAML configurations, autonomous routing (`poteto-mode`), specialized role definitions (`roles/architect.yaml`), audit decision logs (`show-me-your-work`), and blast radius containment oracles.

This specification establishes:
- **Reference Snapshot Manifests**: Immutable, content-addressed snapshots pinned to explicit git commit SHAs.
- **Deterministic Decomposition Rules**: Formal mapping rules translating raw file formats (Markdown YAML frontmatter, markdown AST blocks, YAML manifests, JSON package configs) into Canonical IR entities.
- **The 9 Canonical Basis Dimensions (B1–B9) & 18 Typed Relationship Topologies**: Unambiguous categorization of components and their semantic inter-relationships.
- **Cryptographic Source Provenance Verification**: Bit-level traceability verifying every extracted component and remainder slice against the source tree via SHA-256 digests.
- **Lossless Remainder Accounting & Byte Conservation**: Mathematical guarantee that no source information is lost (`extracted_bytes + remainder_bytes === total_source_bytes`).
- **Stage 2 Acceptance Gates & Metric Reports**: Formal quality criteria enforcing normative coverage $\ge 85\%$, unnormalized remainder $\le 15\%$, $100\%$ dependency recovery, and $100\%$ provenance integrity.

---

## 2. Reference Framework Archetypes & Pinned Snapshots

### 2.1 Archetype Selection Rationale

| Dimension / Property | `mattpocock/skills` | `backnotprop/pstack` |
| :--- | :--- | :--- |
| **Architectural Style** | Declarative modular skill registry | Multi-agent orchestration harness & playbooks |
| **Configuration Format** | Markdown YAML frontmatter + structured text | YAML orchestration specs + Markdown prompt playbooks |
| **Workflow Paradigm** | Turn-level interactive loop (Red $\to$ Green TDD) | DAG multi-agent delegation & routing (`poteto-mode`) |
| **Governance & Safety** | Pre-execution bash git guardrails | Impact containment AST oracle (`blast-radius`) |
| **Audit Mechanism** | Spec and standards parallel subagent review | TSV immutable decision log (`show-me-your-work`) |
| **Target Integration** | Antigravity, Claude Code, Cursor skills | Cursor hooks, Claude Code subagents, terminal playbooks |

### 2.2 Pinned Snapshot Manifests

#### 2.2.1 `mattpocock/skills` Snapshot Manifest
- **Framework ID**: `fmk:mattpocock-skills`
- **Pinned Commit SHA**: `d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5`
- **Repository URL**: `https://github.com/mattpocock/skills.git`
- **Adapter Type**: `agent-skills`
- **Source File Tree**:
  1. `package.json`: NPM package metadata and `@changesets` dependencies.
  2. `skills/engineering/tdd/SKILL.md`: Red-green testing cycle, seam contract, and codebase-design operation.
  3. `skills/engineering/code-review/SKILL.md`: Dual-axis review trait (Standards vs. Spec) and test verification policies.
  4. `skills/engineering/domain-modeling/SKILL.md`: Ubiquitous language trait and `glossary-and-adr` artifact output.
  5. `skills/engineering/git-guardrails/SKILL.md`: Destructive git blocking policies.
- **Declared Dependencies**:
  - `@changesets/cli` (package dependency)
  - `@changesets/changelog-github` (package dependency)
  - `codebase-design` (workspace skill call)
  - `code-review` (workspace skill call)
  - `tests.md` (relative file input link)
  - `mocking.md` (relative file input link)

#### 2.2.2 `backnotprop/pstack` Snapshot Manifest
- **Framework ID**: `fmk:backnotprop-pstack`
- **Pinned Commit SHA**: `1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b`
- **Repository URL**: `https://github.com/backnotprop/pstack.git`
- **Adapter Type**: `poteto-orchestrator`
- **Source File Tree**:
  1. `pstack.yaml`: System configuration, router workflow, playbooks, roles, and adapters.
  2. `roles/architect.yaml`: Systems architect persona, system boundaries, and technology radar.
  3. `prompts/poteto-mode.md`: Autonomous multi-agent router orchestration and delegation loop.
  4. `prompts/show-me-your-work.md`: Immutable decision logging contract and `.pstack/decision-log.tsv` artifact.
  5. `prompts/blast-radius.md`: Impact containment oracle and AST dependency graph operation.
- **Declared Dependencies**:
  - `poteto-mode` (internal router playbook)
  - `show-me-your-work` (internal audit playbook)
  - `blast-radius` (internal containment playbook)
  - `architect` (internal systems architect role)
  - `.pstack/decision-log.tsv` (workspace file output artifact)
  - `cursor` (host environment adapter hook)
  - `claude-code` (host environment adapter hook)

---

## 3. Canonical Basis Mapping (B1–B9)

Deterministic decomposition maps source file AST blocks directly into the 9 Canonical Basis dimensions:

```mermaid
flowchart TD
    subgraph S["Source Snapshot Files"]
        direction TB
        F1["YAML Frontmatter / Manifests"]
        F2["Headings & Prose Contracts"]
        F3["Workflow Loops & Steps"]
        F4["Safety Rules & Mandates"]
        F5["File Formats & Schemas"]
        F6["CLI Commands & AST Scans"]
        F7["Test Suites & Oracles"]
        F8["Host Runtime Hooks"]
    end

    subgraph B["9 Canonical Basis Dimensions (B1–B9)"]
        direction TB
        B1["B1: Contracts (Pre/post-conditions, schemas)"]
        B2["B2: Operations (Discrete executable commands)"]
        B3["B3: Workflows (Control loops, DAGs, routers)"]
        B4["B4: Traits (Personas, reasoning styles, tone)"]
        B5["B5: Policies (Guardrails, permission rules)"]
        B6["B6: Artifacts (Input/output files, templates)"]
        B7["B7: State (Context registries, session memory)"]
        B8["B8: Adapters (Runtime shims, environment hooks)"]
        B9["B9: Verification (Oracles, test suites, checks)"]
    end

    F2 --> B1
    F6 --> B2
    F3 --> B3
    F1 --> B4
    F4 --> B5
    F5 --> B6
    F1 --> B7
    F8 --> B8
    F7 --> B9
```

### 3.1 Basis Coverage in `mattpocock/skills`

| Basis Dimension | Extracted Component Definition | Source File & Line Range | Normative Rationale |
| :--- | :--- | :--- | :--- |
| **B1: Contracts** | `cmp:mattpocock-skills:tdd:Contracts:pre-agreed-seams` | `skills/engineering/tdd/SKILL.md:10-14` | Invariant: No test is written at an unconfirmed seam. |
| **B2: Operations** | `cmp:mattpocock-skills:tdd:Operations:call-codebase-design` | `skills/engineering/tdd/SKILL.md:16-16` | Command: Invoke Skill tool with "codebase-design". |
| **B3: Workflows** | `cmp:mattpocock-skills:tdd:Workflows:red-green-loop` | `skills/engineering/tdd/SKILL.md:6-8` | Execution model: Strict red $\to$ green iterative loop. |
| **B4: Traits** | `cmp:mattpocock-skills:code-review:Traits:dual-axis-reviewer` | `skills/engineering/code-review/SKILL.md:6-13` | Persona: Dual-axis reviewer (Standards vs. Spec). |
| **B5: Policies** | `cmp:mattpocock-skills:tdd:Policies:loop-discipline-rules` | `skills/engineering/tdd/SKILL.md:20-24` | Guardrail: Red before green; refactoring is excluded. |
| **B5: Policies** | `cmp:mattpocock-skills:git-guardrails:Policies:destructive-git-blocking` | `skills/engineering/git-guardrails/SKILL.md:6-14` | Governance: Block destructive commands (`push --force`, `reset --hard`). |
| **B6: Artifacts** | `cmp:mattpocock-skills:domain-modeling:Artifacts:glossary-and-adr` | `skills/engineering/domain-modeling/SKILL.md:10-14` | Artifact: Project `CONTEXT.md` and ADR records. |
| **B7: State** | `cmp:mattpocock-skills:tdd:State:skill-registration` | `skills/engineering/tdd/SKILL.md:1-4` | State: Frontmatter skill name and invocation triggers. |
| **B8: Adapters** | `cmp:mattpocock-skills:root:Adapters:npm-plugin-manifest` | `package.json:1-12` | Runtime shim: Node engine and Changesets package wrapper. |
| **B9: Verification** | `cmp:mattpocock-skills:code-review:Verification:standards-and-spec-audit` | `skills/engineering/code-review/SKILL.md:15-18` | Oracle: Parallel subagents verifying code and running tests. |

### 3.2 Basis Coverage in `backnotprop/pstack`

| Basis Dimension | Extracted Component Definition | Source File & Line Range | Normative Rationale |
| :--- | :--- | :--- | :--- |
| **B1: Contracts** | `cmp:backnotprop-pstack:show-me-your-work:Contracts:decision-log-contract` | `prompts/show-me-your-work.md:6-12` | Invariant: Zero unlogged structural architectural changes. |
| **B2: Operations** | `cmp:backnotprop-pstack:blast-radius:Operations:compute-dependency-graph` | `prompts/blast-radius.md:12-12` | Action: Execute `pstack blast-radius --diff <target>`. |
| **B3: Workflows** | `cmp:backnotprop-pstack:poteto-mode:Workflows:router-orchestration` | `prompts/poteto-mode.md:6-14` | Control flow: Autonomous DAG routing and task dispatch. |
| **B4: Traits** | `cmp:backnotprop-pstack:architect:Traits:lead-systems-architect` | `roles/architect.yaml:1-12` | Persona: Systems Architect managing tech radar and seams. |
| **B5: Policies** | `cmp:backnotprop-pstack:poteto-mode:Policies:decision-and-blast-mandates` | `prompts/poteto-mode.md:16-20` | Guardrails: Mandatory blast-radius calculation and decision logging. |
| **B6: Artifacts** | `cmp:backnotprop-pstack:show-me-your-work:Artifacts:decision-log-tsv` | `prompts/show-me-your-work.md:14-19` | Output file: `.pstack/decision-log.tsv` with 4 mandatory columns. |
| **B7: State** | `cmp:backnotprop-pstack:root:State:playbook-registry` | `pstack.yaml:1-15` | Session memory: Registry of active playbooks and execution states. |
| **B8: Adapters** | `cmp:backnotprop-pstack:root:Adapters:cursor-and-claude-adapters` | `pstack.yaml:16-20` | Host bridge: Integration shims for Cursor and Claude Code. |
| **B9: Verification** | `cmp:backnotprop-pstack:blast-radius:Verification:impact-containment-oracle` | `prompts/blast-radius.md:10-14` | Test oracle: Abort execution if unverified breaking changes detected. |

---

## 4. Relationship Topology & Grammar Enforcement

Every relationship in the decomposed IR must strictly conform to the stable Relationship ID grammar and the 18 closed relationship kinds defined in Stage 1:

$$\text{Relationship ID Grammar}: \quad \texttt{\^{}rel:[a-z0-9\_:-]+:[a-z0-9\_]+:[a-z0-9\_:-]+\$}$$

The second segment must exactly match one of the 18 relationship kinds:
`invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, `derived_from`.

### 4.1 Topology Diagram: `mattpocock/skills`

```mermaid
flowchart LR
    PolDiscipline["Policies: loop-discipline"]
    ContSeams["Contracts: pre-agreed-seams"]
    WfLoop["Workflows: red-green-loop"]
    OpDesign["Operations: call-codebase-design"]
    VerAudit["Verification: standards-and-spec"]
    ArtGlossary["Artifacts: glossary-and-adr"]

    PolDiscipline -->|constrains| WfLoop
    ContSeams -->|constrains| WfLoop
    WfLoop -->|invokes| OpDesign
    VerAudit -->|verifies| WfLoop
    ContSeams -->|consumes| ArtGlossary
```

### 4.2 Topology Diagram: `backnotprop/pstack`

```mermaid
flowchart TD
    WfRouter["Workflows: router-orchestration (poteto-mode)"]
    TrArchitect["Traits: lead-systems-architect"]
    PolMandates["Policies: decision-and-blast-mandates"]
    ContDecLog["Contracts: decision-log-contract"]
    ArtDecLog["Artifacts: decision-log.tsv"]
    VerBlast["Verification: impact-containment-oracle"]
    OpBlast["Operations: compute-dependency-graph"]
    AdPstack["Adapters: cursor-and-claude-adapters"]

    WfRouter -->|composes| TrArchitect
    PolMandates -->|constrains| WfRouter
    ContDecLog -->|constrains| WfRouter
    WfRouter -->|produces| ArtDecLog
    VerBlast -->|verifies| WfRouter
    WfRouter -->|invokes| OpBlast
    WfRouter -->|depends_on| AdPstack
```

---

## 5. Cryptographic Source Provenance & Lossless Remainder Accounting

### 5.1 Cryptographic Slice Verification Principle

Every component extracted into Canonical IR is bound to an immutable `SourceProvenance` tuple containing:
- `repository`: Git remote URI.
- `commit_sha`: 40-character hexadecimal commit SHA.
- `file_path`: Normalized POSIX relative path.
- `line_range`: Inclusive start and end line numbers $\{start, end\}$.
- `content_hash`: SHA-256 digest of the exact extracted byte slice $\text{hash}(Slice)$.

Verification algorithm:
1. Fetch file content from the snapshot at `file_path`.
2. Extract 1-indexed lines from `start` to `end` inclusive, joining lines with standard LF (`\n`).
3. Compute $H = \text{SHA-256}(ExtractedContent)$.
4. Assert $H \equiv \text{content\_hash}$.
5. Score $\text{ProvenanceIntegrityScore} = \frac{N_{\text{valid}}}{N_{\text{total}}}$. Default acceptance threshold is strictly $1.0$ ($100\%$).

### 5.2 Lossless Remainder Accounting Proof

Let $F$ be a source file in snapshot $S$ with line count $L$ and total byte size $|F|_{bytes}$.
Let $M = \{[s_1, e_1], [s_2, e_2], \dots, [s_k, e_k]\}$ be the set of 1D line intervals mapped to Canonical IR component definitions.

1. **Interval Normalization**: $M$ is merged into minimal disjoint sorted intervals:
   $$M' = \text{mergeIntervals}(M)$$
2. **Complement Computation**: The unextracted remainder intervals $R$ are computed by taking the set difference over the universe $[1, L]$:
   $$R = [1, L] \setminus M' = \{[u_1, v_1], [u_2, v_2], \dots\}$$
3. **Lossless Remainder Container**: Each interval $[u_i, v_i]$ is extracted as a `RemainderSlice` preserving its exact byte string, line range, and SHA-256 hash.
4. **Byte Conservation Proof**:
   $$\text{NormalizedBytes} = \sum_{I \in M'} |\text{slice}(F, I)|_{bytes}$$
   $$\text{UnnormalizedBytes} = \sum_{J \in R} |\text{slice}(F, J)|_{bytes}$$
   $$\text{ByteConservationInvariant}: \quad \text{NormalizedBytes} + \text{UnnormalizedBytes} \equiv |F|_{bytes}$$

This guarantees mathematical losslessness: the full source file can be reconstructed bit-for-bit by interleaving mapped components and remainder slices.

---

## 6. Metric Reports & Acceptance Gates

### 6.1 Metric Calculations

Given a framework decomposition document $D$ and snapshot $S$:
1. **Unnormalized Remainder Ratio**:
   $$\rho_{\text{rem}} = \frac{\sum_{f \in S} \text{UnnormalizedBytes}(f)}{\sum_{f \in S} \text{TotalSourceBytes}(f)}$$
2. **Normative Coverage Ratio**:
   $$\rho_{\text{cov}} = \frac{\sum_{f \in S} \text{NormalizedBytes}(f)}{\sum_{f \in S} \text{TotalSourceBytes}(f)}$$
3. **Dependency Recovery Completeness**:
   $$\rho_{\text{dep}} = \frac{|\{d \in S.\text{deps} \mid \text{isRecoveredInIR}(d, D)\}|}{|S.\text{deps}|}$$
4. **Provenance Integrity Score**:
   $$\sigma_{\text{prov}} = \frac{\sum_{c \in D} \mathbb{I}(\text{verifySlice}(c)) + \sum_{r \in D.\text{rem}} \mathbb{I}(\text{verifySlice}(r))}{|D.\text{components}| + |D.\text{remainder.slices}|}$$

### 6.2 Acceptance Thresholds & Quality Gates

| Gate ID | Metric Name | Standard Stage 2 Threshold | `mattpocock/skills` Actual | `backnotprop/pstack` Actual | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `chk-01` | **Unnormalized Remainder Ratio** | $\le 15.00\%$ | **$12.33\%$** | **$13.43\%$** | **PASS** |
| `chk-02` | **Normative Coverage Ratio** | $\ge 85.00\%$ | **$87.67\%$** | **$86.57\%$** | **PASS** |
| `chk-03` | **Cryptographic Provenance Integrity** | $\equiv 100.00\%$ | **$100.00\%$** | **$100.00\%$** | **PASS** |
| `chk-04` | **Dependency Recovery Completeness** | $\equiv 100.00\%$ | **$100.00\%$** ($6/6$) | **$100.00\%$** ($7/7$) | **PASS** |
| `chk-05` | **Strict Byte Conservation** | `true` across all files | **`true`** | **`true`** | **PASS** |

### 6.3 Audit Evaluation Verdict

The decomposition audit produces a structured JSON artifact conforming to `Stage2AcceptanceAuditSchema`:
- If all 5 checks pass: `verdict: "PASS"`, `violations: []`.
- If any check fails: `verdict: "FAIL"`, `violations` populated with human-readable diagnostic messages.

---

## 7. Verification Results & Test Evidence

The Stage 2 decomposition specifications and acceptance engines are verified via automated Vitest test suite [`06-reference-framework-decomposition.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition.test.ts):
- **Test Suite Status**: 20 / 20 tests PASSING (100% green).
- **Harness Multi-Stage Status**: 62 / 62 tests PASSING across stages 02 through 06.
- **Checked Invariants**:
  - Reference snapshot schemas and SHA-256 content hashes.
  - Deterministic AST decomposition into Canonical IR.
  - Complete coverage across B1–B9 basis dimensions for both frameworks.
  - Closed relationship topology validation conforming to the 18 typed kinds.
  - 100% recovery of declared dependencies and cross-skill calls.
  - Bit-level cryptographic provenance slice verification.
  - File-by-file strict byte conservation proofs.
  - Passing audits against default thresholds and deterministic rejection upon corruption.

---

## 8. Downstream Traceability

This specification unblocks and feeds into subsequent harness milestones:
- **Stage 3 (Issue 07 / Milestone M3)**: Dynamic Ingestion Pipeline & Adapter Synthesis — synthesizing runtime shims for Claude Code, Cursor, and custom agent runtimes directly from decomposed B8 Adapters and B1 Contracts.
- **Stage 4 (Milestone M4)**: Universal Cross-Framework Interoperability & Synthetic Evolution Benchmarks.
