# Substrate Diff and Equivalence Detection Protocol

Type: grilling
Status: needs-triage
Labels: wayfinder:grilling

## Question

How does Metis determine whether an incoming skill atom from a new external source is semantically identical, an extension, or a conflicting contradiction to an existing atom in the Substrate? What deterministic AST matching and LLM adjudication boundaries (ADR-0031) govern equivalence detection?

## Context

When ingesting external skills (e.g. from `mattpocock/skills`, `obra/superpowers`, or custom repos), Metis must compare incoming B1–B9 basis dimensions against the existing component index. If a component (e.g. a TDD policy or code review checklist) is identical, it must be deduplicated into an Equivalence Class. If it is an alternative (e.g. inline editing vs git worktree isolation), it must be integrated into a Modal Semantic Core (`modes: [...]`) via Chimera. If it is completely novel, it must be indexed as a new atomic micro-skill. The decision must define the exact boundary between deterministic AST comparison and external model-invoked judgment.
