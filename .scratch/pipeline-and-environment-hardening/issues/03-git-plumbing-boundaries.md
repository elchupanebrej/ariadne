# Git plumbing-only protocol boundaries

Status: ready-for-agent
Blocked by: none

## Context

Spec: `.scratch/pipeline-and-environment-hardening/spec.md` (Problem 2, Solution 2,
User Stories 3 and 10).

`docs/agents/git-plumbing.md` lists the main porcelain commands but does not
enumerate working-tree comparison flags (`--modified`, `--deleted`, clean listings)
or the exact non-stating alternatives. `AGENTS.md` repeats only a short summary.

## Required change

- Extend `docs/agents/git-plumbing.md` with an explicit deny list of working-tree
  comparison operations and flags, including `git status`, un-cached `git diff`,
  `git ls-files --modified/-m`, `git ls-files --deleted/-d`, `git clean -n/-nd`,
  `git commit`, and `git update-index --refresh`.
- Document exact supported alternatives that read index/tree metadata without
  statting the working tree: `git diff --cached --name-status`, `git diff-tree
  --no-commit-id --name-status -r <commit>`, `git show --name-status --format=
  <commit>`, `git ls-files -s`, `git ls-tree -r <tree>`, `git cat-file -p <ref>`.
- Update the `AGENTS.md` git section so the boundary is visible without opening the
  detailed doc.

## Acceptance

- Every forbidden flag/command named in the spec is present in the deny list.
- Documented alternatives include exact invocations.
- No code changes required; `npm run test:arch` still passes.
