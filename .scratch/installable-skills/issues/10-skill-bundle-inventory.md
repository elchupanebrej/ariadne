# 10: Single Skill Bundle inventory

**What to build:** One canonical inventory of the installable Skill Bundle — the names of Ariadne's own skills and nothing else. The install surface, the packaging smoke check, and the canonical-skills assertions all read that one inventory instead of restating the list. Behavior does not change; the shipped set and the installed set become provably the same set. External Skills are named in the inventory as explicitly not part of it.

**Blocked by:** None (can start immediately)

Status: resolved

- [x] Exactly one place in the codebase declares the Skill Bundle membership
- [x] The install surface derives its installable set from that inventory
- [x] The packaging assertions derive their expected set from that inventory
- [x] The canonical-skills assertions derive their expected set from that inventory
- [x] External Skills are distinguishable in that inventory and are not members of the bundle
- [x] Removing a skill from the inventory causes the packaging and canonical assertions to fail without further edits

## Comments

### Implementation (2026-10-04)

Single inventory at `src/skills/skill-bundle.ts`: `SKILL_BUNDLE`
(`ariadne`, `ariadne-prime`) plus `EXTERNAL_SKILLS` (`codebase-design`,
`domain-modeling`, `grilling`) with `isBundleSkill`/`isExternalSkill`
predicates and derivation helpers (package `files` entries, tarball
required/allowed/disallowed sets). `tests/skills/canonical-skills.test.ts`
and `tests/pack/pack-smoke.test.ts` derive expectations from it;
`scripts/pack-smoke.mjs` reads the fresh `dist` build of it, so the tarball
under test and the expectations cannot drift. The classification API is the
seam ticket 11's `install` command will consume. UAT at
`tests/e2e/installable-skills-10-bundle-inventory.test.ts`, including an
in-memory removal probe proving the fail-without-edits invariant. Targeted
suites plus `npm run test:arch` green; `tsc --noEmit` clean. Local dev
helpers `scripts/link-skill.sh`/`.ps1` still restate the two names (shell
cannot import the module; left as-is).
