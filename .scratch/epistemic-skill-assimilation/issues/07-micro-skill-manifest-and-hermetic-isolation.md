# 07: Micro-Skill Manifest Parsing, Hermetic Isolation, and AST Aliasing

Status: ready-for-agent
Blocked by: None (can start immediately)

## What to build

Implement the micro-skill manifest parser and hermetic isolation validator within Daedalus and Metis. The system parses physical `SKILL.md` YAML frontmatter against canonical Zod contracts (`MicroSkillDependencySchema`, `ContextInContractSchema`, `ContextOutContractSchema`, and `MicroSkillProvenanceSchema`), rewrites external vendor prefixes (e.g. `superpowers:*`, `gsd:*`) into canonical substrate aliases (`substrate:*`), validates that local scripts and assets are strictly hermetic without parent directory traversal (`../`), and asserts that local B7 autonomous verification suites (`tests/*.test.ts`) are discoverable.

## Acceptance Criteria

- [ ] Frontmatter parser validates `dependencies: [...]` with kind (`setup`, `policy`, `subskill`, `verification`) and optional execution mode.
- [ ] Frontmatter parser validates `context_in` and `context_out` against the typed `ContextPointerType` enumeration.
- [ ] Daedalus AST rewriter replaces third-party namespace prefixes with canonical `substrate:*` slugs and preserves an alias lookup table.
- [ ] Hermetic isolation validator rejects any asset, reference, or script path attempting parent directory traversal (`../`).
- [ ] Unit tests verify successful parsing and validation of compliant `SKILL.md` bundles and fail-closed rejection of malformed or non-hermetic bundles.
