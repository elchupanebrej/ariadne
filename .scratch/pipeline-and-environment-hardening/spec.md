# Spec: Pipeline Performance Guardrails and Agent Environment Hardening

Status: ready-for-agent

## Problem Statement

Autonomous coding agents executing end-to-end skill synthesis, immutable generation sealing, and activation lifecycles encounter severe environmental friction, process hangs, and regression risks:

1. **Validation Storms on Large Graphs**: Traversing deep content-addressed storage (CAS) structures containing hundreds of thousands of relations using schema validators that capture stack traces on parse failures causes CPU lockups exceeding 85 minutes.
2. **Environmental Filesystem Hangs**: Running git inspection commands that compare index state against the working tree on high-latency 9p drvfs filesystem mounts causes unrecoverable process freezes.
3. **Artifact Desynchronization**: Autonomous pilot and test runners executing against compiled distribution output silently run stale bytecode when source modifications are made without a compilation rebuild.
4. **Brittle Verification Couplings**: Test runners that assert fixed pre-synthesis skill identifiers fail spuriously when synthesis algorithms cluster discrete skills into shared core bundles.
5. **Redundant Disk I/O Traversal**: Contiguous activation and sealing authorities repeatedly re-scan identical immutable generation artifact trees, wasting execution minutes per invocation.

## Solution

A multi-layered hardening layer providing deterministic performance guardrails, environment navigation rules, and resilient verification patterns:

1. **Hot-Path Traversal Invariants**: Fast, non-allocating predicates protecting recursive graph and CAS walkers, backed by an architectural test invariant preventing stack-capturing schema parsers in deep traversal loops.
2. **Plumbing-Only Git Protocol Boundaries**: Explicit negative rules and documentation boundaries barring working-tree stat operations on high-latency mounts.
3. **Distribution Freshness Guards**: Build-freshness assertions or direct source execution bridges in autonomous runner scripts to eliminate stale bytecode execution.
4. **Dynamic Manifest Resolution**: Verification helpers that query the sealed generation manifest and derived index rather than hardcoding pre-synthesis skill identifiers.
5. **Process-Local Generation Caching**: Immutable content-addressed caching across multi-phase activation workflows.

## User Stories

1. As an autonomous agent, I want recursive CAS and relation graph traversals to use non-throwing, zero-allocation string predicates, so that scanning millions of graph edges completes in milliseconds without V8 stack trace capture storms.
2. As a software architect, I want an automated architecture test that inspects recursive traversal functions, so that any accidental reintroduction of stack-capturing schema parsers on hot paths is caught before merge.
3. As an autonomous agent working in a WSL 9p environment, I want clear, unambiguous documentation on forbidden git command flags, so that I never run commands that stat the working tree and hang my session.
4. As a continuous integration system, I want all verification scripts to verify that compiled output reflects the latest source modifications, so that tests never produce false green or false red results against stale distribution artifacts.
5. As a verification author, I want runner scripts to determine materialized skill names from the approved generation manifest dynamically, so that changes in skill clustering topology do not break verification assertions.
6. As an autonomous agent, I want multi-stage activation operations to share a process-local cache of validated artifact materializations, so that redundant multi-minute disk re-scans are eliminated.
7. As a reviewer agent, I want coding standards to explicitly distinguish between judgement calls and mechanical rules, so that mechanical performance constraints are enforced by deterministic tests.
8. As a developer running local reproduction scripts, I want early exit error messages when distribution outputs are out of date, so that I am immediately instructed to rebuild before investigating downstream failures.
9. As a platform operator, I want generation sealing and activation authorities to operate under predictable memory and CPU bounds, so that system resource exhaustion cannot occur on large skill corpora.
10. As an autonomous agent, I want git plumbing guidance to specify exact non-stating inspection alternatives, so that checking staged or tracked files remains instantaneous under any filesystem load.
11. As an evaluation framework, I want verification runners to remain decoupled from temporary workspace path layouts, so that pilots can run interchangeably in clean containers or qualified local filesystems.
12. As a release engineer, I want all repository-wide architectural tests to pass in under 60 seconds on cold runs, so that verification overhead does not incentivize skipping invariants.

## Implementation Decisions

- **Architectural Boundary Enforcement**:
  - The repository's architecture test suite will be extended with an invariant scanner that analyzes production TypeScript source files performing recursive graph or CAS traversals, ensuring schema parsers that capture stack traces are protected by fast predicates or disallowed on hot paths.
  - The check will execute as part of the mandatory cross-cutting architecture verification suite.

- **Git Protocol Specification Updates**:
  - The git plumbing documentation and agent steering instructions will be updated to explicitly enumerate forbidden working-tree comparison flags (such as modified, deleted, or clean listings) on high-latency mounts.
  - Supported alternatives that query index metadata without accessing working-tree files will be documented with exact flag invocations.

- **Distribution Freshness Guardrail**:
  - A lightweight, shared verification helper will be implemented for autonomous scripts that depend on compiled distribution artifacts.
  - The helper will compare file modification timestamps between source and target build files and throw a clear, actionable build-required error if source files are newer than compiled output.

- **Dynamic Output Resolution Pattern**:
  - Verification runners testing composed skill projections will use manifest-derived skill lookup rather than static identifier constants.
  - A helper function will map expected capability bundles to materialized discovery skill paths via the approved generation index.

- **Immutable Artifact Caching**:
  - Standardize in-memory process-local caching for immutable CAS root evaluations within generation verification and activation authorities.
  - Cache entries will be strictly keyed by the canonical generation identifier and root storage path.

## Testing Decisions

- **What Makes a Good Test**:
  - Tests must verify observable behavioral properties and invariant enforcement, never internal private variables.
  - Architectural tests must use real static AST analysis of production source files and fail when a banned construct is present.
  - Freshness assertions must be tested against simulated timestamp drift without touching git history.
- **Modules Under Test**:
  - Architecture test suite (invariant scanners and boundary enforcers).
  - Generation traversal and verification helpers.
  - Autonomous runner pre-flight utilities.
- **Prior Art**:
  - Existing architecture tests enforcing storage import boundaries and writer restrictions (`tests/architecture/engine-only-imports.test.ts`, `tests/architecture/generation-writer-boundary.test.ts`).
  - Synthetic composition and activation fixtures in the test harness (`tests/evolution-lab/generation-activation.test.ts`).

## Test Seams

The primary seam for this feature is the **Architecture Verification Seam** (`tests/architecture/` via `npm run test:arch`). This seam already validates repository-wide invariants and executes independently of feature suites. Implementing the performance and traversal invariants here provides maximum protection with zero new test runners or disjoint verification frameworks.

A secondary seam is the **Runner Preflight Seam**, intercepting test and pilot execution entrypoints before workload processing begins.

## Out of Scope

- Modifying the core Zod library or external third-party dependencies.
- Re-architecting the underlying 9p filesystem driver or replacing the operating system's WSL subsystem.
- Altering the semantic synthesis, relation extraction, or modal composition algorithms.
- Changing the public Ariadne CLI lifecycle commands (`seal`, `activate`, `rollback`, `recover`).

## Further Notes

All documentation, issues, and code changes resulting from this specification will strictly use English in accordance with repository documentation conventions.
