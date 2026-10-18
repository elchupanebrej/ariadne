# External Source Command Surfaces and Invocation Inventory

Type: research
Status: needs-triage
Labels: wayfinder:research

## Question

What exact command formats, manifest declarations, execution entrypoints, and parameter patterns exist across existing external skill sources (`mattpocock/skills`, `obra/superpowers`, Claude Code slash commands, Gemini CLI customizations)? How are arguments, environment variables, subagents, and interactive prompts represented in upstream frameworks?

## Context

To construct an effective Proteus Command Dispatcher, we need a complete empirical inventory of how commands are actually declared and invoked in target external sources. The research should survey the command entrypoints, argument passing styles (positional CLI, flag-based, conversational prompt templates), and dependencies in the already ingested suites.
