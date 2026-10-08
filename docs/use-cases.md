# Ariadne Canonical Use Cases Guide (Profile D)

> **Audience**: Autonomous AI coding agents, software engineering teams, and code reviewers.  
> **Repository**: [`ariadne-reasoning`](https://github.com/elchupanebrej/ariadne)  
> **Governance**: [ADR 0018: Epistemic Focus and Host-Owned Operations](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md) · [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)

---

## 1. Executive Summary & Selection Matrix

Ariadne is a focused epistemic graph and reasoning layer for autonomous agents and engineers. It maintains an append-only directed acyclic graph (DAG) of propositions, empirical observations, causal hypotheses, evidentiary receipts, architectural transformations, and locked engineering decisions.

In **Profile D (Dual Focus)**, Ariadne acts as both:
1. **An epistemic compass for autonomous AI agents**, steering them away from common generative failure modes (such as guessing, hallucinating causal links, shotgun debugging, or leaving behind permanent migration debt).
2. **A deterministic audit surface for human engineers**, presenting a structured, replayable trail of claims, falsification tests, and empirical receipts rather than an impenetrable 50,000-token LLM conversational transcript.

### The Five Canonical Use Cases

The following five canonical use cases target the most prevalent and costly failure modes of autonomous coding agents across the software engineering lifecycle:

| ID | Canonical Use Case | Lifecycle Phase | Primary Operations | Target Node Types | Raw LLM Blind Spot | Ariadne Protective Invariant | Minimum Evidentiary Rung |
|---|---|---|---|---|---|---|---|
| **[UC-01](#uc-01-root-cause-diagnosis-of-intermittent-concurrency-flakes)** | **Root-Cause Diagnosis of Intermittent Concurrency Flakes** | Debugging / Diagnosis | Op 10 (Frame)<br>Op 20 (Diagnose)<br>Op 70 (Dynamics)<br>Op 90 (Validate) | `FRAME`, `OBS`, `HYP`, `EVDREQ`, `EVD`, `CAN`, `DEC` | Premature action on unverified causal hypotheses; shotgun timeout bumping; lucky single pass commits | Differential diagnosis DAG, explicit hypothesis falsification predicates, Rung 6 regression test seams | Rung 6 (Automated Integration Regression Seam) |
| **[UC-02](#uc-02-architectural-contradiction-resolution-via-separation-principles)** | **Architectural Contradiction Resolution via Separation Principles** | System Architecture | Op 10 (Frame)<br>Op 30 (Transform)<br>Op 40 (Explore)<br>Op 80 (Value) | `FRAME`, `CTR`, `TRF`, `CAN`, `VAL-SELECT`, `DEC` | Suboptimal compromise on contradictions (e.g. naive polling or arbitrary dirty caching); premature infrastructure bloat | TRIZ Separation Principles, Separation Diversity Rule ($\ge 3$ distinct principles), non-compensatory filtering | Rung 7 (Realistic Load / Benchmark Seam) |
| **[UC-03](#uc-03-zero-downtime-state-evolution-with-decommissioning-contracts)** | **Zero-Downtime State Evolution with Decommissioning Contracts** | Refactoring & Migrations | Op 10 (Frame)<br>Op 60 (Dependencies)<br>Op 90 (Validate) | `FRAME`, `DEP`, `CAN`, `TRANS`, `EVDREQ`, `EVD`, `DEC` | Big-bang breaking schema changes; abandoned dual-write shims and permanent migration debt | 6-state `TRANS` lifecycle progression, mandatory retirement predicates & cleanup verification tests | Rung 6 (Dual-Write Seam) & Rung 7 (Load) |
| **[UC-04](#uc-04-source-bound-evidence-freshness--invalidation-in-branch-work)** | **Source-Bound Evidence Freshness & Invalidation in Branch Work** | Collaborative / Multi-Agent | Op 50 (Knowledge)<br>Op 90 (Validate)<br>`freshness`<br>`merge` | `EVD`, `DEC`, `freshness`, `merge` | Stale assumption amnesia; building new features on top of broken premises after parallel file edits | Cryptographic SHA-256 source file content digest tracking, preflight `ariadne freshness`, Causal Quarantine | Rung 6 (Automated Integration Test) |
| **[UC-05](#uc-05-pre-commit-epistemic-quality-gate--false-rigor-defense)** | **Pre-Commit Epistemic Quality Gate & False Rigor Defense** | Verification & CI | Op 80 (Value)<br>Op 90 (Validate)<br>`gate` | `CLM`, `EVDREQ`, `EVD`, `DEC`, `gate` | Mock-based false sense of security; trivial mocked unit tests declaring distributed SLAs verified | Deterministic `Claim-Class Compatibility Gate` enforcing minimum Evidentiary Ladder rungs | Enforced by Claim Class (Rung 7 for Throughput & Latency) |

### Lifecycle Flow

These use cases naturally interconnect across the lifecycle of software systems:

```mermaid
flowchart LR
    UC1["UC-01: Diagnose Flake\n(Root-cause Heisenbug)"] --> UC2["UC-02: Resolve Contradiction\n(TRIZ Separation Principles)"]
    UC2 --> UC3["UC-03: Safe Migration\n(Decommissioning Contract)"]
    UC3 --> UC4["UC-04: Freshness & Merge\n(Source Digest Tracking)"]
    UC4 --> UC5["UC-05: Pre-Commit Gate\n(False Rigor Defense)"]

    classDef proc fill:#1e293b,stroke:#3b82f6,stroke-width:2px,color:#f8fafc;
    class UC1,UC2,UC3,UC4,UC5 proc;
```

---

## UC-01: Root-Cause Diagnosis of Intermittent Concurrency Flakes

### 1. Motivation, Problem Context & Personas

- **Developer / Agent Personas**:
  - *Autonomous Diagnostician Agent*: Tasked with investigating and resolving non-deterministic test failures in CI or background queue processors.
  - *Staff Reviewer / Reliability Engineer*: Audits agent pull requests to ensure intermittent Heisenbugs are genuinely understood and eliminated rather than swept under the rug.
- **Problem Context**:
  In a high-throughput Node.js/TypeScript service using PostgreSQL connection pooling, integration tests intermittently fail with `ConnectionPoolTimeoutError` (~5% failure rate under concurrency). The failure cannot be reproduced with a single local test run.

### 2. Raw LLM Blind Spots & Systemic Failure Modes

Without an epistemic substrate, raw LLM agents suffer from **Premature Action on Unverified Causal Hypotheses**:
1. **Shotgun Timeout Bumping**: The agent reads the error stack trace, assumes the database is simply "too slow", and increases `connectionTimeoutMillis` from 5,000ms to 30,000ms.
2. **Lucky Pass Illusion**: The agent reruns `npm test` once. Because the flakiness is 5%, the single run passes. The agent declares victory and commits: `"Fix database timeout in worker"`.
3. **Catastrophic Production Impact**: The actual underlying bug—an unhandled exception in an async branch failing to call `client.release()`—now takes 30 seconds instead of 5 to exhaust the pool, turning brief intermittent glitches into cascading, cluster-wide outages.

### 3. Epistemic Graph Model

Ariadne constructs a differential diagnosis DAG where competing hypotheses must be explicitly generated and subjected to falsification tests before any code change is permitted:

```mermaid
flowchart TD
    FRAME1["FRAME-POOL-LEAK\nPool Safety Invariant"] --> OBS1["OBS-POOL-LEAK\nCI ConnectionPoolTimeoutError (~5%)"]
    OBS1 --> HYP1["HYP-POOL-LEAK-1\nDB Server Latency Spike\n[FALSIFIED]"]
    OBS1 --> HYP2["HYP-POOL-LEAK-2\nClient Connection Leak in Error Path\n[SUPPORTED]"]

    HYP1 -.-> EVD1["EVD-01 (Rung 6)\nDB p99 = 4.2ms during pool stall\n(falsifies HYP-POOL-LEAK-1)"]
    HYP2 --> EVD2["EVD-02 (Rung 6)\nidleCount drops to 0 in error path\n(supports HYP-POOL-LEAK-2)"]

    HYP2 --> CAN1["CAN-POOL-FIX\nScoped try...finally release seam"]
    CAN1 --> EVD3["EVD-03 (Rung 6)\n1,000 error cycles: 0 leaked handles\n(supports CAN-POOL-FIX)"]
    CAN1 --> DEC1["DEC-POOL-FIX\nAdopt Scoped Release Seam"]

    classDef falsified fill:#991b1b,stroke:#ef4444,stroke-width:2px,color:#fff;
    classDef supported fill:#166534,stroke:#22c55e,stroke-width:2px,color:#fff;
    classDef invariant fill:#1e3a8a,stroke:#3b82f6,stroke-width:2px,color:#fff;
    class HYP1,EVD1 falsified;
    class HYP2,EVD2,CAN1,EVD3,DEC1 supported;
    class FRAME1 invariant;
```

### 4. Step-by-Step CLI Command Walkthrough

#### Step 4.1: Scaffold the Diagnostic Pattern (Ergonomic Macro)

Instead of hand-crafting 4 nodes and 3 edges, use the macro scaffolder:

```bash
# Initialize Ariadne if not already present
ariadne init

# Scaffold FRAME, OBS, and two competing HYP nodes in one call
ariadne template diagnose --id POOL-LEAK \
  --title "PostgreSQL Connection Pool Exhaustion" \
  --statement "Pool must never exhaust under steady-state or error-recovery workloads."
```

*Output:*
```text
Scaffolded diagnostic pattern:
  FRAME: FRAME-POOL-LEAK (PostgreSQL Connection Pool Exhaustion)
  OBS:   OBS-POOL-LEAK
  HYP:   HYP-POOL-LEAK-1
  HYP:   HYP-POOL-LEAK-2
  Edges: FRAME-POOL-LEAK -> derived_from -> OBS-POOL-LEAK
         OBS-POOL-LEAK -> explained_by -> HYP-POOL-LEAK-1
         OBS-POOL-LEAK -> explained_by -> HYP-POOL-LEAK-2
```

#### Step 4.2: Define Discriminating Falsification Criteria

```bash
# Update hypotheses with concrete, testable falsification conditions
ariadne node update HYP-POOL-LEAK-1 \
  --statement "DB server latency spike causes client acquisition timeout." \
  --properties '{"falsification_condition": "Direct DB ping p99 latency remains under 10ms while acquisition times out."}'

ariadne node update HYP-POOL-LEAK-2 \
  --statement "Worker leaks client connection handle during unhandled error branches." \
  --properties '{"falsification_condition": "Active checked-out pool connections return to 0 after worker throws error."}'
```

#### Step 4.3: Execute Experiments & Submit Discriminating Evidence

The agent runs isolated diagnostic probes before writing production code:

```bash
# Probe 1: Check database server latency during stall
node scripts/check-db-latency.mjs
# Output: DB latency p99 is 4.2ms. DB server is completely healthy.

ariadne submit-evidence \
  --hypothesis HYP-POOL-LEAK-1 \
  --verdict FALSIFIED \
  --rung 6 \
  --statement "DB round-trip p99 latency is 4.2ms during pool exhaustion; falsifies server latency spike." \
  --source-path scripts/check-db-latency.mjs

# Probe 2: Reproduce error-handling path
node scripts/reproduce-error-leak.mjs
# Output: pool.idleCount dropped from 10 to 0 after 10 error jobs. Handles leaked!

ariadne submit-evidence \
  --hypothesis HYP-POOL-LEAK-2 \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "idleCount drops to 0 after worker throws unhandled error; confirms handle leak." \
  --source-path scripts/reproduce-error-leak.mjs
```

#### Step 4.4: Formulate Candidate Fix & Verify with Regression Test

```bash
# Propose structural candidate fix
ariadne node create --type CAN --id CAN-POOL-FIX --provenance PROPOSED \
  --statement "Enclose worker client acquisition in try...finally block ensuring client.release()."
ariadne edge create --from HYP-POOL-LEAK-2 --to CAN-POOL-FIX --relation addressed_by

# Implement the fix in worker code, then run the 1,000-cycle stress test
npm test test/worker-connection-leak.test.ts

# Submit regression verification evidence
ariadne submit-evidence \
  --candidate CAN-POOL-FIX \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "1,000 error iterations completed with 0 leaked connections." \
  --source-path test/worker-connection-leak.test.ts

# Lock engineering decision
ariadne node create --type DEC --id DEC-POOL-FIX --provenance DECIDED \
  --statement "Adopt CAN-POOL-FIX scoped try...finally release seam."
ariadne edge create --from CAN-POOL-FIX --to DEC-POOL-FIX --relation resolved_by

# Verify quality gate
ariadne gate strict-green
```

### 5. Human Review Checklist & Audit Surface

- **Inspection View**: Run `ariadne report FRAME-POOL-LEAK` or `ariadne status FRAME-POOL-LEAK` to view the structured DAG report.
- **Reviewer Checklist**:
  1. [ ] Did the agent refrain from modifying application code before falsifying competing hypotheses (`EVD-01`, `EVD-02`)?
  2. [ ] Does `EVD-03` point to a reproducible test harness run (`test/worker-connection-leak.test.ts`) with a non-zero iteration count rather than a single run?
  3. [ ] Are the timeout configuration settings left intact rather than artificially inflated?

---

## UC-02: Architectural Contradiction Resolution via Separation Principles

### 1. Motivation, Problem Context & Personas

- **Developer / Agent Personas**:
  - *System Architect Agent*: Formulates technical architectures when facing incompatible performance, security, or consistency constraints.
  - *Principal Engineer*: Evaluates proposed designs to ensure the system does not accumulate hidden operational baggage or broken consistency guarantees.
- **Problem Context**:
  A financial analytics dashboard requires sub-50ms query latency on live telemetry streams while maintaining strict monotonicity across tenant billing aggregates (zero dirty reads, zero double-debit anomalies).

### 2. Raw LLM Blind Spots & Systemic Failure Modes

When faced with conflicting engineering parameters, raw LLM agents demonstrate **Suboptimal Compromise and Premature Bloat**:
1. **Naive Caching Compromise**: The agent introduces an in-memory cache with a 2-second TTL. Queries become fast (10ms), but billing aggregates read stale balances, causing duplicate withdrawals and ledger mismatch.
2. **Synchronous Locking Bottleneck**: When corrected about the race condition, the agent introduces pessimistic distributed locks. Latency degrades to 1,200ms under load, breaking the sub-50ms SLA.
3. **Unjustified Infrastructure Bloat**: If pushed further, the agent suggests adding a complex Apache Kafka and Redis cluster for a service processing only 200 requests per second.

### 3. Epistemic Graph Model

Ariadne applies the **Separation Diversity Rule** (mandating exploration of $\ge 3$ distinct TRIZ separation principles) to find solutions that resolve the contradiction without compromise:

```mermaid
flowchart TD
    FRAME2["FRAME-TELEMETRY\nAnalytics Latency & Consistency"] --> CTR1["CTR-01 (Technical Contradiction)\nFast Queries (&lt;50ms) vs Strict Monotonicity"]
    CTR1 --> TRF1["TRF-TIME: Separation in Time\n(Snapshot isolation + interval micro-batches)"]
    CTR1 --> TRF2["TRF-SPACE: Separation in Space / Ownership\n(CQRS: append log + read projection)"]
    CTR1 --> TRF3["TRF-COND: Separation by Condition\n(Sync debit check, async CDC stream)"]
    CTR1 --> TRF4["TRF-SCALE: Separation by System Scale\n(Macro tenant budget, micro transaction check)"]

    TRF2 --> CAN2["CAN-MVCC-CDC\nIn-memory MVCC projection updated via Postgres WAL (CDC)"]
    CAN2 --> VAL1["VAL-SELECT-01\nNon-compensatory Evaluation:\np99 = 12ms, 0 stale reads"]
    VAL1 --> DEC2["DEC-ADOPT-MVCC\nAdopt MVCC WAL Streaming Architecture"]

    classDef ctr fill:#c2410c,stroke:#f97316,stroke-width:2px,color:#fff;
    classDef can fill:#166534,stroke:#22c55e,stroke-width:2px,color:#fff;
    class CTR1 ctr;
    class CAN2,VAL1,DEC2 can;
```

### 4. Step-by-Step CLI Command Walkthrough

#### Step 4.1: Scaffold Contradiction and Separation Principles (Ergonomic Macro)

```bash
# Scaffold CTR node, 4 TRIZ separation principles, and candidate stubs in one call
ariadne template contradict --id TELEMETRY \
  --title "Fast Queries vs Strict Monotonicity" \
  --statement "Improving query latency via caching degrades billing aggregate consistency."
```

*Output:*
```text
Scaffolded contradiction pattern:
  CTR: CTR-TELEMETRY (Fast Queries vs Strict Monotonicity)
  TRF: TRF-TELEMETRY-TIME, TRF-TELEMETRY-SPACE, TRF-TELEMETRY-COND, TRF-TELEMETRY-SCALE
  CAN: CAN-TELEMETRY-TIME, CAN-TELEMETRY-SPACE, CAN-TELEMETRY-COND, CAN-TELEMETRY-SCALE
```

#### Step 4.2: Register Conflicting Engineering Parameters

```bash
ariadne node update CTR-TELEMETRY \
  --properties '{
    "conflict_parameters": {
      "improving": "query_read_latency",
      "worsening": "billing_monotonic_consistency"
    }
  }'
```

#### Step 4.3: Detail Candidate Mechanisms

The agent elaborates the top structural candidate under `TRF-TELEMETRY-SPACE` (CQRS / State Ownership separation):

```bash
ariadne node update CAN-TELEMETRY-SPACE \
  --title "In-memory MVCC Projection via WAL Streaming" \
  --statement "Serve telemetry queries from an in-memory MVCC projection updated via Postgres logical replication (CDC), while billing transactions execute synchronously on the primary database."
```

#### Step 4.4: Perform Non-Compensatory Evaluation & Decision Locking

Non-compensatory evaluation mandates that a candidate must pass all hard constraints—scoring high on latency cannot compensate for even 0.01% billing inaccuracy:

```bash
# Record benchmark evaluation
ariadne node create --type VAL-SELECT --id VAL-01 --provenance DERIVED \
  --statement "CAN-TELEMETRY-SPACE eliminates the contradiction: p99 read latency is 12ms, and billing monotonicity violations remain at exactly 0 across 500,000 transactions."
ariadne edge create --from CAN-TELEMETRY-SPACE --to VAL-01 --relation evaluated_by

# Lock architectural decision
ariadne node create --type DEC --id DEC-02 --provenance DECIDED \
  --statement "Adopt CAN-TELEMETRY-SPACE MVCC WAL streaming architecture."
ariadne edge create --from VAL-01 --to DEC-02 --relation resolved_by

# Validate gate compliance
ariadne gate strict-green
```

### 5. Human Review Checklist & Audit Surface

- **Inspection View**: Run `ariadne report CTR-TELEMETRY` to examine all four separation branches.
- **Reviewer Checklist**:
  1. [ ] Did the agent explore at least three distinct TRIZ separation principles (e.g. Time, Space, Condition) rather than fixating on the first compromise?
  2. [ ] Does the chosen architecture eliminate the trade-off without introducing external unmanaged operational dependencies?
  3. [ ] Are both parameters (latency < 50ms and zero dirty billing reads) verified by benchmark evidence?

---

## UC-03: Zero-Downtime State Evolution with Decommissioning Contracts

### 1. Motivation, Problem Context & Personas

- **Developer / Agent Personas**:
  - *Migration Engineer Agent*: Executes schema refactorings, API version evolutions, and data migrations in production environments.
  - *Site Reliability Engineer (SRE)*: Ensures that no code change risks downtime, dropped connections, or abandoned compatibility shims.
- **Problem Context**:
  A payment billing service needs to evolve `billing_address` from a flat unstructured string into a normalized JSON object (`{ street, city, country, postal_code }`) without taking down the service or dropping transactions.

### 2. Raw LLM Blind Spots & Systemic Failure Modes

Without transition governance, LLMs fall victim to **Big-Bang Breaking Migrations and Permanent Migration Debt**:
1. **Big-Bang Column Alteration**: The agent generates a single migration script that drops the old column and creates the new column, deploying it simultaneously with new API handlers. During Kubernetes rolling deployments, old pods crash trying to read the new schema, and new pods fail when reading unmigrated rows.
2. **Abandoned Dual-Write Shims**: When instructed to avoid big-bang migrations, the agent adds fallback code (`if (row.old_column) ...`) but leaves no retirement date, no cleanup tests, and no verification receipts. Six months later, the codebase is littered with dozens of unmaintainable legacy shims.

### 3. Epistemic Graph Model

Ariadne models migrations as a formal 6-state `TRANS` lifecycle: `PROPOSED` $\rightarrow$ `EXPANDED` $\rightarrow$ `DUAL_RUNNING` $\rightarrow$ `MIGRATING` $\rightarrow$ `CONTRACTED` $\rightarrow$ `RETIRED`. Transitioning to `RETIRED` strictly requires a verified empirical evidence receipt matching a pre-declared `cleanup_verification_test`:

```mermaid
flowchart TD
    FRAME3["FRAME-MIGRATION\nBilling Address Evolution"] --> TRANS1["TRANS-BILLING-ADDR (PROPOSED)\nExpand-Contract with Decommissioning Contract"]
    TRANS1 --> CAN1["CAN-STRUCTURED-ADDR\nNormalized JSON Address Model"]
    
    TRANS1 -.->|"advance to EXPANDED"| S1["State: EXPANDED\nNew nullable column added"]
    S1 -.->|"advance to DUAL_RUNNING"| S2["State: DUAL_RUNNING\nDual writes verified via EVD-01"]
    S2 -.->|"advance to MIGRATING"| S3["State: MIGRATING\nHistorical backfill executed"]
    S3 -.->|"advance to CONTRACTED"| S4["State: CONTRACTED\nReads switched to new column"]
    S4 -.->|"advance to RETIRED"| S5["State: RETIRED\nCleanup test verified via EVD-02"]

    EVDREQ1["EVDREQ-01 (Rung 6)\nDual-write synchronization test"] --> EVD1["EVD-01\n50,000 writes synchronized (0 divergence)"]
    EVD1 -.-> S2

    EVDREQ2["EVDREQ-02 (Rung 6)\nCleanup verification test"] --> EVD2["EVD-02\n0 queries on legacy column for 48h"]
    EVD2 -.-> S5

    S5 --> DEC3["DEC-DROP-LEGACY\nDrop legacy column safely"]

    classDef trans fill:#0369a1,stroke:#0ea5e9,stroke-width:2px,color:#fff;
    classDef supported fill:#166534,stroke:#22c55e,stroke-width:2px,color:#fff;
    class TRANS1,S1,S2,S3,S4,S5 trans;
    class EVD1,EVD2,DEC3 supported;
```

### 4. Step-by-Step CLI Command Walkthrough

#### Step 4.1: Scaffold the Transition with Decommissioning Contract (Ergonomic Macro)

```bash
# Scaffold TRANS node with mandatory decommissioning contract fields
ariadne template transition --id BILLING-ADDR \
  --target CAN-structured-address \
  --title "Expand-Contract Structured Billing Address" \
  --statement "Migrate billing_address string to normalized object without downtime." \
  --owner "billing-team" \
  --predicate "legacy_column_readers == 0 && migration_backfill_progress == 1.0" \
  --deadline "2026-11-01T00:00:00Z" \
  --test "npm run test:cleanup-billing-address"
```

*Output:*
```text
Scaffolded transition pattern:
  TRANS:  TRANS-BILLING-ADDR (Expand-Contract Structured Billing Address)
  Target: CAN-structured-address
  Owner:  billing-team
  Retirement Predicate: legacy_column_readers == 0 && migration_backfill_progress == 1.0
  Expiration Deadline:  2026-11-01T00:00:00Z
  Cleanup Verification: npm run test:cleanup-billing-address
  Edge:   TRANS-BILLING-ADDR -> depends_on -> CAN-structured-address
```

#### Step 4.2: Step 1 $\rightarrow$ Step 2: Advance to EXPANDED

The agent adds the new nullable column in a backwards-compatible migration:

```bash
ariadne transition advance TRANS-BILLING-ADDR \
  --to EXPANDED \
  --receipt '{"phase": "schema_expanded", "new_column": "billing_address_v2", "nullable": true}'
```

#### Step 4.3: Step 2 $\rightarrow$ Step 3: Verify Dual-Writing & Advance to DUAL_RUNNING

Both columns are written in parallel. Before advancing, an integration test proves write synchronization:

```bash
# Run dual-write verification test
npm test test/migrations/dual-write.test.ts

# Submit empirical receipt
ariadne submit-evidence \
  --transition TRANS-BILLING-ADDR \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "50,000 writes dual-written with 100% digest match across old and new columns." \
  --source-path test/migrations/dual-write.test.ts

# Advance state
ariadne transition advance TRANS-BILLING-ADDR \
  --to DUAL_RUNNING \
  --receipt '{"verified_writes": 50000, "parity_failures": 0}'
```

#### Step 4.4: Step 3 $\rightarrow$ Step 4: Backfill Historical Data & Advance to MIGRATING

```bash
# Backfill background worker migrates historical records
ariadne transition advance TRANS-BILLING-ADDR \
  --to MIGRATING \
  --receipt '{"backfilled_rows": 1450000, "progress": 1.0, "backfill_status": "complete"}'
```

#### Step 4.5: Step 4 $\rightarrow$ Step 5: Switch Reads & Advance to CONTRACTED

All application reads are switched to the structured object:

```bash
ariadne transition advance TRANS-BILLING-ADDR \
  --to CONTRACTED \
  --receipt '{"read_traffic_cutover": "100%", "legacy_column_readers": 0}'
```

#### Step 4.6: Step 5 $\rightarrow$ Step 6: Verify Cleanup & Advance to RETIRED

> **Invariant Enforcement**: Attempting to advance to `RETIRED` without running the registered cleanup verification test fails with an `AriadneError: Retiring TRANS-BILLING-ADDR requires a verified empirical receipt matching cleanup_verification_test.`

```bash
# Execute the mandatory cleanup test
npm run test:cleanup-billing-address

# Submit empirical evidence
ariadne submit-evidence \
  --transition TRANS-BILLING-ADDR \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "0 active queries on legacy billing_address over 48h observation window." \
  --source-path test/migrations/verify-legacy-address-retired.test.ts

# Advance to RETIRED with the matching receipt
ariadne transition advance TRANS-BILLING-ADDR \
  --to RETIRED \
  --receipt '{"cleanup_verification_receipt": "npm run test:cleanup-billing-address", "verified": true}'
```

#### Step 4.7: Drop Legacy Column & Lock Decision

```bash
# Now that TRANS is officially RETIRED, the legacy column can safely be dropped
ariadne node create --type DEC --id DEC-DROP-LEGACY --provenance DECIDED \
  --statement "Drop legacy billing_address column and remove temporary dual-write adapter."
ariadne edge create --from TRANS-BILLING-ADDR --to DEC-DROP-LEGACY --relation resolved_by

# Final gate check
ariadne gate strict-green
```

### 5. Human Review Checklist & Audit Surface

- **Inspection View**: Run `ariadne report TRANS-BILLING-ADDR` to see all 6 atomic state transitions and accumulated JSON receipts.
- **Reviewer Checklist**:
  1. [ ] Does `TRANS-BILLING-ADDR` define an explicit `cleanup_verification_test` and `expiration_deadline`?
  2. [ ] Did the transition advance monotonically through each state without skipping?
  3. [ ] Does the PR dropping the legacy column include evidence that `TRANS-BILLING-ADDR` has reached `RETIRED` status?

---

## UC-04: Source-Bound Evidence Freshness & Invalidation in Branch Work

### 1. Motivation, Problem Context & Personas

- **Developer / Agent Personas**:
  - *Feature Developer Agent*: Implements extensions in collaborative repositories across multiple sessions or parallel branches.
  - *Lead Maintainer / CI System*: Verifies that code landed across merged branches does not silently invalidate prior test assumptions.
- **Problem Context**:
  An agent implements a parser component (`src/parser.ts`) and proves RFC-8259 compliance with an integration test. Later, a teammate merges a pull request refactoring `src/parser.ts` to support token streaming. The agent resumes work in the next session to build a high-level tokenizer on top of the parser.

### 2. Raw LLM Blind Spots & Systemic Failure Modes

Without source tracking, LLM agents suffer from **Stale Assumption Amnesia**:
1. **Immutable Transcript Fallacy**: In the agent's context window or conversational transcript, the test passed (`test/parser.test.ts PASS`). The agent treats this past observation as an immutable universal truth.
2. **Blind Layering**: Even though `src/parser.ts` was modified on disk by the branch merge, the agent does not re-run the tests. It builds complex new tokenizer logic directly on top of broken parser semantics.
3. **Delayed Detection**: The regression is only caught days later when the entire repository fails in staging, making debugging ten times more expensive.

### 3. Epistemic Graph Model

Ariadne binds evidentiary claims to cryptographic SHA-256 digests of their underlying source files. When source files drift, Ariadne automatically marks dependent evidence and decisions as stale, placing them into **Causal Quarantine**:

```mermaid
flowchart TD
    EVD1["EVD-PARSER (SUPPORTED)\nParser passes RFC-8259 compliance\nBound: src/parser.ts@SHA-256(a1b2c3d4...)"] --> DEC1["DEC-PARSER\nAdopt JSON parser architecture"]
    DEC1 --> CAN2["CAN-TOKENIZER\nHigh-level streaming tokenizer"]

    FILE["Parallel Branch Merge:\nsrc/parser.ts modified\nNew Digest: SHA-256(f9e8d7c6...)"] -.-> FRESH["ariadne freshness\nDetects Content Digest Mismatch!"]
    FRESH --> QUARANTINE["Causal Quarantine:\nEVD-PARSER -> STALE\nDEC-PARSER -> POTENTIALLY_STALE\nBlocks Commits & Pre-commit Gate"]

    classDef valid fill:#166534,stroke:#22c55e,stroke-width:2px,color:#fff;
    classDef stale fill:#c2410c,stroke:#f97316,stroke-width:2px,color:#fff;
    class EVD1,DEC1,CAN2 valid;
    class FRESH,QUARANTINE stale;
```

### 4. Step-by-Step CLI Command Walkthrough

#### Step 4.1: Record Source-Bound Evidence

When submitting evidence, bind the exact source file path:

```bash
# Submit evidence bound to source file
ariadne submit-evidence \
  --candidate CAN-parser \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "Parser passes full RFC-8259 conformance suite." \
  --source-path src/parser.ts
```

Ariadne automatically calculates and records the SHA-256 digest of `src/parser.ts` inside `EVD-01.sources[0].content_digest`.

#### Step 4.2: Install Preflight Freshness Hook (Ergonomic Macro)

Generate a standalone pre-commit freshness script:

```bash
ariadne template freshness --output scripts/check-freshness.sh
```

*Output:*
```text
Generated pre-commit freshness check script at scripts/check-freshness.sh
```

#### Step 4.3: Simulate Source Drift & Detect Staleness

When `src/parser.ts` is edited (e.g. by a pull request or merge), running preflight freshness immediately detects the drift:

```bash
# Agent or pre-commit hook runs preflight check
ariadne freshness --assert-clean
```

*Output (Exit Code 1):*
```text
Source freshness assertion failed: 1 stale source obligation(s) detected.
  EVD-01 (src/parser.ts): content digest mismatch
```

#### Step 4.4: Revalidate & Clear Quarantine

The agent is forced to re-run the verification test against the modified file:

```bash
# Re-run integration test
npm test test/parser.test.ts

# Submit fresh evidence revalidating the claim with the new source digest
ariadne submit-evidence \
  --evidence EVD-01 \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "Revalidated: Parser passes conformance suite under streaming refactor." \
  --source-path src/parser.ts

# Re-run freshness check
ariadne freshness --assert-clean
```

*Output (Exit Code 0):*
```text
Clean: 0 stale source obligations detected.
```

### 5. Human Review Checklist & Audit Surface

- **Inspection View**: Run `ariadne freshness --assert-clean` in CI or pre-merge workflows.
- **Reviewer Checklist**:
  1. [ ] Does `ariadne freshness --assert-clean` exit with code 0 in the PR pipeline?
  2. [ ] Are all evidence nodes bound to the current HEAD commit digests?
  3. [ ] Have any previously stale decisions been explicitly revalidated with updated empirical receipts?

---

## UC-05: Pre-Commit Epistemic Quality Gate & False Rigor Defense

### 1. Motivation, Problem Context & Personas

- **Developer / Agent Personas**:
  - *Verification Agent*: Generates tests to confirm high-level system requirements and safety invariants.
  - *Release Engineer / Auditor*: Enforces strict quality gates before code is deployed to staging or production.
- **Problem Context**:
  A distributed queue service asserts the following throughput SLA: `"Payment queue sustains 5,000 req/s with p99 latency < 10ms under sustained load."`

### 2. Raw LLM Blind Spots & Systemic Failure Modes

Autonomous agents are notorious for **Mock-Based False Sense of Security**:
1. **Trivial Mock Rigor**: When tasked with writing a test for a high-concurrency throughput claim, the agent writes a unit test using `jest.mock('ioredis')`, mocking all network calls to resolve instantly with `{ success: true }`.
2. **Artificial 100% Coverage**: The mocked test runs in 8 milliseconds and yields 100% line coverage. The agent reports: *"Throughput SLA verified: 5,000 req/s with 0ms latency."*
3. **Catastrophic Outage**: Under real traffic, connection handshakes, TCP backpressure, and serialization overhead cause latency to skyrocket to 800ms, collapsing the queue.

### 3. Epistemic Graph Model

Ariadne implements a deterministic **Claim-Class Compatibility Gate** (`ariadne gate strict-green`). Each claim class mandates a minimum rung on the **Evidentiary Ladder**:

| Claim Class | Description | Minimum Evidentiary Rung Required | Prohibited Evidence Types |
|---|---|---|---|
| `Throughput & Latency` | High-volume SLAs and latency bounds | **Rung 7** (Realistic Load / Benchmark Seam) | Mocked unit tests, static assertions |
| `Concurrency Safety` | Race-condition and lock-free guarantees | **Rung 6** (Automated Integration Regression Seam) | Single unit test runs |
| `Zero Downtime` | Migration and backwards-compatibility | **Rung 6** (Dual-write seam) + **Rung 7** (Load) | Local schema parse checks |

```mermaid
flowchart TD
    CLM1["CLM-QUEUE-SLA\nThroughput &amp; Latency Claim:\n5,000 req/s at p99 &lt; 10ms"] --> EVDREQ1["EVDREQ-01 (Mandates Rung 7: Load Benchmark)"]
    EVDREQ1 --> EVD1["EVD-MOCK (Rung 4: Mocked Unit Test)\nMocked Redis worker passed in 8ms"]

    GATE["ariadne gate strict-green\n[Claim-Class Compatibility Gate]"]
    EVD1 -.-> GATE
    GATE ==> REJECT["GATE REJECTED (Exit Code 1):\nINCOMPATIBLE_EVIDENCE_METHOD\nClaim CLM-QUEUE-SLA requires Rung >= 7\nObserved Rung: 4 (Mocked Unit Test is prohibited)"]

    classDef rejected fill:#991b1b,stroke:#ef4444,stroke-width:2px,color:#fff;
    class REJECT rejected;
```

### 4. Step-by-Step CLI Command Walkthrough

#### Step 4.1: Register the Claim with its Strict Claim Class

```bash
ariadne node create --type CLM --id CLM-QUEUE-SLA --provenance PROPOSED \
  --statement "Payment queue sustains 5,000 req/s with p99 latency < 10ms." \
  --claim-class "Throughput & Latency"
```

#### Step 4.2: Agent Attempts Submitting Mocked Evidence (Rung 4)

```bash
# Agent naively submits a mocked unit test
ariadne submit-evidence \
  --claim CLM-QUEUE-SLA \
  --verdict SUPPORTED \
  --rung 4 \
  --statement "Mocked Redis worker passed 5,000 synthetic loop iterations." \
  --source-path test/queue.mock.test.ts
```

#### Step 4.3: Gate Rejection on Incompatible Evidence Method

```bash
# Run pre-commit epistemic quality gate
ariadne gate strict-green
```

*Output (Exit Code 1):*
```text
[GATE FAILED] strict-green: 1 violation(s) detected.
  - [INCOMPATIBLE_EVIDENCE_METHOD] Claim CLM-QUEUE-SLA of class 'Throughput & Latency'
    requires minimum Rung 7 (Realistic Load / Benchmark Seam).
    Observed Evidence EVD-01 has Rung 4 (Mocked Unit Test).
    Remediation: Execute an empirical load benchmark and submit Rung >= 7 evidence.
```

#### Step 4.4: Execute Real Benchmark & Submit Rung 7 Evidence

The agent is blocked by the gate until it executes an authentic benchmark:

```bash
# Run realistic synthetic load benchmark
k6 run benchmarks/queue-load.js > /tmp/k6-summary.json

# Submit compliant Rung 7 evidence
ariadne submit-evidence \
  --claim CLM-QUEUE-SLA \
  --verdict SUPPORTED \
  --rung 7 \
  --statement "k6 benchmark measured 5,200 req/s at p99 8.4ms over 10-minute sustained run." \
  --source-path benchmarks/queue-load.js

# Re-run quality gate
ariadne gate strict-green
```

*Output (Exit Code 0):*
```text
[GATE PASSED] strict-green: All claims satisfied by compatible evidentiary methods.
```

### 5. Human Review Checklist & Audit Surface

- **Inspection View**: Check CI output of `ariadne gate strict-green`.
- **Reviewer Checklist**:
  1. [ ] Did `ariadne gate strict-green` execute and pass in CI without override flags?
  2. [ ] Are claims in categories like Throughput, Latency, and Concurrency backed by authentic integration or benchmark evidence (Rungs 6–7)?
  3. [ ] Are benchmark scripts and source paths attached with reproducible invocation parameters?

---

## 3. Ergonomic CLI Reference

Ariadne provides high-level ergonomic commands that reduce agent token expenditure while enforcing all core epistemic invariants:

| Command | Category | Purpose | Typical Token Savings |
|---|---|---|---|
| `ariadne template diagnose` | Macro Scaffolder | Scaffolds `FRAME`, `OBS`, and 2 competing `HYP` nodes with `explained_by` edges | ~1,200 tokens |
| `ariadne template contradict` | Macro Scaffolder | Scaffolds `CTR`, 4 TRIZ separation principles (`TIME`, `SPACE`, `COND`, `SCALE`), and candidate stubs | ~1,800 tokens |
| `ariadne template transition` | Macro Scaffolder | Scaffolds `TRANS` node with decommissioning contract fields and target candidate stub | ~900 tokens |
| `ariadne template freshness` | Macro Scaffolder | Generates standalone pre-commit freshness script (`scripts/check-freshness.sh`) | ~600 tokens |
| `ariadne transition advance` | Lifecycle Helper | Atomically progresses a `TRANS` node through the 6-state lifecycle (`PROPOSED` $\rightarrow$ `RETIRED`) | Direct CLI safety |
| `ariadne freshness --assert-clean` | Preflight Hook | Verifies all evidence source file SHA-256 digests against current workspace; exits non-zero on drift | 0 false-green merges |
| `ariadne gate strict-green` | Quality Gate | Enforces Claim-Class Compatibility rules and blocks false rigor | CI regression guard |

---

## 4. The Evidentiary Ladder (Summary)

Ariadne structures evidence quality across 9 rungs (Rungs 0 to 8). Higher rungs provide higher empirical certainty:

| Rung | Level | Description | Example |
|---|---|---|---|
| **0** | Speculation | LLM assertion without source reference or measurement | Chat prompt statement |
| **1** | Authority | Documented reference or architectural standard | RFC doc, team wiki |
| **2** | Static Proof | Type check or static analysis pass | `tsc --noEmit`, ESLint pass |
| **3** | Isolated Logic | Pure unit test without I/O or mocking | Pure function unit test |
| **4** | Mocked Seam | Unit test with simulated external dependencies | `jest.mock('ioredis')` |
| **5** | Component Seam | In-memory integration test (e.g. SQLite in-memory) | In-memory repository test |
| **6** | Integration Seam | Real service / database integration regression test | Testcontainers Postgres test |
| **7** | Benchmark Seam | Realistic synthetic load, concurrency, or benchmark run | `k6` load test, JMH benchmark |
| **8** | Production Trace | Empirical observation from live telemetry | Datadog/Prometheus metric |

---

## 5. Next Steps & Agent Integration

1. **Agent Skill Invocation**: When using coding agents (Claude Code, Gemini CLI, Cursor, etc.), ensure `.agents/skills/ariadne/SKILL.md` is loaded.
2. **Pre-Commit Enforcement**: Install `scripts/check-freshness.sh` in `.git/hooks/pre-commit` to prevent committing on stale evidence.
3. **CI Pipeline Integration**: Add `ariadne gate strict-green` and `ariadne freshness --assert-clean` to your GitHub Actions or GitLab CI configuration.
