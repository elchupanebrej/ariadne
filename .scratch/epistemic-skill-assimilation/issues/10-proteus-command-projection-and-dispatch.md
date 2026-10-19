# 10: Proteus Command Projection Table, Virtual Facades, and Context Pointer Dispatch

Status: ready-for-agent
Blocked by: 07-micro-skill-manifest-and-hermetic-isolation, 09-chimera-modal-core-synthesis

## What to build

Implement the Proteus command projection system and runtime semantic router. The module parses external framework command declarations into the canonical Zod Projection Table (`commands.json`), writes Virtual Command Facades into host command directories, binds CLI arguments into typed Context Pointers (`TASK_PROMPT`, `DIFF_RANGE`, `PLAN_POINTER`, etc.), executes the 3-tier Daedalus Context Inferer (Git $\to$ Workspace $\to$ HitL) for missing arguments, and transparently dispatches execution to internal atomic micro-skills without invoking upstream vendor code.

## Acceptance Criteria

- [ ] Generates and validates the canonical Zod Command Projection Table (`commands.json`).
- [ ] Emits Virtual Command Facades that instruct host agents to bind context pointers and route to the internal runtime.
- [ ] Translates unstructured command flags and positional arguments into typed Context Pointers.
- [ ] Daedalus Context Inferer successfully resolves missing pointers from Git topography and workspace state, prompting the user only when ambiguous.
- [ ] Integration tests verify simulated command invocation (e.g. `/gsd-fast`, `superpowers:code-review`) executing internal micro-skills.
