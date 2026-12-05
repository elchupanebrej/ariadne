## Agent skills

### Documentation language

All documentation in this repository is written in English — specs, issues, ADRs, research notes, and tracker artifacts included.

### Issue tracker

Issues and specs live as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 5-role triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`CONTEXT.md` + `docs/adr/`). See `docs/agents/domain.md`.

### Git on the /mnt/c working tree

Porcelain and any working-tree comparison hangs on 9p mounts. Never run `git status`, un-cached `git diff`, `git commit`, `git update-index --refresh`, `git stash`, `git clean -n`, `git add -A/./-u`, or `git ls-files --modified/--deleted` (`-m`/`-d`). Use index/tree metadata instead: `git diff --cached --name-status`, `git diff-tree --no-commit-id --name-status -r <commit>`, `git ls-files -s`, `git ls-tree -r <tree>`, `git cat-file -p <ref>`. See `docs/agents/git-plumbing.md`.

Before editing, verify the checkout matches HEAD: run `git rev-parse --short HEAD` and `git ls-files --others --exclude-standard -- src tests docs`; an untracked path that shadows a tracked path is a stale checkout, so restore it with `git checkout HEAD -- <path>` before editing. Most `.scratch/*/evidence/**` is generated and untracked, but some older evidence trees are tracked; keep the pathspec narrow rather than scanning `.scratch` wholesale.

### Search

For repo-wide search, exclude generated trees: `rg --glob '!eval/**' --glob '!graphify-out/**' --glob '!node_modules/**' --glob '!.scratch/**/evidence/**' <pattern>`. Raw `rg` scans those artifacts and is slow.

### Verification

Any change under `src/` must run the verification pair `npm run typecheck:src` (source-only TypeScript check (`src/`, no tests)) and `npm run test:arch` (`tests/architecture/` — cross-cutting ADR invariants such as ADR-0017 engine-only imports, which no feature-area suite pulls in). A targeted run staying green without `typecheck:src` and `test:arch` is not a passing verification — never land on targeted-only green.

Working test invocations:
- Targeted: `npx vitest run <file> --testTimeout 15000` (or `npm test <file>`). A single file under `tests/architecture/` uses `--testTimeout 60000` (or run `npm run test:arch`), because the architecture suite scans all `src/` across 9p on a cold run.
- Full Metis suite under 9p filesystem load: `npx vitest run tests/metis --maxWorkers=4 --testTimeout 120000`. The 120-second budget is required by the heavy Metis suites (`empty-state-end-to-end`, `generation-activation`, `generation-seal`, `held-out-framework`, `analysis-entrypoints`); their 15-second failures are environmental timeouts, not assertion failures.
- Full repository suite under 9p filesystem load: `npx vitest run --maxWorkers=4 --testTimeout 120000`; the worker cap avoids process exhaustion and spawn timeouts, and the process-spawning CLI suites in known flake 3 can still time out under parallel load, so rerun those files sequentially.
- Architecture suite first-run timeout: `npm run test:arch` scans all `src/` files across 9p and AST compilation can take longer on a cold first run, while subsequent runs are fast. The `test:arch` script itself owns a 60-second per-test budget; do not pass a per-test timeout.
- After changing `src/`, run `npm run build` before invoking `node dist/cli/index.js`; `dist` is not refreshed automatically.
- Final-HEAD CI: `gh workflow run ci.yml --ref <branch>`, then wait for all four lanes and both benchmark jobs. `gh run rerun --failed` leaves a dependent benchmark job skipped when a lane fails, and a cancelled macOS job may never acquire a runner.

Known environmental flakes on this checkout:
1. `tests/pack/pack-smoke.test.ts`: real package installations flake with `ETIMEDOUT` under heavy parallel load; it is skipped by default and runs via `npm run pack:smoke` and dedicated CI.
2. Git porcelain hangs on 9p mounts: porcelain commands such as `git status`, `git diff`, `git commit`, and `git update-index --refresh` hang. Use the git plumbing flow in `docs/agents/git-plumbing.md` (`git add <explicit>`, `git write-tree`, `git commit-tree`, `git update-ref`).
3. Parallel full-suite runs can flake process-spawning CLI tests (`merge-*`, `preflight-freshness-hook`, `subcommand-help`) under 9p contention; rerun them sequentially.
