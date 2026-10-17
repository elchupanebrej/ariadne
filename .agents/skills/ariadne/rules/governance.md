# Epistemic Governance and Operational Standards

This document consolidates Ariadne's epistemic governance: the Problem State Tuple, Canonical Vocabulary, Provenance Lattice, Weakest-Precondition Rule, Graph Invariants, the 12 Developer Agent Operational Standards, the 10-Rung Evidentiary Ladder, Transitive Invalidation cascades, Depth Modes, and Epistemic Role Contracts.

---

## 1. Problem State Tuple & Canonical Vocabulary

Every operation MUST preserve the Problem State Tuple:
`⟨Behavioral Requirements, Invariants, Contradictions, Candidate Mechanisms, Epistemic Graph⟩`.

Significant statements MUST carry an Epistemic State, stable ID, title, payload/statement, provenance, and revision metadata. IDs MUST use canonical prefixes:

* `FRAME-*`: Problem and architectural domain frame.
* `CLM-*`: Engineering claim, including system behavioral invariants.
* `ASM-*`: Unverified working premise / assumption.
* `HYP-*`: Causal hypothesis.
* `CTR-*`: Technical or physical contradiction.
* `UNK-*`: Decision-significant unknown fact.
* `CAN-*`: Candidate mechanism under evaluation.
* `EVDREQ-*`: Structured evidence request.
* `EVD-*`: Empirical evidence result receipt.
* `TRANS-*`: Transition architecture (migration/rollback).
* `DEC-*`: Locked architectural decision.
* `NOT-*`: Operational notice (invalidation/drift).
* `EXP-*`: Empirical experiment or spike.

---

## 2. Provenance Lattice & Weakest Precondition

The Provenance Lattice follows the strict order of empirical groundedness:

$$\text{UNKNOWN} \sqsubset \text{ASSUMED} \sqsubset \text{PROPOSED} \sqsubset \text{DERIVED} \sqsubset \text{MEASURED} \sqsubset \text{FACT} \sqsubset \text{DECIDED}$$

* **UNKNOWN:** Required information is missing.
* **ASSUMED:** Working premise in use without direct proof.
* **PROPOSED:** Candidate mechanism under consideration.
* **DERIVED:** Deductive conclusion following strictly from verified antecedents.
* **MEASURED:** Reproducible quantitative observation (metrics, benchmarks, tests).
* **FACT:** Directly observed repository code, configuration, or active environment evidence.
* **DECIDED:** Locked choice verified by human decision or quality gate.

### Weakest-Precondition Rule
For a deductive claim $C$ based on premises $P_1, \dots, P_n$:
$$\text{prov}(C) = \bigsqcap_{i=1}^n \text{prov}(P_i)$$

The meet ($\sqcap$) clamps the result to `UNKNOWN` if any premise is `UNKNOWN`, and to `ASSUMED` if any premise is `ASSUMED`. `DERIVED` is valid only when all premises are `FACT`, `MEASURED`, or `DERIVED`. An `ASSUMED` premise MUST NOT justify a locked `DEC-*` node in Standard or Deep modes.

---

## 3. Graph Invariants & Storage Authority

* **DAG Integrity:** `derived_from` and `depends_on` edges MUST form a Directed Acyclic Graph. Logical cycles MUST be represented as `CTR-*` contradiction nodes, never deductive cycles.
* **Append-Only History:** Historical events are append-only. Invalidation adds a new event without deleting nodes.
* **Storage Authority:** In Standalone mode, state lives in `.ariadne/`. When GSD owns the project, `.planning/` files are canonical and Ariadne writes only under `.planning/ariadne/`.
* **User Challenges:** The `ariadne-user-challenge` skill governs unsupported premises, claims, and conflicts.
* **Composition:** `rules/composition.md`, `rules/composition-grilling.md`, `rules/composition-answers.md`, `rules/composition-implementation.md`, and `rules/composition-continuation.md` govern multi-agent workflows.

---

## 4. Developer Agent Operational Standards

The invoking agent MUST apply these 12 invariant rules across all tasks:

