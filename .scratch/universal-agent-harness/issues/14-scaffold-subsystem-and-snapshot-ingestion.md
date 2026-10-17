# 14: Scaffold Subsystem & Snapshot Ingestion

**What to build:** End-to-end framework registration, 9p-optimized Git plumbing ingestion, and content-addressed snapshot Merkle storage accessible via `evolution-lab sync`.

**Blocked by:** None (can start immediately)

Status: resolved

- [ ] Subsystem scaffolding established under `src/evolution-lab/` sharing Node 22+, TS 5.9, ESM, and Vitest toolchain
- [ ] FrameworkRegistry declares 10 reference frameworks (`mattpocock/skills`, `backnotprop/pstack` primary + 8 configuration-only)
- [ ] Ingestion engine uses bare git mirrors and git plumbing (`git clone --bare`, `git ls-remote`, `git archive`) with zero 9p working-tree stat overhead
- [ ] Content-addressed storage layout under `.harness-lab/snapshots/<framework-id>/<commit-sha>/` with SHA-256 Merkle snapshot manifests
- [ ] CLI command `evolution-lab sync --repo <id>` executes and returns JSON envelope with deterministic exit codes
- [ ] Stage 1 ingestion tests pass with 100% green verification
