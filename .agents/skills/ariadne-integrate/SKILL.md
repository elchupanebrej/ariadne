---
name: ariadne-integrate
description: "Meta-skill for inspecting all available agent skills, analyzing their epistemic integration potential with Ariadne, consulting the user, and generating targeted companion integration skills that are automatically picked up by agents."
disable-model-invocation: true
---

# Ariadne: Skill Integrator

Invoke manually as `/ariadne-integrate`.

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

This meta-skill inspects all tools and skills available to the AI agent in its host environment, evaluates how each skill can be strengthened by coupling with Ariadne's epistemic governance and reasoning machinery, engages the user in a collaborative selection dialogue, and automatically synthesizes standalone companion integration skills.

---

## 1. Discovery of Available Skills

When `/ariadne-integrate` is invoked, the agent performs a comprehensive discovery pass across all skill discovery roots accessible in the active environment:

1. **Context & Prompt Catalog:**
   Inspect the list of skills exposed in the current agent system prompt (`Available skills`).
2. **Workspace Skills Directory:**
   Inspect `.agents/skills/*/SKILL.md` in the current project root.
3. **User & Global Plugin Roots:**
   Inspect user-level and plugin skill installations:
   - `~/.gemini/config/skills/*/SKILL.md`
   - `~/.gemini/config/plugins/*/skills/*/SKILL.md`
   - `~/.gemini/antigravity-cli/builtin/skills/*/SKILL.md`
4. **Skill Filtering & Ingestion:**
   - Filter out native Ariadne core skills (`ariadne`, `ariadne-prime`, and `ariadne-*` sub-skills).
   - For every external or companion skill discovered, parse its `SKILL.md`:
     - `name`: Identifier of the base skill.
     - `description`: Frontmatter trigger instructions and intent matching.
     - Operational procedure: Triggers, inputs, lifecycle steps, outputs, and failure modes.

---

## 2. Epistemic Integration Matrix

Analyze each discovered skill against Ariadne's epistemic capabilities to determine the highest-leverage coupling points:

| Base Skill Archetype | Canonical Examples | Ariadne Integration Dimension | Epistemic Enhancement & Added Value |
|---|---|---|---|
| **Test-Driven Development & Implementation** | `tdd`, `implement`, `implement-spec` | `ariadne-frame`, `ariadne-validate`, `ariadne-knowledge` | Formulates Hoare triples and behavioral invariants (`CLM-*`) before coding; anchors test assertions to Evidentiary Ladder rungs (1–10); emits failing execution receipts as evidence before locking decisions. |
| **Debugging & Root-Cause Analysis** | `diagnosing-bugs`, `debug`, `gsd-debug` | `ariadne-diagnose`, `ariadne-dynamics` | Replaces trial-and-error patching with a causal hypothesis DAG (`HYP-*`); formalizes falsification predicates; models dynamic queue saturation and retry storms. |
| **Architecture & Module Design** | `codebase-design`, `domain-modeling`, `improve-codebase-architecture` | `ariadne-frame`, `ariadne-dependencies`, `ariadne-transform` | Strips premature technology nouns; constructs Design Structure Matrices (DSM) to bound change radius; proves preservation of existing invariants during refactoring. |
| **Adversarial Review & Stress-Testing** | `grilling`, `grill-me`, `code-review`, `gsd-code-review` | `ariadne-value`, `ariadne-user-challenge` | Filters candidate solutions against non-compensatory hard constraints; fires 5-slot challenges with `Question`/`Warning`/`Block` severity; enforces recursive dynamic holds on ungrounded premises. |
| **Exploration & Rapid Prototyping** | `prototype`, `research`, `explore`, `gsd-spike` | `ariadne-explore`, `ariadne-knowledge` | Generates at least 3 structurally distinct candidates across orthogonal separation principles; structures throwaway spikes into `MEASURED` empirical evidence. |
| **Planning & Task Breakdown** | `gsd-plan-phase`, `to-spec`, `to-tickets` | `ariadne-uncertainty`, `ariadne-frame` | Conducts preflight uncertainty ingress; isolates root unknowns (`UNK-*`) before task commitment; prevents speculative planning. |
| **Delivery, Review & Handoff** | `pr`, `handoff`, `retro`, `gsd-ship` | `ariadne-narrative`, `ariadne report` | Generates deterministic, 8-phase first-person narrative audit trails (`ariadne narrate`); links PRs to verified cryptographic receipts and persisted cards. |

---

## 3. Interactive User Dialogue Protocol

The agent MUST NOT unilaterally generate integration skills without consulting the user. Follow this structured interaction:

1. **Present the Discovery Inventory:**
   List all detected external skills categorized by archetype. For each, display:
   - Base skill name and current description.
   - Proposed integration archetype and key Ariadne pairing.
   - High-level value proposition (e.g. "Adds invariant-first test design and Evidentiary Ladder validation to TDD").
