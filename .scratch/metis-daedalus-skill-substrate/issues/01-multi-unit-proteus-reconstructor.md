# 01: Multi-Unit Proteus Reconstructor

**What to build:** Extend the portable skills reconstruction engine so that it emits discrete, fine-grained micro-skill directories under `.agent/skills/<slug>/SKILL.md` and `.agent/skills/<slug>/scripts/*.sh` instead of concatenating all components and remainders into a single monolithic file. Supports nested directory paths and per-skill remainder mapping.

**Blocked by:** None (can start immediately).

Status: resolved
Work status: completed

- [x] Reconstructor detects individual skill units from the canonical IR document.
- [x] Nested source paths (e.g. `skills/engineering/code-review/SKILL.md`) correctly resolve to their target skill slugs.
- [x] Each skill receives only its own components, remainder slices, and operational scripts.
- [x] No emitted `SKILL.md` exceeds the modularity threshold (500 lines / 30 KB).
- [x] Verified by structural fidelity oracle asserting 100% byte conservation and zero orphan components.
