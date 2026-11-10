---
name: evolution-lab
description: Decompose agent harness frameworks and skills into Canonical Basis (B1-B9) components, extract lossless remainder, audit basis independence, classify Semantic Core and Extensions, and verify round-trip equivalence via Evolution Lab. Use when decomposing skills, extracting canonical IR, running semantic tool loops, or executing Evolution Lab pipelines.
---

# Evolution Lab: Semantic Decomposition & Round-Trip Protocol

This skill guides an external agent through the end-to-end decomposition, basis audit, core/extension classification, reconstruction, and round-trip fidelity verification of agent frameworks and skills.

## Boundary Contract (ADR-0031 & ADR-0032)

Evolution Lab strictly separates deterministic code operations from semantic model reasoning:

- **Deterministic CLI (`ariadne metis`)**:
  - Handles bare git ingestion, snapshot sealing, and Merkle manifest hashing.
  - Performs AST parsing (Markdown MDAST + Bash lexer) and lossless remainder accounting ($\text{normalized} + \text{remainder} \equiv \text{total}$).
  - Prepares stable evidence chunks and validates submitted judgments against Zod schemas.
  - Reconstructs snapshots and verifies structural, provenance, and byte conservation integrity (`semantic_equivalence_claimed: false`).
  - **The CLI never selects a model provider, never calls an LLM internally, and never uses heuristics (such as token cosine or lexical overlap) as semantic decisions.**

- **External Orchestrating Agent & LLM**:
  - Receives prepared evidence chunks and inspects raw content and structural AST tokens.
  - Makes all semantic judgments: atomization, B1–B9 dimension mapping, relationship typing, semantic basis non-redundancy (independence), cross-framework Core vs. Extension classification, and per-skill round-trip equivalence.
  - Submits structured JSON judgments back to the CLI to advance the pipeline deterministically.

---

## Canonical Metamodel Reference

Every decomposed component belongs to exactly one dimension of the 9 Canonical Basis Dimensions (**B1–B9**):

| Dimension | Name | Purpose | Key Attributes |
|---|---|---|---|
| **B1** | `Contracts` | Preconditions, postconditions, invariants, required capabilities | `preconditions`, `postconditions`, `invariants`, `required_capabilities` |
| **B2** | `Operations` | Executable commands, code blocks (Bash, Python, TS), side-effects | `execution_type`, `command_template`, `side_effects`, `retry_policy` |
| **B3** | `Workflows` | Multi-phase execution, transitions, terminal criteria | `workflow_type`, `phases`, `terminal_conditions`, `transition_edges` |
| **B4** | `Traits` | Persona, behavioral guidance, tone, verbosity, heuristics | `persona_role`, `cognitive_tone`, `verbosity_level`, `heuristics` |
| **B5** | `Policies` | Guardrails, prohibitions (`MUST NOT`, `NEVER`), strict constraints | `guardrail_type`, `enforcement_level`, `rules` |
| **B6** | `Artifacts` | Output documents, generated schemas, workspace persistence | `artifact_type`, `schema_format`, `persistence_scope` |
| **B7** | `State` | Context variables, frontmatter metadata, session storage | `state_scope`, `retention_policy`, `storage_backend`, `keys` |
| **B8** | `Adapters` | Platform targets, integration shims, protocol converters | `target_platform`, `protocol`, `connection_config`, `shim_path` |
| **B9** | `Verification` | Evaluation rules, assertions, test oracles, pass/fail criteria | `oracle_type`, `pass_criteria`, `assertion_rules`, `verdict_mapping` |

### Typed Relationships (18 Kinds)
`invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, `derived_from`.
Endpoints must obey `RELATIONSHIP_CONTRACTS` (e.g. `constrains`: source in `Contracts` or `Policies`; target in `Operations` or `Workflows`).

### Lossless Remainder Conservation Law
Everything not mapped into a canonical component is captured as a `RemainderSlice` (`frontmatter_unmapped`, `markdown_section_unmapped`, `inline_comment`, `code_comment`, `directive_unmapped`, `prose_unclassified`, `other`). The total byte count must match exactly:
$$\text{normalized\_bytes} + \text{unnormalized\_bytes} = \text{total\_source\_bytes}$$

---

## 6-Phase Execution Protocol

```mermaid
flowchart TD
    P1["1. Prepare Evidence<br/>ariadne metis compose prepare"] --> P2["2. Submit Decomposition<br/>ariadne metis compose submit & continue"]
    P2 --> P3["3. Audit Semantic Basis<br/>ariadne metis compose prepare/submit"]
    P3 --> P4["4. Classify Core & Extensions<br/>ariadne metis compose prepare/submit"]
    P4 --> P5["5. Reconstruct Snapshots<br/>ariadne metis reconstruct-snapshots"]
    P5 --> P6["6. Judge Skill Round-Trip<br/>ariadne metis compose prepare/submit"]
    P6 --> P7["Offline Replay<br/>ariadne metis compose replay"]
