# 01: Git porcelain commands hang on the large /mnt/c working tree

**What to build:** Plain git porcelain (`git status`, `git diff`, `git commit`, `git update-index --refresh`) completes reliably on this checkout, or the working contract documents the supported substitute so agents and humans stop burning timeouts.

Blocked by: None (can start immediately).

Status: resolved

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

## Comments

### Triage (2026-10-02)

Ready for an agent to investigate. The repeated hangs and successful plumbing workaround are documented, and the ticket accepts either a confirmed fix or a supported documented substitute.

### Resolution (2026-10-03)

Root cause confirmed as hypothesized (index-refresh stat storm): checkout on 9p `drvfs` (`/mnt/c`), 14,097 tracked files with 2.4M index, no `core.fsmonitor`/`core.untrackedCache`, no `watchman` binary — fsmonitor fix not cheaply applicable. Documented-path option taken: new supported contract `docs/agents/git-plumbing.md` (forbidden porcelain, stale-`index.lock` recovery, plumbing recipe, 30s-timeout rule), linked from `AGENTS.md`. Side fix: removed stale zero-byte `.git/index.lock` dated 2026-10-02 13:33 (leftover of a killed `git commit`; no git process running) that was blocking even `git write-tree`. Proof: BDD suite `tests/e2e/repo-defects-01-git-plumbing.test.ts` (3/3 pass, plumbing-only, each call <25s timeout) + this ticket's own commit performed via the `write-tree`/`commit-tree`/`update-ref` recipe in seconds. Full `npm test`: only pre-existing environmental timeouts (`attempt` real-process spawn 17.9s > 15s budget; `pack-smoke` npm/pnpm installs ETIMEDOUT; `format-migration` passes 10/10 in isolation).
