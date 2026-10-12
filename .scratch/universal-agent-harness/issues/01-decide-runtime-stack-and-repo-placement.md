# Decide runtime stack and repo placement

Type: grilling
Status: resolved
Blocked by: None
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: `universal-harness-lead`

## Question

How should the Evolution Lab be hosted and structured in this repository (e.g. co-located TypeScript subsystem under `src/lab/` or `packages/harness-lab/` sharing Ariadne's toolchain vs standalone package), and what language runtime and schema validator should power the canonical IR and CLI?

## Context

The repository is built on Node.js 22+, ESM, TypeScript 5.9, Zod 4, and Vitest 4. The ТЗ requires a runnable CLI prototype with a modular architecture (15 modules: `registry`, `ingestion`, `parsers`, `extractor`, `metamodel`, `basis`, `mapper`, `ir-store`, `lineage`, `comparator`, `reconstructor`, `evaluator`, `synthesizer`, `visualizer`, `cli`). We need to settle whether to reuse the existing TypeScript/Zod/Vitest ecosystem or introduce another runtime.

## Answer

1. **Subsystem Placement**: Co-located TypeScript subsystem under `src/` (provisional working name `src/evolution-lab/`, final product branding/name to be locked before implementation handoff). It shares the root toolchain (Node 22+, ESM, Vitest 4, TypeScript 5.9), complies with `test:arch` invariants, and builds both a standalone binary (`evolution-lab`) and an optional command bridge in `ariadne`.
2. **Schema & Runtime Stack**: TypeScript 5.9 + Zod 4. Zod schemas define the 9-dimensional canonical metamodel, 18 typed relationship kinds, 15 IR entities, and source provenance tuples. Standard JSON Schema (Draft 2020-12) will be generated for language-agnostic validation.
3. **Extraction Boundary**: Two-tiered extraction architecture. A deterministic AST parser extracts Markdown frontmatter, structure, normative terms, commands, and dependencies offline without LLM calls or API keys, guaranteeing reproducible CI and zero-cost fixture validation. A pluggable LLM extraction layer provides optional semantic classification for unstructured heuristics.
4. **Storage Layout**: Local content-addressed store at `.harness-lab/` (excluded from Git tracking via `.gitignore`), organizing raw git mirrors at `.harness-lab/snapshots/<repo-slug>/<commit-sha>/` and canonical records at `.harness-lab/ir/<repo-slug>/<commit-sha>/canonical.json`.
5. **Wayfinder Effort Boundary (Pure Planning)**: Per user decision (5.B), this Wayfinder effort produces a decision-complete specification (`spec.md`) and resolves all design forks. Implementation of the prototype stages is handed off to a separate implementation effort once all decisions on this map are locked.

### Crystallized Gherkin Scenarios

```gherkin
Feature: Evolution Lab Ingestion and Provenance Extraction

  Scenario: Offline deterministic AST ingestion
    Given a registered Git repository snapshot "mattpocock/skills" at commit "abc1234"
    When the CLI executes "evolution-lab analyze --repo mattpocock/skills --commit abc1234 --deterministic-only"
    Then a canonical IR document is written to ".harness-lab/ir/mattpocock/skills/abc1234/canonical.json"
    And every extracted claim contains an immutable SourceReference (file, line range, content hash)
    And unclassified text blocks are preserved in "unnormalized_remainder" with zero data loss.

  Scenario: Wayfinder effort handoff
    Given all architectural decision tickets under ".scratch/universal-agent-harness/issues/" are resolved
    When the unified specification ".scratch/universal-agent-harness/spec.md" is generated
    Then the Wayfinder map destination is satisfied
    And implementation is dispatched as a separate implementation effort without mixing decision tracking and execution.
```
