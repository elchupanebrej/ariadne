# Proteus Command Emulation and Semantic Dispatch Schema

Type: grilling
Status: needs-triage
Labels: wayfinder:grilling

## Question

What is the exact schema, routing protocol, and parameter binding contract of the Proteus Command Projection Table? How does the dispatcher map third-party commands, slash-commands, flags, and arguments (e.g. `/gsd-fast <task>` or `/superpowers:code-review`) to internal atomic micro-skills (`tdd`, `code-review`) and specific execution modes (`fast-inline` vs `strict-isolated`) without executing upstream monolithic code?

## Context

The core capability requirement is that the tool must be able to execute any command from any ingested external source through semantic reconstruction of its internal atomic skills and macro-workflows. The decision must define how command invocations are captured, how parameters are parsed and bound into Context Pointers, and how execution is delegated to the appropriate Metis state machine.
