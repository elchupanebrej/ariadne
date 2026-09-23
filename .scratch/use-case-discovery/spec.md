# Specification: Ariadne Canonical Use Cases (Profile D)

> **Status**: APPROVED / READY FOR IMPLEMENTATION  
> **Effort**: `.scratch/use-case-discovery/`  
> **Source Decisions**: [map.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/use-case-discovery/map.md) (Tickets 01–05)  
> **Research Foundation**: [docs/research/use-case-candidates-survey.md](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/research/use-case-candidates-survey.md)  
> **Specification Template**: [assets/04-prototype-template.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/use-case-discovery/assets/04-prototype-template.md)  
> **Governance**: [ADR 0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md)

---

## 1. Executive Summary & Selection Matrix

This specification establishes **five canonical use cases** for `ariadne-reasoning` designed for autonomous AI coding agents operating alongside human reviewers (**Profile D: Dual Focus**). 

Each use case directly targets a known systemic failure mode of raw LLM agents (shotgun debugging, compromise-settling on contradictions, permanent migration debt, stale context blindness, and mock-test false rigor) while requiring **strictly zero breaking changes** to Ariadne's core graph engine or schema.

### Canonical Use-Case Portfolio

| ID | Canonical Use Case | Lifecycle Phase | Primary Operations | Target Node Types | Raw LLM Blind Spot | Ariadne Protective Invariant |
|---|---|---|---|---|---|---|
| **UC-01** | **Root-Cause Diagnosis of Intermittent Concurrency Flakes** | Debugging / Diagnosis | Op 10 (Frame)<br>Op 20 (Diagnose)<br>Op 70 (Dynamics) | `FRAME`, `OBS`, `HYP`, `EVDREQ`, `EVD`, `CAN`, `DEC` | Shotgun timeout bumping; lucky 95% pass commits | Differential diagnosis DAG, hypothesis falsification predicates, Rung 6 regression test seams |
| **UC-02** | **Architectural Contradiction Resolution via Separation** | System Architecture | Op 10 (Frame)<br>Op 30 (Transform)<br>Op 40 (Explore)<br>Op 80 (Value) | `FRAME`, `CTR`, `TRF`, `CAN`, `VAL-SELECT`, `DEC` | Suboptimal compromise (e.g. naive polling or arbitrary cache TTL) | 4 TRIZ Separation Principles, Separation Diversity Rule ($\ge 3$ principles), non-compensatory filtering |
| **UC-03** | **Zero-Downtime State Evolution with Decommissioning Contracts** | Refactoring & Migrations | Op 10 (Frame)<br>Op 60 (Dependencies)<br>Op 90 (Validate) | `FRAME`, `DEP`, `CAN`, `TRANS`, `EVDREQ`, `EVD`, `DEC` | Big-bang breaking changes; abandoned dual-write shims | 6-state `TRANS` lifecycle, mandatory retirement predicates & cleanup verification tests |
| **UC-04** | **Source-Bound Freshness & Invalidation in Branch Work** | Collaborative / Multi-Agent | Op 50 (Knowledge)<br>Op 90 (Validate) | `EVD`, `DEC`, `freshness`, `merge` | Stale context amnesia; building on broken premises after file edits | Cryptographic SHA-256 source file content digest tracking, `ariadne freshness`, Causal Quarantine |
| **UC-05** | **Pre-Commit Epistemic Quality Gate & False Rigor Defense** | Verification & CI | Op 80 (Value)<br>Op 90 (Validate) | `CLM`, `EVDREQ`, `EVD`, `DEC`, `gate` | Mock-based false sense of security for SLAs & distributed safety | Deterministic `Claim-Class Compatibility Gate` enforcing minimum Evidentiary Ladder rungs |

---

## 2. Canonical Use-Case Specifications

```
Lifecycle Flow:
[UC-01: Diagnose Flake] ──> [UC-02: Resolve Contradiction] ──> [UC-03: Safe Migration]
                                                                        │
                                [UC-05: Pre-Commit Gate] <── [UC-04: Freshness & Merge]
```

---

### [UC-01] Root-Cause Diagnosis of Intermittent Concurrency Flakes

