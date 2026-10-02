# 01: Git porcelain commands hang on the large /mnt/c working tree

**What to build:** Plain git porcelain (`git status`, `git diff`, `git commit`, `git update-index --refresh`) completes reliably on this checkout, or the working contract documents the supported substitute so agents and humans stop burning timeouts.

Blocked by: None (can start immediately).

Status: needs-triage

- [ ] Root cause confirmed (stat-storm on index refresh vs something else) and documented
- [ ] Either a fix lands (fsmonitor/untracked-cache/repo location/maintenance) or `docs/agents/` documents the plumbing workaround as the supported path
- [ ] `git commit` of a small staged batch completes in seconds, or the documented substitute does

## Evidence (captured 2026-10-02)

- Hangs (each verified with `timeout`, killed at the stated bound): `git status --porcelain` >30s (also with pathspec and `-uno`), `git diff --stat -- <paths>` >30s, `git commit -m` >300s (twice, incl. `--no-gpg-sign` and `-c core.fsmonitor=false -c core.preloadIndex=false`), `git update-index --refresh` >90s.
- The first `git commit` attempt printed literally nothing and left files staged with no error — a killed commit is silent, which reads as "commit did nothing".
- Works fast: `git add <explicit paths>`, `git diff --cached --stat|--name-only`, `git log`, `git rev-parse`, `git write-tree`, `git commit-tree`, `git update-ref`, `git ls-files --others --exclude-standard -- <pathspec>`, `git check-ignore`.
- Workaround that produced 7 good commits this session: `git write-tree` → `git commit-tree <tree> -p HEAD -m <msg>` → `git update-ref HEAD <sha>`.
- Environment: `/mnt/c` WSL 9p mount; `git ls-files | wc -l` = 14,079 tracked (incl. embedded `eval/` attempt workspaces); no hooks (`.git/hooks/` samples only), no `core.fsmonitor`/`hooksPath`/`commit.gpgsign` config, no stale `index.lock`, no leftover git processes, `GIT_TRACE` shows the hang inside the built-in phase before any subprocess.
- Blast radius: three implement-subagents independently reported "git unresponsive / status hangs" and skipped change review; orchestrator change-review had to go through `git diff --cached` only.

## Root-cause hypothesis

Index refresh stats every tracked file on entry; on the 9p mount that is a stat storm. `status`/`diff`/`commit` all refresh, which is exactly the set that hangs; plumbing reads the index without refreshing, which is exactly the set that works.

## Fix directions for triage

Try in order: enable `core.fsmonitor` (watchman) + `core.untrackedCache`; run `git maintenance`; move/clone the repo to a Linux-native filesystem; shrink tracked surface (see ticket 02 — embedded eval workspaces inflate the file count); if none apply cheaply, document the plumbing recipe in `docs/agents/`.