```

### Phase 1: Snapshot Ingestion & Evidence Preparation

Start a composition run and prepare stable evidence chunks for the framework snapshot:

```sh
# 1. Start composition run
ariadne metis compose start --request <compose-request.json> --json

# 2. Prepare stage evidence
ariadne metis compose prepare --run <id> --stage S01 --json
```

**Artifacts produced:**
- `.ariadne/metis/evidence/<framework_id>/<commit_sha>/evidence-manifest.json`
- `.ariadne/metis/evidence/<framework_id>/<commit_sha>/evidence.json`

**Completion check:** `exitCode === 0`. The manifest must account for all files and units without silent exclusions.

---

### Phase 2: Semantic Decomposition Tool Loop

For each chunk in `evidence.json`:
1. The external LLM extracts atomic components, assigns B1–B9 dimensions, populates attributes, identifies relationships, and determines confidence and rationale.
2. Format the submission JSON matching `JudgmentSubmissionFileSchema` (see [judgment-templates.md](references/judgment-templates.md)).
3. Submit and check completeness:

```sh
ariadne metis compose submit --run <id> --submission <path/to/judgments.json> --json
ariadne metis compose continue --run <id> --json
```

**Completion criteria:**
- `continue` output reports `"complete": true`.
- `"missing_chunk_ids": []`, `"uncertain_component_ids": []`, `"negative_component_ids": []`.

---

### Phase 3: Semantic Basis Coverage & Independence Audit

Verify that the decomposed components form a linearly independent basis (semantically non-redundant, distinct atoms) that completely covers the framework:

```sh
ariadne metis compose prepare --run <id> --stage S02 --json
```

1. Inspect pairwise basis comparison evidence in `.ariadne/metis/evidence/.../basis-comparison-evidence.json`.
2. Formulate LLM non-redundancy and sufficiency judgments.
3. Submit and verify:

```sh
ariadne metis compose submit --run <id> --submission <path/to/basis-judgments.json> --json
ariadne metis compose continue --run <id> --json
```

**Completion criteria:**
- `"independent": true`, `"sufficient": true`.
- Zero unresolved redundant pairs.

---

### Phase 4: Semantic Core & Extensions Classification

For two frameworks (base and target), classify cross-source semantic equivalents into the **Semantic Core** and source-specific atoms into **Extensions**:

```sh
ariadne metis compose prepare --run <id> --stage S03 --json
```

1. External LLM reviews pairwise candidates in `core-comparison-evidence.json`.
2. Identifies equivalences (`verdict: "equivalent"`) and extensions (`verdict: "extension"`).
3. Submit and verify:

```sh
ariadne metis compose submit --run <id> --submission <core-judgments.json> --json
ariadne metis compose continue --run <id> --json
```

**Completion criteria:**
- All components accounted for in Core or Extensions.
- Unclassified remainder remains source-scoped and outside the shared pool.

---

### Phase 5: Snapshot Reconstruction

Reconstruct both frameworks from Semantic Core, source Extensions, and Preserved Remainder:

```sh
ariadne metis reconstruct-snapshots --base <base> --target <target> --base-commit <bsha> --target-commit <tsha> --out .ariadne/metis/reconstructed --json
```

**Completion criteria:**
- `exitCode === 0`.
- Manifest verifies `source_revision_verified: true`, `provenance_verified: true`, `remainder_byte_conservation: true`.
- Note: `semantic_equivalence_claimed: false` is expected (fidelity is judged in Phase 6).

---

### Phase 6: Per-Skill Round-Trip Equivalence Verification

Compare every original skill against its reconstructed counterpart:

```sh
ariadne metis compose prepare --run <id> --stage S04 --json
```

1. External LLM evaluates meaning, behavior, and constraint preservation across original vs reconstructed versions.
2. Submit per-skill equivalence judgments:

```sh
ariadne metis compose submit --run <id> --submission <roundtrip-judgments.json> --json
ariadne metis compose continue --run <id> --json
```

**Completion criteria:**
- Every original skill has an affirmative judgment (`verdict: "equivalent"`).
- Zero `uncertain` or `negative` judgments.
- `"complete": true` in `roundtrip-continue` output.

---

## Offline Deterministic Replay

Once all judgments are collected and saved, the entire end-to-end pipeline can be reproduced deterministically without invoking any LLM:

```sh
ariadne metis compose replay \
  --request <path/to/compose-request.json> \
  --receipts <path/to/receipts-dir> \
  --out <isolated-root> \
  --json
```

Replay enforces non-success (exit code 1) on missing evidence chunks, invalid provenance, incomplete reconstruction, or negative/uncertain skill judgments.