1. **Rule 1: No Code Before Framing.** The agent MUST frame behavioral requirements and invariants before code when a request names a mechanism.
2. **Rule 2: Inspect Repository Before Causal Claims.** The agent MUST inspect exact files and cite paths before stating a code-structure cause.
3. **Rule 3: Tag Provenance of Every Significant Claim.** The agent MUST use `[FACT]`, `[MEASURED]`, or `[ASSUMED]` tags where provenance matters.
4. **Rule 4: Separate Hypotheses from Fixes.** The agent MUST produce a failing reproduction or falsifying check before applying a causal fix.
5. **Rule 5: Diverse Search Breadth.** The agent MUST compare at least three candidates with different principles for a high-cost contradiction.
6. **Rule 6: Exhaust Existing System Resources First.** The agent MUST inspect database, operating-system, runtime, and installed dependency capabilities before adding a mechanism.
7. **Rule 7: Mandatory Adversarial Critique.** The agent MUST attack complexity shifts, hidden mutable state, and unverified assumptions before locking a decision.
8. **Rule 8: Match Verification Method to Claim.** The agent MUST use the Claim-Class Compatibility Gate; a unit test MUST NOT prove throughput or distributed safety.
9. **Rule 9: Prefer Falsifying Tests.** The agent MUST state the condition that would reject each important hypothesis or Candidate Mechanism.
10. **Rule 10: Maintain Competing Candidates for High-Cost Decisions.** The agent MUST isolate competing implementations in Deep mode when a decision has high change radius.
11. **Rule 11: Explicit Transition Architecture.** The agent MUST specify dual-running, migration, rollback, and decommissioning conditions for stateful changes.
12. **Rule 12: Conclude with Empirical Proof, Not Narrative.** The agent MUST finish with test receipts, diff evidence, or locked ADR evidence appropriate to the claim.

A quality gate MAY reject an artifact that violates any rule even when the implementation appears functional.

---

## 5. 10-Rung Evidentiary Ladder & Claim-Class Gate

An Evidence Request (`EVDREQ-*`) MUST name its claim class and minimum rung. An Evidence Result (`EVD-*`) MUST name the executed method, rung, result, and reproducible environment. A decision gate MUST reject an evidence result below the requested minimum rung.

### 10-Rung Ladder

| Rung | Method | Minimum Record |
| --- | --- | --- |
| **Rung 1: Static Plausibility** | Design or code inspection | Explicit assumptions and a falsification condition |
| **Rung 2: Compilation & Static Types** | Compiler, type checker, or linter | Command and clean diagnostic result |
| **Rung 3: Example-Based Unit Tests** | Deterministic examples | Test command and pass/fail result |
| **Rung 4: Property-Based Tests** | Generated invariant checks | Generator, property, and seed or run receipt |
| **Rung 5: Mutation Testing** | Mutant-killing test run | Mutation Score Indicator (`MSI >= 85%`) |
| **Rung 6: Integration & Contract Tests** | Real boundary or contract test | Boundary, fixtures, and compatibility result |
| **Rung 7: Load & Benchmark Testing** | Controlled workload and p95/p99 metrics | Workload, capacity, tail latency, and environment |
| **Rung 8: Fault Injection & Chaos Testing** | Failure, partition, or recovery injection | Fault, scope, recovery, and invariant result |
| **Rung 9: Canary & Dark Launching** | Shadow traffic or staged exposure | Comparison, rollback trigger, and live receipt |
| **Rung 10: Production Observability & Telemetry** | Sustained production evidence | SLI, error budget, period, and telemetry source |

### Claim-Class Compatibility Gate

| Claim Class | Minimum Rung | Suitable Evidence | Insufficient Evidence |
| --- | --- | --- | --- |
| **Syntactic structure** | Rung 2 | Compiler, type checker, linter | Narrative assertion |
| **Algorithmic logic** | Rung 3–4 | Unit or property-based tests | Happy-path manual run |
| **Test suite quality** | Rung 5 | Mutation testing with `MSI >= 85%` | Line coverage alone |
| **Boundary contract** | Rung 6 | Integration or contract test | Mocked in-memory unit test |
| **Throughput & Latency** | Rung 7 | Synthetic load benchmark with p99 | Unit test duration |
| **Distributed safety** | Rung 8 | Fault injection or partition test | Local sequential test |
| **Migration safety** | Rung 9 | Shadow traffic or dark launch | Staging smoke test |
| **Sustained reliability** | Rung 10 | SLI telemetry and error budget | One synthetic test run |

