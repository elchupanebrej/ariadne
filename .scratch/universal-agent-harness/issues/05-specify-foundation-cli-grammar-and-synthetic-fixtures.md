# Specify foundation CLI grammar and synthetic fixtures

Type: task
Status: resolved
Blocked by: 02-formalize-metamodel-and-basis-schemas, 04-design-deterministic-and-llm-extraction-pipeline
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: `universal-harness-lead`

## Question

How should the foundational CLI grammar (`sync`, `discover`, `analyze`, `validate`) be specified, and what exact data definitions and expected diff results govern the 14 synthetic drift fixtures?

## Context

ТЗ Section 13, 14.1, and 15 (Stage 1) specify:
- Core automation commands: `sync`, `discover`, `analyze`, `validate`.
- 14 synthetic fixtures:
  1. Phrasing change without semantic change.
  2. Modality change from `must` to `should`.
  3. Relocating a rule between files.
  4. Renaming a skill.
  5. Splitting one skill into two.
  6. Merging two skills into one.
  7. Reordering operations in a workflow.
  8. Changing policy precedence.
  9. Adding an alternative workflow branch.
  10. Changing a shared principle across multiple skills.
  11. Missing supported environment adapter.
  12. Emergence of a previously unknown component.
  13. Basis version bump with unchanged source.
  14. Analyzer version bump with unchanged source.
- Complete input/output test specifications for schema validation, stable ID generation, provenance tracking, and fixture handling.

## Answer

The formal design specification, executable Zod 4 schemas, ground-truth data definitions for all 14 synthetic drift fixtures, validation oracles, and verified Vitest test suite have been completed and linked as canonical assets:
- **Formal Specification Document**: [assets/05-cli-grammar-and-synthetic-fixtures-specification.md](../assets/05-cli-grammar-and-synthetic-fixtures-specification.md)
- **Executable Zod 4 Schema Suite & Fixture Definitions**: [assets/05-cli-grammar-and-synthetic-fixtures-schemas.ts](../assets/05-cli-grammar-and-synthetic-fixtures-schemas.ts)
- **Verified Vitest Test Suite**: [assets/05-cli-grammar-and-synthetic-fixtures.test.ts](../assets/05-cli-grammar-and-synthetic-fixtures.test.ts) (22/22 tests green)

### Key Architectural Resolutions

1. **Foundational CLI Grammar & POSIX Process Lifecycle (Section 13)**:
   - **`sync`**: Content-addressed Git snapshot synchronization and Merkle sealing into `.harness-lab/snapshots/<slug>/<commit_sha>/` using bare Git mirrors and plumbing extraction without working tree stat overhead on 9p mounts.
   - **`discover`**: Indexes repository units into 8 discrete categories (`skill`, `command`, `agent_definition`, `workflow`, `configuration`, `policy`, `script`, `dependency`) emitting `DiscoveryManifest`.
   - **`analyze`**: Executes two-tiered extraction (Tier 1 deterministic AST parser with `--deterministic-only` for offline reproducible CI + optional Tier 2 structured LLM), emitting `CanonicalIRDocument` with stable entity IDs, source provenance tuples, and 1D interval union remainder accounting.
   - **`validate`**: Structural schema auditing, relationship endpoint invariant checks, physical SHA-256 slice provenance verification, and byte conservation enforcement (`extracted_bytes + remainder_bytes === total_source_bytes`).
   - **Deterministic POSIX Exit Semantics**:
     - `0` (`SUCCESS`): Compliant execution and error-free validation.
     - `1` (`VALIDATION_ERROR`): Invariant violation, schema mismatch, or strict remainder threshold failure.
     - `2` (`SYSTEM_ERROR`): Operating system, I/O, or Git plumbing failure.
   - **Unified JSON Envelopes**: Consistent structured reporting across commands via `CliExecutionEnvelopeSchema`.

2. **The 14 Synthetic Drift Fixtures Suite (Section 14.1 & 15 - Stage 1)**:
   - Every fixture specifies an isolated micro-repository comparison ($V_1 \rightarrow V_2$) with exact source text, content digests, expected drift classifications, entity lineage events, and invariance assertions:
     1. `fix-01-phrasing-change`: Prose rephrasing without semantic change (`source-drift: true`, `semantic-drift: false`, stable ID preserved).
     2. `fix-02-modality-change`: Relaxation from `must` to `should` (`contract-drift`, `policy-drift`, `semantic-drift: true`).
     3. `fix-03-rule-relocation`: Rule moved between files (`structural-drift`, entity lineage `moved`, continuous identity).
     4. `fix-04-skill-rename`: Skill renamed (`structural-drift`, entity lineage `renamed`, child component continuity preserved).
     5. `fix-05-skill-split`: Monolithic skill partitioned into two (`structural-drift`, `workflow-drift`, entity lineage `split` 1-to-N).
     6. `fix-06-skill-merge`: Two skills consolidated into one (`structural-drift`, entity lineage `merged` N-to-1).
     7. `fix-07-reorder-workflow-operations`: Pipeline execution sequence inverted (`workflow-drift`, `operation-drift`, `precedes` graph altered).
     8. `fix-08-change-policy-precedence`: Conflict-resolution hierarchy rank inverted (`policy-drift`, active override adjudication flipped).
     9. `fix-09-add-alternative-workflow-branch`: Conditional fallback branch added (`workflow-drift`, cyclomatic complexity increased).
     10. `fix-10-change-shared-principle-across-skills`: Global communication trait modified (`trait-drift`, multi-skill blast radius).
     11. `fix-11-missing-adapter`: Component requires unsupported host adapter (`runtime-drift`, validation defect `UNSUPPORTED_ADAPTER_ERROR`).
     12. `fix-12-unknown-component-emergence`: Novel supervisor watcher introduced (`structural-drift`, entity lineage `created` with 0 predecessors).
     13. `fix-13-basis-version-bump`: Metamodel basis taxonomy version bumped with 100% byte-for-byte identical source (`basis-drift: true`, `source-drift: false`).
     14. `fix-14-analyzer-version-bump`: Parser version bumped with 100% byte-for-byte identical source (`analyzer-drift: true`, `source-drift: false`).

3. **Validation Engine Rules & Verification Oracles**:
   - Relationship endpoint contract matrices strictly checked; non-reflexive relationships enforced (`source_id !== target_id`).
   - Referential integrity verified against all entity IDs (zero dangling relationship endpoints).
   - Strict mode gate (`--strict`) failing if unnormalized remainder ratio > 0.0 or confidence < 1.0.

