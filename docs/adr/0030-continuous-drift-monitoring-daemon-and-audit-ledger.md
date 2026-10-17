# Continuous Drift Monitoring Daemon and Append-Only Audit Ledger

**Status: accepted.**

The Universal Agent Harness Metamodel & Evolution Lab establishes a continuous drift monitoring daemon with atomic process mutual exclusion (120s TTL heartbeat), 9p-friendly remote HEAD probing, incremental file diffing with AST decomposition parity, RFC 2119 modality shift alerting, downstream hybrid regression gating, HMAC-SHA256 signed webhook dispatch, and an append-only operational audit ledger.

## Context and Decision

External agent frameworks and upstream skills repositories evolve continuously on public GitHub/GitLab branches. Manually polling multiple repositories, pulling updates, and re-running comparison matrices is inefficient and introduces delays in recognizing breaking upstream changes that invalidate downstream hybrid harnesses.

Automating this in CI and background daemon environments presents several operational constraints:
1. **Concurrency and Process Safety**: Multiple CI cron runs or background worker processes must not race or corrupt state. Stale processes (killed ungracefully) must not permanently lock the system.
2. **Filesystem Performance on 9p/WSL Mounts**: Repeatedly reading or statting local files on Windows/9p mounts during poll intervals induces severe CPU and disk I/O bottlenecks.
3. **Downstream Safety Invariants**: Upstream commits that weaken normative requirements (`MUST` -> `SHOULD`), alter tool signatures, or ablate guardrails must be caught before downstream production agents adopt them.
4. **Auditability & Webhook Security**: All poll operations, detected drift events, and outbound notifications must be cryptographically verifiable and recorded in an immutable audit trail.

We established:
1. **Atomic Mutual Exclusion & Heartbeat Protocol**:
   - `acquireDaemonLock`, `updateDaemonHeartbeat`, and `releaseDaemonLock` implement atomic process mutual exclusion using `DaemonLockfileSchema` (`lock:daemon:<pid>`, hostname, started_at, last_heartbeat, run_mode, heartbeat_ttl_seconds).
   - Reclaims orphaned or stale locks when `last_heartbeat` exceeds 120 seconds TTL, preventing deadlock.

2. **9p-Friendly Remote Head Probing & Cache Short-Circuiting**:
   - Probes upstream repositories using lightweight remote ref inspection (`git ls-remote --heads`) without pulling files or reading the filesystem.
   - If the remote HEAD SHA matches the indexed snapshot SHA, the poll cycle short-circuits in $O(1)$ time with zero local disk I/O.

3. **Incremental File Diffing & AST Decomposition Parity**:
   - Computes added, modified, and deleted file paths.
   - Re-parses only modified files, reusing cached AST components for untouched files.
   - Preserves 100% component count and schema validity relative to full re-parsing while achieving a 40%–90% component cache reuse ratio.

4. **Normative Modality Shift & Regression Gating**:
   - Classifies RFC 2119 keyword shifts (`strengthened`, `weakened`, `added`, `removed`, `altered`).
   - Weakening of policy or contract requirements immediately elevates alert severity to `ALERT` or `CRITICAL` (`is_breaking: true`).
   - Evaluates downstream hybrid impact: marks hybrid configurations as broken if safety invariant scores degrade or fatal invariants fail.

5. **HMAC-SHA256 Webhook Authentication & Audit Ledger**:
   - Signs all outbound alert webhooks with HMAC-SHA256 signatures (`sha256=<hex_digest>`).
   - Appends every poll cycle, whether short-circuited or active, to an append-only JSON Lines ledger (`AuditLedgerEntrySchema`).

## Considered Options

- **Naive Polling with Full Clones Every Cycle**: Rejected. Slogs 9p mounts, consumes immense network bandwidth, and exhausts rate limits.
- **Unauthenticated Webhooks**: Rejected. Vulnerable to spoofing, message tampering, and replay attacks.
- **Ignoring Downstream Hybrids During Upstream Polling**: Rejected. Silent upstream changes would deploy broken hybrid harnesses to production environments.

## Consequences

- Continuous monitoring runs unattended in CI crons or local daemons without resource exhaustion.
- Downstream hybrid harnesses are automatically protected against breaking upstream changes.
- Operational actions are 100% auditable via the append-only ledger.