Unit tests MUST NOT verify Throughput & Latency, Distributed safety, or consensus claims. A benchmark MUST NOT prove Distributed safety. A staging smoke test MUST NOT prove Migration safety.

### Evidence Lifecycle
1. The operation creates an `EVDREQ-*` linked to the target claim.
2. A provider supplies or creates an `EVD-*` receipt (must include test command/source, stdout digest or telemetry ref, raw metrics, and environment).
3. The receipt records a verdict: `SUPPORTED`, `FALSIFIED`, or `INCONCLUSIVE`.
4. The Claim-Class Compatibility Gate compares actual rung to required minimum.
5. A supported result raises provenance only to the evidence it demonstrates; broader claims remain unresolved.
6. A falsifying result triggers Transitive Invalidation.

Machine-generated results are evidence, never autonomous authority. A decision-significant citation records its source or run identity, code revision, relevant configuration, method or command, result and reproducible receipt, required evidence rung, and demonstrated claim scope. A result may support only the claim scope demonstrated by that method; a broader claim remains unresolved until separately grounded. A current, reproducible existing artifact may satisfy the request without fresh execution when it meets the recorded resolution conditions, current source revision, configuration, method, result, minimum rung, and claim scope. Rerun only when the artifact is missing, stale, unreproducible, fails the request, or the claim depends on an execution-sensitive current state.

---

## 6. Transitive Invalidation

### Trigger & Traversal
When an `EVD-*` result with `MEASURED` or `FACT` provenance falsifies an `ASM-*` or `HYP-*` node:
- The engine records the target as `FALSIFIED`, preserves the old node, and appends an invalidation event.
- The engine traverses the reverse topology once across `depends_on`, `derived_from`, and `supports` edges (`O(V + E)` deterministic traversal).

### Cascading States
For each reachable node:
- `CLM-*` (Claim) $\to$ `NEEDS_REVIEW`.
- `CAN-*` (Candidate Mechanism) $\to$ `INVALIDATED` or `NEEDS_REVIEW`.
- `DEC-*` (Decision) $\to$ `RE-OPENED` and `NEEDS_REVIEW`.
- `TRANS-*` (Transition Architecture) $\to$ `BLOCKED`.

The cascade MUST NOT delete nodes or rewrite history. An active execution branch MUST stop when its Candidate Mechanism is `INVALIDATED`.

### Operational Notices
- In GSD mode: Emit `NOT-*` into `.planning/ariadne/NOTICES.jsonl`, update `active_notices` in `STATE.yaml`, and print `⚠️ ARIADNE OPERATIONAL NOTICE`.
- In Standalone mode: Persist notice under `.ariadne/NOTICES.jsonl` and link in `STATE.yaml`.

---

## 7. Epistemic Depth Modes

Depth Mode is orthogonal to host deployment mode and dictates epistemic completeness:

* **Fast:** Captures required behavior, active invariant, one Candidate Mechanism, one falsification condition, and smallest suitable `EVDREQ-*`. Runs inline with one agent. Enforces schema, provenance, and hard safety gates.
* **Standard:** Completes full operation artifact, inspects dependencies, compares at least 3 structurally distinct `CAN-*` mechanisms for active `CTR-*`, and runs Adversarial Critique before `DEC-*` lock.
* **Deep:** Standard requirements plus independent Adversarial Critique and empirical spikes for decision-significant unknowns. Uses ephemeral role subagents in isolated worktrees exchanging schema-validated Epistemic Delta Envelopes. Records transition and decommissioning evidence for temporary mechanisms.

The active mode is recorded in `STATE.yaml`. Mode changes preserve the graph and provenance; lowering depth NEVER erases unresolved unknowns, critique records, or required evidence.

---

## 8. Epistemic Role Contracts

Epistemic roles are responsibility contracts, not permanent agents. One agent may perform several roles sequentially:

