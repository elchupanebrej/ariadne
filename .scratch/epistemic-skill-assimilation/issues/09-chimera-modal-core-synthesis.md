# 09: Chimera Modal Semantic Core Synthesis and Execution Modes

Status: ready-for-agent
Blocked by: 08-substrate-diff-and-adjudication-handshake

## What to build

Implement the Chimera synthesis engine to reconcile competing behavioral policies and workflows classified as `ALTERNATIVE_MODE`. Chimera generates a unified Modal Semantic Core with explicit YAML frontmatter declarations (`modes: [standard (default), fast-inline, strict-isolated]`), formats conditional markdown execution blocks within physical `SKILL.md` files, and updates the canonical Substrate index without duplicating shared invariant logic.

## Acceptance Criteria

- [ ] Synthesizes alternative policies into a unified physical micro-skill with YAML frontmatter `modes: [...]`.
- [ ] Renders conditional execution sections in markdown body keyed by active execution mode.
- [ ] Updates the Substrate Canonical Index to register the modal core and its associated mode descriptors.
- [ ] Tests verify round-trip parsing of synthesized modal skills and confirm default mode fallback behavior.