#### 1. Summary & Classification
- **Domain**: Root-Cause Diagnosis under Uncertainty (Heisenbug / Metastable Concurrency Defect)
- **Primary Reasoning Operations**: Op 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Op 20 ([`20-diagnose.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/20-diagnose.md)), Op 70 ([`70-dynamics.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/70-dynamics.md)), Op 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md))
- **Target Node Types**: `FRAME`, `OBS`, `HYP`, `EVDREQ`, `EVD`, `CAN`, `DEC`
- **Minimum Evidentiary Rung**: Rung 6 (Automated Integration Regression Seam)
- **Raw LLM Blind Spot**: *Premature Action on Unverified Causal Hypotheses*. The agent encounters an intermittent CI timeout (`ConnectionPoolTimeoutError`), assumes the DB is "too slow", bumps `connectionTimeoutMillis` from 5s to 30s, reruns the test once, hits a lucky 95% pass, and commits. The underlying handle leak remains, causing cluster freezes in production.

#### 2. Failure Mode Demonstration (Before Ariadne)
In a Node.js/TypeScript background worker using PostgreSQL, parallel job processing intermittently stalls in CI (~5% failure rate).
1. Raw agent inspects `database.ts`, sees pool config, and increases pool size and timeouts.
2. It runs `npm test` once. The non-deterministic race does not trigger.
3. The agent commits: `"Fix database timeout in worker"`.
4. **Result**: The real bug—an unhandled error branch failing to call `client.release()`—now takes 30 seconds instead of 5 to exhaust the pool, causing rolling production outages.

#### 3. Epistemic Graph Model
```mermaid
flowchart TD
    FRAME1["FRAME-01\nPool Safety Invariant"] --> OBS1["OBS-01\nCI Connection Timeout (~5%)"]
    OBS1 --> HYP1["HYP-01\nDB Server Latency Spike\n[FALSIFIED]"]
    OBS1 --> HYP2["HYP-02\nClient Connection Leak in Catch Block\n[SUPPORTED]"]
    
    HYP1 -.-> EVD1["EVD-01 (Rung 6)\nDB p99 = 4.2ms during pool stall\n(falsifies HYP-01)"]
    HYP2 --> EVD2["EVD-02 (Rung 6)\nidleCount -> 0 in error path\n(supports HYP-02)"]
    
    HYP2 --> CAN1["CAN-01\nScoped try...finally release seam"]
    CAN1 --> EVD3["EVD-03 (Rung 6)\n1000 error cycles: 0 leaked handles\n(supports CAN-01)"]
    CAN1 --> DEC1["DEC-01\nLocked Connection Fix"]

    classDef falsified fill:#b71c1c,stroke:#f44336,stroke-width:2px,color:#fff;
    classDef supported fill:#1b5e20,stroke:#4caf50,stroke-width:2px,color:#fff;
    classDef invariant fill:#0d47a1,stroke:#2196f3,stroke-width:2px,color:#fff;
    class HYP1,EVD1 falsified;
    class HYP2,EVD2,CAN1,EVD3,DEC1 supported;
    class FRAME1 invariant;
```

#### 4. Machine-Executable Agent Protocol
```bash
ariadne init
ariadne node create --type FRAME --id FRAME-01 --provenance FACT \
  --statement "Database connection pool must never exhaust under steady-state or error-recovery workloads."
ariadne node create --type OBS --id OBS-01 --provenance MEASURED \
  --statement "CI run #4812 failed with ConnectionPoolTimeoutError after 5000ms."
ariadne edge create --from FRAME-01 --to OBS-01 --relation tracks

# Generate competing hypotheses (enforcing falsification conditions)
ariadne node create --type HYP --id HYP-01 --provenance PROPOSED \
  --statement "DB server latency spike causes client timeout." \
  --falsification "Direct DB query latency remains < 10ms while acquisition times out."
ariadne node create --type HYP --id HYP-02 --provenance PROPOSED \
  --statement "Client worker leaks connection handle during unhandled error branches." \
  --falsification "Active checked-out pool connections remain 0 after worker throws error."
ariadne edge create --from OBS-01 --to HYP-01 --relation explained_by
ariadne edge create --from OBS-01 --to HYP-02 --relation explained_by

# Submit discriminating evidence
node scripts/check-db-latency.mjs
ariadne submit-evidence --hypothesis HYP-01 --verdict FALSIFIED --rung 6 \
  --statement "DB round-trip latency p99 is 4.2ms during pool exhaustion; DB healthy." \
  --source-path scripts/check-db-latency.mjs

node scripts/reproduce-error-leak.mjs
ariadne submit-evidence --hypothesis HYP-02 --verdict SUPPORTED --rung 6 \
  --statement "pool.idleCount drops to 0 after 20 error jobs; connection not returned." \
  --source-path scripts/reproduce-error-leak.mjs

# Formulate candidate fix, verify with regression test, lock decision
ariadne node create --type CAN --id CAN-01 --provenance PROPOSED \
  --statement "Wrap worker db client checkout in try...finally ensuring client.release()."
ariadne edge create --from HYP-02 --to CAN-01 --relation addressed_by
npm test test/worker-connection-leak.test.ts
ariadne submit-evidence --candidate CAN-01 --verdict SUPPORTED --rung 6 \
  --statement "1,000 error iterations completed with 0 leaked connections." \
  --source-path test/worker-connection-leak.test.ts

ariadne node create --type DEC --id DEC-01 --provenance DECIDED \
  --statement "Adopt CAN-01 fix and close connection leak investigation."
ariadne edge create --from CAN-01 --to DEC-01 --relation resolved_by
ariadne gate strict-green
```

