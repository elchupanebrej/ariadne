# 10: Verify Bundle and Architecture Invariants

Status: resolved
Blocked by: 09-author-ariadne-thread-playbook

## What to build

Execute the repository verification test suite across bundle inventory, TypeScript compilation, and architectural invariants, then commit the staged changes using git plumbing on the 9p mount.

## Acceptance criteria

- [x] `npx vitest run tests/e2e/installable-skills-10-bundle-inventory.test.ts --testTimeout 15000` passes green.
- [x] `npx tsc -p tsconfig.build.json --noEmit` passes green.
- [x] `npx vitest run tests/architecture --testTimeout 60000` passes green (specifically verifying single binary, script parity, and absence of legacy references).
- [x] Changes staged explicitly and committed via git plumbing (`git add`, `git write-tree`, `git commit-tree`, `git update-ref`).

## Answer

All test suites verified green:
1. Bundle inventory: `tests/e2e/installable-skills-10-bundle-inventory.test.ts` (4/4 passed).
2. TypeScript: `npx tsc -p tsconfig.build.json --noEmit` (0 errors).
3. Architecture: `tests/architecture/` (3 files, 9 tests passed).
Committed via Git plumbing on `integration/golden-path-skill`.
