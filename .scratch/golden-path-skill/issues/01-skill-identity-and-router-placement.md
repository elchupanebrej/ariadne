# Skill Identity and Router Placement

Type: grilling
Status: resolved
Labels: wayfinder:grilling

## Question

What is the canonical skill name, trigger-oriented description, and router placement within `.agents/skills/ariadne/SKILL.md` for the new skill that orchestrates the Metis composition pipeline?

## Context

The handoff document (`.scratch/golden-path-skill/handoff.md`) proposes `ariadne-golden-path` as the working name and `ariadne-metis` as an alternative post-audit.
The Framework Naming Audit (`.scratch/framework-naming-audit/spec.md`) established the Two-Tier Demarcation Principle:
> "Mythology is for skills, operational level is for CLI."
Operational commands live under `ariadne metis ...`, while cognitive skills belong to the Greek pantheon or outcome-oriented roles (`ariadne-*`).

Key considerations:
1. **Name Choice**:
   - `ariadne-golden-path`: Outcome-centric, highlighting the creation of Ariadne's Thread / Golden Path.
   - `ariadne-metis`: Substrate/pipeline-centric, establishing 1:1 conceptual affinity with the `ariadne metis` CLI domain.
   - `ariadne-thread`: Artifact-centric, focusing on the selected workflow thread.
2. **Router Placement**:
   - How does this skill fit into `.agents/skills/ariadne/SKILL.md` Section 1 ("Sub-Skill Router")? Does it sit as a specialized synthesis/assimilation sub-skill alongside analytical sub-skills (0–9)?
3. **Trigger Description**:
   - Frontmatter `description` must clearly guide host agents when to route to this skill (e.g., digesting multi-skill repositories, assimilating third-party agent harnesses, deriving canonical workflows, or establishing Ariadne's Thread).

## Answer

Locked by user decision on 2026-11-11:

### 1. Canonical Skill Identity
- **Skill Name**: `ariadne-thread`
- **Skill Path**: `.agents/skills/ariadne-thread/SKILL.md`
- **Bundle Inventory Key**: `"ariadne-thread"` in `src/skills/skill-bundle.ts:SKILL_BUNDLE`

### 2. Frontmatter Description
```yaml
---
name: ariadne-thread
description: "Use when multiple skill groups, agent corpora, or third-party harnesses must be assimilated, composed, and projected into a single canonical Ariadne's Thread (Golden Path). Drives deterministic Metis coordinator stages S00–S12 with external semantic judgments, trial verification, and generation sealing."
---
```

### 3. Router Table Entry (`.agents/skills/ariadne/SKILL.md`)
Placed in Section 1 ("Sub-Skill Router") as the cross-corpus assimilation and workflow threading entry point:
```markdown
10. **`ariadne-thread`**
    * *Trigger:* Orchestrating the Metis composition pipeline to synthesize multiple skill corpora, evaluate candidate workflows, and project the canonical Ariadne's Thread / Golden Path.
    * *Purpose & Output:* Drives deterministic coordinator stages S00–S12, provides external semantic judgments (`WorkSubmission`), verifies source fidelity and comparative trials, and activates the sealed Thread v3 into the live skill catalog.
```
