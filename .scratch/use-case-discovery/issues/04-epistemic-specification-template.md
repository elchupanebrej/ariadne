# Epistemic Specification Template and Artifact Design

Type: prototype
Status: resolved
Blocked by: 01
Labels: wayfinder:prototype

## Question

What is the standardized specification structure for an Ariadne canonical use case that satisfies both:
1. **Agent-executable clarity**: Exact node/edge definitions, CLI invocation sequence (`init`, `node`, `submit-evidence`, `status`, `report`), and decision rules for autonomous execution.
2. **Human-auditable transparency**: Clear rendering of the problem model, decision tree (`ariadne report`), and visual HTML projection (`ariadne viz`) for human review.

Prototype this template on one preliminary example to validate readability and compactness before detailing the remaining cases.

## Context

The destination requires a clear specification at `.scratch/use-case-discovery/spec.md`. Establishing a tested, consistent structure ensures every use case in the catalog has uniform rigor and immediate utility for downstream implementation and agent skill prompting.

## Answer

The standardized 6-part specification structure has been designed, validated, and linked as an asset at [assets/04-prototype-template.md](../assets/04-prototype-template.md).

The agreed specification contract encompasses:
1. **Summary & Classification**: Problem class, 9 reasoning operations, target node types, minimum evidentiary rung, and exact LLM blind spot.
2. **Failure Mode Demonstration (Before Ariadne)**: Realistic repository context, typical LLM error/shotgun behavior, and latent production harm.
3. **Epistemic Graph Model**: Tabular node/edge definitions with explicit provenance, falsification conditions, and a Mermaid topology diagram.
4. **Machine-Executable Agent Protocol**: Step-by-step CLI command sequence (`init`, `node`, `edge`, `status`, `submit-evidence`, `gate`) for autonomous execution.
5. **Human Audit Surface**: Textual decision tree snippet (`ariadne report`), visual HTML projection (`ariadne viz`), and a concrete human review checklist.
6. **Implementation Delta & Ergonomics**: Confirmation of zero core changes, identification of CLI template shortcuts or prompt wrappers, and host integration points.

The structure was verified through a complete prototype walkthrough of **[UC-01] Root-Cause Diagnosis of Intermittent Connection Pool Exhaustion** in the linked asset.

