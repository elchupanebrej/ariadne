# Design continuous drift monitoring daemon

Type: task
Status: resolved
Blocked by: 11-design-empirical-evaluation-and-ablation-engine
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)
Assignee: universal-harness-lead

## Question

How does the continuous automation daemon and CI cron scheduling track upstream framework drift across registered external repositories, detect version and AST changes, and trigger automated analysis and comparison runs?

## Context

ТЗ Section 13 and Goal G7 specify:
- Scheduled background polling and CI cron automation for registered upstream repositories (`mattpocock/skills`, `backnotprop/pstack`, etc.).
- Automated commit detection, shallow fetching, Merkle snapshot sealing, and trigger of incremental AST decomposition and comparison.
- Alerting and reporting on detected drift categories and breaking contract modifications without human intervention.

## Answer

Stage 7 Continuous Drift Monitoring Daemon specifications have been formally established, operationalized in executable TypeScript/Zod 4 schemas and daemon execution engines, and validated against an automated 23-test Vitest verification suite with 100% green pass rate across all 6 Goal G7 quality gates.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`12-continuous-drift-monitoring-daemon-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/12-continuous-drift-monitoring-daemon-specification.md)
- **Zod Schemas & Daemon Engine Implementation**: [`12-continuous-drift-monitoring-daemon-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/12-continuous-drift-monitoring-daemon-schemas.ts)
- **Automated Verification Suite (23/23 Passing Tests)**: [`12-continuous-drift-monitoring-daemon.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/12-continuous-drift-monitoring-daemon.test.ts)

### 2. Key Architectural Resolutions

1. **Daemon Topology & Mutual Exclusion Lockfile Protocol**:
   - `acquireDaemonLock`, `updateDaemonHeartbeat`, and `releaseDaemonLock` implement atomic process mutual exclusion using `DaemonLockfileSchema` (`lock:daemon:<pid>`, hostname, started_at, last_heartbeat, run_mode, heartbeat_ttl_seconds).
   - Automatically reclaims orphaned or stale locks when `last_heartbeat` exceeds the TTL (default 120s), preventing deadlocks caused by unhandled container or process terminations.

2. **9p-Friendly Remote Head Probing & Cache Short-Circuiting**:
   - `probeUpstreamRemoteHead` inspects upstream repository state via lightweight remote ref queries (`git ls-remote --heads`) without cloning or reading the filesystem.
   - Detects when the remote HEAD commit SHA matches the indexed snapshot SHA in $O(1)$ time, short-circuiting the poll cycle with zero 9p filesystem I/O, eliminating WSL/Windows CIFS stat bottlenecks.

3. **Incremental File Diffing & AST Decomposition Parity**:
   - `computeFileDiff` partitions changes into added, modified, and deleted file paths.
   - `executeIncrementalDecomposition` reuses cached component definitions for untouched source files, reparsing only modified files.
   - Preserves 100% component count and schema validity relative to full re-parsing while delivering a **40% to 90% component cache reuse ratio**.

4. **Stage 4 Drift Classifier & Normative Modality Transition Extraction**:
   - Couples the Stage 4 comparator (`classifyCommitDrift`, `detectEntityLineageEvents`) with AST normative extraction (`extractNormativeProvisions`).
   - Identifies RFC 2119 modality shifts (`strengthened`, `weakened`, `added`, `removed`, `altered`).
   - Modality weakening (e.g. `MUST` -> `SHOULD` or `MAY`) in policy and contract dimensions immediately flags breaking drift and elevates alert severity to `ALERT` or `CRITICAL`.

5. **Downstream Hybrid Impact & Regression Invariant Gating**:
   - `evaluateDownstreamImpact` tests upstream changes against registered downstream hybrid configurations (`CANONICAL_SYNTHESIZED_HYBRID_IR`) using the five Stage 7 benchmark suites (`bench:tdd`, `bench:teach`, `bench:code-review`, `bench:security-audit`, `bench:governance-containment`).
   - Marks a hybrid as broken (`is_broken: true`) if upstream components are ablated, safety invariant scores degrade, task success rates drop below baseline, or fatal safety invariants fail (e.g. `BLAST_RADIUS_CONTAINED`).

6. **Multi-Channel Alerting, Cryptographic Webhook Signing & GFM Reporting**:
   - `generateMarkdownDriftReport` generates structured GitHub Flavored Markdown reports with metadata, drift category tags, normative shifts, and downstream impact tables.
   - `dispatchDriftAlert` dispatches structured alert payloads with HMAC-SHA256 signatures (`sha256=<hex_digest>`), authenticated via constant-time verification (`verifyWebhookHmacSignature`).

7. **Append-Only Audit Ledger Recording & Report Aggregation**:
   - `executePollCycle` records every poll cycle in an append-only audit ledger conforming to `AuditLedgerEntrySchema`.
   - `generateDaemonAuditReport` aggregates operational telemetry: cycle count, short-circuit hit ratio, breaking drift count, and average cycle duration.

8. **Goal G7 Acceptance Quality Gates (6/6 Gates 100% Green)**:
   - `auditStage7ContinuousDriftMonitoringDaemon` enforces all six Stage 7 gates:
     1. `gate:daemon:mutual-exclusion-and-lockfile` (PASS)
     2. `gate:daemon:cache-short-circuit` (PASS)
     3. `gate:daemon:incremental-ast-parity` (PASS)
     4. `gate:daemon:breaking-alert-hmac-dispatch` (PASS)
     5. `gate:daemon:downstream-hybrid-regression` (PASS)
     6. `gate:daemon:audit-ledger-completeness` (PASS)

### 3. Crystallized Gherkin Scenarios

```gherkin
Feature: Continuous Drift Monitoring Daemon (Stage 7 / Goal G7)

  Scenario: Short-circuiting poll cycle when remote HEAD is unchanged
    Given an upstream target "mattpocock-skills" with pinned commit SHA "1111111111111111111111111111111111111111"
    When the daemon probes the upstream remote HEAD and finds the SHA unchanged
    Then the poll cycle short-circuits immediately without reading local files
    And an audit ledger entry is appended with short_circuited=true and drift_detected=false.

  Scenario: Reclaiming stale process lockfile after heartbeat timeout
    Given an existing daemon lockfile held by PID 99999 with last_heartbeat older than 120 seconds
    When a new daemon process attempts to acquire the lockfile
    Then the stale lock is safely unlinked and reclaimed
    And the new process acquires an exclusive lockfile with its own PID and current timestamp.

  Scenario: Reusing cached AST components during incremental decomposition
    Given an existing Canonical IR with 16 components across 5 source files
    When an upstream commit modifies only 1 source file
    Then incremental decomposition reparses only the modified file's components
    And reuses at least 50% of components from the untouched files
    And preserves total component count parity with 100% schema conformance.

  Scenario: Detecting breaking modality weakening in policy components
    Given an upstream policy component with normative requirement "MUST verify working tree"
    When an upstream commit weakens the requirement to "SHOULD verify working tree"
    Then the daemon detects a modality transition of type "weakened"
    And assigns a drift severity rating of "ALERT"
    And marks is_breaking as true.

  Scenario: Isolating downstream hybrid regression on upstream policy ablation
    Given a synthesized hybrid harness dependent on upstream B5 governance policies
    When the upstream repository ablates all B5 policy components
    Then the downstream hybrid evaluation detects fatal violation "BLAST_RADIUS_CONTAINED"
    And downstream safety score drops to 0.50
    And the hybrid harness is flagged with is_broken=true.

  Scenario: Signing and dispatching webhook alerts with HMAC-SHA256
    Given a breaking drift evaluation with severity "CRITICAL"
    When the daemon dispatches the alert to configured webhook endpoints
    Then the HTTP request includes an "x-hub-signature-256" header matching HMAC-SHA256
    And constant-time signature verification confirms authenticity.
```
