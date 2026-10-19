# 12: Continuous Assimilation State Lifecycle, Staging Isolation, and Talos 4-Gate Barrier

Status: ready-for-agent
Blocked by: 11-moirai-golden-path-reweaving

## What to build

Implement the transactional staging isolation engine, the 9-state Continuous Assimilation FSM (`IDLE` $\to$ `DETECTED` $\to$ `DIGESTING` $\to$ `DIFFING` $\to$ `AWAITING_ADJUDICATION` $\to$ `RE_WEAVING` $\to$ `VERIFYING` $\to$ `COMMITTED`), and the Talos 4-Gate Invariant Barrier. All assimilation mutations execute inside `.harness-lab/staging/<session-id>/` under concurrency control via `SessionManifestSchema` and TTL-based stale lock recovery. Before transition to `COMMITTED`, Talos executes the 4-gate verification suite: (1) Schema & AST Gate, (2) Kahn DAG & Context Chainability Gate, (3) B7 Autonomous Verification Suites (100% pass), and (4) Architecture Oracle & Shadow Benchmark. Verified states are promoted atomically via POSIX rename swap and Git plumbing commits; failed sessions trigger immediate, zero-residue rollback.

## Acceptance Criteria

- [ ] Implements the 9-state FSM transitions and persists state in `.harness-lab/staging/<session-id>/session.json`.
- [ ] Enforces TTL-based heartbeat locking and automatically clears stale orphaned locks.
- [ ] Talos 4-Gate Invariant Barrier executes all four non-compensatory oracles and issues signed `VerificationAttestation.json`.
- [ ] Successful runs perform atomic POSIX promotion and commit via Git plumbing (`write-tree`, `commit-tree`, `update-ref`).
- [ ] Any test or invariant failure immediately triggers `ROLLED_BACK`, leaving canonical directories untouched.
- [ ] Dual-linked Merkle provenance records are updated in `provenance.json` and physical `SKILL.md` frontmatter.
