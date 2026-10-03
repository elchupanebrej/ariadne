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