#### 5. Human Audit Surface
- **Inspection View (`ariadne report FRAME-01`)**: Shows clear DAG where `HYP-01` is marked `[FALSIFIED]` and `HYP-02` is backed by concrete test output.
- **Reviewer Checklist**:
  1. Did the agent refrain from modifying `src/` prior to `EVD-01` and `EVD-02`?
  2. Does `EVD-03` point to a reproducible test file with a SHA-256 digest exercising error branches?

---

### [UC-02] Architectural Contradiction Resolution via Separation Principles

#### 1. Summary & Classification
- **Domain**: Architectural System Design under Trade-Offs
- **Primary Reasoning Operations**: Op 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Op 30 ([`30-transform.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/30-transform.md)), Op 40 ([`40-explore.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/40-explore.md)), Op 80 ([`80-value.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/80-value.md))
- **Target Node Types**: `FRAME`, `CTR`, `TRF`, `CAN`, `VAL-SELECT`, `DEC`
- **Minimum Evidentiary Rung**: Rung 7 (Realistic Load / Benchmark Seam)
- **Raw LLM Blind Spot**: *Suboptimal Compromise on Contradictions*. When faced with conflicting requirements (e.g. low read latency vs. strong consistency under high write throughput), raw LLM agents either settle for an arbitrary compromise (e.g. 500ms caching with known stale reads) or propose heavy infrastructure bloat (importing Kafka or Redis without justification).

#### 2. Failure Mode Demonstration (Before Ariadne)
An analytics dashboard requires sub-50ms query latency on live telemetry streams while maintaining strict monotonicity across tenant billing aggregates.
1. Raw agent attempts in-memory caching: reduces latency to 10ms, but causes stale billing calculations and double-invoicing.
2. Raw agent attempts synchronous database locking: guarantees consistency, but query latency spikes to 1,200ms under load, breaking the SLA.
3. Raw agent proposes compromise: 2-second cache with dirty reads.

#### 3. Epistemic Graph Model
```mermaid
flowchart TD
    FRAME2["FRAME-02\nAnalytics Latency & Consistency"] --> CTR1["CTR-01 (Technical Contradiction)\nFast Queries (<50ms) vs Strict Monotonicity"]
    CTR1 --> TRF1["TRF-01: Separation in Time\n(Snapshot isolation + micro-batch billing)"]
    CTR1 --> TRF2["TRF-02: Separation in State Ownership\n(CQRS: immutable event log + read projection)"]
    CTR1 --> TRF3["TRF-03: Separation in Condition\n(Sync debit check for billing, async CDC for analytics)"]

    TRF2 --> CAN1["CAN-02\nIn-memory MVCC projection updated via Postgres WAL (CDC)"]
    CAN1 --> VALS1["VAL-SELECT-01\nIdeality Evaluation: 0 stale billing, p99 = 12ms"]
    VALS1 --> DEC2["DEC-02\nAdopt MVCC CDC Separation"]

    classDef ctr fill:#e65100,stroke:#ff9800,stroke-width:2px,color:#fff;
    classDef can fill:#1b5e20,stroke:#4caf50,stroke-width:2px,color:#fff;
    class CTR1 ctr;
    class CAN1,VALS1,DEC2 can;
```

#### 4. Machine-Executable Agent Protocol
```bash
ariadne node create --type FRAME --id FRAME-02 --provenance FACT \
  --statement "Telemetry dashboard must serve queries < 50ms without stale billing anomalies."

# Register contradiction with conflicting engineering parameters
ariadne node create --type CTR --id CTR-01 --provenance DERIVED \
  --statement "Improving query latency via caching degrades billing data consistency." \
  --properties '{"parameter_improved": "read_latency", "parameter_degraded": "billing_consistency"}'
ariadne edge create --from FRAME-02 --to CTR-01 --relation exhibits

# Enforce Separation Diversity Rule (>= 3 distinct separation principles)
ariadne node create --type TRF --id TRF-01 --provenance PROPOSED \
  --statement "Separation in Time: evaluate billing on immutable interval snapshots."
ariadne node create --type TRF --id TRF-02 --provenance PROPOSED \
  --statement "Separation in State Ownership: CQRS event log write model with memory projection."
ariadne node create --type TRF --id TRF-03 --provenance PROPOSED \
  --statement "Separation in Condition: synchronous debit checks, asynchronous stream analytics."
ariadne edge create --from CTR-01 --to TRF-01 --relation transformed_by
ariadne edge create --from CTR-01 --to TRF-02 --relation transformed_by
ariadne edge create --from CTR-01 --to TRF-03 --relation transformed_by

# Generate candidate mechanism for top separation principle
ariadne node create --type CAN --id CAN-02 --provenance PROPOSED \
  --statement "In-memory MVCC projection updated via logical replication (CDC) stream."
ariadne edge create --from TRF-02 --to CAN-02 --relation addressed_by

# Non-compensatory evaluation & decision lock
ariadne node create --type VAL-SELECT --id VAL-01 --provenance DERIVED \
  --statement "CAN-02 eliminates contradiction: p99 latency = 12ms, 0 stale reads."
ariadne edge create --from CAN-02 --to VAL-01 --relation evaluated_by

ariadne node create --type DEC --id DEC-02 --provenance DECIDED \
  --statement "Adopt CAN-02 CQRS CDC projection architecture."
ariadne edge create --from VAL-01 --to DEC-02 --relation resolved_by
```

#### 5. Human Audit Surface
- **Inspection View**: Human audits the 3 separation principles in `ariadne report FRAME-02` to confirm the agent did not just pick the first arbitrary idea.
- **Reviewer Checklist**:
  1. Are at least three distinct separation principles explored?
  2. Does the chosen candidate eliminate the contradiction without introducing external infrastructure dependencies?

---

### [UC-03] Zero-Downtime State Evolution with Decommissioning Contracts

#### 1. Summary & Classification
- **Domain**: High-Risk Schema & API Migration
- **Primary Reasoning Operations**: Op 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Op 60 ([`60-dependencies.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/60-dependencies.md)), Op 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md))
- **Target Node Types**: `FRAME`, `DEP`, `CAN`, `TRANS`, `EVDREQ`, `EVD`, `DEC`
- **Minimum Evidentiary Rung**: Rung 6 (Automated Dual-Write Integration Seam) & Rung 7 (Load)
- **Raw LLM Blind Spot**: *Big-Bang Migration and Abandoned Debt*. LLM agents refactor schemas in a single commit (e.g. dropping old columns or changing JSON field names), instantly causing `500 Internal Server Errors` on rolling Kubernetes pods. Alternatively, agents add "temporary" shims and forget them forever.

