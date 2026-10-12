# Universal Agent Harness - Extraction Pipeline Specification

**Document Version:** 1.0.0  
**Extraction Pipeline Schema Version:** `1.0.0`  
**Metamodel Version:** `1.0.0`  
**Canonical Basis Version:** `1.0.0`  
**Reference Schema Implementation:** [04-extraction-pipeline-schemas.ts](./04-extraction-pipeline-schemas.ts)  
**Reference Test Suite:** [04-extraction-pipeline-schemas.test.ts](./04-extraction-pipeline-schemas.test.ts)  
**Parent Ticket:** [04-design-deterministic-and-llm-extraction-pipeline.md](../issues/04-design-deterministic-and-llm-extraction-pipeline.md)

---

## 1. Executive Summary & Architecture

The **Universal Agent Harness Metamodel & Evolution Lab** requires a deterministic, evidence-first, and semantic-aware extraction pipeline to decompose heterogeneous agent harness source files (e.g. `mattpocock/skills`, `backnotprop/pstack`, `crewai`, `langchain`, `claude-code`, `gemini-cli`) into the **9-Dimensional Canonical Basis (B1–B9)** and **18 Typed Relationship Kinds**.

This specification resolves the design requirements of **ТЗ Section 5.2 (Discovery & Parsing)**, **Section 5.3 (Component Mapping & Reconstruction)**, **Section 6.2 (Discovery)**, **Section 6.3 (Parsing & AST)**, and **Section 6.4 (Component Mapping)**, establishing:
1. **Discovery Engine**: Adaptive cataloging of 8 unit categories (`skills`, `commands`, `agent_definitions`, `workflows`, `configurations`, `policies`, `scripts`, `dependencies`) across heterogeneous directory conventions without hardcoding framework logic.
2. **Two-Tiered Extraction Boundary**:
   - *Tier 1 (Deterministic AST)*: Zero-cost, offline parsing of Markdown, YAML/JSON configs, and code blocks with 100% reproducible AST extraction and cryptographic line slicing.
   - *Tier 2 (Pluggable Structured LLM)*: Optional semantic decomposition for unconstrained natural language instructions, multi-candidate hypothesis scoring, and candidate alternative tracking.
3. **9-Dimensional Canonical Basis Mapping**: Automated assignment of parsed instructions and entities to B1–B9, generating valid `ComponentDefinition` records and enforcing the 18 relationship endpoint contracts.
4. **Cryptographic Source Provenance**: Strict mathematical binding between extracted components and source lines, verifying SHA-256 slice digests against the immutable commit tree.
5. **Lossless Remainder Accounting**: 1D interval union engine guaranteeing that 100% of source bytes are accounted for, computing `unnormalized_remainder_ratio` and `normative_coverage_ratio`.

```mermaid
graph TD
    subgraph Ingestion & Snapshot
        Snap[".harness-lab/snapshots/<slug>/<sha>/"]
        Manifest["snapshot-manifest.json"]
    end

    subgraph Discovery Phase
        Disc["Discovery Engine"]
        DiscUnits["Discovered Units (skills, workflows, policies, ...)"]
        DiscMan["discovery-manifest.json"]
    end

    subgraph Parsing Phase
        ASTParser["Tier 1: Deterministic AST Parser (Markdown/YAML/Code)"]
        ASTNodes["Parsed AST Nodes + Slices + Line Hashes"]
        LLMClass["Tier 2: Pluggable Structured LLM Classifier"]
        LLMDecomp["Semantic Decompositions + Alternatives + Confidence"]
    end

    subgraph Mapping & Provenance Sealing
        Mapper["9D Basis Component & Relationship Mapper"]
        CompDef["ComponentDefinitions (B1-B9)"]
        RelGen["Relationships (18 Kinds)"]
        Claims["ExtractionClaims (Confidence & Alternatives)"]
        Intervals["Mapped Line Intervals [start, end]"]
    end

    subgraph Lossless Remainder Engine
        Union1D["1D Line Interval Union & Complement Engine"]
        RemSlices["Remainder Slices (Categorized & Justified)"]
        Metrics["Remainder Metrics (Ratios & Conservation)"]
    end

    subgraph Output
        CanonicalIR["Canonical IR Document (canonical.json)"]
    end

    Snap --> Disc
    Manifest --> Disc
    Disc --> DiscUnits
    DiscUnits --> DiscMan
    DiscUnits --> ASTParser
    ASTParser --> ASTNodes
    ASTNodes --> Mapper
    ASTNodes --> LLMClass
    LLMClass --> LLMDecomp
    LLMDecomp --> Mapper
    Mapper --> CompDef
    Mapper --> RelGen
    Mapper --> Claims
    Mapper --> Intervals
    Intervals --> Union1D
    ASTNodes --> Union1D
    Union1D --> RemSlices
    Union1D --> Metrics
    CompDef --> CanonicalIR
    RelGen --> CanonicalIR
    Claims --> CanonicalIR
    RemSlices --> CanonicalIR
    Metrics --> CanonicalIR
```

