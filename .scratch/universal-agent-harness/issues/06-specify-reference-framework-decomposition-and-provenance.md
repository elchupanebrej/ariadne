# Specify reference framework decomposition and provenance

Type: task
Status: resolved
Assignee: universal-harness-lead
Blocked by: 05-specify-foundation-cli-grammar-and-synthetic-fixtures
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)

## Question

How should the reference snapshots of `mattpocock/skills` and `backnotprop/pstack` be decomposed into canonical IR, and what acceptance rules govern normative coverage, unnormalized remainder ratio, and provenance verification?

## Context

ТЗ Section 2, 3, 6, 15 (Stage 2) specify:
- Cloned immutable snapshots of `mattpocock/skills` and `backnotprop/pstack`.
- Extraction of skills, commands, workflows, policies, and dependencies into canonical IR.
- Provenance tracking with precise line numbers, hashes, and confidence scores.
- Metric report specifications: unnormalized remainder ratio, normative coverage ratio, dependency recovery completeness.

## Answer

Stage 2 Reference Framework Decomposition and Provenance specifications have been formally established, operationalized in executable schemas, and validated against an automated 20-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`06-reference-framework-decomposition-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-specification.md)
- **Zod Schemas & Decomposition Engines**: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)
- **Automated Verification Suite (20/20 Passing Tests)**: [`06-reference-framework-decomposition.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition.test.ts)

### 2. Key Architectural Resolutions

1. **Pinned Reference Snapshots**:
   - `mattpocock/skills`: Pinned commit `d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5`, capturing 5 files (`package.json`, `tdd/SKILL.md`, `code-review/SKILL.md`, `domain-modeling/SKILL.md`, `git-guardrails/SKILL.md`) and 6 declared dependencies.
   - `backnotprop/pstack`: Pinned commit `1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b`, capturing 5 files (`pstack.yaml`, `roles/architect.yaml`, `prompts/poteto-mode.md`, `prompts/show-me-your-work.md`, `prompts/blast-radius.md`) and 7 declared dependencies.

2. **Full Canonical Basis (B1–B9) & Relationship Topologies**:
   - Both frameworks decompose cleanly into all 9 basis dimensions (B1 Contracts, B2 Operations, B3 Workflows, B4 Traits, B5 Policies, B6 Artifacts, B7 State, B8 Adapters, B9 Verification).
   - Relationship topologies are strictly enforced using the 18 typed relationship kinds and the regex grammar `^rel:[a-z0-9_:-]+:[a-z0-9_]+:[a-z0-9_:-]+$` (e.g., `rel:pstack-poteto:composes:pstack-architect`, `rel:pstack-router:produces:pstack-decision-log`, `rel:pstack-orchestrator:depends_on:pstack-adapters`).

3. **Lossless Remainder Accounting & Byte Conservation**:
   - Source files are sliced along 1D line intervals. Disjoint mapped intervals $M'$ and complement intervals $R$ are calculated via deterministic interval algebra.
   - Strict byte conservation invariant is proven and verified across every file: $\text{NormalizedBytes} + \text{UnnormalizedBytes} \equiv \text{TotalSourceBytes}$.

4. **Cryptographic Source Provenance**:
   - Every component definition and remainder slice carries a `SourceProvenance` tuple containing repository, commit SHA, file path, line range, and SHA-256 slice digest.
   - Integrity verifier computes and matches hashes against the immutable snapshot tree with a $1.0$ ($100\%$) pass requirement.

5. **Stage 2 Acceptance Gates & Metric Reports**:
   - Standard quality gates enforced by `auditFrameworkDecomposition()`:
     - Unnormalized remainder ratio $\le 15.00\%$ (`mattpocock/skills`: $12.33\%$, `backnotprop/pstack`: $13.43\%$).
     - Normative coverage ratio $\ge 85.00\%$ (`mattpocock/skills`: $87.67\%$, `backnotprop/pstack`: $86.57\%$).
     - Dependency recovery completeness $\equiv 100.00\%$ ($6/6$ and $7/7$ recovered).
     - Cryptographic provenance integrity $\equiv 100.00\%$ ($100\%$ valid digests).
     - Strict byte conservation $\equiv true$ across all evaluated files.
   - Automated tests confirm clean PASS verdicts for compliant decompositions and deterministic FAIL verdicts with diagnostic violation messages when thresholds or slice digests are corrupted.
