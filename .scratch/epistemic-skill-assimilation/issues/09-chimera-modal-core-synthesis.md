# 09: Chimera Modal Semantic Core Synthesis and Execution Modes

Status: resolved
Blocked by: 08-substrate-diff-and-adjudication-handshake

## What to build

Implement the Chimera synthesis engine to reconcile competing behavioral policies and workflows classified as `ALTERNATIVE_MODE`. Chimera generates a unified Modal Semantic Core with explicit YAML frontmatter declarations (`modes: [standard (default), fast-inline, strict-isolated]`), formats conditional markdown execution blocks within physical `SKILL.md` files, and updates the canonical Substrate index without duplicating shared invariant logic.

## Acceptance Criteria

- [x] Synthesizes alternative policies into a unified physical micro-skill with YAML frontmatter `modes: [...]`.
- [x] Renders conditional execution sections in markdown body keyed by active execution mode.
- [x] Updates the Substrate Canonical Index to register the modal core and its associated mode descriptors.
- [x] Tests verify round-trip parsing of synthesized modal skills and confirm default mode fallback behavior.