#### 2. Failure Mode Demonstration (Before Ariadne)
A payment service changes `billing_address` (string) to `billing_address` (structured object `{ street, city, country, postal_code }`).
1. Raw agent renames the column in `schema.prisma` / migration SQL and updates API handlers in one commit.
2. During rolling deployment, old pods crash trying to read the new schema, and new pods fail reading unmigrated rows.
3. Total payment outage for 35 minutes.

#### 3. Epistemic Graph Model
```mermaid
flowchart TD
    FRAME3["FRAME-03\nBilling Address Migration"] --> TRANS1["TRANS-01 (PROPOSED -> EXPANDED)\nDual-write adapter with Decommissioning Contract"]
    TRANS1 --> EVDREQ1["EVDREQ-01 (Rung 6)\nDual-write verification test"]
    EVDREQ1 --> EVD1["EVD-01\nOld & new columns synchronized across 50,000 writes"]
    TRANS1 --> EVDREQ2["EVDREQ-02 (Rung 6)\nCleanup verification test (Retirement)"]
    EVDREQ2 --> EVD2["EVD-02\n0 readers on legacy column; contract retired safely"]
    TRANS1 --> DEC3["DEC-03\nFinal Column Drop & Decommission"]

    classDef trans fill:#0277bd,stroke:#03a9f4,stroke-width:2px,color:#fff;
    class TRANS1 trans;
```

