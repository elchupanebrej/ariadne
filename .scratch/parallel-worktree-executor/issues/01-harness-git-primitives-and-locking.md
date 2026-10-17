# Harness Git Primitives and Race-Free Locking

Type: research
Status: resolved
Labels: wayfinder:research

## Question

What exact git plumbing commands and file-locking patterns must `scripts/worktree-harness.sh` use to safely create, track, verify, and delete worktrees across environments (including 9p drvfs mounts in WSL and Windows filesystems), avoiding race conditions on `.git/config.lock` and preventing porcelain command hangs?

## Context

- OpenGSD encountered race conditions when multiple agents executed `git worktree add` simultaneously because git takes an exclusive lock on `.git/config.lock`.
- In WSL on 9p mounts (`/mnt/c`), porcelain commands like `git status`, un-cached `git diff`, and `git commit` hang due to slow file stat calls across thousands of tracked files.
- The harness helper script needs to be POSIX-compliant (`sh`/`bash`), lightweight, and deterministic, providing commands like `init`, `create-worktree`, `verify-worktree`, `remove-worktree`, and `cleanup-all`.

## Research Scope

1. Test and document the minimal, robust git commands for atomic worktree creation with dedicated branch creation.
2. Investigate locking mechanisms (e.g. `mkdir`-based lock or `flock`) for serializing worktree additions while keeping task execution concurrent.
3. Formulate safe status and verification checks using plumbing (`git rev-parse`, `git symbolic-ref`, `git diff --cached`, `git write-tree` if needed) that never trigger index refresh hangs on 9p.
4. Establish clean worktree removal procedures (`git worktree unlock`, `git worktree remove --force`, `git worktree prune`, `git branch -D`).

## Answer

### 1. Serialized Creation and Atomic Locking
`git worktree add -b <branch>` takes an exclusive lock on `.git/config.lock` and `.git/refs/heads/<branch>.lock`. Concurrent calls without serialization fail immediately with exit code 128 (`Unable to create ... config.lock: File exists`).
- On WSL 9p mounts (`/mnt/c`), `flock(1)` / `flock(2)` is unsupported and unreliable.
- An atomic POSIX `mkdir`-based lock with PID tracking and stale-lock recovery (`kill -0 <pid>`) must serialize worktree creation while subagent execution itself proceeds concurrently.

### 2. Fast Git Plumbing Substitutes for 9p / Large Checkout Mounts
Porcelain commands (`git status`, un-cached `git diff`, `git commit`, `git update-index --refresh`) stat all ~14,000 files and hang on 9p. The harness must use pure plumbing:
- Branch resolution: `git symbolic-ref --quiet --short HEAD` (exits non-zero on detached HEAD).
- Clean tree check (staged): `git diff --cached --quiet` (exit 0 = clean, 1 = dirty).
- Object/base verification: `git rev-parse --verify --quiet "<commit>^{commit}"`.
- Merge base calculation: `git merge-base HEAD <branch>`.
- Deletion detection: `git diff --diff-filter=D --name-only HEAD...<branch>`.
- Mid-merge state detection: `git rev-parse --verify -q MERGE_HEAD`.
- Commit synthesis (when bypassing porcelain): `git write-tree` -> `git commit-tree` -> `git update-ref`.

### 3. Teardown and Removal Gauntlet
- Always unlock first: `git worktree unlock "$WT_PATH" 2>/dev/null || true` (preventing locked worktree errors).
- Force remove directory & admin metadata: `git worktree remove --force "$WT_PATH"`.
- Clean branch ref: `git branch -D "$BRANCH" 2>/dev/null || true`.
- Prune stale metadata: `git worktree prune --expire now 2>/dev/null || true`.