* **FramingAgent:** Removes premature technology nouns; states required behavior, conditions, invariants, and observable delta. Emits `FRAME-*` and `CLM-*`.
* **DiagnosticAgent:** Starts from observed behavior/logs/traces; separates symptoms from mechanisms; constructs causal DAG; emits `HYP-*`, `CTR-*`, and `EVDREQ-*`.
* **ExplorationAgent:** Expands solution sets across mechanism classes and orthogonal axes; produces $\ge 3$ distinct `CAN-*` mechanisms with Separation Principles for active contradictions.
* **ArchitectureAgent:** Connects requirements, candidates, dependencies, and boundaries; states coupling, change radius, and transitions. Emits candidate specs and dependency/decision records.
* **DynamicsAgent:** Models time, load, retries, queues, version skew, tail latency, metastable failure, and resource accumulation. Emits `DYN-*` records.
* **ImplementationAgent:** Implements only verified/proposed candidates; preserves invariants; exposes executable evidence requests. MUST NOT self-approve or lock its own `DEC-*`.
* **VerificationAgent:** Selects matching Evidentiary Ladder rung; executes checks; tests invariants rather than private implementation details.
* **AdversarialReviewerAgent:** Attacks shifted complexity, hidden mutable state, unverified assumptions, and degraded failure modes before a candidate becomes `DECIDED`.

---

## 9. Global CLI Infrastructure & Lifecycle Reference

The `ariadne` CLI provides system lifecycle, workspace initialization, multi-agent Git synchronization, diagnostics, and quality gates that cross individual operation boundaries:

### Workspace & Skill Management
* `ariadne init [--root <path>]` — Initialize an epistemic workspace (`.ariadne/` or `.planning/ariadne/`) with append-only event log and projections.
* `ariadne install [--global] [--check]` — Unpack canonical skill bundle into `.agents/skills` or verify channel drift between npm package and local skills.

### System Diagnostics & Graph Delta
* `ariadne doctor [--format (json|human)]` — Perform comprehensive environment, workspace integrity, and storage checks.
* `ariadne delta <from> [<to>] [--root <FRAME-id>] [--node <id>]` — Compute structured epistemic graph changes across revisions or branches.
* `ariadne briefing <FRAME-id> [--prev-digest <digest>]` — Generate compact incremental resume briefing for context window restoration.
* `ariadne coverage <FRAME-id> [--format (json|markdown)]` — Audit claim-to-evidence coverage and open epistemic frontiers.

### Quality Gates & Artifact Ingestion
* `ariadne gate <name> [--format json]` — Validate the epistemic graph with `structural`, `semantic`, `epistemic`, `decision-scope`, or `all`.
* `npm run test:arch -- --testTimeout 15000` — Verify repository architecture and import invariants after source changes.
* `ariadne verify [--format json]` — Execute all registered epistemic and architectural verification gates.
* `ariadne ingest <file> [--type <type>]` — Ingest raw markdown notes or structured JSON files into typed graph nodes.
* `ariadne submit-evidence <artifact-file>` — Submit machine receipts into the graph without manual node construction.

### Multi-Agent Git Merge Drivers & Reconciliation
* `ariadne merge-setup [--hooks]` — Configure repository `.gitattributes` and Git merge driver for 3-way semantic graph merges.
* `ariadne merge-driver <ancestor> <current> <other> <result>` — Custom merge driver resolving append-only event streams without merge conflicts.
* `ariadne merge-doctor` — Validate local Git configuration for epistemic merge compatibility.
* `ariadne merge-check` — Verify branch reconciliation state and detect unmerged epistemic contradictions.
* `ariadne merge-sync` — Synchronize derived card projections and indexes after branch merge.
* `ariadne merge-resolve [--auto]` — Inspect and reconcile merge contradictions (`CTR-*`) in the graph.

### Database Migrations & Evolution Lab
* `ariadne migrate [--dry-run] [--rollback <id>]` — Execute graph schema migrations with atomic transactional rollback.
* `ariadne lab <subcommand>` / `evolution-lab <subcommand>` — Benchmarking and empirical evaluation bridge for agent frameworks.

### Discovery & Help Options
* `ariadne --help` or `ariadne -h` — Display root command usage and installed binaries.
* `ariadne --version` or `ariadne -v` — Display CLI package version.
* `ariadne <command> --help` — Display detailed flags, options, and JSON payload specifications for any subcommand (e.g. `ariadne node --help`, `ariadne edge --help`, `ariadne gate --help`).

