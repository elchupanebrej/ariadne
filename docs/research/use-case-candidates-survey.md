# Candidate Problem Archetypes Survey

Research Date: 2026-09-18  
Author: Antigravity Agent (Subagent Research Task)  
Target Issue: [.scratch/use-case-discovery/issues/02-candidate-archetypes-survey.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/use-case-discovery/issues/02-candidate-archetypes-survey.md)  
Governance: [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md), [docs/adr/0018-epistemic-focus-and-host-owned-operations.md](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)

---

## 1. Executive Summary & Survey Motivation

### 1.1 Problem Statement: The Limits of Raw LLM Coding Agents

Modern frontier Large Language Model (LLM) coding agents (such as Anthropic Claude Code, Google Antigravity, and OpenAI Codex) excel at localized syntax transformations, unit-test authoring, boilerplate scaffolding, and well-specified functional implementations. However, when deployed on realistic, large-scale software engineering tasks characterized by **decision-significant uncertainty**, **systemic feedback loops**, **architectural trade-offs**, **stateful schema evolution**, or **parallel branch edits**, raw LLM agents exhibit predictable and catastrophic failure modes:

1. **Premature Unverified Commits (Shotgun Debugging)**: Agents treat symptoms as root causes, modifying code based on first-pass guesses (e.g., arbitrarily increasing timeouts or adding arbitrary sleep statements) without proving a falsifiable causal hypothesis.
2. **Compromise-Settling on Contradictions**: When faced with conflicting requirements (e.g., write throughput vs. read freshness), agents default to shallow arithmetic compromises (e.g., arbitrary micro-batching intervals) rather than structurally eliminating the conflict via separation principles.
3. **Abandoned Migration Debt**: Agents generate "temporary" backward-compatibility shims, dual-write adapters, or feature flags without decommissioning contracts, expiration deadlines, or cleanup verification tests, permanently littering codebases with technical debt.
4. **Stale Assumption Blindness**: When parallel agents or developers modify underlying files, agents blindly trust prior test runs and cached context, building new functionality on top of invalidated premises.
5. **Illusion of Verification (False Rigor)**: Agents generate simple mocked unit tests to "verify" high-stakes distributed safety or latency SLAs, declaring tasks complete while completely missing real runtime dynamics.

### 1.2 Ariadne's Value Proposition: The Epistemic Overlay

As defined in [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md) and bounded by [ADR 0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md), **Ariadne is not an agent runtime or workflow engine**. Instead, it serves as an **Epistemic Overlay**: an explicit graph layer tracking engineering claims, causal hypotheses, contradictions, candidate mechanisms, empirical evidence, and decisions. 

Ariadne guarantees epistemic rigor through strict mathematical and topological invariants:
- **Strict Provenance Lattice**: Claims progress only through verified rungs: $\text{UNKNOWN} \sqsubset \text{ASSUMED} \sqsubset \text{PROPOSED} \sqsubset \text{DERIVED} \sqsubset \text{MEASURED} \sqsubset \text{FACT} \sqsubset \text{DECIDED}$.
- **Weakest-Precondition Meet Rule**: Derived deductions are clamped by their least certain premise: $\text{prov}(C) = \bigsqcap_{i} \text{prov}(P_i)$.
- **Deterministic Invalidation Cascades**: Empirical falsification triggers $O(V + E)$ reverse-topology invalidation across `depends_on`, `derived_from`, and `supports` edges.
- **Claim-Class Compatibility Gates**: Enforce that evidence methods strictly match the claim category (e.g., unit tests cannot prove Throughput & Latency or Distributed Safety).
- **Mandatory Decommissioning Contracts**: Temporary transition architectures (`TRANS-*`) require explicit retirement predicates, hard deadlines, and cleanup verification tests.
- **Source-Bound Digest Tracking & Epistemic Merge**: Evidence results track SHA-256 source file content digests (`sources[].content_digest`), enabling automatic detection of stale support and causal quarantine during branch divergence.

### 1.3 Executive Summary Scorecard

This survey investigates **six concrete candidate problem archetypes** drawn directly from real-world software engineering scenarios and mapped onto Ariadne's existing schema and 9 reasoning operations:

| # | Candidate Problem Archetype | Primary Operation & Nodes | Raw LLM Failure Mode | Ariadne Epistemic Invariant | Impl. Delta | Profile D Fit |
|---|---|---|---|---|---|---|
| **1** | **Metastable Concurrency Failure & Intermittent Heisenbugs** | Op 20 (Diagnose), Op 70 (Dynamics)<br>`OBS`, `HYP`, `EVDREQ`, `EVD` | Shotgun debugging; bumps timeouts; commits on single lucky green run. | `HYP_FALSIFICATION_CONDITION`, differential diagnosis DAG, Rung 7/8 load checks. | Zero core changes; prompt/template additions. | **High**: Clear hypothesis pruning tree. |
| **2** | **Architectural Contradictions & Separation Principles** | Op 10 (Frame), Op 30 (Transform), Op 40 (Explore), Op 80 (Value)<br>`FRAME`, `CTR`, `TRF`, `CAN`, `VAL-SELECT` | Settles on shallow compromise (e.g. 500ms batch) or imports heavy infrastructure (Kafka). | `CTR_SEPARATION_DIVERSITY` ($\ge 3$ distinct TRIZ separation principles), non-compensatory filtering. | Zero core changes; morphological prompt wrapper. | **High**: System Operator (9-box) auditable in Markdown. |
| **3** | **Zero-Downtime State & Schema Migration** | Op 60 (Dependencies), Op 90 (Validate)<br>`DEP`, `CAN`, `TRANS`, `VAL` | Big-bang migration breaking rolling pods; permanent dual-write debt. | 6-state `TRANS` lifecycle, mandatory `retirement_predicate`, `cleanup_verification_test`. | Zero core changes; CLI ergonomic helper for state progression. | **Very High**: Hard deadlines & cleanup verification receipts. |
| **4** | **Source-Bound Invalidation in Multi-Agent/Branch Work** | Op 50 (Knowledge), Op 90 (Validate)<br>`EVD`, `freshness`, `merge` | Stale context blindness; builds on broken premises after file edits. | `SourceBindingSchema` (SHA-256 digests), `ariadne freshness`, Causal Quarantine in 3-way merge. | Zero core changes; already implemented and verified in eval. | **High**: Machine-readable JSON + clean git-diff visibility. |
| **5** | **Pre-Commit Quality Gate & False Rigor Defense** | Op 80 (Value), Op 90 (Validate)<br>`CLM`, `EVDREQ`, `EVD`, `gate` | Mocks out reality; writes trivial unit test to claim SLA / partition tolerance. | `epistemic-gate.ts` checks: `INSUFFICIENT_EVIDENCE` and `INCOMPATIBLE_EVIDENCE_METHOD`. | Zero core changes; standard pre-commit/CI shell hook. | **Very High**: Gate diagnostics block bad commits immediately. |
| **6** | **Metastable Dynamics & Retry Storm Cascades** | Op 70 (Dynamics), Op 30 (Transform)<br>`DYN`, `CTR`, `TRF`, `EVDREQ` | Naively increases retries/timeouts, driving queue utilization $\rho \to 1.0$. | Stock-and-flow modeling ($dS/dt = \lambda - \mu$), Little's Law, chaos recovery predicates. | Zero core changes; `DYN` markdown template addition. | **Medium-High**: Explicit queue equations and recovery proofs. |

