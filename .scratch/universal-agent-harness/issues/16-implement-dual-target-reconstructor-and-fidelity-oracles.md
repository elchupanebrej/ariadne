# 16: Implement Dual-Target Reconstructor & Fidelity Oracles

**What to build:** Dual code-generation compiling Canonical IR into native framework formats and host-agnostic Portable Agent Skills (`SKILL.md`), verified by Tier 1 structural fidelity oracles and Tier 2 differential behavioral execution oracles accessible via `evolution-lab reconstruct`.

**Blocked by:** 15-implement-deterministic-decomposition-and-canonical-ir

Status: resolved

- [x] Implement `NativeReconstructor` re-synthesizing native files (`mattpocock/skills` markdown, `pstack` TypeScript) with original headers and reinjected unnormalized remainders
- [x] Implement `PortableSkillsReconstructor` re-synthesizing host-agnostic Portable Agent Skills packages with standard YAML frontmatter and runnable scripts
- [x] Implement Tier 1 Structural Fidelity Oracle enforcing 100% remainder retention, schema conformance, and zero orphan entities
- [x] Implement Tier 2 Differential Behavioral Execution Oracle evaluating task outcome parity and zero fatal contract violations across benchmark tasks
- [x] CLI command `evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir>` outputs runnable artifacts
- [x] Pass round-trip reconstruction tests with 100% green verification
