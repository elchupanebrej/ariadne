# Git on the large /mnt/c working tree: use plumbing

Root cause (confirmed 2026-10-03, see `.scratch/repo-defects/issues/01-git-porcelain-hangs.md`):
this checkout lives on a 9p `drvfs` mount (`/mnt/c`), where every file stat
is slow. Porcelain refreshes the index by stating all ~14,000 tracked files
on entry, so `git status`, `git diff` (un-cached), `git commit`, and
`git update-index --refresh` hang (verified >30s–>300s with `timeout`).
Plumbing reads the index without refreshing, so it stays fast.
No `core.fsmonitor`/`core.untrackedCache` is configured and no `watchman`
binary is installed, so the fsmonitor fix is not cheaply applicable;
shrinking the tracked surface is ticket 02. Until then, the recipe below
is the supported path — do not burn timeouts retrying porcelain.

## Never run these here (they hang)

Any operation that compares the index against the working tree:

- `git status` (even `--porcelain`, with pathspec, or `-uno`)
- `git diff` (un-cached, even `--stat -- <paths>`)
- `git ls-files --modified` / `git ls-files -m` (stat every tracked file)
- `git ls-files --deleted` / `git ls-files -d`
- `git clean -n` / `git clean -nd` (clean listings stat the working tree)
- `git stash` (it refreshes the index before stashing)
- `git commit` (even `--no-gpg-sign`)
- `git update-index --refresh`
- `git add -A`, `git add .`, `git add -u` (they scan the whole tree)

A killed `git commit` prints nothing and leaves a stale `.git/index.lock`
that blocks even plumbing. Recover: confirm no git process is running
(`ps aux | grep "[g]it "`), then `rm .git/index.lock`.

## Supported substitute (all fast)

- Stage explicitly: `git add <explicit paths>` (never a whole-tree pathspec)
- Review staged: `git diff --cached --stat`, `git diff --cached --name-only`,
  `git diff --cached --name-status`
- Reviewing uncommitted work: stage the changes explicitly and use
  `git diff --cached`; request a fixed point (commit, branch, or tag) only
  when the index is empty
- Review a commit without touching the working tree:
  `git diff-tree --no-commit-id --name-status -r <commit>` or
  `git show --name-status --format= <commit>`
- Index metadata without statting: `git ls-files -s`
- Worktree vs index: compare `git hash-object --no-filters <file>` with the blob in `git ls-files -s`. Plain `git hash-object <file>` applies clean filters and reports false modifications.
- Tree metadata without statting: `git ls-tree -r <tree>`, `git cat-file -p <ref>`
- History/identity: `git log`, `git rev-parse`, `git ls-files`,
  `git ls-files --others --exclude-standard -- <pathspec>`,
  `git check-ignore <path>`
- Commit without porcelain:
  `git write-tree` → `git commit-tree <tree> -p HEAD -m <msg>` →
  `git update-ref HEAD <sha>`

## Safe forms to reach for (all fast)

These are the positive forms; prefer them over hunting for a porcelain command.

- Tree-to-tree diff between two revisions:
  `git diff <rev-a> <rev-b> -- <paths>` (compares two committed trees, never
  the working tree). This is how to review a change across commits.
- Cached diff (index against a revision): `git diff --cached -- <paths>`.
- Commit metadata: `git diff-tree --no-commit-id --name-status -r <commit>`,
  `git show --name-status --format= <commit>`.
- Index listing: `git ls-files -s`.
- Tree listing: `git ls-tree -r <tree>`.
- Object inspection: `git cat-file -p <ref>`.

The harness asks for confirmation on any `git diff` form, including the
tree-to-tree review above, so that review stays available after an explicit
confirmation. The plumbing `git diff-tree` command is not gated.

## Rules

- Keep every git invocation under a 30s timeout; on timeout, kill it and
  fall back to the plumbing list above.
- `git commit` of a small staged batch is replaced by the
  `write-tree`/`commit-tree`/`update-ref` recipe, which completes in seconds.
- Before `rm -rf <dir>`, run `git ls-files <dir>`. A non-empty result means
  the directory holds tracked state; restore it with
  `git checkout HEAD -- <dir>` instead of deleting.
- Do not merge in the 9p working tree. Commit in an ext4 worktree, then update
  the main tree with `git update-ref` plus `git checkout HEAD -- <changed
  paths>` (or sync from the worktree); a merge rewrites thousands of 9p files
  and blows the 30s budget.
