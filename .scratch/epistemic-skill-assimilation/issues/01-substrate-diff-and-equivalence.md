# Substrate Diff and Equivalence Detection Protocol

Type: grilling
Status: resolved
Labels: wayfinder:grilling

## Question

How does Metis determine whether an incoming skill atom from a new external source is semantically identical, an extension, or a conflicting contradiction to an existing atom in the Substrate? What deterministic AST matching and LLM adjudication boundaries (ADR-0031) govern equivalence detection?

## Context

When ingesting external skills (e.g. from `mattpocock/skills`, `obra/superpowers`, or custom repos), Metis must compare incoming B1–B9 basis dimensions against the existing component index. If a component (e.g. a TDD policy or code review checklist) is identical, it must be deduplicated into an Equivalence Class. If it is an alternative (e.g. inline editing vs git worktree isolation), it must be integrated into a Modal Semantic Core (`modes: [...]`) via Chimera. If it is completely novel, it must be indexed as a new atomic micro-skill. The decision must define the exact boundary between deterministic AST comparison and external model-invoked judgment.

## Answer

### 1. Deterministic Matching vs. External LLM Adjudication Boundary (ADR-0031)

1. **Intra-Source Deterministic AST Deduplication**:
   - For snapshot updates within the same repository source, Metis computes a deterministic SHA-256 canonical AST content hash over `[dimension, name, normative_statement, attributes]`.
   - Structural matches with identical hashes are deduplicated at zero inference cost.
2. **Cross-Source Comparison & Candidate Batching**:
   - For cross-repository assimilation (`mattpocock/skills`, `superpowers`, etc.), semantic equivalence cannot be established by AST heuristics alone.
   - Metis CLI performs a deterministic two-phase candidate extraction:
     - **Phase 1 (Partitioning)**: Groups incoming and substrate components by Daedalus intent anchors (e.g. command seeds `/tdd`, `/review`) and B1–B9 basis dimensions (Policies with Policies, Workflows with Workflows).
     - **Phase 2 (Diagnostic Filtering)**: Uses lightweight token overlap / BM25 / Jaccard diagnostics to identify Top-K candidate pairs and formats a compact `CandidateBatch.json` artifact.
3. **External LLM Judge Tool Loop**:
   - Following ADR-0031, the CLI emits the prepare artifact without asserting semantic conclusions.
   - The orchestrating agent invokes an external LLM judge.
   - The agent submits a structured `JudgmentSubmission` back to the CLI, which validates schema, IDs, and revisions before updating the Substrate index.

### 2. Normative 5-Category Semantic Relation Taxonomy

Every candidate pair `(IncomingAtom, SubstrateAtom)` is classified into one of five mutually exclusive relations:

1. **`IDENTICAL`**:
   - Semantically equivalent core meaning and invariant.
   - Deduplicated into an existing `SubstrateEquivalenceClassRecord`.
   - Triggers Canonical Exemplar evaluation.
2. **`EXTENSION`**:
   - Extends an existing contract or provides specialized sub-capabilities (e.g. TDD with property-based testing).
   - Indexed as a specialized variant or child atom linked via relationship edges.
3. **`ALTERNATIVE_MODE`**:
   - Valid competing policy or mechanism whose applicability depends on task scope or environment (e.g. `inline-fast` vs `isolated-worktree`).
   - The LLM judge returns a full mode specification (`mode_name`, `description`, `condition_predicate`, `is_default`).
   - Chimera synthesizes a unified **Modal Semantic Core** with explicit frontmatter declaration (`modes: [...]`).
4. **`CONTRADICTION`**:
   - Irreconcilable conflict that violates Substrate invariants (e.g. "skip tests and force-push directly" vs "mandatory TDD red-green verification").
   - Quarantined: The atom is **rejected from the Metis Canonical Core and Golden Path**, but preserved in an isolated vendor namespace (`vendor:<source>:<skill>`) to allow Proteus to emulate legacy commands without contaminating the canonical workflow.
   - An epistemic audit entry is recorded in the ledger.
5. **`NOVEL`**:
   - Orthogonal intent not present in the Substrate; registered as a new independent micro-skill.

### 3. Equivalence Class Representation & Canonical Exemplar Promotion

