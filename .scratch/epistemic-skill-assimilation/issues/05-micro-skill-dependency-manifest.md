# Micro-Skill Dependency Manifest and Intra-Skill Linkage

Type: grilling
Status: resolved
Blocked by: 01-substrate-diff-and-equivalence, 02-proteus-command-emulation-schema
Labels: wayfinder:grilling

## Question

How are inter-skill dependencies (`dependencies: [...]`, `context_in`, `context_out`), execution contracts, and namespace aliasing (`superpowers:<slug>` -> `substrate:<slug>`) formalized in `SKILL.md` frontmatter to guarantee that reconstructed workflows form a verifiable, acyclic DAG without dead relative file references or broken script executions?

## Context

Our current Substrate inspection showed that while macro-workflows form a clean state transition matrix, individual micro-skills currently reference each other informally in prose, retain source-specific namespace prefixes (`superpowers:*`), and have dangling relative paths to un-extracted templates. To allow autonomous execution without human intervention, micro-skills must declare machine-readable dependencies and input/output contracts.

## Answer

### 1. Frontmatter Schema Formalization (`dependencies`, `context_in`, `context_out`)

Every micro-skill maintained within the Metis Substrate (`.harness-lab/substrate/skills/<slug>/SKILL.md`) declares machine-readable input/output contracts, lifecycle dependencies, and canonical identity in its YAML frontmatter.

The frontmatter is validated against a strict Zod schema:

```typescript
import { z } from "zod";
import { ContextPointerTypeSchema } from "../projections/commands.js";

export const DependencyKindSchema = z.enum([
  "setup",        // Environment prerequisite (e.g. creating/verifying isolated git worktree)
  "policy",       // Behavioral constraint or guardrail (e.g. TDD red-green cycle, YAGNI)
  "subskill",     // Procedural child delegated by parent (e.g. research, code-reviewer)
  "verification", // Post-execution claim validator (e.g. verification-before-completion)
]);

export const MicroSkillDependencySchema = z.object({
  id: z.string(), // Canonical Substrate slug (e.g. "tdd", "using-git-worktrees")
  kind: DependencyKindSchema,
  mode: z.enum(["fast-inline", "standard", "strict-isolated"]).optional(),
  required: z.boolean().default(true),
  description: z.string().optional(),
});

export const ContextInContractSchema = z.object({
  type: ContextPointerTypeSchema, // e.g. "TASK_PROMPT", "DIFF_RANGE", "PLAN_POINTER"
  required: z.boolean().default(true),
  fallback: z.enum([
    "INFER_FROM_GIT",
    "INFER_FROM_WORKSPACE",
    "PROMPT_USER",
  ]).optional(),
  description: z.string().optional(),
});

export const ContextOutContractSchema = z.object({
  type: ContextPointerTypeSchema,
  required: z.boolean().default(true),
  description: z.string().optional(),
});

export const HermeticScriptDescriptorSchema = z.object({
  name: z.string(),         // Canonical operation name, e.g. "sdd-workspace"
  operation_id: z.string(), // Metis B2 Operation ID (e.g. "op:sdd-workspace")
  path: z.string(),         // Local relative path, e.g. "scripts/sdd-workspace.sh"
  executable: z.boolean().default(true),
});

export const HermeticReferenceDescriptorSchema = z.object({
  name: z.string(),         // Reference artifact name, e.g. "code-reviewer"
  artifact_id: z.string(),  // Metis B6 Artifact ID (e.g. "art:code-reviewer-prompt")
  path: z.string(),         // Local relative path, e.g. "references/code-reviewer.md"
});

export const MicroSkillFrontmatterSchema = z.object({
  name: z.string(),
  description: z.string(),
  version: z.string(), // Semver, e.g. "1.0.0"
  aliases: z.array(z.string()).default([]), // Upstream source identifiers e.g. ["superpowers:verification-before-completion"]
  tools: z.array(z.string()),
  compatibility: z.array(z.string()),
  canonical_basis_dimensions: z.array(z.string()),
  context_in: z.array(ContextInContractSchema),
  context_out: z.array(ContextOutContractSchema),
  dependencies: z.array(MicroSkillDependencySchema),
  scripts: z.array(HermeticScriptDescriptorSchema).default([]),
  references: z.array(HermeticReferenceDescriptorSchema).default([]),
});
```

