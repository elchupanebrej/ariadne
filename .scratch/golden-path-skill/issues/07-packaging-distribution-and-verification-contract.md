# Packaging, Distribution, and Automated Verification Contract

Type: task
Status: resolved
Blocked by: 01-skill-identity-and-router-placement, 05-workflow-selection-and-hitl-escalation, 06-seal-approval-policy-and-activation
Labels: wayfinder:task

## Question

What exact repository changes and test gates are required to package, route, and verify the shipped skill so it passes the repository's verification contract?

## Context

To ship the skill, the repository requires:
1. Creating `.agents/skills/ariadne-thread/SKILL.md` with valid frontmatter.
2. Adding the skill name to `SKILL_BUNDLE` in `src/skills/skill-bundle.ts`.
3. Adding the skill to the router table in `.agents/skills/ariadne/SKILL.md`.
4. Ensuring `package.json:files` and tarball packing include the new skill.
5. Verifying:
   - `npx vitest run tests/e2e/installable-skills-10-bundle-inventory.test.ts --testTimeout 15000`
   - `npm run test:arch` (specifically `framework-naming-invariants.test.ts` and `engine-only-imports.test.ts`)
   - `npm run typecheck:src`

## Answer

Resolved and codified for the implementation phase:

### 1. Repository Inventory and Routing Modifications
1. **Bundle Inventory** (`src/skills/skill-bundle.ts`):
   Append `"ariadne-thread"` to `SKILL_BUNDLE`:
   ```ts
   export const SKILL_BUNDLE = [
     "ariadne",
     "ariadne-prime",
     ...,
     "ariadne-thread",
   ] as const;
   ```
   Because `bundlePackageFiles(SKILL_BUNDLE)` dynamically derives `.agents/skills/ariadne-thread` for `package.json:files` and tarball packing, editing `SKILL_BUNDLE` automatically satisfies packaging without manual manifest duplication.

2. **Router Registration** (`.agents/skills/ariadne/SKILL.md`):
   Insert sub-skill definition 10 into Section 1 ("Sub-Skill Router") matching the locked frontmatter from Ticket 01.

3. **Skill Playbook Creation** (`.agents/skills/ariadne-thread/SKILL.md`):
   Author the self-contained playbook embodying:
   - Post-migration `ariadne metis compose` and `nav` commands (Ticket 03).
   - `.ariadne/metis/` storage layout and candidate isolation path rules (Ticket 03).
   - Embedded JSON skeletons for S01–S04 & S07–S09 with 3-point pre-flight checklist (Ticket 02).
   - Dual-tier trial execution (subagent delegation + `/tmp` scratch fallback) with 9p git porcelain guardrails (Ticket 04).
   - S09 Pareto default selection criteria and `request_product_decision` escalation protocol (Ticket 05).
   - S11 approval policy runner script and S12 atomic view symlink activation with `--git-policy not-required` (Ticket 06).

### 2. Mandatory Verification Suite Gauntlet
Any delivery session must run and achieve green on:
```bash
# 1. Bundle inventory parity and frontmatter parse
npx vitest run tests/e2e/installable-skills-10-bundle-inventory.test.ts --testTimeout 15000

# 2. TypeScript compilation
npm run typecheck:src

# 3. Architecture invariants (single binary, script parity, command parity, no .harness-lab)
npm run test:arch
```

### 3. Git Plumbing Commit Protocol
Per repo rules for the 9p mount, commits must be created via plumbing without porcelain:
```bash
git add src/skills/skill-bundle.ts .agents/skills/ariadne/SKILL.md .agents/skills/ariadne-thread/SKILL.md
TREE=$(git write-tree)
COMMIT=$(git commit-tree $TREE -p HEAD -m "feat(skills): add ariadne-thread skill to bundle inventory and router")
git update-ref HEAD $COMMIT
```
