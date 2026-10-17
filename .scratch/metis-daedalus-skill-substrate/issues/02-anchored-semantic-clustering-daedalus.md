# 02: Anchored Semantic Clustering in Daedalus

**What to build:** Refactor the Daedalus AST decomposition engine so that it discovers and preserves discrete skill units based on user intent declarations and commands (`/tdd`, `/review`, `/diagnose`) rather than collapsing the entire repository into a single `slug: "root"` unit.

**Blocked by:** None (can start immediately).

Status: resolved
Work status: completed

- [x] AST discovery catalogs individual skill boundaries based on command declarations and primary `SKILL.md` anchors.
- [x] Canonical IR document populates `skills: [...]` with all discovered skill units instead of a single root skill.
- [x] Each component definition is assigned to its owning skill unit in `skill_versions`.
- [x] Unrecognized or repository-wide files (e.g. `AGENTS.md`, `.changeset`) are assigned to a distinct `platform-overlay` unit.
- [x] Verified by unit tests on multi-skill snapshots asserting multiple distinct skill units in the resulting canonical IR.