- A `SubstrateEquivalenceClassRecord` maintains:
  - `class_id`: Unique identifier (e.g. `eq:tdd-cycle`).
  - `name`: Canonical name.
  - `dimension`: B1–B9 basis dimension.
  - `canonical_exemplar_id`: ID of the atom used for physical rendering (`SKILL.md`) and Proteus projection.
  - `member_component_ids`: All deduplicated member atoms.
  - `source_frameworks`: List of originating source frameworks.
- **Evidentiary Ladder Precedence**:
  - The canonical exemplar is selected deterministically by rank on Ariadne's Evidentiary Ladder: `MEASURED` / `TESTED` (autonomous B7 test suite) > `PREDICTED` (formal contract) > `ASSERTED` (declarative text).
  - When an incoming atom possesses a verified B7 test suite passing Talos oracles (`npm run test:arch`), it automatically replaces a lower-evidence exemplar (`canonical_exemplar_id`).

### 4. Lossless Remainder Preservation in CAS

- Metis preserves 100% of the original author text, formatting, and AST slices in Content-Addressed Storage (`.harness-lab/substrate/remainder/`).
- The `SubstrateComponentRecord` records `source_frameworks` and `remainder_slice_ids`.
- This ensures full round-trip fidelity: Proteus can reconstruct the exact upstream skill package from Substrate without network access.

### 5. `JudgmentSubmission` Contract (Zod Schema)

The CLI validates submitted judgments against a strict contract:
- `request_id`: ID of the prepared batch.
- `source_revision`: Commit SHA of the ingested source.
- `reviewer_model_id`: Identifier of the judging model.
- `judgments`: Array of pair verdicts:
  - `incoming_component_id`: Source atom ID.
  - `target_substrate_id`: Substrate atom ID.
  - `relation`: `"IDENTICAL" | "EXTENSION" | "ALTERNATIVE_MODE" | "CONTRADICTION" | "NOVEL"`.
  - `confidence`: Number (`0.0`–`1.0`).
  - `rationale`: Non-empty explanation of the semantic decision.
  - `mode_spec`: Required when `relation == "ALTERNATIVE_MODE"` (`name`, `description`, `condition_predicate`, `is_default`).
  - `conflict_details`: Required when `relation == "CONTRADICTION"` (violated invariant explanation).

### 6. Behavioral Verification Scenarios (Gherkin)

```gherkin
Feature: Substrate Diff and Equivalence Detection Protocol

  Scenario: Deduplication of semantically identical atoms with exemplar promotion
    Given an existing Substrate component "tdd-cycle" with rank "ASSERTED" and no B7 suite
    When an external skill package "superpowers" is ingested with a semantically identical "tdd-loop"
    And the external LLM judge submits relation "IDENTICAL" with high confidence
    And "tdd-loop" includes an autonomous B7 verification suite passing Talos oracles
    Then "tdd-loop" is added to the Equivalence Class of "tdd-cycle"
    And "tdd-loop" is promoted to "canonical_exemplar_id"
    And the original source slice of "tdd-loop" is preserved in CAS with source provenance
    And physical mirror "SKILL.md" is updated to reflect the verified canonical exemplar

  Scenario: Synthesis of alternative policies into a Modal Semantic Core
    Given an existing Substrate skill "code-review" with policy "inline-diff-review"
    When an external skill "worktree-review" provides an alternative policy "isolated-worktree-review"
    And the external LLM judge submits relation "ALTERNATIVE_MODE" with mode specification:
      | mode_name        | strict-isolated                                        |
      | condition        | task.scope == 'large' || task.isolated == true         |
      | description      | Quarantined git worktree review for cross-module diffs |
      | is_default       | false                                                  |
    Then Chimera synthesizes a unified Modal Semantic Core
    And "modes: [standard (default), strict-isolated]" is declared in the frontmatter
    And both policies are mapped to their respective execution modes without conflict

  Scenario: Isolation of contradictory atoms into vendor quarantine for Proteus emulation
    Given an existing Substrate invariant requiring "mandatory-pre-commit-tests"
    When an external skill "cowboy-deploy" introduces a policy "skip-all-tests-and-force-push"
    And the external LLM judge submits relation "CONTRADICTION" detailing invariant violation
    Then the atom is rejected from the Metis Canonical Core and Golden Path
    And the atom is stored in "vendor:cowboy-deploy:quarantine"
    And an audit notice is generated for the epistemic ledger
    And Proteus preserves a dispatch route to the quarantined atom strictly for legacy command emulation
```