2. **Collaborative Scoping:**
   Ask the user (using conversational inquiry or interactive choice):
   - Which specific skills should have integration skills generated?
   - Are there specific projects, workflows, or custom constraints to emphasize?
   - What depth mode (`Fast`, `Standard`, `Deep`) should default workflows use?
   - Should integration skills be placed in `.agents/skills/` (workspace-scoped) or a shared configuration directory?
3. **Incorporate User Directives:**
   Refine the integration blueprint based on user feedback before generating code.

---

## 4. Integration Skill Generation Contract

When authoring an integration skill, the agent MUST strictly enforce these design rules:

### A. Naming Rule (No Collision)
- **Forbidden:** Do NOT use the exact name of the original base skill as the integration skill's `name` (e.g. never name it `tdd` or `code-review`).
- **Required:** Use a distinct identifier prefixed with `ariadne-` or describing the augmented role:
  - Example: For `tdd` $\to$ `name: ariadne-epistemic-tdd`
  - Example: For `code-review` $\to$ `name: ariadne-epistemic-review`
  - Example: For `grilling` $\to$ `name: ariadne-adversarial-grill`
  - Example: For `diagnosing-bugs` $\to$ `name: ariadne-causal-diagnosis`

### B. Description Rewriting Rule (Automatic Agent Pick-up)
- **Principle:** Agent orchestration harnesses match user requests against the `description` field in frontmatter.
- **Forbidden:** Do NOT write vague descriptions like `"Ariadne integration for TDD"` or `"Helper for code review"`.
- **Required:** Synthesize a rich, reformulated description that:
  1. Embeds the exact trigger phrases, scenarios, and user intents of the original base skill.
  2. Clearly explains that this is an enhanced, epistemically grounded implementation of that activity.
  3. Explains the added value (e.g. invariant guarantees, causal diagnosis, evidence ladder proof).
- **Result:** When the user naturally asks the agent to perform the task (e.g. *"let's write tests for this module test-first"* or *"do a code review of my changes"*), the agent's semantic matcher will automatically select and activate this integration skill!

### C. Canonical Integration Skill Structure
Every generated integration skill file (`SKILL.md`) MUST conform to this template:

```markdown
---
name: ariadne-<augmented-role>
description: "<Reformulated base trigger: Use when doing X, Y, or Z>, enhanced with Ariadne epistemic grounding: <specific preflight, invariant verification, causal DAG, or evidence rungs> before and after execution."
---

# Ariadne: <Augmented Activity Title>

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Scope

State the concrete task conditions that trigger this skill, combining the original base skill trigger with Ariadne's decision-significance threshold.

## Pre-Action Epistemic Ingress (Grounds Before Action)

1. Verify evidence freshness (`ariadne freshness`).
2. Identify active behavioral invariants (`CLM-*`) and constraints.
3. Check for open unknowns (`UNK-*`) or contradictions (`CTR-*`).
4. Apply the `ariadne-user-challenge` contract if incoming premises lack grounds.

## Core Augmented Procedure

Step-by-step procedure intertwining the base skill's operational flow with Ariadne's reasoning operations:
- Step 1: Epistemic framing / hypothesis formulation.
- Step 2: Base skill execution (e.g. writing tests, reviewing diffs, running diagnostics).
- Step 3: Evidentiary ladder verification (checks, tests, benchmarks).
- Step 4: Decision locking or risk waiver.

## Graph Mutations & Evidence Persistence

Define exact cards and edges created during execution:
- Nodes: `OBS-*`, `HYP-*`, `EVDREQ-*`, `EVD-*`, `DEC-*`
- Edges: `supports` for evidence supporting claims, `falsifies` for evidence rejecting hypotheses or candidates, `references` for transformation/invariant record links, and `depends_on` for proposition prerequisites.

## CLI Operations

* `ariadne node add ...`
* `ariadne edge add ...`
* `ariadne status [FRAME-id]`
* `ariadne <command> --help`

## Handoff & Exit Gates

Explicit checklist required before exiting or handing control to downstream workflows.
```

### D. Repository & Tracking Hygiene
- When creating integration skills in `.agents/skills/ariadne-<name>/`, check `.gitignore` and add `!.agents/skills/ariadne-<name>/` to ensure tracked inclusion.
- Run `npm run test:arch` and verify that the skill passes all repository architectural checks.

---

## 5. CLI Operations

* `ariadne status [FRAME-id]` — Inspect active graph frontier before planning skill integrations.
* `ariadne doctor` — Verify CLI health, node versions, and local schema registries.
* `ariadne template init <TYPE>` — Inspect standard card schemas (`FRAME`, `DIAG`, `LEAN-TASK`).

Run `ariadne --help` or `ariadne <command> --help` to discover all options and flags.
