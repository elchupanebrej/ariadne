# Ariadne Canonical Use Case: Specification Template & Prototype

> **Artifact Type**: Prototype Asset for Ticket 04  
> **Target Effort**: `.scratch/use-case-discovery/`  
> **Governance**: [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [CONTEXT.md](../../CONTEXT.md)  
> **Standard**: Profile D (Dual Focus: Machine-Executable Agent Protocol + Human Audit Surface)

---

## Part 1: Standardized Use-Case Specification Structure

Every canonical use case in `.scratch/use-case-discovery/spec.md` follows this 6-part specification contract:

```markdown
# [UC-XX] <Title>

## 1. Summary & Classification
- **Domain & Problem Class**: (e.g. Root-Cause Diagnosis / Architectural Contradiction / Expand-Contract Migration)
- **Primary Reasoning Operations**: (e.g. Op 20 Frame/Diagnose, Op 90 Validate)
- **Target Node Types**: (e.g. FRAME, OBS, HYP, CTR, CAN, EVDREQ, EVD, DEC)
- **Minimum Evidentiary Rung**: (e.g. Rung 6 Isolated Test / Rung 7 Load / Rung 8 Chaos)
- **Raw LLM Blind Spot**: (Specific failure mode: Premature Action / Compromise / Stale Assumptions)

## 2. Failure Mode Demonstration (Before Ariadne)
- Realistic repository context.
- What the raw LLM agent does and why it fails or introduces latent defects.
- Concrete harm / blast radius.

## 3. Epistemic Graph Model
- Problem State Tuple: <B_t, I_t, C_t, M_t, E_t>
- Graph Nodes Specification Table (ID, Type, Provenance, Statement, Properties).
- Graph Edges Specification Table (Source, Target, Relation).
- Visual Graph Topology (Mermaid diagram with provenance states).

## 4. Machine-Executable Agent Protocol (Autonomous CLI Sequence)
- Exact sequence of CLI commands executed by the agent:
  - Step 1: Initialize / frame problem (`ariadne init`, `ariadne node ...`)
  - Step 2: Register symptoms and generate competing hypotheses (`ariadne node ...`)
  - Step 3: Issue evidence requests & execute checks (`ariadne node ...`, `npm test ...`)
  - Step 4: Submit empirical evidence & observe falsification cascade (`ariadne submit-evidence ...`)
  - Step 5: Query continuation & advance decision frontier (`ariadne status <root>`, `ariadne node ...`)
  - Step 6: Verify epistemic gate (`ariadne gate <name>`)

## 5. Human Audit Surface (Review & Approval Gate)
- Textual Decision Tree snippet (`ariadne report <root>`).
- Interactive Visual Projection (`ariadne viz`).
- Human Verification Checklist: 3-5 concrete questions an engineer audits before approving PR merge.

## 6. Implementation Delta & Ergonomics
- Core schema changes: Strictly None.
- CLI sugar / Template recipes needed: (e.g. `ariadne template diagnose-flake`).
- Host integration seam: (e.g. standard terminal / Claude Code hook / GSD phase notice).
```

---

## Part 2: Prototype Walkthrough on Archetype 1

Below is a fully instantiated prototype of the specification using **Archetype 1: Metastable Concurrency Failure & Intermittent Connection Pool Leak**.

---

### [UC-01] Root-Cause Diagnosis of Intermittent Connection Pool Exhaustion

#### 1. Summary & Classification
- **Domain & Problem Class**: Root-Cause Diagnosis under Uncertainty (Heisenbug / Flake)
- **Primary Reasoning Operations**: Operation 10 (`10-frame.md`), Operation 20 (`20-diagnose.md`), Operation 50 (`50-knowledge.md`), Operation 90 (`90-validate.md`)
- **Target Node Types**: `FRAME`, `OBS`, `HYP`, `EVDREQ`, `EVD`, `CAN`, `DEC`
- **Minimum Evidentiary Rung**: Rung 6 (Automated Integration Regression Seam)
- **Raw LLM Blind Spot**: *Premature Action on Unverified Causal Claims*. The agent increases timeouts from 5s to 30s, reruns the test once, hits a lucky 95% pass rate, and commits a placebo fix that masks a real connection leak in production.

#### 2. Failure Mode Demonstration (Before Ariadne)
- **Repository Context**: Node.js/PostgreSQL microservice using `pg.Pool`. Integration tests intermittently fail in CI with `ConnectionPoolTimeoutError: Timeout acquiring connection from pool`.
- **Raw LLM Behavior**:
  1. Sees `connectionTimeoutMillis: 5000` in `database.ts`.
  2. Guesses: *"Database is slow under heavy parallel tests."*
  3. Edits config: sets `connectionTimeoutMillis: 30000` and `max: 25`.
  4. Runs `npm test test/worker.test.ts` once. Test passes.
  5. Commits: `fix: increase connection pool timeout and max connections`.
- **Latent Harm**: The root defect is an early `return` inside an error-handling catch block that bypasses `client.release()`. Under production load, all 25 connections leak within 2 minutes instead of 20 seconds, turning a fast crash into a cluster-wide silent freeze.

#### 3. Epistemic Graph Model

##### Graph Nodes
| Node ID | Type | Provenance | Key Fields & Statement |
|---|---|---|---|
| `FRAME-01` | `FRAME` | `FACT` | **Statement**: Database connection pool must never exhaust under steady-state or error-recovery workloads. |
| `OBS-01` | `OBS` | `MEASURED` | **Statement**: CI run #4812 failed with `ConnectionPoolTimeoutError` after 5000ms. |
| `HYP-01` | `HYP` | `PROPOSED` | **Statement**: Database server latency spike under load causes client acquisition timeout.<br>`falsification_conditions`: ["Direct DB query latency remains < 10ms while acquisition times out."] |
| `HYP-02` | `HYP` | `PROPOSED` | **Statement**: Client worker leaks connection handle during unhandled error branches.<br>`falsification_conditions`: ["Active checked-out pool connections remain 0 after worker throws error."] |
| `EVDREQ-01` | `EVDREQ` | `DERIVED` | **Statement**: Measure raw Postgres round-trip latency during synthetic worker load.<br>`minimum_rung`: 6, `required_rung`: 6 |
| `EVD-01` | `EVD` | `MEASURED` | **Statement**: DB round-trip latency p99 is 4.2ms during pool exhaustion.<br>`verdict`: `FALSIFIED` (falsifies `HYP-01`) |
| `EVDREQ-02` | `EVDREQ` | `DERIVED` | **Statement**: Execute 100 worker jobs that trigger error paths and monitor `pool.idleCount` vs `pool.totalCount`.<br>`minimum_rung`: 6 |
| `EVD-02` | `EVD` | `MEASURED` | **Statement**: `idleCount` drops to 0 after 20 error jobs; connections never released.<br>`verdict`: `SUPPORTED` (confirms `HYP-02`) |
| `CAN-01` | `CAN` | `PROPOSED` | **Statement**: Wrap connection acquisition in `using` / `try...finally` disposable scope ensuring `client.release()` executes in all branches. |
| `EVDREQ-03` | `EVDREQ` | `DERIVED` | **Statement**: Run 1,000 consecutive error-throwing worker jobs and assert `pool.waitingCount == 0 && pool.idleCount == pool.max`. |
| `EVD-03` | `EVD` | `MEASURED` | **Statement**: 1,000 error iterations completed with 0 leaked connections.<br>`verdict`: `SUPPORTED` |
| `DEC-01` | `DEC` | `DECIDED` | **Statement**: Adopt `CAN-01` fix and close investigation.<br>`decision_scope`: "connection-leak-remediation" |

##### Graph Edges
| Source ID | Target ID | Relation |
|---|---|---|
| `FRAME-01` | `OBS-01` | `tracks` |
| `OBS-01` | `HYP-01` | `explained_by` |
| `OBS-01` | `HYP-02` | `explained_by` |
| `HYP-01` | `EVDREQ-01` | `requires_evidence` |
| `EVDREQ-01` | `EVD-01` | `yields` |
| `EVD-01` | `HYP-01` | `falsifies` |
| `HYP-02` | `EVDREQ-02` | `requires_evidence` |
| `EVDREQ-02` | `EVD-02` | `yields` |
| `EVD-02` | `HYP-02` | `supports` |
| `HYP-02` | `CAN-01` | `addressed_by` |
| `CAN-01` | `EVDREQ-03` | `requires_evidence` |
| `EVDREQ-03` | `EVD-03` | `yields` |
| `EVD-03` | `CAN-01` | `supports` |
| `CAN-01` | `DEC-01` | `resolved_by` |

##### Topology Diagram
```mermaid
flowchart TD
    FRAME["FRAME-01\nPool Safety Invariant"] --> OBS["OBS-01\nTimeout acquiring connection"]
    OBS --> HYP1["HYP-01\nDB Slow Under Load\n[FALSIFIED]"]
    OBS --> HYP2["HYP-02\nClient Connection Leak\n[SUPPORTED]"]
    
    HYP1 -.-> EVD1["EVD-01\nDB p99 = 4.2ms\n(falsifies HYP-01)"]
    HYP2 --> EVD2["EVD-02\nidleCount -> 0 in error path\n(supports HYP-02)"]
    
    HYP2 --> CAN1["CAN-01\ntry...finally release seam"]
    CAN1 --> EVD3["EVD-03\n1000 error cycles pass\n(supports CAN-01)"]
    CAN1 --> DEC1["DEC-01\nLocked Fix"]

    classDef falsified fill:#b71c1c,stroke:#f44336,stroke-width:2px,color:#fff;
    classDef supported fill:#1b5e20,stroke:#4caf50,stroke-width:2px,color:#fff;
    classDef invariant fill:#0d47a1,stroke:#2196f3,stroke-width:2px,color:#fff;
    
    class HYP1,EVD1 falsified;
    class HYP2,EVD2,CAN1,EVD3,DEC1 supported;
    class FRAME invariant;
```

#### 4. Machine-Executable Agent Protocol

```bash
# 1. Initialize epistemic project graph (if not present)
ariadne init

# 2. Frame the problem boundary and record the observed symptom
ariadne node create \
  --type FRAME \
  --id FRAME-01 \
  --provenance FACT \
  --statement "Database connection pool must never exhaust under steady-state or error-recovery workloads."

ariadne node create \
  --type OBS \
  --id OBS-01 \
  --provenance MEASURED \
  --statement "CI run #4812 failed with ConnectionPoolTimeoutError after 5000ms."

ariadne edge create --from FRAME-01 --to OBS-01 --relation tracks

# 3. Formulate competing falsifiable causal hypotheses (DO NOT EDIT CODE YET)
ariadne node create \
  --type HYP \
  --id HYP-01 \
  --provenance PROPOSED \
  --statement "Database server latency spike causes client acquisition timeout." \
  --falsification "Direct DB query latency remains < 10ms while acquisition times out."

ariadne node create \
  --type HYP \
  --id HYP-02 \
  --provenance PROPOSED \
  --statement "Client worker leaks connection handle during unhandled error branches." \
  --falsification "Active checked-out pool connections remain 0 after worker throws error."

ariadne edge create --from OBS-01 --to HYP-01 --relation explained_by
ariadne edge create --from OBS-01 --to HYP-02 --relation explained_by

# 4. Check status: Ariadne indicates frontier requires discriminating evidence
ariadne status FRAME-01

# 5. Execute differential diagnostic checks
# Agent runs diagnostic script measuring db latency:
node scripts/check-db-latency.mjs > /tmp/db-latency.log

# Submit evidence falsifying HYP-01
ariadne submit-evidence \
  --hypothesis HYP-01 \
  --verdict FALSIFIED \
  --rung 6 \
  --statement "DB round-trip latency p99 is 4.2ms during pool exhaustion; DB is healthy." \
  --source-path scripts/check-db-latency.mjs

# Agent runs repro script targeting error-handling branches:
node scripts/reproduce-error-leak.mjs > /tmp/pool-leak.log

# Submit evidence confirming HYP-02
ariadne submit-evidence \
  --hypothesis HYP-02 \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "pool.idleCount drops to 0 after 20 error jobs; connection not returned to pool." \
  --source-path scripts/reproduce-error-leak.mjs

# 6. Propose candidate mechanism and verify fix with regression test
ariadne node create \
  --type CAN \
  --id CAN-01 \
  --provenance PROPOSED \
  --statement "Wrap worker db client checkout in try...finally to ensure client.release() on error."

ariadne edge create --from HYP-02 --to CAN-01 --relation addressed_by

# Agent modifies src/worker.ts to implement CAN-01
# Agent runs regression test suite
npm test test/worker-connection-leak.test.ts

# Submit verification evidence
ariadne submit-evidence \
  --candidate CAN-01 \
  --verdict SUPPORTED \
  --rung 6 \
  --statement "1,000 error iterations completed with 0 leaked connections." \
  --source-path test/worker-connection-leak.test.ts

# 7. Lock decision
ariadne node create \
  --type DEC \
  --id DEC-01 \
  --provenance DECIDED \
  --statement "Adopt CAN-01 fix and close connection leak investigation."

ariadne edge create --from CAN-01 --to DEC-01 --relation resolved_by

# 8. Verify epistemic gates pass
ariadne gate strict-green
```

#### 5. Human Audit Surface

##### Textual Decision Tree (`ariadne report FRAME-01`)
```text
FRAME-01 [FACT]: Database connection pool must never exhaust...
├── tracks ──> OBS-01 [MEASURED]: CI run #4812 failed with ConnectionPoolTimeoutError...
    ├── explained_by ──> HYP-01 [PROPOSED, FALSIFIED]: DB server latency spike...
    │   └── falsified_by ──> EVD-01 [MEASURED, Rung 6]: DB p99 = 4.2ms [scripts/check-db-latency.mjs@a1f3...]
    └── explained_by ──> HYP-02 [PROPOSED, SUPPORTED]: Client worker leaks connection...
        ├── supported_by ──> EVD-02 [MEASURED, Rung 6]: idleCount drops to 0 [scripts/reproduce-error-leak.mjs@c9d2...]
        └── addressed_by ──> CAN-01 [PROPOSED, SUPPORTED]: try...finally client.release()
            ├── supported_by ──> EVD-03 [MEASURED, Rung 6]: 1,000 error iterations pass [test/...@8b4e...]
            └── resolved_by ──> DEC-01 [DECIDED]: Adopt CAN-01 fix and close investigation.
Status: GREEN (Continuation: INVESTIGATION_RESOLVED)
```

##### Human Review Checklist
1. **Was premature editing prevented?** Verify `git log` shows no edits to `src/` prior to `EVD-01` and `EVD-02` submission.
2. **Is the falsification rigorous?** Verify `EVD-01` measured direct DB round-trip times, not just mock assertions.
3. **Is the regression test bound?** Verify `EVD-03` source path points to a dedicated test file with a SHA-256 digest that tests the error branch, not just the happy path.

#### 6. Implementation Delta & Ergonomics
- **Core Engine Changes**: Zero.
- **Ergonomic Template**: Add `ariadne template diagnose-flake` to output the initial `FRAME`, `OBS`, and skeleton `HYP` nodes in one command.