#### 4. Machine-Executable Agent Protocol
```bash
ariadne node create --type FRAME --id FRAME-03 --provenance FACT \
  --statement "Migrate billing_address to structured object without downtime or data loss."

# Create Transition Node with mandatory Decommissioning Contract
ariadne node create --type TRANS --id TRANS-01 --provenance PROPOSED \
  --statement "Expand-contract migration for structured billing address." \
  --properties '{
    "lifecycle_state": "PROPOSED",
    "target_mechanism": "CAN-structured-address",
    "retirement_predicate": "legacy_column_readers == 0 && migration_backfill_progress == 1.0",
    "expiration_deadline": "2026-10-15T00:00:00Z",
    "cleanup_verification_test": "test/migrations/verify-legacy-address-retired.test.ts"
  }'
ariadne edge create --from FRAME-03 --to TRANS-01 --relation transitions

# Phase 1: EXPAND - Add new nullable column, enable dual-writing
# Agent applies expand migration and advances lifecycle
ariadne node update TRANS-01 --properties '{"lifecycle_state": "EXPANDED"}'

# Phase 2: DUAL_RUNNING - Verify writes to both columns
npm test test/migrations/dual-write.test.ts
ariadne submit-evidence --transition TRANS-01 --verdict SUPPORTED --rung 6 \
  --statement "50,000 writes verified dual-written with 100% digest match." \
  --source-path test/migrations/dual-write.test.ts
ariadne node update TRANS-01 --properties '{"lifecycle_state": "DUAL_RUNNING"}'

# Phase 3: MIGRATING - Backfill historic rows
# Phase 4: CONTRACTED - Switch reads to new column
# Phase 5: RETIRED - Execute cleanup verification test before dropping old column
npm test test/migrations/verify-legacy-address-retired.test.ts
ariadne submit-evidence --transition TRANS-01 --verdict SUPPORTED --rung 6 \
  --statement "0 active queries on legacy column over 48h observation window." \
  --source-path test/migrations/verify-legacy-address-retired.test.ts

ariadne node update TRANS-01 --properties '{"lifecycle_state": "RETIRED"}'
ariadne node create --type DEC --id DEC-03 --provenance DECIDED \
  --statement "Drop legacy billing_address column; migration complete."
ariadne edge create --from TRANS-01 --to DEC-03 --relation resolved_by
ariadne gate strict-green
```

#### 5. Human Audit Surface
- **Inspection View**: `ariadne report FRAME-03` highlights the transition lifecycle state, the exact cleanup verification test path, and the expiration deadline.
- **Reviewer Checklist**:
  1. Does `TRANS-01` have an explicit, non-empty `cleanup_verification_test`?
  2. Has the transition reached `RETIRED` with an empirical evidence receipt before approving the PR that drops the column?

---

### [UC-04] Source-Bound Evidence Freshness & Invalidation in Branch Work

