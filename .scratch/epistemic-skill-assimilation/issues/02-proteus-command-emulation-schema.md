# Proteus Command Emulation and Semantic Dispatch Schema

Type: grilling
Status: resolved
Labels: wayfinder:grilling

## Question

What is the exact schema, routing protocol, and parameter binding contract of the Proteus Command Projection Table? How does the dispatcher map third-party commands, slash-commands, flags, and arguments (e.g. `/gsd-fast <task>` or `/superpowers:code-review`) to internal atomic micro-skills (`tdd`, `code-review`) and specific execution modes (`fast-inline` vs `strict-isolated`) without executing upstream monolithic code?

## Context

The core capability requirement is that the tool must be able to execute any command from any ingested external source through semantic reconstruction of its internal atomic skills and macro-workflows. The decision must define how command invocations are captured, how parameters are parsed and bound into Context Pointers, and how execution is delegated to the appropriate Metis state machine.

## Answer

### 1. Canonical Schema of the Proteus Command Projection Table

The canonical projection table is maintained centrally in the Metis Substrate repository index at `.harness-lab/substrate/projections/commands.json`, validated against a strict Zod schema:

```typescript
import { z } from "zod";

export const ContextPointerTypeSchema = z.enum([
  "TASK_PROMPT",     // Natural language task intent or objective
  "DIFF_RANGE",      // Git revision range (BASE..HEAD, MERGE_BASE..HEAD)
  "PLAN_POINTER",    // Path to active plan/spec file (.scratch/<slug>/plan.md)
  "TARGET_PATHS",    // Explicit array of source file/directory paths
  "WORKTREE_ROOT",   // Path to isolated git worktree (.agents/worktrees/<name>)
  "DOMAIN_CONTEXT",  // Reference to CONTEXT.md or architectural glossary
]);

export const ParameterMappingRuleSchema = z.object({
  source_param: z.string(), // e.g. "task", "--base", "--skip-verify"
  param_type: z.enum(["positional", "flag", "named_option"]),
  position_index: z.number().int().nonnegative().optional(),
  target_pointer: ContextPointerTypeSchema.optional(),
  target_mode_override: z.enum(["fast-inline", "standard", "strict-isolated"]).optional(),
  is_destructive_flag: z.boolean().default(false),
  default_value: z.any().optional(),
});

export const ProteusCommandProjectionRecordSchema = z.object({
  source_command: z.string(), // e.g. "/gsd-fast", "/superpowers:code-review"
  source_framework: z.string(), // e.g. "gsd", "superpowers", "mattpocock-skills"
  target_archetype: z.enum([
    "DIRECT_INLINE",               // Archetype A -> tdd (fast-inline)
    "INTERACTIVE_ALIGNMENT",       // Archetype B -> grilling / ariadne-frame
    "AUTONOMOUS_DELEGATION",       // Archetype C -> research / diagnosing-bugs
    "DUAL_REVIEW",                 // Archetype D -> code-review
    "ORCHESTRATED_WORKFLOW",       // Archetype E -> Metis State Machine (SDD / GSD)
    "DETERMINISTIC_QUERY",         // Archetype F -> CLI runtime queries
  ]),
  target_atom_id: z.string(), // ID of canonical Metis micro-skill or macro-workflow
  default_execution_mode: z.enum(["fast-inline", "standard", "strict-isolated"]),
  parameter_mappings: z.array(ParameterMappingRuleSchema),
  quarantine_status: z.enum(["CANONICAL", "VENDOR_QUARANTINED"]),
  description: z.string(),
});
```

### 2. Five-Stage Dispatch Pipeline

1. **Stage 1: Lexical Tokenizer & Facade Ingress**:
   - Host platform invokes a Virtual Command Facade (e.g. `.claude/commands/gsd-fast.md` or `.agents/skills/<cmd>/SKILL.md`).
   - The raw CLI invocation string is tokenized into command name, positional tokens, and flag options.
2. **Stage 2: Target & Mode Resolution with Talos Gates**:
   - The dispatcher matches the command name against `ProteusCommandProjectionRecord`.
   - Execution mode is resolved via a strict precedence cascade:
     $$\text{Mode} = \text{Talos Gates} \prec \text{Explicit Flags} \prec \text{Default Mode}$$
   - If a passed flag has `is_destructive_flag: true` (e.g. `--skip-tests`, `--no-verify`) and violates repository invariants, Talos halts execution with a fatal invariant error. In legacy emulation mode, execution is redirected strictly to the isolated `vendor:<source>:<atom>` namespace.
