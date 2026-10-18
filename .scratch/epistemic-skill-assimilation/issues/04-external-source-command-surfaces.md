# External Source Command Surfaces and Invocation Inventory

Type: research
Status: resolved
Labels: wayfinder:research

## Question

What exact command formats, manifest declarations, execution entrypoints, and parameter patterns exist across existing external skill sources (`mattpocock/skills`, `obra/superpowers`, Claude Code slash commands, Gemini CLI customizations)? How are arguments, environment variables, subagents, and interactive prompts represented in upstream frameworks?

## Context

To construct an effective Proteus Command Dispatcher, we need a complete empirical inventory of how commands are actually declared and invoked in target external sources. The research should survey the command entrypoints, argument passing styles (positional CLI, flag-based, conversational prompt templates), and dependencies in the already ingested suites.

## Answer

Based on an empirical audit of 338+ skill files across `obra/superpowers`, `mattpocock/skills`, `glama-ai/gsd`, `ponytail`, `backnotprop/pstack`, and native `ariadne` skills:

1. **Manifest Declarations**:
   - Upstream commands fall into five manifest formats: Claude Code/OpenCode slash command frontmatters (`commands/<ns>/<name>.md`), Agent Skill YAML frontmatters (`SKILL.md`), Platform Plugin specs (`plugin.json`), and deterministic CLI/script entrypoints (`ariadne`, `gsd-tools`, `worktree-harness.sh`).
2. **Parameter Passing & Context Pointers**:
   - Rather than relying solely on raw strings, skills operate on well-defined filesystem Context Pointers: `PLAN_FILE`, Git commit ranges (`BASE..HEAD`, `MERGE_BASE`, `FIX_BASE`), domain documents (`CONTEXT.md`, `GLOSSARY.md`), and isolated plan workspaces (`.superpowers/sdd/<slug>/` or `.agents/worktrees/`).
   - Flags use literal presence checks (e.g. `--interactive`, `--auto`, `--skip-verify`, `--prd <file>`).
3. **Six Universal Command Archetypes**:
   - **A. Direct Inline Transformation**: single-turn, blast radius <= 1 file (e.g. `/gsd:fast`, `ponytail lite`) -> maps to `tdd` (`mode: fast-inline`).
   - **B. Interactive Epistemic Alignment**: multi-round Socratic interview, reversibility gates (e.g. `grilling`, `/gsd:discuss-phase`) -> maps to `grilling`, `ariadne-frame`.
   - **C. Single-Role Autonomous Delegation**: deep exploration, red-capable test loop (e.g. `research`, `to-spec`, `diagnosing-bugs`) -> maps to `research`, `diagnosing-bugs`.
   - **D. Parallel Specialized Dual-Review**: concurrent orthogonal subagents (e.g. `code-review`) -> maps to `code-review` (`mode: standard`).
   - **E. Multi-Stage Orchestrated Workflow**: state machines, worktree isolation, task briefs, fix loops (e.g. `/gsd:execute-phase`, `subagent-driven-development`) -> maps to `subagent-driven-development` (`mode: strict-isolated`).
   - **F. Deterministic Diagnostic / Graph Query**: zero-LLM-cost AST/Git queries (e.g. `ariadne status`, `gsd-tools query`) -> maps to host-native CLI / Proteus Deterministic Runtime.
4. **Proteus Dispatcher Architecture**:
   - Upstream monolithic scripts (`scripts/task-brief`, `scripts/review-package`, `sdd-workspace`) must be replaced by deterministic Proteus shims operating on Context Pointers.
   - The 5-stage dispatch pipeline: Lexical Tokenizer -> Semantic Target Resolver & Mode Selector -> Context Pointer Binder -> Host Tool Adapter Shim -> Metis State Machine Invoker.