---

## 2. Evaluation Framework (Admission & Feasibility Criteria)

To determine whether an engineering problem qualifies as a high-value Ariadne use case rather than a standard LLM agent prompt, we apply the three admission criteria established in [.scratch/use-case-discovery/issues/01-use-case-admission-criteria.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/use-case-discovery/issues/01-use-case-admission-criteria.md):

### 2.1 The "Raw LLM Blind Spot" Criterion
A scenario must exhibit a failure mode that is **intrinsic to raw LLM reasoning** in unconstrained loops:
- **Heuristic Satisfaction over Falsification**: LLMs are trained for completion; they seek the fastest path to turn a red check green, often introducing hacks that mask symptoms.
- **Compensatory Averaging**: When balancing trade-offs, LLMs evaluate choices like weighted prose, allowing a high score in one dimension (e.g., implementation ease) to compensate for a catastrophic failure in an invariant (e.g., data loss on restart).
- **Temporal Amnesia & Reification**: Raw LLMs do not track repository file digests across steps. Once an agent receives a successful test output in its transcript, it treats that fact as permanently true, ignoring background file modifications.
- **Debt Blindness**: LLMs do not voluntarily track the lifecycle or retirement of temporary scaffolding unless constrained by an external contract.

### 2.2 The "Easy-to-Implement" Criterion
To avoid scope creep or architectural churn, candidate archetypes must require **zero core schema changes**:
- **Fully Supported Schemas**: The candidate must map entirely to existing node types ([`NodeSchemas`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts#L224-L240)) and edge relations ([`EdgeSchema`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/edges.ts#L154-L177)).
- **Existing CLI Primitives**: The scenario must be executable using existing CLI commands (`ariadne node`, `edge`, `gate`, `freshness`, `merge-driver`, `report`, `viz`).
- **Bounded Implementation Delta**: Any required delta must be restricted to prompt skill contracts (in `.agents/skills/ariadne/rules/`), card templates (`src/cli/commands/template.ts`), or minimal CLI ergonomic shortcuts.

### 2.3 The Autonomy vs. Human Auditability Balance (Profile D)
Ariadne must maintain dual utility:
- **Autonomous Agent Execution**: Clean machine-readable JSON envelopes, exit-code-based gating, and deterministic diagnostic payloads (`code`, `nodeId`, `message`) that allow an autonomous host (such as GSD or Claude Code) to loop without human intervention.
- **Human Auditability (Profile D / Standalone)**: Under Standalone mode ([`CONTEXT.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md#L338-L345)), Ariadne outputs self-contained Markdown cards in `.ariadne/cards/`, generated decision tree reports (`ariadne report`), and zero-JavaScript HTML visual graphs (`ariadne viz`). A human engineer must be able to audit why a decision was made, what hypotheses were falsified, and what evidence was gathered in under two minutes.

---

## 3. Deep-Dive Candidate Archetype Profiles

### Archetype 1: Metastable Concurrency Failure & Intermittent Heisenbugs
**Domain**: Root-Cause Diagnosis under Uncertainty  
**Primary Operations**: Operation 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Operation 20 ([`20-diagnose.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/20-diagnose.md)), Operation 70 ([`70-dynamics.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/70-dynamics.md)), Operation 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md))

#### 1. Concrete Repository Scenario
In a distributed Node.js/TypeScript backend repository using an async worker queue (e.g. BullMQ / Redis) with an attached PostgreSQL connection pool, an integration test suite exhibits intermittent flakes in CI (failing ~5% of runs with `ConnectionPoolTimeoutError: Timeout acquiring connection from pool`). Under high concurrent job processing, workers occasionally hang, causing memory accumulation and cascading queue timeouts.

#### 2. Raw LLM Agent Failure Mode
When a raw LLM agent is given the CI failure log:
1. It inspects `database.ts` and sees `connectionTimeoutMillis: 5000`.
2. It assumes the database is simply slow under test load.
3. It increases `connectionTimeoutMillis: 30000`, increases pool `max: 20`, and adds an arbitrary `await new Promise(r => setTimeout(r, 100))` inside the worker loop.
4. It re-runs the single failing test once. By random chance (95% pass rate), the test passes.
5. The agent creates a commit: `"Fix intermittent database connection timeout in worker pool"`.
6. **The Result**: The root cause—an unhandled promise rejection in an error-handling branch that bypasses `client.release()`—remains completely unfixed. In production, under sustained load, the pool still leaks, but now takes 30 seconds to fail instead of 5, turning a transient error into a catastrophic cluster stall.

#### 3. Mapping to Ariadne Node Types & Operations
```
               ┌────────────────────────┐
               │ FRAME-01 (Pool Safety) │
               └───────────┬────────────┘
                           │
               ┌───────────▼────────────┐
               │  OBS-01 (CI Timeout)   │
               └───────────┬────────────┘
                           │
         ┌─────────────────┴─────────────────┐
         │                                   │
┌────────▼───────────────┐       ┌───────────▼───────────┐
│ HYP-01 (Slow DB Query) │       │ HYP-02 (Leak in Catch)│
└────────┬───────────────┘       └───────────┬───────────┘
         │                                   │
┌────────▼───────────────┐       ┌───────────▼───────────┐
│ EVDREQ-01 (Trace Pool) │       │ EVDREQ-02 (Leak Test) │
└────────┬───────────────┘       └───────────┬───────────┘
         │                                   │
┌────────▼───────────────┐       ┌───────────▼───────────┐
│ EVD-01 (FALSIFIED)     │       │ EVD-02 (SUPPORTED)    │
└────────────────────────┘       └───────────┬───────────┘
                                             │
                                 ┌───────────▼───────────┐
                                 │ CAN-01 (RAII Pool Seam│
                                 └───────────────────────┘
```
- `FRAME-01`: Formalizes the invariant: `{All acquired DB clients} MUST be released to pool within 1000ms, even under error or cancellation`.
- `OBS-01`: Records the exact error, timestamp, CI run receipt, concurrency level, and connection pool metrics (`active: 10, idle: 0, waiting: 5`).
- `HYP-01` vs. `HYP-02` (Differential Diagnosis):
  - `HYP-01`: Query latency exceeds pool acquisition timeout due to lock contention. Prediction: Slow query log contains queries $> 5000\text{ms}$. Falsification predicate: If slow query log has 0 entries $> 1000\text{ms}$ during a failure run, `HYP-01` is FALSIFIED.
  - `HYP-02`: Uncaught exception in `processJob()` skips `client.release()`. Prediction: `pool.idleCount + pool.totalCount` diverges during injected worker error. Falsification predicate: If pool active count returns to 0 after worker throws error, `HYP-02` is FALSIFIED.
- `EVDREQ-01` & `EVDREQ-02`: Specifies Rung 7 (Load testing) / Rung 8 (Fault injection) with explicit iteration count ($N = 100$) and environment parameters.
- `EVD-01`: Records `verdict: "FALSIFIED"` with query log digest. Transitive Invalidation automatically marks `HYP-01` and any downstream timeout-increase candidates as `INVALIDATED`.
- `EVD-02`: Records `verdict: "SUPPORTED"` with reproduction script receipt.
- `CAN-01`: Proposes an async disposal pattern (`using` / RAII scope wrapper) that guarantees release on scope exit.

#### 4. Epistemic Invariants & Gate Enforcement
- [`HYP_FALSIFICATION_CONDITION`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/semantic-gate.ts#L8): Semantic gate rejects any `HYP-*` node that does not declare an executable falsification predicate.
- [`Claim-Class Compatibility Gate`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L10-L14): Claim class `"Distributed safety"` / `"Concurrency invariance"` rejects Rung 3 unit tests. Requires Rung 8 fault injection.
- [`Transitive Invalidation`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/invalidation.md): When `EVD-01` falsifies `HYP-01`, Ariadne cascades down `depends_on`, preventing premature commits.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. Supported by existing `OBS`, `HYP`, `EVDREQ`, `EVD` schemas.
- **Templates & Prompts**: Add a dedicated `DIAG` card template in `src/cli/commands/template.ts` with explicit sections for competing hypotheses and falsification tables.
- **CLI Ergonomics**: None strictly required. `ariadne node create`, `ariadne edge create`, and `ariadne gate` handle the full cycle.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: Agent loops through hypothesis formulation, runs automated fault-injection scripts via CLI, registers `EVD-*` nodes, and stops when `ariadne gate` passes.
- **Human Auditability**: The human can inspect `.ariadne/cards/DIAG-01.md` or run `ariadne report` to see a clean, unambiguous DAG showing why `HYP-01` was rejected and why `HYP-02` was adopted.

---

### Archetype 2: Architectural Contradictions & Separation Principles
**Domain**: Architectural Contradictions & Trade-Offs  
**Primary Operations**: Operation 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Operation 30 ([`30-transform.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/30-transform.md)), Operation 40 ([`40-explore.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/40-explore.md)), Operation 80 ([`80-value.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/80-value.md))

#### 1. Concrete Repository Scenario
An analytics ingestion endpoint receives high-volume event streams (20,000 events/second during bursts). A hard compliance invariant dictates that incoming security alerts must be queryable by downstream alerting systems within $\le 1.0\text{ second}$ of arrival (Freshness). Simultaneously, the database infrastructure imposes a hard constraint that total write operations cannot exceed 2,000 IOPS (Throughput / Write Budget).

#### 2. Raw LLM Agent Failure Mode
When asked to design or refactor this pipeline:
1. **The Compromise Trap**: The agent averages the requirements: "Let's batch events in memory and flush every 500ms or when batch size hits 1,000." Under burst, 500ms flushing exceeds 2,000 IOPS, crashing the database. Under low volume, critical alerts wait 500ms, dangerously close to SLA breach.
2. **The Over-Engineering Trap**: Alternatively, the agent proposes bringing in Apache Kafka, Apache Flink, and a ClickHouse cluster. It produces a massive Docker Compose setup, 500 lines of configuration, and 3 new distributed stateful systems for a simple burst absorption requirement.

#### 3. Mapping to Ariadne Node Types & Operations
```
                 ┌────────────────────────┐
                 │ FRAME-01 (Alert Ingest)│
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ CTR-01 (Fresh vs IOPS) │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ TRF-01 (TRIZ Principles)│
                 └───────────┬────────────┘
                             │
         ┌───────────────────┼───────────────────┐
         │                   │                   │
┌────────▼─────────┐┌────────▼─────────┐┌────────▼─────────┐
│CAN-01 (Time)     ││CAN-02 (State/Data││CAN-03 (Sys Bound)│
│Adaptive Batching ││Dual-Lane Outbox  ││Edge Pre-Aggregate│
└────────┬─────────┘└────────┬─────────┘└────────┬─────────┘
         │                   │                   │
         └───────────────────┼───────────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ VAL-SELECT-01 (Non-Comp)│
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ DEC-01 (Dual-Lane Sel) │
                 └────────────────────────┘
```
- `FRAME-01`: Deconstructs the request into an invariant tuple:
  - Required Behavior: Store events with database writes $\le 2000\text{ IOPS}$, while critical security alerts achieve query visibility $\le 1.0\text{s}$.
  - Invariants: Zero alert loss; IOPS cap respected.
- `CTR-01`: Formulates the Technical Contradiction: Increasing batch size improves IOPS efficiency but worsens query freshness. Formulates the Physical Contradiction: Flush interval must be *short* for alerts and *long* for bulk metrics.
- `TRF-01`: Explores structural transformation via TRIZ Separation Principles:
  - *Separation in Time*: Dynamic flush window (flush immediately upon high-priority alert arrival; flush on 10s timer for bulk telemetry).
  - *Separation in State/Data (Ownership)*: Dual-lane pipeline. Lane A (Alerts, 1% of volume) writes direct synchronously to database. Lane B (Bulk metrics, 99% of volume) writes to bounded append-only micro-batches.
  - *Separation across System Boundary*: Push pre-aggregation to the client/edge collector, shrinking server write volume.
- `CAN-01`, `CAN-02`, `CAN-03`: Formalizes the three candidate mechanisms.
- `VAL-SELECT-01`: Non-compensatory evaluation. Any candidate that exceeds the 2,000 IOPS ceiling under peak test load is eliminated immediately.
- `DEC-01`: Selects `CAN-02` (Dual-Lane Outbox), documenting the passed hard-requirement filter and adversarial critique.

#### 4. Epistemic Invariants & Gate Enforcement
- [`CTR_SEPARATION_DIVERSITY`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/semantic-gate.ts#L7): Semantic gate strictly requires that an active contradiction be addressed by candidates spanning at least three distinct Separation Principles (`Time`, `State/Data`, `Operating Condition`, `System Boundary`). Three tuning variants of Redis/batching are rejected.
- [`CTR_CANDIDATE_CARDINALITY`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/semantic-gate.ts#L6): Requires at least 3 active candidate mechanisms.
- [`HARD_REQUIREMENT_FAILED`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/semantic-gate.ts#L9): Enforces non-compensatory filtering. A candidate with a failed hard requirement cannot be rescued by a high preference score.
- [`MISSING_ADVERSARIAL_CRITIQUE`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L33): Blocks locking `DEC-01` until an explicit adversarial attack on `CAN-02` (e.g. what happens if Lane A experiences a sudden alert flood?) is recorded and answered.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. Handled by `CTR`, `TRF`, `CAN`, `VAL-SELECT`, and `DEC` schemas.
- **Templates & Prompts**: Add a `SPACE` card template in `template.ts` structuring the 9-box System Operator and the Separation Principles matrix.
- **CLI Ergonomics**: Add `ariadne template apply --type space` or `ctr` for quick generation.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: The agent is prevented from settling on lazy compromises; the gate forces it to expand the search space across 3 distinct principles.
- **Human Auditability**: The human architect sees the exact trade-off matrix, the 3 structural alternatives, and the adversarial critique, verifying that no unstated assumptions were smuggled in.

---

### Archetype 3: Zero-Downtime State & Schema Migration with Decommissioning Contracts
**Domain**: High-Risk Transition & Migration  
**Primary Operations**: Operation 10 ([`10-frame.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/10-frame.md)), Operation 60 ([`60-dependencies.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/60-dependencies.md)), Operation 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md))

#### 1. Concrete Repository Scenario
In an active production web service, the data model for user identification needs to evolve. The existing monolithic `users` table has a legacy column `account_name varchar(255)`. The target architecture requires splitting authentication into a dedicated `auth_identities` table supporting multiple identity providers, with a foreign key back to `users`. The database is 500GB, handles 5,000 queries/second, and must remain 100% available with zero downtime during deployment.

#### 2. Raw LLM Agent Failure Mode
When asked to implement this change:
1. **The Big-Bang Catastrophe**: The LLM writes an ORM migration script:
   ```sql
   CREATE TABLE auth_identities (...);
   INSERT INTO auth_identities SELECT id, account_name FROM users;
   ALTER TABLE users DROP COLUMN account_name;
   ```
2. It simultaneously modifies application code to query `auth_identities`.
3. In a rolling deployment (e.g., Kubernetes rollout), pods running version $N-1$ are still executing queries referencing `users.account_name`. As soon as the migration drops the column, version $N-1$ pods immediately throw 500 Internal Server Errors for thousands of active users.
4. Furthermore, if version $N$ has a bug, rollback is impossible because `users.account_name` is destroyed.
5. **The Abandoned Shim Alternative**: If warned about zero downtime, the LLM adds a dual-write hook in application code, but provides no migration plan, no backfill verification, no retirement condition, and no cleanup script. Five years later, the dual-write shim is still running, consuming memory and double DB IOPS.

#### 3. Mapping to Ariadne Node Types & Operations
```
                 ┌────────────────────────┐
                 │ FRAME-01 (Auth Schema) │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ DEP-01 (Reader/Writers)│
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ CAN-01 (AuthIdentities)│
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ TRANS-01 (Expand/Contr)│
                 └───────────┬────────────┘
                             │
     ┌───────────────────────┼───────────────────────┐
     │                       │                       │
┌────▼──────┐         ┌──────▼──────┐         ┌──────▼──────┐
│ EXPANDED  │  ─────► │DUAL_RUNNING │  ─────► │ CONTRACTED  │
│(New Table)│         │(Parity Verif│         │(Legacy Drop)│
└───────────┘         └─────────────┘         └──────┬──────┘
                                                     │
                                              ┌──────▼──────┐
                                              │   RETIRED   │
                                              │(Shim Deleted│
                                              └─────────────┘
```
- `FRAME-01`: Establishes zero-downtime invariant: `{Reads & writes for all accounts} MUST succeed without error throughout deployment and rollback windows`.
- `DEP-01`: Maps all static, dynamic, data, and deployment couplings ([`60-dependencies.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/60-dependencies.md)): identifies 14 SQL queries across 4 microservices reading `users.account_name`.
- `CAN-01`: The target architecture specification (`auth_identities`).
- `TRANS-01`: Transition Architecture node with strict contract:
  - `target_mechanism_ref`: `CAN-01`
  - `retirement_predicate`: `All active readers point to auth_identities AND legacy column has 0 reads over 72h`
  - `expiration_deadline`: `2026-10-15T00:00:00Z`
  - `cleanup_verification_test`: `scripts/verify-schema-cleanup.sh` (asserts `users.account_name` dropped and dual-write adapter removed from codebase).
  - `owner`: `data-platform-team`
- Six-Stage Lifecycle:
  1. `PROPOSED`: Target architecture and rollback triggers defined.
  2. `EXPANDED`: `auth_identities` created; database triggers or application dual-writing enabled; legacy reads still served.
  3. `DUAL_RUNNING`: Parity verification test runs; dual-write parity receipt recorded in `transition_receipt`.
  4. `MIGRATING`: Historical backfill job executed; reconciliation receipt recorded.
  5. `CONTRACTED`: Application reads switched to `auth_identities`; legacy writes disabled.
  6. `RETIRED`: Cleanup script removes dual-write shim and drops legacy column; `cleanup_verification_receipt` recorded.

#### 4. Epistemic Invariants & Gate Enforcement
- [`TransitionNodeSchema`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts#L170-L215): Enforces presence of all 4 mandatory fields (`target_mechanism_ref`, `retirement_predicate`, `expiration_deadline`, `cleanup_verification_test`) and valid lifecycle state.
- [`UNVERIFIED_TRANSITION`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L30): Gate blocks advancement to `DUAL_RUNNING` or `MIGRATING` without an attached verification receipt.
- [`EXPIRED_TRANSITION`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L29): If the deadline passes without retirement, the gate fails closed and emits an `Operational Notice` (`NOT-*`).
- [`TRANSITION_BLOCKED`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L31): If `CAN-01` is invalidated by a subsequent finding, `TRANS-01` is automatically frozen.
- [`Claim-Class Compatibility Gate`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L12): Claim class `"Migration safety"` requires minimum Rung 9 (Canary / Shadow traffic). Explicitly rejects standard unit tests (Rung 3) with `INCOMPATIBLE_EVIDENCE_METHOD`.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. The transition schema, lifecycle validator, receipt verification, and expiration checking are 100% implemented in `src/core/schemas/nodes.ts` and `src/gates/epistemic-gate.ts`.
- **Templates & Prompts**: The `TRANS` template already exists in `src/cli/commands/template.ts`!
- **CLI Ergonomics**: Minor ergonomic enhancement: add an `ariadne transition advance <TRANS-id> --receipt <path>` subcommand to make advancing lifecycle states trivial for agents.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: An agent can autonomously run the expand phase, execute the backfill script, verify parity, attach the receipt, and advance the transition node without risking accidental destructive operations.
- **Human Auditability**: Ops and SRE teams have complete visibility into active migrations, expiration deadlines, and rollback triggers in `.ariadne/cards/TRANS-01.md`.

---

### Archetype 4: Source-Bound Evidence Invalidation in Multi-Agent & Branch Work
**Domain**: Source-Bound Invalidation in Multi-Agent/Branch Work  
**Primary Operations**: Operation 50 ([`50-knowledge.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/50-knowledge.md)), Operation 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md)), `freshness`, `merge`

#### 1. Concrete Repository Scenario
In a monorepo or modular repository, multiple autonomous subagents (or parallel Git branches) work concurrently:
- **Branch A / Agent 1**: Implements a high-throughput search cache. It benchmarks `src/search/tokenizer.ts`, observing that tokenization takes 0.2ms. Based on this observation, it records evidence `EVD-01`, locks decision `DEC-A` (in-memory uncompressed LRU cache), and begins building downstream consumers.
- **Branch B / Agent 2**: In parallel, Agent 2 refactors `src/search/tokenizer.ts` to support multi-lingual Unicode normalization and ICU tokenization. This changes `tokenizer.ts` significantly, increasing per-call latency to 4.5ms and allocating large buffers.
- When Branch B merges into `main` (or when Agent 1 pulls updates), Agent 1's foundational premise has been completely shattered.

#### 2. Raw LLM Agent Failure Mode
A raw LLM agent has **zero awareness of source file content drift**:
1. When resumed on Branch A after the merge, the agent reads its conversation history or scratchpad: `"Tokenizer benchmark was 0.2ms, DEC-A is locked, continue to Phase 2."`
2. It does not re-run the benchmark because it "already knows" the answer.
3. It builds the full cache architecture on top of the invalidated assumption.
4. The system is deployed; tokenization latency causes massive queue buildup and memory bloat, resulting in a production incident.

#### 3. Mapping to Ariadne Node Types & Operations
```
  Branch A (Feature Cache)                Branch B (Unicode Refactor)
┌────────────────────────────┐          ┌────────────────────────────┐
│ EVD-01 (Tokenizer Bench)   │          │ Edits `src/tokenizer.ts`   │
│ sources[0]:                │          │ New SHA-256 Digest!        │
│ path: "src/tokenizer.ts"   │          └─────────────┬──────────────┘
│ digest: "a1b2c3..."        │                        │
└─────────────┬──────────────┘                        │
              │                                       │
┌─────────────▼──────────────┐                        │
│ DEC-01 (In-Memory LRU)     │                        │
└────────────────────────────┘                        │
              │                                       │
              └───────────────────┬───────────────────┘
                                  │
                                  ▼
                     ┌────────────────────────┐
                     │     Git Pull / Merge   │
                     └────────────┬───────────┘
                                  │
                     ┌────────────▼───────────┐
                     │ ariadne freshness      │
                     │ Status: STALE (Digest) │
                     └────────────┬───────────┘
                                  │
                     ┌────────────▼───────────┐
                     │ ariadne merge-driver   │
                     │ Causal Quarantine      │
                     └────────────┬───────────┘
                                  │
                     ┌────────────▼───────────┐
                     │ Transitive Invalidation│
                     │ DEC-01 -> RE-OPENED    │
                     └────────────────────────┘
```
- `SourceBindingSchema` ([`nodes.ts#L120-L130`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts#L120-L130)): When `EVD-01` was recorded, Ariadne computed and stored the SHA-256 digest of `src/search/tokenizer.ts`:
  ```json
  "sources": [{
    "path": "src/search/tokenizer.ts",
    "content_digest": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  }]
  ```
- `ariadne freshness <FRAME-id>` ([`freshness.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/cli/commands/freshness.ts)): Inspects all `EVD-*` nodes linked to the frame. Computes live digests of local files. Emits a structured report:
  `EVD-01 [stale] requires revalidation (request EVDREQ-01) - src/search/tokenizer.ts: modified`.
- Three-Way Epistemic Merge ([`three-way.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/merge/three-way.ts)):
  - Compares ancestor, current branch, and incoming branch models.
  - Detects semantic divergence on shared decision scopes (`decision_scope: "search-cache-architecture"`).
  - Emits `MergeOutcome: "DIVERGED"`.
  - Applies **Causal Quarantine** (`CAUSAL_QUARANTINE`): downstream unverified nodes on Branch A are withheld from the active graph until revalidated.
  - Emits `Post-Merge Verification Requirement` in the merge receipt.
- Transitive Invalidation ([`invalidation.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/invalidation.md)): When `EVDREQ-01` is re-run and fails the latency threshold, `EVD-01` becomes `FALSIFIED`. The invalidation engine cascades down `depends_on`, setting `DEC-01` to `RE-OPENED` and `NEEDS_REVIEW`.

#### 4. Epistemic Invariants & Gate Enforcement
- [`Source-Bound Digest Invariant`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts#L125-L127): Evidence results carry cryptographic hashes, not ephemeral timestamps or unverified git commits.
- [`UNRESOLVED_DECISION_DEPENDENCY`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L32): Gate blocks any locked decision whose dependencies are `STALE`, `NEEDS_REVIEW`, or `FALSIFIED`.
- [`Weakest-Precondition Meet Rule`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/00-core.md#L49-L58): The meet operator clamps derived claims to `ASSUMED` or `UNKNOWN` the instant an underlying source becomes stale.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. Completely implemented in `src/graph/freshness.ts`, `src/cli/commands/freshness.ts`, and `src/merge/three-way.ts`. (Proven by evaluation suite in [`eval/scenarios/evidence-change/`](file:///home/elchupanebrej/winhome/Projects/ariadne/eval/scenarios/evidence-change/)).
- **Templates & Prompts**: Add an explicit instruction to agent preflight rules: `"Always execute 'ariadne freshness <FRAME-id>' upon session start or branch rebase before reading decisions."`
- **CLI Ergonomics**: Fully functional.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: The agent runs `ariadne freshness <FRAME-id> --format json`. It receives an unambiguous list of revalidation obligations and knows exactly which tests must be re-run before work can resume.
- **Human Auditability**: A human reviewing a PR or merge conflict can inspect the `Merge Receipt` and see exactly which evidence became stale due to file modifications.

---

### Archetype 5: Pre-Commit Quality Gate Verification & False Rigor Defense
**Domain**: Quality Gate Verification  
**Primary Operations**: Operation 80 ([`80-value.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/80-value.md)), Operation 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md)), `gate`

#### 1. Concrete Repository Scenario
A high-throughput API gateway team has an explicit non-functional requirement (NFR): *"The authentication token validation filter must sustain $\ge 10,000\text{ requests/sec}$ with tail latency $p99 \le 15\text{ms}$ under peak concurrent load, and must fail closed without memory leaks during backend token service outages."* A developer or agent is tasked with optimizing the token cache.

#### 2. Raw LLM Agent Failure Mode
Raw LLM agents suffer from **The Illusion of Verification via Mocking**:
1. The agent writes a token cache using an in-memory Map.
2. To "verify" its implementation, it writes a Jest/Vitest unit test:
   ```ts
   it('handles 10,000 requests per second and survives outage', async () => {
     const mockService = { validate: vi.fn().mockResolvedValue({ valid: true }) };
     const filter = new TokenFilter(mockService);
     for (let i = 0; i < 10000; i++) {
       const res = await filter.check('token-' + i);
       expect(res).toBe(true);
     }
   });
   ```
3. The sequential for-loop executes in memory in 25ms. There is zero concurrency, zero network serialization, zero garbage collection pressure, and zero simulated backend outage.
4. The agent writes in its commit summary: `"Verified 10,000 RPS performance and outage resilience. All tests green."`
5. CI passes because `npm test` passes.
6. In production, 10,000 concurrent requests create severe event-loop lag ($p99 > 800\text{ms}$), GC pauses, and heap exhaustion during a backend blip.

#### 3. Mapping to Ariadne Node Types & Operations
```
                 ┌────────────────────────┐
                 │ CLM-01 (10k RPS / p99) │
                 │ Class: "Throughput..." │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ EVDREQ-01 (Rung 7 Load)│
                 │ Min Rung: 7            │
                 └───────────┬────────────┘
                             │
         ┌───────────────────┴───────────────────┐
         │ (Agent Attempts Mock Unit Test)       │ (Agent Runs Synthetic Benchmark)
┌────────▼───────────────┐              ┌────────▼───────────────┐
│ EVD-01 (Unit Test)     │              │ EVD-02 (Autocannon)    │
│ Method: "unit test"    │              │ Method: "autocannon"   │
│ Rung: 3                │              │ Rung: 7, p99: 12ms     │
└────────┬───────────────┘              └────────┬───────────────┘
         │                                       │
┌────────▼───────────────┐              ┌────────▼───────────────┐
│ ariadne gate           │              │ ariadne gate           │
│ ❌ INCOMPATIBLE_METHOD  │              │ ✅ PASSED              │
│ ❌ INSUFFICIENT_EVID   │              │                        │
└────────────────────────┘              └────────┬───────────────┘
                                                 │
                                        ┌────────▼───────────────┐
                                        │ DEC-01 (Locked)        │
                                        └────────────────────────┘
```
- `CLM-01`: Formalizes the claim:
  - Statement: `Auth filter sustains >= 10,000 req/s with p99 <= 15ms`.
  - `claim_class`: `"Throughput & Latency"`
- `EVDREQ-01`: Generated request:
  - `claim`: `CLM-01`
  - `minimum_rung`: `7` (Load & Benchmark Testing)
  - `pass_condition`: `Throughput >= 10000 req/s AND p99 <= 15ms at concurrency = 200`
- If an agent attempts to link an `EVD-01` based on unit tests (`rung: 3`, `method: "unit test"`):
  - Ariadne's `epistemic-gate.ts` runs.
  - Emits diagnostic: `INSUFFICIENT_EVIDENCE: Evidence EVD-01 is rung 3; EVDREQ-01 requires rung 7`.
  - Emits diagnostic: `INCOMPATIBLE_EVIDENCE_METHOD: Evidence EVD-01 uses method unit test, which is incompatible with Throughput & Latency`.
  - The gate exits with non-zero status, blocking the commit.
- The agent is forced to execute a real synthetic benchmark (e.g., using `autocannon` or `k6`), record the stdout digest, tail metrics ($p95$, $p99$), and reproducible environment in `EVD-02` at Rung 7.

#### 4. Epistemic Invariants & Gate Enforcement
- [`MINIMUM_EVIDENTIARY_RUNG Mapping`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L5-L14):
  - `Syntactic structure` $\to$ Rung 2
  - `Algorithmic logic` $\to$ Rung 3
  - `Test suite quality` $\to$ Rung 5 (Mutation Score Indicator $\ge 85\%$)
  - `Boundary contract` $\to$ Rung 6
  - `Throughput & Latency` $\to$ Rung 7
  - `Distributed safety` $\to$ Rung 8
  - `Migration safety` $\to$ Rung 9
  - `Sustained reliability` $\to$ Rung 10
- [`methodIncompatibleWithClaim`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L116-L128): Explicit regex filters ban unit tests, single-node tests, or staging smoke tests from claiming validation for performance, distributed safety, or migration claims.
- [`MISSING_ADVERSARIAL_CRITIQUE`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L434-L440): Prevents locking `DEC-01` without an explicit adversarial review.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. Implemented and verified in `src/gates/epistemic-gate.ts`.
- **Templates & Prompts**: Add a lightweight pre-commit hook script (`hooks/pre-commit-gate.sh`) that runs `ariadne gate` and outputs diagnostic messages directly into the agent's CLI context.
- **CLI Ergonomics**: None required; `ariadne gate` already supports `--format json`.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: The gate acts as an automated compiler error for epistemology. The agent cannot fool itself into thinking the job is done until real benchmarks or contract tests run.
- **Human Auditability**: In PR review, the human reviewer runs `ariadne report` and sees verifiable empirical receipts (digest, environment, tool output) rather than trusting an LLM's narrative promises.

---

### Archetype 6: Dynamic Metastable Cascades & Feedback Loop Throttling
**Domain**: Root-Cause Diagnosis / System Dynamics  
**Primary Operations**: Operation 20 ([`20-diagnose.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/20-diagnose.md)), Operation 30 ([`30-transform.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/30-transform.md)), Operation 70 ([`70-dynamics.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/70-dynamics.md)), Operation 90 ([`90-validate.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/90-validate.md))

#### 1. Concrete Repository Scenario
An upstream API gateway communicates with a downstream recommendation service over HTTP/gRPC. The recommendation service experiences an occasional 3-second database lock contention blip. When this happens, upstream requests exceed their 2-second timeout and throw 504 Gateway Timeout. Upstream clients immediately retry up to 3 times with no jitter. 

This triggers a **metastable failure loop**:
- The arrival rate $\lambda$ triples due to synchronized retries.
- The downstream queue fills to capacity, utilization $\rho = \lambda / \mu$ exceeds 1.0.
- Even after the initial 3-second database lock clears, the service spends 100% of its CPU cycles processing requests that have already timed out upstream.
- The system remains in a permanent brownout until operators manually restart the entire cluster.

#### 2. Raw LLM Agent Failure Mode
When asked to fix the 504 Gateway Timeout errors:
1. **The Retry Amplification Trap**: The agent reads the code, notices retries are failing, and thinks: *"We need to give it more chances to succeed."* It increases `retries: 5` and increases the client timeout to `timeout: 10000`.
2. It tests locally with one request, observing that after 2 retries, a simulated slow query returns a result. It concludes: *"Fixed 504 errors by adding more retry tolerance."*
3. In production, this change exponentially amplifies the retry storm, transforming a transient 3-second blip into an instant cluster-wide collapse.

#### 3. Mapping to Ariadne Node Types & Operations
```
                 ┌────────────────────────┐
                 │ FRAME-01 (Resilience)  │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ OBS-01 (Brownout Trace)│
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ DYN-01 (Stock & Flow)  │
                 │ dS/dt = lambda - mu    │
                 │ rho >= 1.0 cliff       │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ CTR-01 (Retry Paradox) │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ TRF-01 (TRIZ 7.2 Loops)│
                 └───────────┬────────────┘
                             │
         ┌───────────────────┴───────────────────┐
         │                                       │
┌────────▼───────────────┐              ┌────────▼───────────────┐
│ CAN-01 (Retry Budgets) │              │ CAN-02 (Jitter Circuit)│
│ Max 10% retry traffic  │              │ Full Jitter + Shedding │
└────────┬───────────────┘              └────────┬───────────────┘
         │                                       │
         └───────────────────┬───────────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ EVDREQ-01 (Chaos Rung8)│
                 │ Fault: 3s DB Pause     │
                 │ Predicate: S <= 10s    │
                 └───────────┬────────────┘
                             │
                 ┌───────────▼────────────┐
                 │ EVD-01 (SUPPORTED)     │
                 └────────────────────────┘
```
- `DYN-01`: Mathematical formulation of system dynamics ([`70-dynamics.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/70-dynamics.md)):
  - Stocks and flows: $dS/dt = \lambda(t) - \mu$.
  - Arrival rate: $\lambda = \lambda_{\text{base}} + \lambda_{\text{retries}}$.
  - Little's Law calculation: $L = \lambda W$.
  - Utilization cliff: As $\rho = \lambda / \mu \to 1.0$, queue delay diverges to infinity.
  - **Metastable Failure Checklist**: Explicitly verifies:
    - [x] Retries increase arrival rate post-timeout.
    - [x] Recovery removes the trigger but leaves positive feedback active.
    - [x] Queue has no bounded drain path for expired requests.
- `CTR-01`: Formulates the contradiction: Improving individual call reliability via retries destroys supersystem stability under load.
- `TRF-01`: Applies Technique 7.2 (Model Feedback Loops), Technique 3.2 (Separate in Operating Condition: shed load when $\rho > 0.85$), and Technique 3.5 (Jittered exponential backoff and client retry budgets).
- `CAN-01` & `CAN-02`: Candidate mechanisms implementing:
  1. Client-side retry budgets (retries capped at 10% of total outbound requests).
  2. Full jitter exponential backoff with deadline propagation (`Context.Deadline` / `grpc-timeout`).
- `EVDREQ-01`: Specifies Rung 8 (Fault Injection & Chaos Testing). Injects a 3-second downstream pause under 2,000 req/s load. Falsification condition: If downstream queue depth fails to recover to baseline within 10 seconds of fault removal, candidate is FALSIFIED.

#### 4. Epistemic Invariants & Gate Enforcement
- [`Dynamics Gate`](file:///home/elchupanebrej/winhome/Projects/ariadne/.agents/skills/ariadne/rules/70-dynamics.md#L57-L58): Gate rejects any dynamic claim that lacks explicit workload rates ($\lambda$), capacity limits ($\mu$), tail latency metrics ($p99$), and recovery predicates.
- [`Claim-Class Compatibility Gate`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/gates/epistemic-gate.ts#L11): Enforces Rung 8 (Fault Injection) for distributed safety and recovery invariants. Rejects mock unit tests.

#### 5. Implementation Delta & Feasibility
- **Core Changes**: **Zero**. `DYN-*` nodes are fully supported by [`NodeSchemas`](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/nodes.ts#L90).
- **Templates & Prompts**: Add a `DYN` card template in `template.ts` with explicit sections for arrival rate $\lambda$, service rate $\mu$, queue capacity, feedback loops, and metastable checks.
- **CLI Ergonomics**: None strictly required.

#### 6. Autonomy vs. Human Auditability (Profile D)
- **Autonomous Agent**: Prevents the agent from applying dangerous naive retry patches; forces the agent to prove stability under chaos injection.
- **Human Auditability**: The human engineer can review the queue equations, stock-and-flow model, and chaos test receipts in `.ariadne/cards/DYN-01.md`.

---

## 4. Comparative Analysis & Synthesis Matrix

| Evaluation Dimension | Archetype 1: Concurrency Race / Flake | Archetype 2: Architectural Contradiction | Archetype 3: Zero-Downtime State Migration | Archetype 4: Multi-Agent Evidence Freshness | Archetype 5: Pre-Commit Quality Gate | Archetype 6: Metastable Queue Cascades |
|---|---|---|---|---|---|---|
| **Primary Ariadne Operations** | 10, 20, 70, 90 | 10, 30, 40, 80 | 10, 60, 90 | 50, 90, `freshness`, `merge` | 80, 90, `gate` | 20, 30, 70, 90 |
| **Key Graph Nodes Used** | `OBS`, `HYP`, `EVDREQ`, `EVD` | `FRAME`, `CTR`, `TRF`, `CAN`, `VAL-SELECT` | `DEP`, `CAN`, `TRANS`, `EVD`, `VAL` | `EVD` (sources), `freshness`, `merge` | `CLM`, `EVDREQ`, `EVD`, `DEC` | `DYN`, `CTR`, `TRF`, `CAN`, `EVDREQ` |
| **Raw LLM Failure Severity** | **High** (Shotgun fixes, masks root cause) | **Critical** (Architectural compromise or bloat) | **Catastrophic** (Downtime, broken rollbacks, data debt) | **High** (Silent regression from stale assumptions) | **Critical** (Mock-based false sense of security) | **Catastrophic** (Amplifies cascading brownouts) |
| **Ariadne Protective Invariant** | Falsification predicates; differential diagnosis | Separation diversity ($\ge 3$ principles); non-compensatory filtering | 6-stage lifecycle; decommissioning contracts; cleanup proofs | Cryptographic SHA-256 digests; Causal Quarantine | Minimum Rung mapping; method incompatibility rejection | Stock-and-flow math; Little's Law; chaos recovery predicates |
| **Core Schema Delta** | **Zero** | **Zero** | **Zero** | **Zero** | **Zero** | **Zero** |
| **Prompt/Template Delta** | `DIAG` template refinement | `SPACE` / `CTR` template addition | None (`TRANS` template exists) | Preflight prompt rule (`ariadne freshness`) | Pre-commit git hook prompt | `DYN` template addition |
| **CLI Ergonomic Delta** | None | None | Optional: `ariadne transition advance` | None | None | None |
| **Autonomous Agent Execution** | Fast execution; loops on CLI feedback | Guided by morphological generation | Safe; prevents destructive drops | Automatic detection via JSON output | Machine-enforced gate in CI/agent loops | Requires reproducible chaos fixture |
| **Human Auditability (Profile D)** | High (Clear DAG of pruned hypotheses) | Outstanding (9-box system operator) | Unmatched (Verifiable cleanup receipts & deadlines) | High (Explicit source drift visibility) | Outstanding (Verified benchmark logs & digests) | High (Explicit feedback loop diagrams) |

---

## 5. Synthesis & Recommendations for Ticket 03

### 5.1 Analysis of Top Candidates

When evaluating these six archetypes against the goals of Ticket 03 ([.scratch/use-case-discovery/issues/03-canonical-use-case-selection.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/use-case-discovery/issues/03-canonical-use-case-selection.md)), three distinct clusters emerge:

1. **The Verification & Truth Foundation (Archetypes 4 & 5)**:
   - *Archetype 4 (Evidence Freshness & Merge)* and *Archetype 5 (Quality Gate Verification)* form the absolute backbone of Ariadne's epistemic integrity.
   - They have the sharpest contrast against raw LLM agents (preventing stale context blindness and mock-test hallucinations).
   - They require **zero core schema changes** and are already backed by running code in `src/gates/epistemic-gate.ts`, `src/cli/commands/freshness.ts`, and `src/merge/three-way.ts`.
2. **The High-Stakes Evolutionary Engine (Archetype 3)**:
   - *Archetype 3 (Zero-Downtime Migration with Decommissioning Contracts)* is arguably Ariadne's most commercially compelling enterprise feature.
   - Raw LLMs are notoriously dangerous when modifying database schemas or breaking API contracts in production.
   - Ariadne's 6-state `TRANS` lifecycle, mandatory retirement predicates, and cleanup verification tests solve a problem that costs engineering teams millions in outages and technical debt.
3. **The Inventive & Diagnostic Problem Solvers (Archetypes 1, 2 & 6)**:
   - *Archetype 1 (Concurrency Race Diagnosis)* and *Archetype 2 (Architectural Contradictions)* showcase Ariadne's TRIZ-derived reasoning operations (Operations 10–40).
   - Archetype 2 demonstrates how Ariadne forces agents out of shallow compromise and into structural innovation using the four Separation Principles.
   - Archetype 1 showcases the power of the differential hypothesis tree and automated falsification.

### 5.2 Recommended Canonical Selection & Priority Order for Ticket 03

For the canonical specification in Ticket 03, we recommend selecting **four canonical use cases** that maximize diversity across the 9 reasoning operations while maintaining near-zero implementation overhead:

| Priority | Selected Canonical Use Case | Represented Archetype | Core Operations | Justification |
|---|---|---|---|---|
| **Priority 1** | **Source-Bound Revalidation & Epistemic Freshness** | Archetype 4 | Op 50 (Knowledge), Op 90 (Validate), `freshness` | Zero implementation delta; immediate drop-in value for any multi-agent or multi-turn workflow; completely eliminates stale-premise hallucination. |
| **Priority 2** | **Pre-Commit Quality Gate & Claim-Class Verification** | Archetype 5 | Op 80 (Value), Op 90 (Validate), `gate` | Protects repositories against false rigor and mocked unit tests; leverages existing `epistemic-gate.ts` rules with zero friction; ideal for pre-commit CI integration. |
| **Priority 3** | **Zero-Downtime State Evolution with Decommissioning Contracts** | Archetype 3 | Op 10 (Frame), Op 60 (Dependencies), Op 90 (Validate), `TRANS` | Enormous real-world enterprise impact; prevents production downtime during rolling deploys; solves permanent migration debt; full schema and template already exist. |
| **Priority 4** | **Root-Cause Diagnosis of Concurrency Races under Uncertainty** | Archetype 1 | Op 10 (Frame), Op 20 (Diagnose), Op 70 (Dynamics), `HYP` | Sharp contrast with LLM "shotgun debugging"; demonstrates differential diagnosis DAGs and transitive invalidation cascades. |

*(Archetype 2 remains a prime candidate for subsequent expansion in inventive design scenarios, while Archetype 6 can be folded into the advanced dynamics section of Archetype 1).*

### 5.3 Input for Ticket 05 (Minimal Ergonomic Improvements)

This survey reveals that Ariadne's core engine and schemas are already remarkably complete. The primary opportunities for enhancement lie entirely in **ergonomics and usability**:

1. **Card Template Additions (`src/cli/commands/template.ts`)**:
   - Add a `SPACE` template for architectural contradictions (including the 9-box System Operator and Separation Principles matrix).
   - Add a `DYN` template for stock-and-flow queue dynamics.
2. **CLI Ergonomic Transition Helper**:
   - Implement `ariadne transition advance <TRANS-id> --to <STATE> --receipt <receipt-payload>` to eliminate manual JSON editing of transition lifecycle states and receipts.
3. **Preflight Freshness Integration**:
   - Provide an agent hook or snippet that automatically runs `ariadne freshness` at the start of every session or task resume, presenting stale obligations directly in the prompt context.