---

## 2. Discovery Pipeline (Section 6.2)

### 2.1 Taxonomy of Discoverable Units
External agent harnesses package cognitive capabilities, execution rules, and environment configurations in diverse formats. The discovery pipeline catalogs these into 8 discrete canonical unit kinds:

| Unit Kind | Canonical Role | Example File Patterns | Target Basis Dimension |
| :--- | :--- | :--- | :--- |
| `skill` | Cohesive capability package | `skills/*/SKILL.md`, `skills/**/prompt.txt` | Aggregates B1–B9 |
| `command` | Slash command / invocation entrypoint | `.gemini/commands/*.md`, `commands/*.json` | Operations (B2), Adapters (B8) |
| `agent_definition` | Persona / Subagent role specification | `roles/**/*.yaml`, `.agents/*.md` | Traits (B4), Workflows (B3) |
| `workflow` | Multi-phase execution or pipeline routine | `pstack.yaml`, `workflows/*.yaml` | Workflows (B3) |
| `configuration` | Harness / tool runtime parameters | `config.json`, `settings.yaml` | Adapters (B8), State (B7) |
| `policy` | Safety rules, hooks, guardrail scripts | `hooks/*`, `rules/*.md`, `policies/*.json` | Policies (B5) |
| `script` | Helper script / automation worker | `scripts/*.sh`, `scripts/*.mjs` | Operations (B2) |
| `dependency` | Environment or package manifest | `package.json`, `pyproject.toml` | Adapters (B8), Contracts (B1) |

### 2.2 Discovery Manifest & Path Normalization
Discovery runs directly against the content-addressed raw snapshot without executing git checkout.
- Each discovered unit receives a deterministic URI ID: `disc:<framework_slug>:<kind>:<unit_name>`.
- Paths are strictly normalized (`NormalizedRelativePathSchema`), rejecting leading slashes, Windows backslashes, or parent traversals (`..`).
- Associated files (e.g. prompt files or reference assets belonging to a skill) are indexed together with their SHA-256 digests.
- The resulting `DiscoveryManifest` records total files scanned, discovered units, and any unrecognized files for coverage auditing.

---

## 3. Tier 1: Deterministic AST Parsing Engine (Section 6.3)

### 3.1 Design Principles & Offline Guarantees
1. **Zero External Dependency**: The deterministic parser runs offline without network requests, LLM API keys, or cloud infrastructure.
2. **Reproducible CI Baseline**: Given the same source snapshot, AST parsing outputs identical cryptographic hashes on Linux, macOS, and Windows WSL.
3. **Sub-Second Execution**: Processes hundreds of markdown and config files in <100ms.

### 3.2 Markdown AST Tokenization
For Markdown files (e.g. `SKILL.md`), the parser extracts:
1. **YAML/TOML Frontmatter**: Parsed into key-value payloads, capturing metadata, descriptions, tools, and parent references.
2. **Heading Hierarchy**: Section levels 1 to 6 (`#` to `######`) defining structural boundaries.
3. **Normative Statements**: Regex scanning for RFC 2119 / normative obligation keywords:
   - `mandatory`: `MUST`, `REQUIRED`, `SHALL`
   - `advisory`: `SHOULD`, `RECOMMENDED`
   - `optional`: `MAY`, `OPTIONAL`
   - `prohibitive`: `MUST NOT`, `SHALL NOT`, `NEVER`
4. **Code Blocks**: Fenced blocks with syntax tagging (`bash`, `sh`, `python`, `typescript`, `yaml`, `json`), separating executable operational scripts from prose.
5. **Links & Directive Anchors**: HTML comments (`<!-- ... -->`) and markdown links (`[label](url)`).

### 3.3 Source Slicing & Line Indexing
Every extracted AST node references an exact `SourceSlice`:
```typescript
interface SourceSlice {
  file_path: string;       // Normalized relative path
  line_start: number;      // 1-indexed start line (inclusive)
  line_end: number;        // 1-indexed end line (inclusive)
  byte_start: number;      // 0-indexed byte offset in file
  byte_end: number;        // 0-indexed byte offset in file
  raw_text: string;        // Exact text slice
  content_hash: string;    // SHA-256 of raw_text
}
```
This slice forms the immutable evidence anchor for all downstream components.

---

## 4. Tier 2: Pluggable Structured LLM Extraction Layer

### 4.1 Invocation Trigger & Scope
While deterministic AST parsing reliably extracts structured headers, frontmatter, and explicit normative keywords, complex behavioral guidelines and tacit cognitive models often appear as freeform prose paragraphs.