#### Example Frontmatter: `.harness-lab/substrate/skills/executing-plans/SKILL.md`

```yaml
---
name: "executing-plans"
description: "Executes engineering plan tasks continuously without pause, validating each step via TDD and verifying completion."
version: "1.0.0"
aliases:
  - "superpowers:executing-plans"
  - "obra:executing-plans"
tools:
  - "shell"
compatibility:
  - "claude-code"
  - "gemini-cli"
  - "opencode"
canonical_basis_dimensions:
  - "Contracts"
  - "Policies"
  - "Verification"
  - "Workflows"
context_in:
  - type: "PLAN_POINTER"
    required: true
    fallback: "INFER_FROM_WORKSPACE"
    description: "Path to active plan file (.scratch/<slug>/plan.md)"
  - type: "WORKTREE_ROOT"
    required: false
    fallback: "INFER_FROM_GIT"
    description: "Isolated working directory root"
context_out:
  - type: "DIFF_RANGE"
    required: true
    description: "Git revision range (BASE..HEAD) covering executed tasks"
dependencies:
  - id: "using-git-worktrees"
    kind: "setup"
    mode: "strict-isolated"
    required: true
  - id: "tdd"
    kind: "policy"
    mode: "fast-inline"
    required: true
  - id: "verification-before-completion"
    kind: "verification"
    required: true
scripts:
  - name: "task-done"
    operation_id: "op:task-done"
    path: "scripts/task-done.sh"
    executable: true
  - name: "sdd-workspace"
    operation_id: "op:sdd-workspace"
    path: "scripts/sdd-workspace.sh"
    executable: true
references:
  - name: "execution-rules"
    artifact_id: "art:execution-rules"
    path: "references/execution-rules.md"
---
```

---

### 2. Namespace Aliasing & Ingest-Time AST Rewriting (Daedalus)

To prevent foreign vendor pollution while preserving backward compatibility for external command routing:

1. **Ingest-Time AST Prose Rewriting**:
   - During digestion, Daedalus parses the AST of markdown bodies, headings, bullet lists, and embedded shell invocations.
   - Any external vendor prefixes (`superpowers:<slug>`, `mattpocock:<slug>`, `gsd:<slug>`) are looked up in the Metis Equivalence Class index.
   - All references in prose are rewritten to canonical Substrate slugs (`substrate:<slug>` or bare `<slug>`).
   - The original upstream string is added to the `aliases: [...]` list in the micro-skill's frontmatter.
2. **Proteus Transparent Alias Resolution**:
   - The Proteus Command Dispatcher indexes the `aliases` arrays of all physical Substrate skills.
   - When an external invocation or macro-workflow references a legacy identifier (e.g. `/superpowers:code-review`), Proteus maps the alias directly to the canonical Substrate micro-skill without code modifications.

---

### 3. Hermetic Skill Assets & Elimination of Dangling References

All relative traversals out of the skill directory (`../other-skill/...`) are strictly forbidden. Micro-skills must be completely hermetic:

1. **Deterministic Script Names (B2 Operations)**:
   - Extracted executable scripts are cataloged as canonical B2 Operations in the Substrate.
   - Anonymous hash-based filenames (`operations-304f4eca27b5.sh`) are replaced with semantic, human-readable names (`scripts/task-brief.sh`, `scripts/sdd-workspace.sh`).
   - If a script is shared across multiple micro-skills (e.g. `sdd-workspace.sh` used by both `subagent-driven-development` and `executing-plans`), Daedalus creates a local copy/hardlink in each consuming skill's `scripts/` directory.
   - Invocations in prose are rewritten to strictly local paths: `bash scripts/<script-name>.sh`.
