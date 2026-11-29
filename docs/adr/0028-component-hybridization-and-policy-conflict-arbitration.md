# Cross-Framework Component Hybridization and Policy Conflict Arbitration

**Status: accepted; amended in part by [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md) and [ADR-0036](0036-conflict-judgment-boundary-and-synthesis-retirement.md).**

The external LLM now determines candidate relevance, semantic conflict findings, and proposed resolutions under ADR-0031. The CLI validates and applies the explicitly submitted result. The listed arbitration heuristics do not infer semantic conflicts or choose resolutions. Deterministic relationship rewiring, endpoint validation, and serialization remain in force.

The Universal Agent Harness Metamodel & Evolution Lab establishes a declarative hybridization engine that synthesizes novel hybrid agent harnesses by composing components across Basis Dimensions (B1–B9) from heterogeneous source frameworks, re-wiring the 18 typed relationship kinds, and resolving normative policy collisions via deterministic arbitration strategies.

## Context and Decision

Individual agent frameworks possess distinct strengths: one framework may offer superior TDD workflow state machines (`mattpocock/skills`), another offers stronger sandbox isolation policies and container adapters (`backnotprop/pstack`), while a third provides comprehensive security audit traits. Currently, combining components from different frameworks requires manual, error-prone code re-authoring.

Synthesizing cross-framework hybrids presents two fundamental challenges:
1. **Policy and Contract Collisions**: When two source frameworks provide conflicting guardrails (e.g. Framework A enforces strict `BLAST_RADIUS_CONTAINED` requiring manual human approval for all file edits, while Framework B enforces autonomous execution), the hybrid engine must detect and arbitrate the conflict deterministically.
2. **Graph Rewiring Integrity**: Extracted components have relationships (`depends_on`, `invokes`, `produces`, `verifies`) anchored to source framework entities that may not be included in the hybrid slice. Dangling or conflicting relationships break synthesis.

We decided on:
1. **Declarative Hybridization Recipes (`HybridRecipeSchema`)**:
   - Explicitly declares source framework references, component inclusion/exclusion selectors, dimension overrides (B1–B9), and target export configuration.

2. **Policy Conflict Classification & Arbitration**:
   - Classifies collisions into 4 categories:
     - `GUARDRAIL_COLLISION`: Contradictory permission or execution boundaries.
     - `PRECEDENCE_COLLISION`: Conflicting priority ranks for simultaneous policies.
     - `LIFECYCLE_COLLISION`: Incompatible phase ordering or terminal state contracts.
     - `RESOURCE_COLLISION`: Conflicting workspace paths, timeout bounds, or storage roots.
   - Applies 4 deterministic arbitration strategies:
     - `STRICTEST_WINS`: Selects the most restrictive policy (e.g. `BLAST_RADIUS_CONTAINED` takes precedence).
     - `EXPLICIT_OVERRIDE`: Applies a manually declared policy override from the recipe.
     - `UNION_MERGE`: Combines non-contradictory policy rule sets.
     - `FAIL_CLOSED`: Halts synthesis with an actionable diagnostic if safety cannot be guaranteed.

3. **18-Kind Relationship Graph Rewiring**:
   - Prunes relationships referencing excluded source entities (`REMOVED_DANGLING_EDGE`).
   - Rewires dependencies to compatible synthetic or imported components (`REWIRED_TO_HYBRID_COMPONENT`).
   - Enforces endpoint dimension contracts and anti-reflexivity constraints on all synthesized edges.

4. **Multi-Target Re-composition**:
   - Compiles the synthesized Canonical IR into either native framework files or the host-agnostic Portable Agent Skills `SKILL.md` format.

## Considered Options

- **Naive Concatenation of Source Framework Files**: Rejected. Creates conflicting prompts, incompatible tool signatures, and broken file references.
- **Silent Permissive Merging**: Rejected. Ignoring policy collisions would weaken security boundaries and invalidate verification gates.
- **Manual Graph Editing Only**: Rejected. Precludes automated optimization and ablation workflows.

## Consequences

- Practitioners can synthesize best-of-breed hybrid agent harnesses programmatically.
- Safety boundaries are mathematically enforced: `STRICTEST_WINS` guarantees security guardrails are never silently relaxed.
- The resulting hybrid IR is fully validated against canonical schemas before code generation.