Tier 2 is invoked when:
- Complex paragraphs lack RFC 2119 keywords but express behavioral traits or operational principles.
- Ambiguous natural language directives describe multi-step workflows.
- Candidate alternatives exist where a directive could be interpreted as either a `Trait` (B4) or a `Policy` (B5).

### 4.2 Schema-Enforced Structured Extraction
When active (`mode: "hybrid"` or `"llm-deep"`), the LLM is queried using JSON Schema structured outputs (Zod 4 schema enforcement):
- `temperature`: Fixed to `0.0` with explicit seed for deterministic repeatability.
- `LLMSemanticDecomposition`:
  - `primary_dimension`: Chosen basis dimension from B1–B9.
  - `primary_confidence`: Confidence value in $[0.0, 1.0]$.
  - `primary_name`: Canonical identifier slug.
  - `normative_strength`: `mandatory`, `advisory`, `optional`, or `prohibitive`.
  - `alternatives`: Ranked list of `LLMCandidateAlternative` capturing second-order hypotheses with confidence and rationale.
  - `inferred_relationships`: Inferred links (`constrains`, `invokes`, etc.) to other known components.
  - `rationale`: Explicit natural language justification.

### 4.3 Offline Fallback Mode (`--deterministic-only`)
When `--deterministic-only` is passed (e.g. in air-gapped CI or cost-constrained environments):
- Zero LLM requests are dispatched.
- AST nodes alone are mapped to canonical components.
- Unclassified prose paragraphs fall cleanly into `lossless_remainder` with `context_category: "prose_unclassified"`.
- The pipeline completes with exit code 0 and valid IR documents.

---

## 5. Component Mapping & Adjudication Engine (Section 5.3 & 6.4)

### 5.1 Mapping to the 9 Canonical Basis Dimensions

| Basis Dimension | Extracted Source Mechanism | Attribute Schema |
| :--- | :--- | :--- |
| **Contracts (B1)** | Normative statements (`MUST`, `REQUIRED`), preconditions, capability checks | `preconditions`, `postconditions`, `invariants`, `capability_requirements` |
| **Operations (B2)** | Fenced code blocks (`bash`, `python`), CLI tool commands, entrypoint scripts | `command_template`, `tool_name`, `idempotent`, `side_effects`, `timeout_seconds` |
| **Workflows (B3)** | Numbered execution sequences, phase descriptions, pipeline steps | `execution_model`, `phases`, `terminal_conditions` |
| **Traits (B4)** | Persona definitions, tone directives, cognitive style instructions | `persona_name`, `tone`, `reasoning_style`, `operational_principles` |
| **Policies (B5)** | Prohibitive statements (`MUST NOT`, `NEVER`), guardrail rules, precedence ranks | `policy_type`, `enforcement`, `rules`, `precedence_rank` |
| **Artifacts (B6)** | Templates, output files, report formats, persistent deliverables | `format`, `mime_type`, `schema_ref`, `persistence_scope` |
| **State (B7)** | Scratchpad directories, session memory, cache definitions | `lifecycle_scope`, `state_keys`, `storage_medium`, `eviction_policy` |
| **Adapters (B8)** | Target host shims (`claude-code`, `gemini-cli`, `pstack`), CLI wrappers | `target_runtime`, `supported_versions`, `entrypoint_hook`, `configuration_keys` |
| **Verification (B9)** | Test assertions, eval suites, oracles, acceptance criteria | `oracle_type`, `pass_criteria`, `failure_verdict` |

### 5.2 18 Typed Relationship Generation
Extracted components are linked using the 18 typed relationship kinds, strictly validating endpoint dimension contracts established in Ticket 02:
- `Contracts` $\xrightarrow{\text{constrains}}$ `Operations`
- `Workflows` $\xrightarrow{\text{invokes}}$ `Operations`
- `Operations` $\xrightarrow{\text{produces}}$ `Artifacts`
- `Policies` $\xrightarrow{\text{overrides}}$ `Policies`
- `Verification` $\xrightarrow{\text{verifies}}$ `Contracts` / `Operations`

### 5.3 Adjudication Strategy
When both Tier 1 AST and Tier 2 LLM produce signals for the same source slice:
1. `ast-priority` (Default): Explicit syntax (frontmatter schemas, RFC 2119 words) strictly anchors the component definition. LLM provides auxiliary attributes and relationship inferences.
2. `confidence-gated`: If the AST signal is ambiguous and LLM confidence $> 0.85$, LLM classification takes precedence.
3. `ExtractionClaim` Generation: If competing dimensions have comparable confidence, an `ExtractionClaim` is recorded with `candidate_alternatives`, preserving epistemic transparency.

---

