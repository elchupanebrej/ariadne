# Conflict Judgment Boundary and Retirement of Heuristic Synthesis

**Status: accepted.**

**Date: 2026-11-24**

**Amends:** [ADR-0028](0028-component-hybridization-and-policy-conflict-arbitration.md) (heuristic arbitration clauses), [ADR-0034](0034-shared-core-skill-synthesis-and-activation.md) (legacy-adapter clause), [ADR-0035](0035-canonical-framework-naming-and-metis-alignment.md) (command hierarchy). Operationalizes [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md) for synthesis.

## Context

ADR-0031 requires the external agent's LLM to make semantic judgments while the CLI prepares evidence, validates submissions, and applies deterministic work. The legacy Stage 6 synthesis path still violated that boundary: `ariadne metis synthesize` inferred policy and behavior conflicts from shared policy domains, normative polarity, permission keywords, resource-key overlap, and retry-mode keywords, then chose a resolution from source priority, a restrictiveness score, a union default, or an explicit rule. Chimera separately assigned policies to `fast-inline` / `strict-isolated` modes by substring and deduplicated components by normalized name. Those choices were presented as synthesis decisions without an external LLM.

ADR-0034 kept `synthesize` as a lower-level adapter that could not activate unapproved results, and ADR-0035 listed it in the canonical `ariadne metis` hierarchy. The composition coordinator has since become the accepted path: S03 records pairwise relation verdicts including `CONFLICT`, and S04 accepts a complete `CompositionPlan` with modes, bundles, source realizations, and practice dispositions. It did not require an explicit resolution for each quarantined conflict atom, so a conflict could be dropped before compilation.

## Decision

1. **Compose is the only synthesis path.** `ariadne metis synthesize`, its recipe parser, `detectPolicyConflicts`, `reconcilePolicies`, `synthesizeHybridHarness`, and their schemas are removed. The legacy adapter role for `synthesize` in ADR-0034 clause 3 is retired, and `synthesize` is removed from the ADR-0035 command hierarchy. The heuristic detection and arbitration clauses of ADR-0028 are superseded by ADR-0031; its four conflict categories remain judgment vocabulary, not an automatic algorithm.

2. **S03 `CONFLICT` is the only source of synthesis conflicts.** `CROSS_MODE` and `EXTENSION` keep their existing disposition path. `IDENTICAL` and `INDEPENDENT` require no resolution entry. A conflict is a judged semantic incompatibility, not lexical overlap, polarity mismatch, shared resource keys, or retry-mode differences.

3. **S04 records one explicit resolution per quarantined conflict atom.** `CompositionPlan.conflict_resolutions` is keyed by atom ref. Each entry lists `conflict_cell_refs` covering every accepted S03 `CONFLICT` cell for that atom, a `resolution` of `alternative_mode`, `precedence`, `union`, `exclude`, or `needs_evidence`, a rationale, optional uncertainty, at least one validated evidence reference, and the winning atom or mode reference where applicable. An optional `deterministic_policy_ref` may cite a declared plan constraint; it may never supply the judgment.

4. **Only submitted decisions are applied.** The CLI validates atom and cell refs, source commits, provenance, evidence refs, plan constraints, and decision fields. Missing, duplicate, contradictory, unknown-ref, or evidence-free entries are rejected. No priority, restrictiveness, polarity, keyword, union, or default strategy may infer a conflict or choose a resolution.

5. **Uncertainty blocks compilation.** A missing resolution or `needs_evidence` entry blocks S04 acceptance and S05 compilation. The run remains resumable, and no quarantined atom may reach compiled output unreported.

6. **Chimera requires explicit grouping.** Deriving a modal synthesis from source documents without explicit shared components, per-mode components, and equivalence grouping fails with an actionable error. Substring mode assignment and normalized-name equivalence are removed. The emitted `JudgmentRequest` remains a proposal for external review, never a resolved synthesis.

7. **Verification proves the boundary.** The Stage 6 `ariadne metis verify` gate exercises a recorded S03 `CONFLICT` → S04 resolution fixture through compose, including a missing or `needs_evidence` case that blocks S05. A deterministic E2E runs S00 → S05 on the pinned `mattpocock/skills` and `obra/superpowers` snapshots, and saved judgments replay through the same contract. The live external-LLM run is tracked separately and may remain open pending credentials.

8. **Terminology.** **Conflict** is the canonical term. **Collision** is retained only as the Stage 6 specification v1.0 synonym for its four historical categories.

## Alternatives Considered

### Rebuild the legacy command as its own prepare → submit loop

Rejected. It duplicates the composition coordinator's evidence, submission, validation, and continuation machinery and leaves two synthesis semantics to keep aligned.

### Keep heuristics as evidence while external judgment decides

Rejected for conflict claims. Lexical and structural signals may still appear as diagnostic evidence, but the legacy engine used them to create conflicts and pick winners, and the CLI cannot prevent a heuristic result from being consumed as the decision.

### Allow compilation with unresolved conflicts recorded as degraded

Rejected. It lets a hybrid ship with a known semantic contradiction and relies on every downstream consumer to honor a degraded flag. The run can stay resumable without advancing past S04.

### Store resolutions per S03 cell instead of per atom

Rejected as the primary key. One atom can appear in several `CONFLICT` cells, so cell-keyed entries can assign contradictory modes to the same atom. Atom-keyed entries carry cell refs and guarantee one disposition per atom.

## Consequences

- `CompositionPlan` gains a serialized block, so plan digests, acceptance records, and invalidation dependencies change. Stored plans without conflict resolutions require re-acceptance before reuse.
- The legacy recipe format and `synthesize` command disappear. `CHANGELOG.md` and CLI documentation record the migration to `ariadne metis compose`.
- Legacy synthesis tests and the Stage 6 audit gate are rewritten around the compose contract; no test may require a heuristic conflict claim.
- Chimera callers that relied on `sourceDocuments` auto-derivation must supply explicit grouping.
- The CLI remains deterministic and provider-neutral; no model invocation or callback is introduced.
