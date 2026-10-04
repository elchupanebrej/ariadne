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

Porcelain (`status`, un-cached `diff`, `commit`, `update-index --refresh`) hangs on 9p mounts — use the plumbing recipe. See `docs/agents/git-plumbing.md`.

### Verification

Any change under `src/` must also run `npm run test:arch` (`tests/architecture/` — cross-cutting ADR invariants such as ADR-0017 engine-only imports, which no feature-area suite pulls in). A targeted run staying green without `test:arch` is not a passing verification — never land on targeted-only green.