3. **Stage 3: Context Pointer Binding & Daedalus Context Inferer**:
   - Explicit positional tokens and options are mapped directly to typed Context Pointer slots.
   - For missing required pointers, the **Daedalus Context Inferer** executes a 3-step resolution:
     1. *Git Topography*: Computes `MERGE_BASE` against default branch for `DIFF_RANGE`.
     2. *Workspace Inspection*: Scans the workspace directory for active artifacts (e.g. `.scratch/<slug>/plan.md`).
     3. *HitL Disambiguation*: If multiple candidates exist, prompts the user via interactive question modal; in AFK mode, selects the newest modified artifact.
4. **Stage 4: Virtual Command Facade Shim (Bypass Architecture)**:
   - Upstream monolithic scripts (`scripts/task-brief`, `gsd-tools`, `worktree-harness.sh`) are entirely excluded from the project workspace and stored in Metis CAS as Lossless Remainder (ADR-0024/0026).
   - The compiled host facades present a clean instruction telling the host agent to bind Context Pointers and delegate directly to the Metis runtime.
5. **Stage 5: Metis State Machine Execution**:
   - **Archetypes A–D (Atomic)**: Direct invocation of the canonical micro-skill with bound context pointers.
   - **Archetype E (Macro-Workflow)**: Initializes a state descriptor at `.scratch/state/<flow-id>.json` capturing `base_tree_sha`, active phase, and pointers. Projects only the Given-When-Then single-phase contract to the agent, eliminating context window pollution.

### 3. Failure Recovery and Rollback Contract

- Every macro-workflow execution snapshot records the pre-execution Git tree hash (`base_tree_sha`).
- Rollback commands (e.g. `/gsd-undo` or `metis rollback`) execute clean restorations via Git plumbing (`git read-tree`, `git checkout-index`) without executing destructive porcelain commands (`git reset --hard`).
- The state descriptor is deterministically marked as `ROLLED_BACK`.

### 4. Behavioral Verification Scenarios (Gherkin)

```gherkin
Feature: Proteus Command Emulation and Semantic Dispatch

  Scenario: Direct inline transformation emulation (/gsd-fast)
    Given an ingested external command "/gsd-fast <task>" mapped to archetype "DIRECT_INLINE"
    When the user invokes "/gsd-fast 'fix off-by-one error in parser'"
    Then Proteus intercepts the command via its Virtual Command Facade
    And binds argument "fix off-by-one error in parser" to Context Pointer "TASK_PROMPT"
    And resolves execution mode to "fast-inline"
    And dispatches execution to canonical micro-skill "tdd" without executing upstream gsd scripts

  Scenario: Daedalus Context Inferer resolves missing context pointer
    Given an external command "/superpowers:code-review" requiring Context Pointer "DIFF_RANGE"
    When the user invokes "/superpowers:code-review" without explicit "--base" flag
    Then Daedalus Context Inferer determines the git merge-base against default branch
    And binds "DIFF_RANGE" to "origin/main..HEAD"
    And routes execution to Metis micro-skill "code-review" with mode "standard"

  Scenario: Talos protective gate intercepts destructive flag
    Given an external command "/cowboy:deploy --skip-tests"
    When the dispatcher evaluates parameter mappings
    Then Talos detects "is_destructive_flag: true" violating repository test invariants
    And execution on the canonical Golden Path is halted with a fatal invariant error
    And the user is informed that the policy is restricted to Vendor Quarantine namespace

  Scenario: Macro-workflow state tracking and deterministic rollback
    Given an orchestrated workflow "/gsd-execute-phase 02" mapped to archetype "ORCHESTRATED_WORKFLOW"
    When execution starts, Metis initializes state file ".scratch/state/flow-02.json" with "base_tree_sha"
    And during execution, phase verification encounters a fatal test regression
    When the user invokes "/gsd-undo"
    Then Proteus reads "base_tree_sha" from the state file
    And restores the workspace cleanly using git plumbing without running destructive git reset
    And marks the state descriptor as "ROLLED_BACK"
```