2. **Localized Reference Artifacts (B6 Artifacts)**:
   - Shared prompt templates (e.g. `code-reviewer.md`, `re-review-prompt.md`) are stored locally within `<slug>/references/`.
   - Markdown links are rewritten from cross-directory relative paths (`../requesting-code-review/code-reviewer.md`) to local references (`references/code-reviewer.md`).

---

### 4. Two-Tiered Kahn DAG & Path Integrity Validation (Talos & Ingestion Gate)

Integrity and acyclicity of the micro-skill network are enforced by two non-bypassable gates:

#### Tier 1: Ingestion Gate (`ariadne digest`)
- When new skills are digested, Daedalus parses all declared `dependencies` and runs **Kahn's algorithm for topological sorting**:
  1. Computes in-degrees for all micro-skill nodes.
  2. Enqueues all nodes with in-degree 0.
  3. Iteratively removes nodes and decrements neighbors' in-degrees.
  4. If the count of visited nodes is less than total nodes, a cycle exists: ingestion halts with `CyclicDependencyError`, outputting the exact cycle path (e.g. `A -> B -> C -> A`).
- Asserts that all declared dependency IDs resolve to existing Substrate skills.

#### Tier 2: Continuous Architecture Test Gate (`npm run test:arch`)
- Maintained in `tests/architecture/substrate-manifest-integrity.test.ts`:
  1. **Schema Validation**: Parses frontmatter of every `.harness-lab/substrate/skills/*/SKILL.md` using `MicroSkillFrontmatterSchema`.
  2. **Zero-Parent-Traversal Invariant**: Scans markdown prose and codeblocks for unverified `../` sequences; any occurrence fails the test.
  3. **Asset Resolution Invariant**: Verifies that every file listed under `scripts` and `references` exists on disk, is non-empty, and all `scripts` have executable filesystem permissions (`chmod +x`).
  4. **Global Graph Acyclicity**: Constructs the active dependency graph across all Substrate skills and asserts DAG validity via Kahn's algorithm.
  5. **Contract Chainability**: Verifies that for every `context_in` marked `required: true`, either a fallback inferer is declared or antecedent skills in standard macro-workflows guarantee the pointer in `context_out`.

---

### 5. Gherkin Scenarios

```gherkin
Feature: Micro-Skill Dependency Manifest and Intra-Skill Linkage

  Scenario: Autonomous resolution of valid acyclic micro-skill dependencies
    Given a set of physical micro-skills in ".harness-lab/substrate/skills/"
    When the Daedalus ingestion engine compiles the dependency graph from frontmatter
    Then Kahn's algorithm succeeds with zero remaining in-degree vertices
    And every declared dependency resolves to an active canonical Substrate micro-skill

  Scenario: Talos rejects cross-skill parent path traversal
    Given an ingested micro-skill containing "../using-superpowers/references/" in prose
    When Talos runs the architecture test suite via "npm run test:arch"
    Then the test fails with "ParentTraversalForbiddenError"
    And identifies the offending file and line number
    And requires Daedalus to localize the asset into "references/"

  Scenario: Context Pointer Contract Chainability between executing-plans and tdd
    Given the micro-skill "executing-plans" declaring dependency on "tdd" with kind "policy"
    When the macro-workflow binds "PLAN_POINTER" from the active workspace
    Then "executing-plans" consumes "PLAN_POINTER"
    And provides "TASK_PROMPT" and "TARGET_PATHS" required by "tdd"
    And outputs "DIFF_RANGE" upon completion without missing pointer errors

  Scenario: Transparent resolution of legacy vendor namespace aliases
    Given a micro-skill with alias "superpowers:verification-before-completion"
    When an external tool or command invokes "/superpowers:verification-before-completion"
    Then the Proteus Command Dispatcher resolves the alias to "substrate:verification-before-completion"
    And executes the canonical micro-skill without missing module exceptions
```
