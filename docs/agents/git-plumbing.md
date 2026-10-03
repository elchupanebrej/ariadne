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

`git status` (even `--porcelain`, with pathspec, or `-uno`), `git diff`
(un-cached, even `--stat -- <paths>`), `git commit` (even `--no-gpg-sign`),
`git update-index --refresh`.

A killed `git commit` prints nothing and leaves a stale `.git/index.lock`
that blocks even plumbing. Recover: confirm no git process is running
(`ps aux | grep "[g]it "`), then `rm .git/index.lock`.

## Supported substitute (all fast)

- Stage: `git add <explicit paths>` (never `git add -A` / `.` — that scans)
- Review staged: `git diff --cached --stat`, `git diff --cached --name-only`
- History/identity: `git log`, `git rev-parse`, `git ls-files`,
  `git ls-files --others --exclude-standard -- <pathspec>`,
  `git check-ignore <path>`
- Commit without porcelain:
  `git write-tree` → `git commit-tree <tree> -p HEAD -m <msg>` →
  `git update-ref HEAD <sha>`

## Rules

- Keep every git invocation under a 30s timeout; on timeout, kill it and
  fall back to the plumbing list above.
- `git commit` of a small staged batch is replaced by the
  `write-tree`/`commit-tree`/`update-ref` recipe, which completes in seconds.
