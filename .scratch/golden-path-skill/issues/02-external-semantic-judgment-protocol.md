# External Semantic Judgment and Host-Agent Interaction Protocol

Type: grilling
Status: resolved
Blocked by: 01-skill-identity-and-router-placement
Labels: wayfinder:grilling

## Question

How should the skill structure the host agent's interaction with the deterministic coordinator when generating required external semantic judgments (`WorkSubmission` JSONs) across stages S01, S02, S03, S04, S07, S08, and S09?

## Context

The Metis composition CLI is strictly deterministic: it prepares work requests (`compose prepare`), validates typed submissions/receipts, hashes immutable artifacts, and publishes stage transitions (`compose submit` / `compose continue`). There is no embedded LLM in the CLI. All semantic judgments (atomization into B1–B9, basis audit, semantic core relations, composition plan, workflow proposals, comparative trials, and final thread selection) must be provided by the host agent as typed `WorkSubmission` JSON files.

Key considerations:
1. **Playbook Structure**:
   - Should the skill embed full JSON schema examples for each stage directly, or point to executable fixtures in `tests/metis/`?
2. **Cognitive Guidance for the Agent**:
   - What prompts, criteria, and evaluation instructions should the skill give the host agent to produce high-fidelity semantic judgments?
3. **Pre-Submission Validation**:
   - Should the playbook prescribe a dry-run or linting step before `compose submit` to prevent schema rejection and state corruption?

## Answer

Locked by user decision on 2026-11-11 (Question 2, Option 1):

### 1. Embedded JSON Skeletons
`SKILL.md` directly embeds minimal, structurally valid JSON templates for all external semantic stages:
- **S01**: Atomization into B1–B9 atoms (`atoms: [{ id, basis, statement, formal_spec }]`).
- **S02**: Basis audit and independence proofs (`basis_audit: { independent: true, proofs: [...] }`).
- **S03**: Relations and modal core classification (`relations: [...], shared_core: [...]`).
- **S04**: Composition plan (`composition_plan: { bundles: [...], mappings: [...] }`).
- **S07**: Workflow candidate proposals (`candidates: [{ id, graph, profile_targets }]`).
- **S08**: Comparative trial plans and trial receipts (`trial_plans`, `trial_receipts`).
- **S09**: Workflow selection (`select_default` with Pareto rationale vector or `request_product_decision`).

### 2. Executable Test Fixture Ground Truth
For deep variant structures, edge cases, and exhaustive field dictionaries, the playbook explicitly points to:
- `tests/metis/composition-coordinator.test.ts`
- `tests/metis/composition-workflow-proposals.test.ts`
- `tests/metis/composition-workflow-selection.test.ts`
- `tests/metis/generation-activation.test.ts`

### 3. Pre-Submission Pre-Flight Validation Checklist
Before executing `ariadne metis compose submit --run <id> --submission <file>`, the playbook mandates:
1. **Structural Check**: Confirm top-level `run_id`, `stage` (one of `S01|S02|S03|S04|S07|S08|S09`), `submission_id`, and `payload` are populated.
2. **Invariant Check**: Confirm stage-specific invariants (e.g. S09 contains Pareto rationale and source accounting; no scalar rankings; S01 uses only canonical B1–B9 basis identifiers).
3. **Format Check**: File is formatted as single-line or multi-line valid JSON and verified against file read before submitting.
