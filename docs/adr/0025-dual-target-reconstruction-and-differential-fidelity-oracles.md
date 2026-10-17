# Dual-Target Reconstruction and Differential Fidelity Oracles

**Status: accepted.**

The Universal Agent Harness Metamodel & Evolution Lab establishes a dual-target reconstructor engine (targeting native framework formats and the host-agnostic Portable Agent Skills `SKILL.md` format) evaluated by a multi-tiered fidelity verification architecture comprising Tier 1 structural oracles and Tier 2 differential behavioral execution oracles.

## Context and Decision

Decomposing agent frameworks into canonical IR is valuable only if the IR can be reconstructed back into runnable implementations without loss of fidelity. Reconstructed targets must satisfy two distinct use cases:
1. Re-synthesizing the exact original native framework formats (round-trip fidelity).
2. Projecting skills into the host-agnostic Portable Agent Skills specification (`SKILL.md`) to enable cross-platform migration across Claude Code, Gemini CLI, OpenCode, and cursor rules.

Furthermore, verification must distinguish between shallow structural conformity (file syntax, schema validity, remainder retention) and deep behavioral equivalence (whether an agent executed under the reconstructed harness produces equivalent outcomes on benchmark tasks).

We decided on:
1. **Dual Reconstructor Architecture**:
   - `NativeReconstructor`: Recompiles Canonical IR documents into the framework's original layout and file types (e.g., TS files for Pstack, YAML/MD for mattpocock-skills), restoring original headers, imports, schemas, and unnormalized remainders.
   - `PortableSkillsReconstructor`: Recompiles Canonical IR into standardized portable skill packages conforming to the specification with YAML frontmatter (`name`, `description`, `metadata`), markdown instructions, and embedded tool bindings.

2. **Multi-Tiered Fidelity Verification Oracles**:
   - **Tier 1 (Structural Fidelity Oracle)**: Verifies 100% remainder retention, schema conformance of all generated files, zero orphan component definitions, and strict structural round-trip consistency.
   - **Tier 2 (Differential Behavioral Execution Oracle)**: Executes reconstructed agents against standardized benchmark tasks (`bench:tdd`, `bench:teach`, `bench:code-review`) in parallel with the source framework baseline. Evaluates:
     - Zero fatal contract violations (`FATAL_CONTRACT_VIOLATION == 0`).
     - Task outcome parity (pass rate within tolerance: $\Delta \text{pass\_rate} \ge -0.05$).
     - Tool invocation trajectory alignment ($\text{trajectory\_similarity} \ge 0.85$).
     - Resource efficiency parity (token usage within $1.15\times$ baseline).

## Considered Options

- **Single Format Export (Native Only)**: Rejected. Locks reconstructed skills into their original host framework, defeating cross-framework portability and hybridization.
- **Structural-Only Verification**: Rejected. Passing syntax checks does not prove that behavioral prompts, constraints, or tools execute correctly at runtime.
- **Full In-Memory Evaluation Without Filesystem Projection**: Rejected. Real agent runtimes require disk-resident files and cannot execute pure in-memory IR objects.

## Consequences

- The Reconstructor can emit either native format or portable `SKILL.md` bundles with deterministic reproducible output.
- Structural fidelity oracles validate round-trip stability in CI without invoking external LLMs.
- Behavioral fidelity oracles validate differential execution consistency under benchmark suites.
