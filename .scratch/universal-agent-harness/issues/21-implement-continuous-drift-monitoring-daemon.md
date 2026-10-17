# 21: Implement Continuous Drift Monitoring Daemon

**What to build:** Background monitoring daemon with atomic process mutual exclusion (120s TTL heartbeat), 9p-friendly remote HEAD probing, incremental AST decomposition with 40%–90% cache reuse, breaking normative shift alerting, downstream hybrid regression gating, HMAC-SHA256 authenticated webhooks, and append-only audit ledger accessible via `evolution-lab daemon`.

**Blocked by:** 14-scaffold-subsystem-and-snapshot-ingestion, 17-implement-cross-framework-comparator-and-drift-engine

Status: resolved

- [x] Implement atomic process lockfile protocol under `.harness-lab/daemon/daemon.lock` with heartbeat updates and automatic reclamation of stale locks after 120s TTL
- [x] Implement 9p-friendly remote HEAD probing via `git ls-remote --heads` with $O(1)$ cache short-circuiting when commit SHA is unchanged
- [x] Implement incremental file diffing and AST decomposition parity achieving 40%–90% component cache hit ratio
- [x] Implement normative keyword shift alerting and downstream hybrid regression gating against breaking upstream changes
- [x] Implement HMAC-SHA256 authenticated webhook dispatch and append-only JSON Lines audit ledger under `.harness-lab/daemon/audit-ledger.jsonl`
- [x] CLI command `evolution-lab daemon --config <path> [--poll-interval <sec>] [--once]` executes poll cycles and generates audit reports
- [x] Pass Stage 7 continuous drift monitoring daemon test suites with 100% green verification