## 6. Evidence-First Source Provenance Verification

### 6.1 Cryptographic Integrity Verification Algorithm
Given a source file $F$ and a `SourceReference` $R$:
1. Check line boundary constraints: $1 \le R.\text{line\_range}.\text{start} \le R.\text{line\_range}.\text{end} \le \text{total\_lines}(F)$.
2. Extract lines from $F$ between $R.\text{line\_range}.\text{start}$ and $R.\text{line\_range}.\text{end}$ (1-indexed inclusive).
3. Compute $\text{slice\_text} = \text{join}(\text{lines}, \text{`\textbackslash n`})$.
4. Compute $\text{actual\_hash} = \text{SHA-256}(\text{slice\_text})$.
5. Assert $\text{actual\_hash} \equiv R.\text{content\_hash}$.

If any byte of the source file is modified or lines are shifted without updating provenance, verification returns `valid: false` with the exact cryptographic mismatch.

---

## 7. Lossless Remainder Accounting & Metrics

### 7.1 1D Line Interval Union & Complement Engine
To ensure no source instructions are lost during extraction:
1. Collect all line intervals $[s_i, e_i]$ assigned to extracted `ComponentDefinition` records.
2. Sort intervals by start line ascending.
3. Merge overlapping or contiguous intervals into canonical disjoint intervals:
   $$I_{\text{mapped}} = \bigcup_{i} [s_i, e_i]$$
4. Compute the complement intervals against total file lines:
   $$I_{\text{remainder}} = [1, L_{\text{total}}] \setminus I_{\text{mapped}}$$
5. For each interval in $I_{\text{remainder}}$, extract the text slice, compute SHA-256, assign a `RemainderSlice` ID, and classify into:
   - `frontmatter_unmapped`
   - `markdown_section_unmapped`
   - `inline_comment`
   - `code_comment`
   - `directive_unmapped`
   - `trailing_content`

### 7.2 Conservation Law & Coverage Ratios
The pipeline enforces the mathematical conservation invariant:
$$\text{mapped\_lines} + \text{remainder\_lines} = L_{\text{total}}$$
$$\text{normalized\_bytes} + \text{unnormalized\_bytes} \le \text{total\_source\_bytes}$$

Metrics computed per file and snapshot:
- **Unnormalized Remainder Ratio**:
  $$R_{\text{unnorm}} = \frac{\text{unnormalized\_bytes}}{\text{total\_source\_bytes}}$$
- **Normative Coverage Ratio**:
  $$C_{\text{norm}} = \frac{\text{normalized\_bytes}}{\text{total\_source\_bytes}}$$

Threshold alerting: Snapshots with $R_{\text{unnorm}} > 0.35$ or unmapped normative statements trigger extraction warnings in CLI reporting.

---

## 8. Crystallized Gherkin Scenarios

```gherkin
Feature: Deterministic and LLM Extraction Pipeline

  Scenario: Offline deterministic AST extraction of skill file
    Given an ingested snapshot of "mattpocock/skills" containing "skills/code-review/SKILL.md"
    When the extraction pipeline executes with mode "deterministic-only"
    Then zero network calls or LLM API invocations are made
    And 3 ComponentDefinitions of dimension "Contracts" are extracted from normative keywords
    And 1 ComponentDefinition of dimension "Operations" is extracted from the bash code block
    And 1 Relationship of kind "constrains" is established between Contracts and Operations
    And all extracted entities have verified SHA-256 SourceReferences.

  Scenario: Lossless remainder accounting preserves unmapped comments
    Given a source file of 25 lines containing 12 lines of normative rules and 13 lines of developer comments
    When the component mapping engine partitions the source content
    Then 12 lines are indexed as mapped component intervals
    And exactly 13 lines are captured across RemainderSlice records
    And the conservation check confirms mapped_lines + remainder_lines equals 25
    And the unnormalized_remainder_ratio reflects the exact remainder byte fraction.

  Scenario: Cryptographic provenance tampering detection
    Given a valid ComponentDefinition extracted from line 8 of "SKILL.md"
    When an unauthorized mutation alters "MUST verify" to "MAY skip" in the source file
    And the provenance verifier inspects the source reference
    Then verification fails with a cryptographic hash mismatch error
    And the tampering is isolated before downstream IR generation.

  Scenario: Pluggable LLM extraction with candidate alternatives
    Given a prose section describing cognitive review guidelines without explicit RFC 2119 keywords
    When the LLM extraction tier classifies the section with mode "hybrid"
    Then a ComponentDefinition of dimension "Traits" is created with confidence 0.88
    And an ExtractionClaim is created recording an alternative hypothesis for dimension "Policies" with confidence 0.45
    And the full Canonical IR Document validates against CanonicalIRDocumentSchema.
```