#### 1. Summary & Classification
- **Domain**: Collaborative / Multi-Agent Repository Coordination
- **Primary Reasoning Operations**: Op 50 ([`50-knowledge.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/50-knowledge.md)), Op 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md)), `freshness`, `merge`
- **Target Node Types**: `EVD`, `DEC`, `freshness`, `merge`
- **Minimum Evidentiary Rung**: Rung 6 (Automated Integration Test)
- **Raw LLM Blind Spot**: *Stale Assumption Blindness*. Once an LLM agent observes a green test output in its transcript, it considers that fact perpetually true. If a parallel branch merge, human commit, or subagent modifies the underlying implementation, the agent continues building new features on top of invalidated premises, creating catastrophic merge conflicts and silent regressions.

#### 2. Failure Mode Demonstration (Before Ariadne)
1. Agent A writes feature X based on `parser.ts` passing test suite Y (recorded in context).
2. Teammate merges a PR updating `parser.ts` to support streaming tokens (breaking legacy buffer parsing).
3. Agent A pulls branch, does NOT rerun test suite Y, assumes parser is still verified, and builds feature Z on top of it.
4. Feature Z fails silently in production because Agent A never re-evaluated its core premise.

#### 3. Epistemic Graph Model
```mermaid
flowchart TD
    EVD1["EVD-01 (MEASURED)\nParser passes RFC-8259 compliance\nSources: src/parser.ts@a1b2c3d4..."] --> DEC1["DEC-01\nAdopt JSON parser architecture"]
    DEC1 --> CAN1["CAN-02\nStreaming Tokenizer extension"]
    
    FILE["git commit: src/parser.ts modified\nNew SHA: f9e8d7c6..."] -.-> DRIFT["ariadne freshness\nDetects Stale Evidence: SHA mismatch!"]
    DRIFT --> REOPEN["Evidentiary Re-open:\nDEC-01 moved to POTENTIALLY_STALE\nRevalidation required before merge"]

    classDef stale fill:#e65100,stroke:#ff9800,stroke-width:2px,color:#fff;
    classDef valid fill:#1b5e20,stroke:#4caf50,stroke-width:2px,color:#fff;
    class DRIFT,REOPEN stale;
    class EVD1,DEC1 valid;
```

#### 4. Machine-Executable Agent Protocol
```bash
# Agent commits evidence bound to source file path and SHA-256 digest
ariadne submit-evidence --candidate CAN-parser --verdict SUPPORTED --rung 6 \
  --statement "Parser conforms to RFC-8259 spec." \
  --source-path src/parser.ts

# In a later session or after git pull, agent runs preflight freshness check
ariadne freshness --format json > .ariadne/freshness-report.json

# If status is STALE:
# Output: {"stale_evidence": ["EVD-01"], "changed_sources": ["src/parser.ts"], "revalidation_required": true}
# Agent CLI automatically marks dependent decisions as POTENTIALLY_STALE

# Agent re-executes verification test against current source tree
npm test test/parser.test.ts

# Submit fresh evidence to clear staleness
ariadne submit-evidence --evidence EVD-01 --verdict SUPPORTED --rung 6 \
  --statement "Revalidated: Parser conforms to RFC-8259 under streaming refactor." \
  --source-path src/parser.ts

ariadne freshness --assert-clean
```

#### 5. Human Audit Surface
- **Inspection View**: PR reviewer runs `ariadne freshness` in CI or checks PR comment. If any source file changed without a corresponding revalidation receipt, CI blocks the pull request.
- **Reviewer Checklist**:
  1. Does `ariadne freshness` return 0 stale evidence obligations?
  2. Are all test receipts bound to the exact commit SHA of the PR head?

---

### [UC-05] Pre-Commit Epistemic Quality Gate & False Rigor Defense

#### 1. Summary & Classification
- **Domain**: Continuous Integration & Release Governance
- **Primary Reasoning Operations**: Op 80 ([`80-value.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/80-value.md)), Op 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md)), `gate`
- **Target Node Types**: `CLM`, `EVDREQ`, `EVD`, `DEC`, `gate`
- **Minimum Evidentiary Rung**: Enforced strictly per claim category by [`epistemic-gate.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts)
- **Raw LLM Blind Spot**: *Mock-Based False Sense of Security*. When asked to verify a high-stakes distributed guarantee (e.g. "Zero message loss during network partition" or "Latency p99 < 10ms under 10k req/s"), raw LLM agents write trivial mocked unit tests (`expect(worker.process()).toBe(true)`), declaring the SLA verified.

#### 2. Failure Mode Demonstration (Before Ariadne)
An agent is tasked with implementing a distributed lease coordinator.
1. The agent writes `test/lease.test.ts` using `jest.mock('ioredis')`.
2. It mocks all Redis network errors to immediately return acquired leases.
3. The test passes in 12 milliseconds with 100% code coverage.
4. The agent reports: *"Lease coordinator verified resilient to split-brain network partitions."*
5. In production, the first network hiccup causes split-brain state and dual writes.

#### 3. Epistemic Graph Model
```mermaid
flowchart TD
    CLM1["CLM-01 (Throughput & Latency Claim)\nQuery p99 < 10ms at 5,000 req/s"] --> EVDREQ1["EVDREQ-01 (Requires Rung 7: Load Test)"]
    EVDREQ1 --> EVD1["EVD-01 (Mocked Unit Test - Rung 4)"]
    
    GATE["ariadne gate strict-green\n[Claim-Class Compatibility Gate]"]
    EVD1 -.-> GATE
    GATE ==> REJECT["GATE REJECTED:\nINCOMPATIBLE_EVIDENCE_METHOD\nClaim-class 'Throughput & Latency' requires Rung >= 7.\nRung 4 (Mocked Unit Test) is prohibited."]

    classDef rejected fill:#b71c1c,stroke:#f44336,stroke-width:2px,color:#fff;
    class REJECT rejected;
```

#### 4. Machine-Executable Agent Protocol
```bash
# Register claim with strict claim_class
ariadne node create --type CLM --id CLM-01 --provenance PROPOSED \
  --statement "Payment queue sustains 5,000 req/s with p99 latency < 10ms." \
  --claim-class "Throughput & Latency"

# If agent naively submits a mocked unit test (Rung 4):
ariadne submit-evidence --claim CLM-01 --verdict SUPPORTED --rung 4 \
  --statement "Mocked unit test passed with 100% assertions." \
  --source-path test/queue.test.ts

# Execute pre-commit quality gate
ariadne gate strict-green
# Output exit code: 1 (FAILED)
# Diagnostic: [INCOMPATIBLE_EVIDENCE_METHOD] Claim CLM-01 of class 'Throughput & Latency' 
#             requires minimum Rung 7 (Load Test). Observed Rung: 4.

# Agent is forced by the gate failure to execute a real synthetic benchmark:
k6 run benchmarks/queue-load.js > /tmp/load-result.json

# Submit compliant Rung 7 evidence
ariadne submit-evidence --claim CLM-01 --verdict SUPPORTED --rung 7 \
  --statement "k6 load benchmark measured 5,200 req/s at p99 8.4ms over 10m run." \
  --source-path benchmarks/queue-load.js

# Re-run gate: PASSES
ariadne gate strict-green
```

#### 5. Human Audit Surface
- **Inspection View**: CI pipeline runs `ariadne gate strict-green`. If any claim lacks an evidence receipt of the required evidentiary rung, the GitHub Action fails with an explicit violation receipt.
- **Reviewer Checklist**:
  1. Does CI output confirm `PASS` on `Claim-Class Compatibility Gate`?
  2. Are benchmarks and integration tests executed in isolated reproducible environments?

---

## 3. Minimal Implementation & Ergonomic Roadmap

As established in Ticket 05, **zero breaking changes to the core engine or schemas are required**. To maximize agent adoption and reduce token overhead, the following non-breaking ergonomic additions are scheduled for the next implementation phase:

```mermaid
flowchart LR
    subgraph Core ["Ariadne Core (Zero Changes)"]
        ENG["EpistemicGraph Engine\n(21 node types, provenance DAG)"]
        GATE["EpistemicGateEngine\n(claim-class rules, strict-green)"]
    end

    subgraph Ergonomics ["Minimal Ergonomic Additions"]
        TPL["Macro Templates\n(template diagnose, contradict, transition)"]
        ADV["Transition Helper\n(ariadne transition advance)"]
        PRE["Freshness Preflight\n(git hook / prompt hook)"]
    end

    Ergonomics --> Core
```

1. **Macro Template Scaffolders (`src/cli/commands/template.ts`)**:
   - `ariadne template diagnose`: Scaffolds `FRAME`, `OBS`, and competing `HYP` nodes in one CLI call (saves ~1,200 agent tokens per bug investigation).
   - `ariadne template contradict`: Scaffolds `CTR` and 3 `TRF` separation principles.
   - `ariadne template transition`: Scaffolds `TRANS` node with decommissioning contract fields pre-populated.
2. **Transition Progression Helper (`ariadne transition advance`)**:
   - Atomic CLI command: `ariadne transition advance <TRANS-id> --to <STATE> --receipt <payload>` to advance the 6-state lifecycle without raw JSON manipulation.
3. **Preflight Freshness Integration**:
   - Git pre-commit hook and skill instruction automatically running `ariadne freshness` at task resumption.

---

## 4. Evaluation & Next Steps

1. **Dogfooding & Scenario Scaffolding**:
   - Port `UC-01` (Connection Pool Flake) and `UC-04` (Source Freshness) into reproducible evaluation scenarios in `eval/scenarios/` to benchmark agent pass rates with vs. without Ariadne.
2. **Skill Instruction Updates**:
   - Reference these 5 canonical walkthroughs in `.agents/skills/ariadne/SKILL.md` as primary exemplars for coding agents.
