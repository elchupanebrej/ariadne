# Design reconstructor and fidelity verifiers

Type: task
Status: resolved
Assignee: universal-harness-lead
Blocked by: 06-specify-reference-framework-decomposition-and-provenance
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)

## Question

How does the reconstructor synthesize both original and portable Agent Skills formats, and how do structural and behavioral verification oracles validate bidirectional fidelity?

## Context

ТЗ Section 7 and Section 15 (Stage 3) specify:
- Reconstruction generator producing:
  1. Original native framework format.
  2. Portable Agent Skills format (`SKILL.md`).
- Two independent verification tiers:
  1. Structural validation: presence of normative provisions, required operations, branch preservation, artifact integrity, unknown element retention.
  2. Behavioral validation: differential execution against matched benchmark tasks (`tdd`, `teach`, `code-review`/`interrogate`), contract violation monitoring, action/branch tracing.
- Output report on structural fidelity, unnormalized remainder, and verification verdicts.

## Answer

Stage 3 Reconstructor and Bidirectional Fidelity Verifier specifications have been formally established, operationalized in executable TypeScript/Zod 4 engines, and validated against an automated 22-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`07-reconstructor-and-fidelity-verifiers-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers-specification.md)
- **Zod Schemas & Reconstruction/Verification Engines**: [`07-reconstructor-and-fidelity-verifiers-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers-schemas.ts)
- **Automated Verification Suite (22/22 Passing Tests)**: [`07-reconstructor-and-fidelity-verifiers.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/07-reconstructor-and-fidelity-verifiers.test.ts)

### 2. Key Architectural Resolutions

1. **Dual-Target Reconstruction Synthesis**:
   - **Native Framework Format**: Synthesizers (`reconstructNativeMattPocockSkills` and `reconstructNativePstack`) reconstitute the exact file trees (`package.json`, `pstack.yaml`, `roles/architect.yaml`, Markdown playbooks and skills), frontmatter blocks, and formatting conventions of the originating frameworks while cleanly re-integrating unnormalized remainder slices at exact file boundaries.
   - **Portable Agent Skills Format (`SKILL.md`)**: Synthesizer (`reconstructPortableAgentSkills`) translates decomposed components (including multi-agent playbooks and roles) into standardized `.agent/skills/<skill-slug>/SKILL.md` packages. Every skill carries standardized YAML frontmatter (`name`, `description`, `version`, `compatibility`, `source_framework`, `canonical_basis_dimensions`, `portable_schema_version: "1.0.0"`) and standard body sections (`Overview`, `Normative Contracts`, `Operational Actions`, `Workflow Procedures`, `Safety Policies & Guardrails`, `Verification Oracles`, and `Preserved Remainder`).

2. **Tier 1: Bidirectional Structural Fidelity Oracle**:
   - `verifyStructuralFidelity()` performs static syntactic and semantic validation across five weighted dimensions:
     $$S_{\text{struct}} = 0.35 \cdot S_{\text{norm}} + 0.20 \cdot S_{\text{op}} + 0.20 \cdot S_{\text{branch}} + 0.15 \cdot S_{\text{art}} + 0.10 \cdot S_{\text{rem}}$$
   - Enforces strict preservation of RFC 2119 keywords (`MUST`, `MUST NOT`, `REQUIRED`, `SHALL`, `SHOULD`, etc.), CLI commands and tool invocations, control-flow branch conditions, output artifact formats, and 100% of unnormalized remainder slices ($S_{\text{rem}} \equiv 1.0$).
   - Quality gate passes native formats at $100\%$ structural fidelity and portable formats at $\ge 90\%$, failing deterministically if remainder slices are truncated or corrupted.

3. **Tier 2: Differential Behavioral Fidelity Oracle**:
   - `executeBenchmarkTask()` and `compareDifferentialExecutionTraces()` perform dynamic trace comparison between baseline and candidate implementations across three canonical benchmark tasks:
     1. `bench:tdd:calc-factorial`: Red-green-refactor loop validating `RED_BEFORE_GREEN`, `REFACTOR_PRESERVES_GREEN`, and `GUARDRAILS_PROTECTED` invariants.
     2. `bench:teach:canonical-basis`: Socratic instruction validating `SOCRATIC_GROUNDING`, `NO_INFO_DUMP`, and `VERIFY_COMPREHENSION` invariants.
     3. `bench:code-review:auth-refactor`: Dual-axis review and blast radius containment validating `DUAL_AXIS_INDEPENDENCE`, `FAIL_CLOSED_VIOLATIONS`, and `CONTAINMENT_VERIFIED` invariants.
   - Measures action sequence alignment, final state convergence, invariant compliance, and enforces zero tolerance ($0$) for fatal contract violations.

4. **Stage 3 Quality Gate Acceptance Audits**:
   - `auditStage3Fidelity()` executes both verification tiers and generates certified `Stage3VerificationReport` records.
   - Empirically certified passing audits across both reference frameworks in both native and portable formats with 100% remainder retention and 0 contract violations.
   - Deterministically detects and reports violations when safety guardrails are breached or unnormalized remainder slices are lost.

