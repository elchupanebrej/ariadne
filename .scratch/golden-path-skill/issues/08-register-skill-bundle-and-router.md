# 08: Register Skill Bundle Inventory and Router

Status: resolved
Blocked by: None

## What to build

Register `ariadne-thread` in the repository's single source of truth for installable skills (`src/skills/skill-bundle.ts:SKILL_BUNDLE`) and add its discovery entry to the top-level epistemic router (`.agents/skills/ariadne/SKILL.md`).

## Acceptance criteria

- [x] `src/skills/skill-bundle.ts` exports `SKILL_BUNDLE` containing `"ariadne-thread"`.
- [x] `bundlePackageFiles` and tarball file derivations include `.agents/skills/ariadne-thread`.
- [x] `.agents/skills/ariadne/SKILL.md` Section 1 ("Sub-Skill Router") contains entry 10 for `ariadne-thread` detailing triggers and operational purpose.
- [x] `npx tsc -p tsconfig.build.json --noEmit` passes cleanly.

## Answer

Implemented:
1. `src/skills/skill-bundle.ts`: Added `"ariadne-thread"` to `SKILL_BUNDLE`.
2. `package.json`: Registered `.agents/skills/ariadne-thread` in `files`.
3. `.agents/skills/ariadne/SKILL.md`: Added sub-skill 10 for `ariadne-thread`.
4. Verified with `npx tsc -p tsconfig.build.json --noEmit` and bundle inventory tests.
