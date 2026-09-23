# Ariadne: Nine Operations of Systematic Inventive Thinking in Software Engineering

## Compact second edition

**Architecture, code, data, operations, and software agents**  
**Edition: September 2026**

---

> **Product boundary.** This book describes a reasoning method. The Ariadne
> package implements the Epistemic Graph and the minimum CLI, skill, and
> harness seam needed to preserve and validate it. It is not a general agent
> runtime, task manager, workflow engine, scheduler, or long-term-memory
> system; an invoking host retains those responsibilities.

## Abstract

At 2 AM, a payment API times out after committing a charge. The client retries, another worker cannot see the first result, and the customer is charged twice. A human proposes a larger connection pool because the dashboard shows saturation. An AI agent proposes generic idempotency middleware because the pattern resembles familiar incidents. The pool increases contention; the middleware works inside one process but not across regions. Both responses preserve the real defect: commit ownership is undefined across a retry boundary.

Ariadne treats software engineering as the reduction of decision-significant uncertainty. It does not replace architecture, domain-driven design, testing, SRE, threat modeling, performance engineering, systems thinking, or TRIZ. It extracts nine recurring operations from them:

1. Frame the problem.
2. Diagnose the constraint, cause, or contradiction.
3. Transform the existing system.
4. Explore structurally distinct solutions.
5. Obtain missing evidence.
6. Arrange dependencies and change boundaries.
7. Model behavior over time and under load.
8. Select by invariants, value, harm, and lifecycle cost.
9. Verify by execution and transition safely.

The method's characteristic advantage in software is executability. Claims can become tests, benchmarks, fault injections, migration rehearsals, and production observations. Its output is therefore not a persuasive design narrative but a traceable chain:

> **observed behavior → problem frame → competing causes → candidate transformations → executable evidence → justified decision → reversible transition**

This edition preserves the framework's concepts, formal tools, techniques, artifacts, and operating rules while consolidating repeated theory, examples, and templates.

---

## How to use this book

- During an incident, start with the Failure Atlas and the containment protocol below. Once harm is bounded, follow the minimum reasoning route: **Frame → Diagnose → Learn → Select → Verify**.
- For an unfamiliar architectural problem, use the full reasoning cycle in Part 3.
- For a local reversible change, use Fast mode and one lean task card.
- For state, protocol, security, or distributed-system changes, use Standard or Deep mode and make the transition architecture explicit.
- Do not execute all nine operations ceremonially. Route to the operation that reduces the most expensive remaining uncertainty.

Formal notation is included only where it changes an engineering decision. Every symbol must map to observable evidence: a log line, trace, invariant, workload, dependency edge, test result, or rollout state.

### Incident mode: contain and learn in parallel

A production incident has two clocks: the **harm clock** and the **knowledge clock**. When money, data integrity, security, safety, or availability is actively degrading, limiting harm outranks completing a causal explanation. Run two linked tracks:

| Track | Immediate work | Guardrail |
|---|---|---|
| **Contain and stabilize** | Stop destructive writes, shed or reroute load, disable a failing path, cap retries, isolate a tenant, or enter a defined degraded mode. | Preserve the strongest safety invariant available. Make every mitigation observable, reversible where possible, time-bounded, and owned. |
| **Preserve evidence and learn** | Capture timestamps, traces, queue depth, configuration, deployed versions, recent changes, and raw failure samples; frame the violated invariant and keep competing causes. | Record every mitigation because it changes the system being diagnosed. Do not treat improvement after a broad intervention as proof of one cause. |

```mermaid
flowchart TD
    Trigger["Active production harm"] --> Safety["Contain and stabilize<br/>limit writes, load, retries, or blast radius"]
    Trigger --> Evidence["Preserve evidence<br/>versions, traces, queues, changes"]
    Safety --> HarmGate{"Is harm no longer growing?"}
    HarmGate -->|no| Safety
    Evidence --> Frame["Frame violated behavior and invariants"]
    Frame --> Diagnose["Diagnose competing mechanisms"]
    HarmGate -->|yes| Correction["Select the smallest reversible correction"]
    Diagnose --> Correction
    Correction --> Recovery["Verify recovery, drain stocks, and ramp gradually"]
    Recovery --> StableGate{"Stable under representative load?"}
    StableGate -->|no| Safety
    StableGate -->|yes| Followup["Record residual unknowns<br/>and permanent corrective work"]
```

Containment is a temporary candidate, not the final diagnosis. Before restoring traffic, pass three gates: damage is no longer increasing; queues, retries, and other accumulated work can drain; and the recovery path remains inside declared safety and rollback bounds. If the safe action is uncertain, prefer the failure mode whose harm is bounded and explicit—for example, returning `pending` or rejecting new writes rather than risking duplicate financial effects.

## Contents

- [Part 0. Failure Atlas](#part-0-failure-atlas)
- [Part 1. The shared foundation](#part-1-the-shared-foundation)
- [Part 2. The nine operations](#part-2-the-nine-operations)
  - [1 — Frame](#21-operation-1--frame-and-model-the-problem)
  - [2 — Diagnose](#22-operation-2--find-the-constraint-cause-or-contradiction)
  - [3 — Transform](#23-operation-3--transform-the-existing-system)
  - [4 — Explore](#24-operation-4--explore-architectures-and-implementations)
  - [5 — Learn](#25-operation-5--expand-knowledge-and-obtain-evidence)
  - [6 — Arrange](#26-operation-6--arrange-dependencies-and-change-boundaries)
  - [7 — Dynamics](#27-operation-7--understand-behavior-over-time-and-under-load)
  - [8 — Select](#28-operation-8--determine-engineering-value-and-select)
  - [9 — Verify and transition](#29-operation-9--verify-by-execution-and-transition-safely)
- [Part 3. The unified reasoning cycle](#part-3-the-unified-reasoning-cycle)
- [Part 4. Working artifacts](#part-4-working-artifacts)
- [Part 5. Software-specific guidance](#part-5-software-specific-guidance)
- [Appendix A. The 36 techniques](#appendix-a-the-36-techniques)
- [Appendix B. Practice × operation map](#appendix-b-practice--operation-map)
- [Appendix C. Glossary](#appendix-c-glossary)
- [Appendix D. Selected bibliography](#appendix-d-selected-bibliography)

---

# Part 0. Failure Atlas

| Operation | Typical failure | Human error | AI-agent error | Correction |
|---|---|---|---|---|
| **1. Frame** | “Add Redis” becomes the task; cached authorization survives revocation. | Protects a prior commitment. | Treats the prompt's noun as an instruction. | State actual and required behavior, conditions, invariants, and boundary without naming a mechanism. |
| **2. Diagnose** | More replicas reduce throughput because all contend on one ledger lock. | Optimizes the hottest visible component. | Mistakes correlation or a common pattern for causality. | Keep competing causal hypotheses and run a differentiating intervention. |
| **3. Transform** | A new queue hides latency but adds duplicate delivery, lag, and another on-call system. | Addition is visible and organizationally legible. | Completes a fashionable reference architecture. | Try removal, delegation, localization, reordering, and native resources before adding a mechanism. |
| **4. Explore** | Five alternatives share one HTTP/database/cache topology and one flaw. | Anchors on skills and sunk cost. | Samples near-duplicate high-probability designs. | Separate decision dimensions and generate different operating principles. |
| **5. Learn** | A migration assumes a database capability that the deployed version lacks. | Trusts memory to avoid delay. | Fills missing facts with fluent priors. | Name the decision-significant unknown and run the cheapest decisive probe. |
| **6. Arrange** | One tax-rule change touches UI, services, schema, and five release pipelines. | Normalizes organizational coupling. | Adds interfaces while preserving shared data and releases. | Map co-change, data, runtime, and ownership dependencies; cut accidental edges. |
| **7. Dynamics** | Retries turn a 30-second slowdown into a 40-minute outage. | Reasons from averages and steady state. | Checks a path once and omits queues, delay, and feedback. | Model stocks, rates, delays, saturation, recovery, and mixed-version phases. |
| **8. Select** | A weighted matrix chooses a platform that violates data-residency law. | Tunes weights toward a favorite. | Invents precise-looking scores. | Reject invariant violations first; compare survivors by evidence, Pareto dominance, and lifecycle cost. |
| **9. Verify** | New code passes tests, but a big-bang column rename breaks old binaries and rollback. | Equates target correctness with deployability. | Sees the checkout, not live mixed-version state. | Match evidence to claims; use expand/contract, parity checks, canaries, and rehearsed rollback. |

Humans and models fail differently but reinforce one another. Under stress, a model supplies a fluent familiar mechanism; a tired engineer mistakes fluency for evidence; the accepted change adds state, coupling, or load; the worsened system produces more stress. The loop breaks when every proposal must survive a technology-neutral frame, competing causes, inspected evidence, hard invariants, and an executable check.

```mermaid
flowchart LR
    Stress["Production stress<br/>missing context"] --> AI["AI lexical completion<br/>selects a familiar mechanism"]
    AI --> Plausible["Fluent, plausible proposal<br/>without system evidence"]
    Plausible --> Human["Human fatigue, availability,<br/>confirmation, and closure bias"]
    Human --> Change["Change accepted without<br/>invariant or causal check"]
    Change --> Damage["More state, coupling,<br/>load, or transition risk"]
    Damage --> Stress

    O1["1 Frame"] -. blocks solution anchoring .-> AI
    O2["2 Diagnose"] -. requires competing causes .-> Plausible
    O3["3 Transform"] -. counters addition bias .-> Change
    O4["4 Explore"] -. breaks candidate monoculture .-> Plausible
    O5["5 Learn"] -. replaces priors with evidence .-> AI
    O6["6 Arrange"] -. exposes hidden coupling .-> Damage
    O7["7 Dynamics"] -. reveals feedback over time .-> Damage
    O8["8 Select"] -. rejects invariant violations .-> Change
    O9["9 Verify"] -. requires execution and safe transition .-> Change
```

---

# Part 1. The shared foundation

## 1.1 Methods are bundles; operations are moves

Software schools use different names for overlapping work. DDD locates semantic boundaries, TDD creates rapid executable feedback, SRE studies production behavior, threat modeling shifts perspective toward adversaries, performance engineering locates capacity limits, and TRIZ seeks transformations that remove contradictions. Each also mixes several kinds of work. Asking which school is universally best is therefore the wrong question.

An **operation** is a method-independent transformation of the current problem state. It has:

- an input uncertainty;
- an action that reduces it;
- an inspectable artifact;
- a stop condition.

Use schools as technique libraries. Route by the uncertainty present now.

### Intellectual lineage

The framework consolidates rather than replaces its sources:

| Source | Contribution retained here |
|---|---|
| Jackson, Parnas, Dijkstra, Hoare, Lamport, Bass–Clements–Kazman | Separate domain from machine, hide volatile decisions, separate concerns, state contracts, distinguish safety/liveness, and quantify quality scenarios. |
| Altshuller and TRIZ | Contradictions, separation principles, trimming, existing resources, and ideality. |
| Goldratt and Theory of Constraints | System-level constraint, causal trees, and assumptions behind apparent conflicts. |
| Pearl and causal inference | Mechanism graphs, confounders, interventions, and the difference between correlation and cause. |
| Zwicky and Suh | Morphological exploration and independence between functional requirements and design parameters. |
| Simon and Howard | Bounded search, satisficing, and the expected value of information. |
| Meadows, Sterman, Little, Kleinrock, and scalability theory | Stocks, flows, feedback, queues, saturation, and coordination limits. |
| Popper, Dijkstra, property-based and mutation testing | Falsification, limits of testing, generated counterexamples, and test-oracle strength. |
| SRE, performance, observability, chaos engineering, and expand/contract | Production evidence, failure injection, canaries, rollback, and safe change of live systems. |
| DDD, refactoring, database and distributed-systems theory | Semantic boundaries, behavior-preserving transformation, transaction/state invariants, and limits of coordination. |
| Security and safety engineering | Least privilege, fail-safe defaults, complete mediation, threat perspective, hazard analysis, and containment. |

No item supplies the complete method. Ariadne's contribution is to route among their operations while keeping claims, evidence, and invalidation connected.

## 1.2 Epistemic state

At time (t), represent the engineering state as:

\[
\mathcal S_t = \langle \mathcal K_t, \mathbf U_t, \mathcal G_t, \mathcal C_t \rangle
\]

where:

- \(\mathcal K_t\) is established and provisional knowledge;
- \(\mathbf U_t\) is uncertainty across framing, diagnosis, transformation, search, knowledge, dependencies, dynamics, value, and verification;
- \(\mathcal G_t\) is a graph of claims, evidence, candidates, and decisions;
- \(\mathcal C_t\) is the set of hard constraints and invariants.

An operation updates that state:

\[
\mathcal S_{t+1}=\mathcal O_k(\mathcal S_t,\Delta_{input})
\]

The useful unit is not “a document was written” but “an uncertainty was reduced enough to permit or reject an action.”

### Provenance

Every important claim carries one of seven tags:

| Tag | Meaning |
|---|---|
| `FACT` | Directly inspectable repository, system, or domain fact. |
| `MEASURED` | Quantitative result with recorded conditions. |
| `DERIVED` | Deduction from adequate antecedents. |
| `ASSUMED` | Provisional, unverified premise. |
| `PROPOSED` | Candidate mechanism under evaluation. |
| `UNKNOWN` | Missing information that can change the decision. |
| `DECIDED` | Recorded decision backed by sufficient evidence. |

Provenance is not a simple ladder of truth. A measurement may be precise but unrepresentative; a fact may become stale; a decision is an action, not a fact. The operational rule is simpler:

> A conclusion cannot be stronger than its weakest decision-significant premise.

If evidence falsifies a premise, mark dependent hypotheses, candidates, calculations, tests, and decisions invalid. Evidence accumulates; belief must remain revisable.

### Typed nodes and relations

The full notation is optional, but these prefixes make handoffs auditable:

| Prefix | Unit |
|---|---|
| `OBS-`, `CLM-`, `ASM-` | Observation, claim, assumption |
| `FRAME-` | Behavioral frame and invariants |
| `HYP-`, `CTR-` | Causal hypothesis, contradiction |
| `TRF-`, `SPACE-`, `CAN-` | Transformation, solution space, candidate |
| `UNK-`, `EVDREQ-`, `EVD-` | Unknown, evidence request, evidence result |
| `DEP-`, `DYN-` | Dependency and dynamics models |
| `VAL-SELECT-`, `VAL-` | Selection record and verification card |
| `TRANS-`, `DEC-` | Transition plan and decision record |

Useful relations are `supports`, `contradicts`, `depends_on`, `falsifies`, and `invalidates`. Keep the graph as small as the task allows.

```mermaid
graph TD
    classDef fact fill:#e1f5fe,color:#111,stroke:#0288d1,stroke-width:2px;
    classDef hyp fill:#fff3e0,color:#111,stroke:#f57c00,stroke-width:2px;
    classDef evdreq fill:#f3e5f5,color:#111,stroke:#7b1fa2,stroke-width:2px;
    classDef evd fill:#e8f8f5,color:#111,stroke:#26a69a,stroke-width:2px;
    classDef can fill:#ede7f6,color:#111,stroke:#512da8,stroke-width:2px;

    F1["FACT-01: p99 Latency = 420ms"]:::fact --> HYP1["HYP-01: Lock Contention on Table X"]:::hyp
    HYP1 -->|depends_on| ASM1["ASM-01: Writes must be serialized"]:::hyp
    HYP1 --> REQ1["EVDREQ-01: Lock Profiler Benchmark"]:::evdreq
    REQ1 --> EVD1["EVD-01: 90% time spent in LockWait"]:::evd
    EVD1 -->|supports| HYP1
    HYP1 --> CAN1["CAN-01: Partitioned In-Memory WAL"]:::can
```

## 1.3 Ten governing principles

1. **Functional decoupling:** define the outcome before the carrier.
2. **Causal primacy:** for diagnosis, test a mechanism before changing the system around it.
3. **Resource exhaustion:** inspect existing code, types, database, runtime, OS, and platform before adding machinery.
4. **Function preservation:** when removing a component, identify where each necessary function goes.
5. **Contradiction separation:** try separation in time, space/state, condition, or structural level before accepting a compromise.
6. **Structural diversity:** different vendors implementing the same topology are one candidate class.
7. **Localized change:** boundaries should contain independent reasons for change.
8. **Dynamic realism:** evaluate queues, tails, feedback, failures, recovery, and transition phases, not only steady state.
9. **Lifecycle ideality:** count code, state, infrastructure, operations, cognition, harm, and migration—not just build cost.
10. **Executable closure:** important claims require fitting evidence, and risky changes require a reversible transition.

These principles are risk-scaled. A one-line local refactor does not need a morphological study. A multi-region ledger does.

---

# Part 2. The nine operations

```mermaid
flowchart TB
    subgraph ProblemSpace["Problem-space modeling"]
        OPS1["Op 1 Frame and Model<br/>(Purpose, invariants)<br/>Op 2 Find Constraint, Cause, Contradiction<br/>(Causality, bottlenecks)<br/>Op 5 Expand Knowledge and Evidence<br/>(Empirical spikes)"]
    end

    subgraph SolutionSpace["Solution-space synthesis"]
        OPS2["Op 3 Transform the System<br/>(Trimming, separation, delegation)<br/>Op 4 Explore Architectures<br/>(Morphological dimensions)<br/>Op 6 Arrange Dependencies<br/>(Coupling, cohesion)"]
    end

    subgraph DynamicsValidation["Dynamics, value, and safe transition"]
        OPS3["Op 7 Understand Dynamics and Load<br/>(Queues, feedback, metastability)<br/>Op 8 Determine Value and Select<br/>(Ideality, trade-offs)<br/>Op 9 Verify and Transition<br/>(Executable proof, zero downtime)"]
    end

    OPS1 --> OPS2
    OPS2 --> OPS3
    OPS3 -.->|Falsification / invalidation| OPS1
```

## 2.1 Operation 1 — Frame and model the problem

### Failure first

A team receives “add Redis so authorization is faster.” It caches permission decisions for five minutes. A compromised account is revoked, but the cached positive decision still authorizes a transfer. The implementation satisfies the request and violates the safety requirement.

The failure began before coding: the proposed carrier was mistaken for the required behavior.

### Main question

> What observable behavior must change, under what conditions, and within what safety and liveness invariants—independent of the implementation?

Define the behavioral delta:

\[
\Delta B = B_{required}-B_{actual}
\]

For the authorization example:

- **Actual:** a revoked principal can be accepted for up to five minutes.
- **Required:** a revoked grant is rejected globally within 250 ms.
- **Safety:** no revoked principal may authorize a transfer after the tolerated propagation window.
- **Liveness:** valid requests complete within the latency objective.

### Four techniques

1. **Separate function from implementation.** Replace “add Kafka” with “absorb a ten-second burst of 100k events/s while a 10k events/s sink drains, without data loss.” Treat technology constraints as constraints only when their authority and reason are explicit.
2. **Describe actual and required behavior.** Use preconditions, stimulus, environment, response, and response measure. A compact contract is \(\{P\}\ C\ \{Q\}\), plus invariants that must hold in intermediate states.
3. **Shift the boundary.** Inspect function, module, process, service, datastore, platform, user workflow, and operational pipeline. A local symptom may be caused or best solved outside the initially named component.
4. **Shift perspective.** Check the user, data owner, operator, adversary, adjacent system, regulator, and future maintainer. Different perspectives reveal different invariants.

Jackson's problem-frame relation summarizes the task:

\[
\mathcal D,\mathcal M \vdash \mathcal R
\]

Domain properties \(\mathcal D\) include dropped packets, duplicate clicks, and clock drift. The machine specification \(\mathcal M\) must produce requirements \(\mathcal R\) in that imperfect domain. Naming a tool before describing \(\mathcal D\) and \(\mathcal R\) reverses the reasoning.

Quality attributes become usable through a six-part scenario: **source, stimulus, artifact, environment, response, measure**. “Fast and secure” is not a contract; “under a 50k request/s burst during one-region loss, valid authorization responses remain below 50 ms p99 and revoked grants are never served beyond 250 ms” is.

### Deliverable and stop condition

A minimal `FRAME-` contains:

```markdown
# FRAME-ID — Decision
- Actual behavior and evidence:
- Required behavior and measure:
- Safety invariants:
- Liveness invariants:
- Included/excluded boundary:
- Assumptions and unknowns:
- Forbidden premature commitments:
```

Stop when a reviewer can write a technology-neutral failing acceptance check, distinguish invariants from preferences, name the boundary, and identify the decision. Do not stop with vague adjectives, a protocol disguised as a requirement, or a scope large enough to include the whole organization.

## 2.2 Operation 2 — Find the constraint, cause, or contradiction

### Failure first

Throughput falls as replicas are added. CPU is high, so the team adds instances. All replicas contend on one serialized ledger lock; coordination cost rises and throughput falls further. CPU and latency were correlated symptoms, not the limiting mechanism.

### Main question

> What mechanism produces the observed behavior, what constrains end-to-end performance, and which requirements or states are in conflict?

Keep these distinct:

- A **symptom** is observed behavior.
- A **causal hypothesis** predicts how an intervention changes that behavior.
- A **constraint** caps the throughput of the whole system.
- A **technical contradiction** improves one property while degrading another.
- A **physical contradiction** requires one parameter to take opposed states under different conditions.

### Four techniques

1. **State contradictions.** A technical contradiction is a trade-off such as “more replicas improve parallel work but increase coherency traffic.” Deepen it into a physical contradiction: “state must be shared for invariant X and not shared for independence Y.” Then seek separation by time, ownership, mode, or level.
2. **Locate the binding constraint.** Trace hardware, OS, runtime, synchronization, storage, network/topology, and delivery flow. Optimizing a non-constraint does not improve system throughput.
3. **Build a causal graph.** Preserve competing hypotheses. For each edge, ask whether the cause is necessary, sufficient with other conditions, and stated without a leap.
4. **Expose assumptions.** Invert imperatives such as “all events need global FIFO” or “the caller must wait for commit.” Ask what enabler would make the opposite safe.

### Minimal quantitative tools

Little's Law relates work in progress \(L\), arrival rate \(\lambda\), and residence time \(W\):

\[
L=\lambda W
\]

If latency grows tenfold at constant arrival rate, required concurrency grows tenfold. Increasing a pool may only enlarge the queue.

Amdahl's Law bounds speedup when fraction \(\sigma\) is serialized:

\[
S(N)=\frac{N}{1+\sigma(N-1)},\qquad \lim_{N\to\infty}S(N)=\frac1\sigma
\]

The Universal Scalability Law adds pairwise coherency cost \(\kappa\):

\[
X(N)=\frac{\gamma N}{1+\sigma(N-1)+\kappa N(N-1)}
\]

If \(\kappa>0\), throughput peaks near

\[
N^*=\sqrt{\frac{1-\sigma}{\kappa}}
\]

and can decline as workers are added. These models locate regimes; they do not prove a cause. Confirm shared locks, invalidation, replication, pool contention, or other coordination with measurements.

### Differentiating evidence

An experiment is useful when competing hypotheses predict different outcomes. If “CPU saturation” and “connection-pool starvation” both explain timeouts, temporarily remove database wait while keeping compute load comparable. Pre-commit the result that would falsify each hypothesis.

Example:

```markdown
HYP-01: synchronous RPC inside an open DB transaction causes pool exhaustion.
EVDREQ-01: replace the RPC with a controlled 5 ms stub under 2k RPS.
Falsify HYP-01 if p99 falls by <50 ms and pool wait remains unchanged.
```

One reproducible counterexample can falsify a universal claim; repeated confirmation cannot prove the absence of counterexamples.

### Deliverable and stop condition

A minimal `DIAG-` records observations, competing hypotheses, causal links, the current constraint, contradictions, assumptions, and differentiating evidence requests.

Stop when each important hypothesis is falsifiable, correlations have proposed mechanisms, the binding constraint is localized, conflicts are expressed in required states, and high-risk assumptions are explicit. Avoid single-villain “root causes” in complex incidents, timeout/pool inflation, optimization away from the constraint, and telemetry selected after the preferred story.

## 2.3 Operation 3 — Transform the existing system

### Failure first

A synchronous telemetry writer misses its latency objective during bounded bursts. The redesign adds a broker, consumers, schema registry, retry topic, and new operational ownership. Request latency improves, but duplicate delivery corrupts counters and lag hides freshness failure. The original need was only ten seconds of bounded absorption.

### Main question

> How can the current topology, ownership, timing, quantity, or mechanism change while preserving invariants and minimizing new machinery?

The useful unit is a **function carrier**: the component or platform primitive responsible for a required function. Removing a carrier is valid only if its necessary functions disappear or move explicitly.

Software ideality adapts the TRIZ ratio:

\[
I=\frac{\sum F_{useful}}{\sum F_{harmful}+\sum C_{lifecycle}}
\]

The ideal final result supplies the function with no dedicated component. It is a direction, not an excuse to ignore reliability or security.

### Four separation principles

- **Time:** write now and compact later; validate asynchronously; use lifecycle phases.
- **Space or state ownership:** separate hot/cold data, reads/writes, tenants, privileges, or partition owners.
- **Condition or mode:** use fast/slow paths, circuit breaking, adaptive batching, or degraded operation.
- **Parts from whole:** let simple local elements produce a stronger aggregate property, as local appends support cluster consensus.

```mermaid
graph TD
    subgraph CONT["Software contradiction: parameter P must be X and not-X"]
        C["C1 Strict consistency vs. high availability<br/>C2 High throughput vs. sub-millisecond latency<br/>C3 Zero-copy performance vs. memory safety"]
    end

    CONT --> SP["Software separation principles"]
    SP --> P1["1. Separation in time<br/>(phases, epochs, batching, async)"]
    SP --> P2["2. Separation in space / state<br/>(partitioning, CQRS, sharding, domains)"]
    SP --> P3["3. Separation on condition<br/>(adaptive fast path, circuit breaking, workload regimes)"]
    SP --> P4["4. Separation of parts from whole<br/>(local mechanism vs. aggregate property)"]
```

### Five techniques

1. **Remove or reduce.** Delete obsolete work, pass-through services, redundant mappings, duplicate state, or coordination. A database constraint may replace a distributed lock; a covering index may replace a cache.
2. **Split or localize.** Split by state owner, volatility, criticality, time, privilege, or workload—not by fashionable nouns. Localization is valuable when it contains change or failure.
3. **Combine, co-locate, or delegate.** Put operations that require one invariant inside one transaction or process. Delegate to an existing database, compiler, runtime, OS, gateway, or client when it already supplies the guarantee.
4. **Replace the mechanism.** Change locking to optimistic concurrency, mutable state to an append-only log, polling to notification, object graphs to columnar layout, or remote calls to local computation.
5. **Change quantity, order, time, or placement.** Batch, reorder, precompute, defer, move compute to data, change partition count, or alter acknowledgement boundaries.

Apply them in that order as a search discipline, not a law. Security validation at a trust boundary and redundancy required for fault tolerance are not optional “complexity.”

### Function-carrier check

| Removed carrier | Required function | New carrier | Preserved proof |
|---|---|---|---|
| Validation service | Schema validation | Existing gateway | Contract tests reject the same invalid payloads. |
| Router service | Tenant partitioning | Producer partition key | Property test preserves tenant ordering. |
| Lock service | Unique booking | Database unique constraint | Concurrent insert test admits at most one booking. |

### Deliverable and stop condition

For each `TRF-`, record the operator, original carrier, new carrier, added/removed state, preserved invariants, expected harms, and a falsifying check. Promote only structurally different results to `CAN-` candidates.

Stop after the bounded search budget has produced meaningful alternatives, every removed function is accounted for, and candidates preserve the frame. Reject resume-driven refactors, orphaned functions, arbitrary microservice splits, accidental distributed transactions, and edge delegation that trusts unvalidated clients.

## 2.4 Operation 4 — Explore architectures and implementations

### Failure first

A team compares five databases behind the same synchronous service, centralized state, cache, and request-response topology. The products differ; the operating principle does not. The shared flaw survives selection.

### Main question

> Which independent design dimensions exist, and what viable candidates use genuinely different operating principles?

Brainstorming tends to orbit the first idea. Morphological analysis makes the search explicit. If dimension \(D_i\) has values \(v_{i,j}\), the raw solution field is:

\[
\mathcal S=D_1\times D_2\times\cdots\times D_n
\]

The cross-product is a map, not a requirement to enumerate everything. Hard invariants and incompatibilities should prune it early.

```mermaid
flowchart LR
    subgraph DIMS["Orthogonal dimensions"]
        D["D1 State ownership<br/>D2 Consistency model<br/>D3 Ingestion protocol<br/>D4 Deduplication mechanism<br/>D5 Computation placement"]
    end

    subgraph RAW["Raw combinatorial space"]
        RAW_SPACE["S = D1 × D2 × D3 × D4 × D5"]
    end

    subgraph PRUNE["Two-tier pruning"]
        T1["1. Physical and business invariants"] --> T2["2. Compatibility and independence"]
    end

    subgraph ADMISSIBLE["Admissible candidates"]
        V1["CAN-01: Log-partitioned single writer<br/>CAN-02: Distributed actors with local WAL<br/>CAN-03: Asynchronous CQRS with CDC"]
    end

    DIMS --> RAW --> PRUNE --> ADMISSIBLE
```

### Four techniques

1. **Generate distinct directions.** Force changes in operating principle: central versus partitioned ownership, synchronous versus asynchronous timing, coordination versus single-writer execution, remote versus in-process placement, mutable versus log-derived state.
2. **Isolate decision dimensions.** Each dimension should describe one independent choice, use mechanism names rather than brands, cover a required function, and contain mutually distinguishable values.
3. **Combine branches into coherent candidates.** Construct a few complete vectors. Include the current baseline, a minimal/native-resource option, and alternatives optimized for materially different goals or failure models.
4. **Prune incompatibilities.** First remove violations of safety, law, physical limits, and liveness. Then remove internally incompatible or tightly coupled combinations.

### Reusable architectural dimensions

| Dimension | Representative values | Main tension |
|---|---|---|
| State ownership | One leader; key partitions; replicated peers; client-local | Simplicity and global invariants vs. availability and scale |
| Consistency | Linearizable; causal/session; monotonic; eventual/CRDT | Coordination latency vs. anomaly window |
| Compute placement | Client; edge; application; database; batch worker | Network cost vs. control and elasticity |
| Timing | Eager; lazy; stream-triggered; batch/epoch | Freshness vs. smoothing and efficiency |
| Communication | In-process; RPC; broker; append-only log; shared memory; gossip | Direct latency vs. decoupling and recovery |
| Recovery | Fail fast/restart; idempotent retry; compensation; fallback | State complexity vs. availability |
| Packaging | Modular monolith; processes/services; serverless; embedded/kernel | Isolation/autonomy vs. operational and IPC cost |
| Coordination | Orchestrator; choreography; single writer; optimistic concurrency | Global control vs. bottleneck and coupling |
| Storage/access | B-tree relational; LSM key-value; columnar; graph; immutable journal | Transactional access vs. write or analytical shape |

These axes are prompts, not a universal schema. Use only those that affect the decision.

### Orthogonality and pruning

Two candidates that differ only by library, vendor, or language are one mechanism class. A rough normalized Hamming distance can expose near-duplicates:

\[
d_H(a,b)=\frac{1}{n}\sum_{i=1}^{n}\mathbf 1[a_i\ne b_i]
\]

Do not turn \(d_H\) into a false quality score. It only asks whether options actually differ.

Pruning is non-compensatory:

- a design cannot be simultaneously linearizable, always available, and partition tolerant across an unreliable network;
- a zero-data-loss requirement rules out an unlogged volatile buffer;
- a sub-5 ms cross-region write objective rules out synchronous multi-region coordination when propagation alone exceeds the budget;
- a change that forces unrelated clients, schemas, and routers to move together violates independence even if each component looks reasonable.

### Example solution space

For command ingestion, use four dimensions:

| Candidate | Ingestion | Durability | Concurrency | Recovery |
|---|---|---|---|---|
| Baseline | Synchronous HTTP | Shared RDBMS transaction | Pessimistic lock | Client retry |
| Log-centric | Append-only stream | Replicated log | Key partitions | Replay + idempotency |
| Single-writer | Shared-memory ring | Sequential WAL | One sequencer | Supervisor restart + replay |
| Minimal | Direct application call | Existing DB WAL | Optimistic compare-and-set | Transaction retry |

The table does not select a winner. Operations 5–8 expose unknowns, coupling, dynamics, and value.

### Deliverable and stop condition

A `SPACE-` records dimensions, values, hard pruning reasons, and a small set of complete `CAN-` vectors. Each candidate names its invariants, state owners, failure model, new mechanisms, and at least one falsifying evidence request.

For a consequential decision, stop when at least three surviving candidates differ by mechanism, not label; all pass hard invariants; dimensions are sufficiently independent; and each candidate is testable. Stop earlier for a local reversible change. Avoid combinatorial enumeration, false constraints inherited from current tooling, and detailed optimization before the candidate classes are known.

## 2.5 Operation 5 — Expand knowledge and obtain evidence

### Failure first

A six-week migration assumes that the deployed database version can build a unique index without blocking writes. A staging rehearsal finally shows a locking validation phase that violates the zero-downtime invariant. A version check and ten-minute load rehearsal could have killed the plan on day one.

### Main question

> What missing fact can change the decision, and what is the cheapest sufficiently decisive way to obtain it?

Do not confuse a lack of options with a lack of knowledge. If there are no different mechanism classes, return to Transform or Explore. If candidates exist but a fact separates them, use Learn.

### Four techniques

1. **Formulate decision-significant unknowns.** “Learn more about database migrations” is unbounded. “On version 15.4, does unique-index validation block writes for more than 100 ms at 2k writes/s?” can change a candidate's viability.
2. **Extract knowledge from existing sources.** Inspect code and types, dependency locks, schemas and migrations, call graphs, git co-change history, traces, query plans, metrics, incident reports, and primary documentation.
3. **Transfer mechanisms from other domains.** Abstract the invariant before borrowing. Read-copy-update can inform read-heavy configuration; TCP congestion control can inform adaptive RPC concurrency; double-entry accounting can inform immutable financial journals. Borrow the conditions and failure limits, not merely the name.
4. **Generate knowledge by experiment.** Use a disposable spike, characterization test, benchmark, profiler, fault injection, or shadow run. Vary one decision variable when practical and pre-commit the falsification boundary.

```mermaid
graph TD
    OP5["Operation 5: Obtain missing evidence"]
    OP5 --> T51["Formulate decision-significant unknowns"]
    OP5 --> T52["Extract existing knowledge"]
    OP5 --> T53["Transfer mechanisms from other domains"]
    OP5 --> T54["Generate knowledge experimentally"]

    T51 --> Q1["Fact vs. assumption vs. unknown"]
    T51 --> Q2["Decision impact and EVOI"]
    T52 --> S1["Code, types, schemas, history"]
    T52 --> S2["Traces, profiles, telemetry"]
    T53 --> S3["OS, networks, accounting, hardware"]
    T54 --> S4["Spikes and benchmarks"]
    T54 --> S5["Fault injection and shadow traffic"]
```

### Value of information

Information is valuable only when it can improve the action. With actions \(a\), uncertain states \(\theta\), probabilities \(P(\theta)\), and utility \(U(a,\theta)\), the upper bound of perfect information is:

\[
EVPI=\sum_\theta P(\theta)\max_a U(a,\theta)-\max_a\sum_\theta P(\theta)U(a,\theta)
\]

For an imperfect experiment \(E\):

\[
EVOI(E)=EVSI(E)-C(E)
\]

Run it when the expected avoided decision loss exceeds the experiment's cost and it is the best available evidence action. Exact probabilities are often unavailable; an ordinal estimate—small, medium, large—is still better than open-ended research.

### Evidence request

```markdown
# EVDREQ-ID
- Resolves: UNK-ID / tests HYP-ID
- Decision changed if:
- Procedure and environment:
- Controlled variables:
- Metrics and raw artifacts:
- Falsification threshold:
- Time/cost budget:
```

A good spike is disposable and answers one question. Performance experiments record warm-up, workload distribution, payload, concurrency, hardware, software versions, and tail metrics. Closed-loop load generators can hide overload through coordinated omission; use an open arrival model when the production source does not wait for the server.

### Grounding order

For code-related claims, inspect in this order as needed:

1. syntax, signatures, types, nullability, and implementations;
2. imports, callers, ownership, and runtime topology;
3. schemas, indexes, serializers, constraints, and migration history;
4. version history, churn, and co-change;
5. runtime traces, profiles, query plans, saturation, and error budgets.

Do not infer a production bottleneck from source code alone, and do not infer a stable contract from telemetry alone. Static and dynamic evidence answer different questions.

### Deliverable and stop condition

Maintain only decision-relevant `UNK-`, `ASM-`, `EVDREQ-`, and `EVD-` entries. Each result includes provenance, environment, raw artifact, verdict, and affected nodes.

Stop when:

- the next experiment has non-positive expected value;
- the decision is invariant across remaining plausible states;
- all hard safety and liveness claims have adequate evidence and remaining uncertainty affects only preferences; or
- a reversible canary is cheaper and safer than more offline analysis.

Avoid passive reading without a decision question, vendor benchmarks without workload equivalence, proofs of concept designed only to succeed, absence of logs as proof of absence, and recursive research without cost or stop conditions.

## 2.6 Operation 6 — Arrange dependencies and change boundaries

### Failure first

A statutory tax change requires edits to checkout validation, order calculation, invoice rendering, notification templates, a shared table, and five deployment pipelines. The code is distributed, but the change radius is larger than the monolith it replaced.

### Main question

> Which capabilities must change independently, which dependencies are essential to their invariants, and which are artifacts of the current design?

Architecture is the topology of dependencies and change, not a count of services. **Essential coupling** carries unavoidable domain information: settlement must know the authorized amount. **Accidental coupling** comes from replaceable choices: notifications read a checkout table directly and therefore require its schema release.

For mechanism \(M\), define the change radius \(R(M)\) as the transitive set of code, schemas, pipelines, services, and owners forced to change with it. Git history and deployment records often reveal a more truthful boundary map than package names.

```mermaid
flowchart LR
    OA["Sales order processing<br/>Order: Customer, line items, total price"]

    OB["Warehouse fulfillment<br/>Order: Dimensions, weight, routing bin, SKU"]

    OC["Financial ledger<br/>Journal entry: Debit, credit, tax code"]

    ContextA -->|"Customer / supplier<br/>anti-corruption layer"| ContextB
    ContextA -->|"Published language<br/>domain events"| ContextC
```

### Dependency vectors

Inspect at least the vectors relevant to the task:

1. source/import and compilation;
2. data model and serialization;
3. database and storage ownership;
4. temporal ordering and synchronous execution;
5. configuration and environment;
6. third-party and binary versions;
7. infrastructure and co-location;
8. release and deployment sequencing;
9. team authority and coordination.

An asynchronous queue does not remove temporal coupling if the caller blocks for a correlated response. Separate repositories do not create independent services if they share tables and release trains.

### Three techniques

1. **Map dependencies and contracts.** Use imports and call graphs, schema access, runtime traces, deployment definitions, ownership, and co-change history. A design structure matrix makes cycles and dense clusters visible.
2. **Link requirements to mechanisms.** For every critical invariant, name the code, constraint, protocol, or operational control that enforces it. Conversely, every mechanism should justify the requirement it serves.
3. **Weaken accidental dependencies.** Move volatile policy behind a stable contract; give state one authoritative owner; invert dependency toward stable behavior; translate foreign models at an anti-corruption layer; use published languages, projections, or expand/contract where their costs are justified. Sometimes the correct weakening is to merge tightly coupled services into a modular monolith.

Parnas's criterion is the central test: a module should hide a volatile design decision, not merely a step in a flow. DDD bounded contexts protect distinct meanings; the same word may have different models in sales, fulfillment, and accounting. Conway's Law adds that code boundaries without matching decision authority remain coupled through people.

### Structural metrics as signals

For a package with incoming coupling \(C_a\), outgoing coupling \(C_e\), abstract units \(N_a\), and total units \(N_c\):

\[
I=\frac{C_e}{C_a+C_e},\qquad A=\frac{N_a}{N_c},\qquad D=|A+I-1|
\]

High \(D\) can indicate a stable concrete “zone of pain” or unused abstraction. These metrics are heuristics, not universal gates; measured change propagation matters more than chasing a target number.

### Boundary patterns and their limits

- **Private data ownership:** prevents cross-service locks and schema leakage, but projections introduce lag and replay work.
- **Transactional outbox:** joins domain change and event intent in one local transaction, but consumers still need idempotency and operational monitoring.
- **Anti-corruption layer:** confines a legacy or vendor model, but becomes waste if it only renames identical fields.
- **Published contract:** supports independent consumers, but requires compatibility testing and version policy.
- **Expand/contract:** decouples releases during change, but temporary dual paths must be deleted.
- **Modular monolith:** preserves cheap in-process transactions; extract services only for measured scale, fault isolation, or independent ownership.

### Deliverable and stop condition

A `DEP-` contains dependency edges by vector, contract and owner, essential/accidental classification, co-change evidence, cycles, change radius, and proposed cuts. Record the consequences of every cut; eliminating a dependency may create replication, staleness, or operational work.

Stop when critical independent requirements have bounded change radii, database and contract ownership are explicit, cycles and synchronized releases are justified or removed, external models are contained, and no “ghost” dependency remains in state or operations. Reject distributed monoliths, CRUD meshes requiring orchestration for every business action, universal common-utils packages, leaked ORM models, fake async, and microservice splits without a domain or operational reason.

## 2.7 Operation 7 — Understand behavior over time and under load

### Failure first

A database slows for 30 seconds. Timed-out requests retry three times with synchronized backoff, filling worker queues and connection pools. The database recovers, but accumulated original requests and retries keep utilization above saturation for another 40 minutes. The initiating fault is gone; the system cannot escape its degraded state.

### Main question

> How does the system behave under repetition, accumulation, delay, variable demand, partial failure, recovery, and mixed-version transition?

Static diagrams omit time. Running systems contain finite queues, held connections, cache temperature, propagation delay, client adaptation, and controllers acting on stale signals. A locally terminating request path can form a globally unstable feedback loop.

### Four techniques

1. **Model stocks, flows, and capacity.** List every accumulation: queued jobs, in-flight requests, dirty pages, open connections, retry budgets, lag, cache entries, and unresolved sagas. For each, record inflow, useful outflow, discard/expiry, and a hard bound.
2. **Model feedback.** Reinforcing loops amplify disturbances: latency → timeouts → retries → load → latency. Balancing loops oppose them: rising latency → admission control → lower offered load. Include sensing and actuation delays because they cause overshoot.
3. **Model latency, ordering, and phases.** Use distributions rather than only averages. Include fan-out, deadlines, clock/causal ordering, cold start, cache warm-up, deployment coexistence, backfill, failover, and drain.
4. **Model evolution and adaptation.** Workloads, data skew, clients, bottlenecks, and operator policies change. State what becomes limiting after the current constraint is removed.

```mermaid
flowchart LR
    subgraph ReinforcingLoop["Reinforcing loop: retry storm"]
        L[System load] -->|increases| D[Processing delay]
        D -->|increases| TO[Client timeouts]
        TO -->|trigger| R[Retries]
        R -->|amplify| L
    end

    subgraph BalancingLoop["Balancing loop: adaptive concurrency"]
        L2[System load] -->|increases| D2[Observed RTT]
        D2 -->|triggers| Shed[Admission control / load shedding]
        Shed -->|reduces| L2
    end
```

### Flow and queue laws

For stock \(S\):

\[
\frac{dS(t)}{dt}=inflow(t)-outflow(t)
\]

If sustained inflow exceeds outflow, no queue implementation prevents growth; it can only bound, reject, or relocate it.

Little's Law again gives \(L=\lambda W\). For a simple \(M/M/1\) queue with service rate \(\mu\) and utilization \(\rho=\lambda/\mu\):

\[
W_q=\frac{\rho}{\mu(1-\rho)}
\]

Delay grows nonlinearly as \(\rho\to1\). Real arrivals and service times are often burstier; Kingman's approximation makes their variability explicit:

\[
W_q\approx\frac{\rho}{1-\rho}\cdot\frac{C_a^2+C_s^2}{2}\cdot\frac1\mu
\]

These equations warn against running latency-sensitive resources near full utilization. Measure the real distribution and shared-resource topology before adopting a numeric headroom rule.

### Tail and fan-out effects

If one downstream call completes within threshold \(T\) with probability \(p\), and a request waits for all \(n\) approximately independent calls, the success probability is \(p^n\). Even good component percentiles can produce poor end-to-end tails. Independence is often false because calls share a network, database, or noisy neighbor; correlation can be worse.

Use deadlines, hedging only where duplicate effects are safe, bulkheads, load shedding, bounded retries with jitter and budgets, and admission control. These are controls, not substitutes for eliminating the original constraint.

### Metastability

A metastable failure has:

1. a healthy equilibrium;
2. a trigger that crosses a threshold;
3. a degraded attractor;
4. a sustaining mechanism such as retries, cache misses, or replay amplification;
5. a **quench** that removes enough internal load to return to the healthy region.

```mermaid
stateDiagram-v2
    [*] --> Healthy: Cold boot and cache warm-up
    Healthy --> Healthy: Nominal traffic (ρ < capacity)
    Healthy --> Metastable: Trigger (burst, partition, or database lag)

    state Metastable {
        [*] --> QueueSaturation
        QueueSaturation --> HighTailLatency
        HighTailLatency --> ClientTimeouts
        ClientTimeouts --> RetryStorm
        RetryStorm --> CacheEviction
        CacheEviction --> QueueSaturation
    }

    Metastable --> Metastable: Trigger ends, loop sustains
    Metastable --> Healthy: Quench, warm, ramp up
```

Fixing only the trigger is insufficient. A recovery plan may need to reject traffic, cancel retries, clear or drain queues, pre-warm caches, and ramp load slowly.

### Transient-state matrix

For each phase—normal, burst, downstream brownout, partition, recovery, rolling deployment, backfill—record:

| Field | Question |
|---|---|
| Offered and useful load | How much work arrives, and how much produces value rather than retries? |
| Stocks and bounds | What accumulates, where, and what happens at the limit? |
| Latency distribution | Which p50/p95/p99/p99.9 and deadline apply? |
| Feedback | Which loops amplify or damp the state? |
| Compatibility | Which versions and schemas coexist? |
| Quench/recovery | How does the system return to normal, and how long does it take? |

### Deliverable and stop condition

A `DYN-` records stocks, rates, limits, feedback loops, delays, phase behavior, next bottleneck, and recovery protocol. Validate important claims with load and fault experiments that observe queue depth, offered load, useful throughput, saturation, errors, and time to recover.

Stop when accumulations are bounded, overload behavior is explicit, reinforcing loops have breakers, important transition states are compatible, tail objectives survive representative load, and the recovery path has been exercised. Reject unbounded queues, constant-interval retries, average-latency arguments, synchronous network calls inside long transactions, and autoscalers that react to delayed metrics without stability analysis.

## 2.8 Operation 8 — Determine engineering value and select

### Failure first

A platform wins a weighted spreadsheet because its performance score compensates for a low compliance score. Months into migration, legal review stops the project: the data-residency rule was a hard constraint, not a preference.

### Main question

> Which viable candidate delivers the most system-level value after lifecycle cost, harm, uncertainty, and transition are included?

Selection has an order:

1. reject candidates that fail hard invariants;
2. eliminate strictly dominated survivors;
3. compare value, harm, and lifecycle cost with evidence ranges;
4. obtain information if an unknown can change the choice;
5. otherwise prefer the adequate, simpler, more reversible option.

```mermaid
flowchart TD
    Start["All candidate mechanisms"] --> Gate["Hard-invariant gate"]
    Gate -->|fails any invariant| Disqualified["Disqualified<br/>reason recorded"]
    Gate -->|passes all invariants| Viable["Viable candidates"]
    Viable --> Pareto["Remove strictly dominated candidates"]
    Pareto --> Frontier["Pareto frontier"]
    Frontier --> Compare["Compare useful effect,<br/>lifecycle cost, harm, and uncertainty"]
    Compare --> Unknown{"Can an unknown<br/>change the choice?"}
    Unknown -->|yes| Learn["Operation 5: obtain evidence"]
    Unknown -->|no| Final["Select and record decision"]
```

### Four techniques

1. **Separate constraints from preferences.** Data integrity, tenant isolation, law, and hard real-time safety are pass/fail. Latency within an acceptable band, cost, familiarity, and implementation time can be preferences.
2. **Compare useful effect with mechanism cost.** Useful capability belongs in the numerator; code, state, infrastructure, operations, cognition, and transition belong in the denominator.
3. **Account for harm and blast radius.** Include cascading failure, silent inconsistency, lock-in, operator burden, security exposure, and change radius—not only steady-state feature value.
4. **Decide under explicit uncertainty.** Use ranges and provenance. If candidates overlap because of a decision-significant unknown, return to Operation 5. Do not manufacture decimals from guesses.

### Viability, ideality, and cost

For hard invariants \(INV_j\), candidate viability is non-compensatory:

\[
Viable(CAN_i)=\prod_j \mathbf1[CAN_i\models INV_j]
\]

One failure removes the candidate regardless of other benefits.

Use ideality comparatively:

\[
I(CAN)=\frac{Useful\ effects}{Harm+Lifecycle\ cost}
\]

The cost vector is:

\[
\vec C=\langle C_{code},C_{state},C_{infra},C_{ops},C_{cognitive},C_{transition}\rangle
\]

A fuller total cost model over horizon \(T\) is:

\[
TCO=C_{dev}+C_{transition}+\sum_{t=1}^{T}\frac{C_{infra}(t)+C_{ops}(t)+C_{maint}(t)}{(1+r)^t}
\]

Use money only when estimates support it; otherwise retain separate bounded dimensions. A single weighted total can hide a catastrophic tail or make arbitrary weights look objective.

### Pareto selection

Candidate A dominates B if A is no worse on every relevant preference and strictly better on at least one. Remove B. The remaining Pareto frontier contains real trade-offs.

When no survivor dominates:

- state the trade-off rather than hiding it in a score;
- test the unknown that separates the candidates when its expected value is positive;
- for a reversible two-way-door decision, choose quickly and observe;
- for an irreversible one-way-door decision, demand stronger evidence and a transition proof.

Past expenditure is sunk. Compare future marginal cost and value. “Build” and “buy” are both mechanisms: managed products still incur integration, operations, lock-in, and exit costs; custom systems still incur support and succession risk.

### Selection record

```markdown
# VAL-SELECT-ID
## Hard-invariant gate
| Candidate | Invariant evidence | Pass/fail | Reason |

## Pareto comparison
| Candidate | Useful effect | Code/state | Infra/ops | Cognition | Transition | Harm | Evidence range |

## Decision
- Selected candidate and why:
- Rejected candidates and why:
- Accepted risks and residual unknowns:
- Reversal boundary:
- Evidence that would reopen the decision:
```

### Stop condition

Stop when all candidates have passed or failed explicit hard constraints, dominated options are removed, lifecycle and transition costs are included, uncertainty is visible, the choice is justified without pseudo-precision, and an ADR records invalidation triggers. Reject fashionable selection, sunk-cost escalation, zero-migration assumptions, and local optimization that exports cost to the rest of the system.

## 2.9 Operation 9 — Verify by execution and transition safely

### Failure first

A team renames `customer_id` to `account_id`. The new code and schema pass isolated tests. During rolling deployment, old binaries still query `customer_id`; rollback fails because new writes exist only in `account_id`. The target state is correct, but no safe path reaches it.

### Main question

> Does the change deliver its claimed behavior under relevant execution, and can every rollout phase preserve invariants and recover safely?

Target and transition architectures are different:

\[
\mathcal A_{target}\ne\mathcal A_{transition}
\]

The target optimizes the durable end state. The transition may temporarily contain duplicate fields, dual compatibility, shadow reads, flags, backfills, diff engines, and rollback paths. Temporary machinery needs an expiry.

### Four techniques

1. **Predict benefits and secondary failures.** For each change, ask what improves, what becomes slower or stateful, where complexity moves, what new attack surface appears, and what becomes the next constraint. Lightweight FMEA can rank severity, occurrence, and detectability without pretending the product is exact science.
2. **Turn claims into executable checks.** Select the evidence method from the failure the claim permits: examples for known cases, properties for invariants, mutation for oracle strength, contracts for boundaries, load for capacity, chaos for resilience, shadow traffic for real inputs, and production telemetry for sustained behavior.
3. **Treat transition as a system.** Design phase-specific reads, writes, ownership, compatibility, gates, and rollback. Rehearse the path, not only the final version.
4. **Anchor the result in observation.** Use canary comparisons, SLO gates, parity metrics, error budgets, and explicit decommissioning. A deployment is evidence, not the end of evidence.

### Severe tests

A test supports claim \(H\) when it has a high chance of failing if \(H\) is false:

\[
P(Test\ fails\mid\neg H)\to1
\]

Testing cannot prove the absence of defects. It can expose counterexamples and increase warranted confidence. For a fault to appear, the test must reach it, infect state, propagate the corruption, and reveal it through an oracle (RIPR).

Property-based testing checks invariants across generated data and shrinks counterexamples. Mutation testing asks whether the suite detects small intentional defects:

\[
Mutation\ score=\frac{killed\ mutants}{all\ non-equivalent\ mutants}
\]

Mutation thresholds are context-specific signals, not universal truth. A high score cannot compensate for testing the wrong property or environment.

### Seven-phase expand/contract transition

```mermaid
stateDiagram-v2
    [*] --> Expand: Additive schema / API
    Expand --> Synchronize: Maintain old and new representations
    Synchronize --> Backfill: Copy historical state idempotently
    Backfill --> Shadow: Compare while old path remains authoritative
    Shadow --> Cutover: Shift authority gradually
    Cutover --> Contract: End legacy writes and deprecate old contract
    Contract --> Cleanup: Delete legacy state, shims, and flags
    Cleanup --> [*]

    Synchronize --> Expand: Disable synchronization
    Shadow --> Synchronize: Disable shadow path
    Cutover --> Shadow: Revert traffic while old state remains current
```

1. **Expand.** Add optional schema, endpoint, topic, or infrastructure alongside the old path. No authority moves.
2. **Synchronize.** Capture new mutations in both representations, preferably with one authoritative transaction and isolated propagation. Monitor loss and duplication.
3. **Backfill.** Copy historical state idempotently in bounded, resumable batches. Throttle against production headroom.
4. **Shadow and compare.** Keep the old path authoritative; read or compute through the new path without external side effects and measure semantic divergence.
5. **Cut over gradually.** Move authority through canaries. Preserve a reverse-compatible path while rollback remains promised.
6. **Contract.** End old writes and formally cross the point after which rollback becomes a forward repair. Deprecate old contracts.
7. **Clean up.** Delete fields, flags, shims, workers, dashboards, permissions, and obsolete documentation.

The exact number of phases may vary; the invariants may not.

### Rollback invariants

Before each reversible phase, verify:

- no committed data becomes unreadable or lost after rollback;
- rollback time and authority are explicit and rehearsed;
- shadow and secondary failures cannot fail the primary transaction;
- old and new representations remain sufficiently synchronized;
- parity has a deterministic oracle with an acceptable divergence bound.

Do not promise instant rollback once the old representation is no longer maintained. Name the point of no return.

### Evidence ladder

| Rung | Method | Claims it can support |
|---:|---|---|
| 1 | Static plausibility and design review | Internal coherence; rejection of known impossibilities |
| 2 | Compilation, types, lint, static analysis | Structural, type, ownership, and selected security properties |
| 3 | Example-based unit tests | Known behavior and regression cases |
| 4 | Property/state-machine/fuzz tests | General invariants and unexpected input sequences |
| 5 | Mutation testing | Strength of the test oracle against small defects |
| 6 | Integration and contract tests | Database, protocol, serialization, and process boundaries |
| 7 | Load, stress, and benchmark tests | Capacity, tails, leaks, saturation, and recovery under workload |
| 8 | Fault injection and chaos | Behavior under process, network, clock, disk, and dependency failures |
| 9 | Canary and side-effect-free shadow traffic | Behavior on real traffic with bounded blast radius |
| 10 | Production observability | Sustained SLOs, drift, rare interactions, and long-run effects |

```mermaid
flowchart BT
    R1["1. Static plausibility"] --> R2["2. Compilation and static analysis"]
    R2 --> R3["3. Example-based unit tests"]
    R3 --> R4["4. Property, state-machine, and fuzz tests"]
    R4 --> R5["5. Mutation testing"]
    R5 --> R6["6. Integration and contract tests"]
    R6 --> R7["7. Load, stress, and benchmarks"]
    R7 --> R8["8. Fault injection and chaos"]
    R8 --> R9["9. Canary and shadow traffic"]
    R9 --> R10["10. Production observability"]
```

The ladder is not a checklist to climb blindly. Match the rung to the claim. A pure function change may stop at unit/property tests; a partition-tolerance claim requires distributed fault injection; a production capacity claim requires representative load and ultimately observation.

### Deliverables and stop condition

A `VAL-` records the target claim, candidate, falsification procedure, environment, thresholds, raw results, and verdict. A `TRANS-` records phases, compatibility, authority, gates, rollback, and cleanup.

Stop when high-risk claims have fitting executable evidence; rollout and rollback have been rehearsed to the promised boundary; data/interface migrations have acceptable parity; canary gates and telemetry are active; and temporary machinery has an owner and deletion condition. Reject big-bang cutovers, happy-path-only suites, unbounded backfills, side-effecting shadow traffic, untested rollback, and permanent transition shims.

---

# Part 3. The unified reasoning cycle

## 3.1 An uncertainty router, not a delivery lifecycle

Scrum, Kanban, and release pipelines organize work and time. Ariadne organizes reasoning. It assumes neither a linear phase order nor that every task needs every artifact. At each step, ask which unresolved uncertainty can cause the largest avoidable loss.

A practical routing table:

| Current uncertainty | Evidence of it | Next operation |
|---|---|---|
| Required behavior, invariant, or boundary is unclear | No technology-neutral failing scenario | **1 Frame** |
| Symptom has several plausible mechanisms | No intervention separates causes | **2 Diagnose** |
| Current mechanism is known but structurally poor | Addition is the only idea | **3 Transform** |
| Candidate set is narrow or cosmetic | Options differ only by vendor or syntax | **4 Explore** |
| A fact can reverse the decision | Important premise is `UNKNOWN` or `ASSUMED` | **5 Learn** |
| Change propagates too far | Shared state, cycles, co-change, synchronized releases | **6 Arrange** |
| Behavior depends on accumulation or time | Queues, retries, tails, phases, recovery unknown | **7 Dynamics** |
| Viable candidates remain incomparable | Constraints/preferences or lifecycle cost unclear | **8 Select** |
| Claims or rollout remain unproven | Missing executable check, parity, rollback, or telemetry | **9 Verify** |

### Boundary tests for easily confused operations

Classify an operation by the uncertainty it changes, not by the tool it uses. The same benchmark may diagnose a cause, obtain a missing fact, or verify a selected design.

| Common confusion | Boundary test |
|---|---|
| **Frame vs. Select** | Frame decides what must be true and which constraints are non-negotiable. Select compares mechanisms that could make it true. |
| **Diagnose vs. Learn** | Diagnose asks which mechanism produced observed behavior. Learn asks for a missing fact whose possible values lead to different actions. |
| **Diagnose vs. Verify** | Diagnose discriminates among causal explanations before a corrective commitment. Verify tries to falsify the claims of the selected correction and transition. |
| **Transform vs. Explore** | Transform applies structural operators to the current mechanism. Explore assembles and compares complete candidates with different operating principles. |
| **Explore vs. Arrange** | Explore varies ownership, timing, placement, and coordination. Arrange traces the dependency and change consequences inside a candidate. |
| **Learn vs. Verify** | Learn is decision evidence: it may change which candidate is chosen. Verify is acceptance evidence: it determines whether a chosen candidate may ship or advance to the next rollout phase. |
| **Dynamics vs. Verify** | Dynamics predicts behavior across time, load, feedback, and recovery. Verify executes representative conditions and compares observations with those predictions. |
| **Select vs. Verify** | Select makes a provisional commitment from available evidence. Verify earns permission to deploy, continue, or retain that commitment. |

If a work item seems to occupy two rows, split its claims. A load test may falsify `HYP-02` in Diagnose and later validate `CAN-03` in Verify, but those are different questions, thresholds, and verdicts.

Operations may loop. A benchmark can falsify a cause and return the task to Diagnose. Dependency analysis can eliminate a candidate and return it to Explore. A transition rehearsal can reveal an unstated invariant and return it to Frame. Backtracking after evidence is progress.

```mermaid
flowchart TD
    EVD["EVD-044 (MEASURED)<br/>p99 disk fsync = 45 ms"] -->|falsifies| ASM["ASM-012 (ASSUMED)<br/>fsync ≤ 2 ms"]
    ASM -->|premise of| CAN["CAN-03 (PROPOSED)<br/>synchronous WAL on request path"]
    CAN -->|premise of| DYN["DYN-008 (DERIVED)<br/>throughput projection"]
    DYN -->|premise of| DEC["DEC-002 (DECIDED)<br/>direct WAL architecture"]

    classDef falsified fill:#ffcccc,color:#111,stroke:#cc0000,stroke-width:2px;
    classDef invalidated fill:#ffe6cc,color:#111,stroke:#ff9900,stroke-width:2px;
    classDef measured fill:#ccffcc,color:#111,stroke:#009900,stroke-width:2px;
    class EVD measured;
    class ASM falsified;
    class CAN,DYN,DEC invalidated;
```

## 3.2 Primary route for an unfamiliar problem

For a consequential unfamiliar task, use this route:

```mermaid
flowchart TD
    S0["0. Name the decision<br/>TASK / initial DEC"] --> S1["1. Frame required behavior<br/>FRAME"]
    S1 --> S2["2. Verify the problem mechanism<br/>HYP / CTR"]
    S2 --> S3["3. Separate missing options from missing facts<br/>UNK / EVDREQ"]
    S3 --> S4["4. Generate distinct candidates<br/>TRF / SPACE / CAN"]
    S4 --> S5["5. Attack dependencies<br/>DEP"]
    S5 --> S6["6. Attack dynamics<br/>DYN"]
    S6 --> S7["7. Select differentiating evidence<br/>VAL / EVDREQ"]
    S7 --> S8["8. Build minimal verifiable change<br/>EVD"]
    S8 --> S9["9. Select and transition<br/>VAL-SELECT / TRANS / DEC"]

    S8 -. falsified cause .-> S2
    S8 -. invalid candidate .-> S4
    S9 -. new invariant .-> S1
```

1. **Name the decision.** State what choice or change must be made, its deadline, owner, and reversibility.
2. **Frame behavior.** Record actual behavior, required behavior, conditions, measures, and invariants.
3. **Verify the mechanism.** Reproduce the issue, keep competing causes, and locate the constraint or contradiction.
4. **Separate missing options from missing facts.** Route to Transform/Explore or Learn accordingly.
5. **Generate distinct candidates.** Include the current baseline and the smallest existing-resource solution.
6. **Attack boundaries.** Map state ownership, contracts, cycles, and change radius.
7. **Attack dynamics.** Model load, tails, feedback, failure, recovery, and transition phases.
8. **Choose differentiating evidence.** Test the claims most likely to invalidate expensive work.
9. **Implement the smallest adequate candidate or spike.** Keep experimental code disposable unless production quality is explicitly required.
10. **Select, transition, and observe.** Reject invariant failures, document the decision, roll out reversibly, and delete scaffolding.

The route is a default, not a ritual. Skip resolved steps but preserve their outputs: known behavior, evidence, or decision constraints.

### Worked case: one payment intent, two charges

This compact example follows the incident from the opening of the book through the nine operations. Its measurements are illustrative; the point is the movement of evidence and decisions.

**Trigger.** A payment request reaches the provider, which commits the charge, but the response is lost. The client times out and retries through another region. Each attempt receives a fresh internal request ID and provider key, so the provider accepts both. Pool utilization is high, making “increase the pool” plausible, while an in-process idempotency cache makes a second familiar proposal.

#### 1. Frame the behavior

The task is not “add middleware” or “increase the pool.” It is:

```markdown
FRAME-PAY-01
- Actual: one customer payment intent can create two externally visible charges after timeout and retry.
- Required: retries carrying the same merchant idempotency key produce at most one provider charge and return the same eventual result.
- Safety: never create a second charge for the same merchant and payload identity.
- Liveness: a valid new intent completes within 500 ms p99 when the provider is healthy; an ambiguous result becomes pending rather than being reissued under a new identity.
- Boundary: client key, regional API workers, payment journal, provider API, retry and reconciliation paths.
```

This frame exposes a deliberate priority: during ambiguity the system may delay an answer, but it may not buy availability by risking a second charge.

#### 2. Diagnose competing causes

The team records three hypotheses:

| Hypothesis | Differentiating prediction |
|---|---|
| `HYP-01` — connection-pool saturation causes duplicate charges | Removing pool wait eliminates duplicates even when the provider response is lost. |
| `HYP-02` — payment identity changes across the retry boundary | Lost responses still duplicate whenever two attempts use different provider keys; a stable key collapses them to one effect. |
| `HYP-03` — the provider ignores repeated idempotency keys | Repeating an identical provider key still creates a second charge. |

A trace joins the two attempts by the merchant key: the first provider call committed before its response was dropped; the retry used a new provider key. Repeating the experiment with an unconstrained pool still duplicates after injected response loss, so pool saturation is a trigger for timeouts but not the duplicate-charge mechanism. A provider sandbox returns the original charge for the same key and rejects reuse with a different payload. The evidence supports `HYP-02` and falsifies `HYP-01` as a sufficient explanation and `HYP-03` under the tested provider contract.

#### 3–5. Transform, explore, and learn

The current mechanism generates identity per attempt. Transformation changes identity placement and delegates uniqueness to an existing authority: derive one provider key from the merchant-scoped idempotency key, persist the payload hash and result, and reuse that identity across workers, restarts, regions, and reconciliation.

Four candidate classes survive long enough to inspect:

| Candidate | Operating principle | Verdict before selection |
|---|---|---|
| Larger pools and timeouts | Reduce one timeout trigger | Rejected: does not close the ambiguous-commit safety hole. |
| Regional middleware cache | Suppress duplicates near each worker | Rejected: restart, eviction, or cross-region retry escapes its authority. |
| Stable provider key plus durable local journal | Provider owns uniqueness of the external effect; the journal owns replay and result recovery | Viable if key scope, retention, and mismatch behavior are adequate. |
| Globally coordinated payment writer | One internal authority serializes all attempts | Viable, but adds cross-region latency, availability, and operational cost. |

Selection cannot proceed until one fact is known: **does the provider's idempotency guarantee apply across all endpoints used by the merchant, for longer than the maximum retry window?** Documentation alone is insufficient if scope language is ambiguous. A bounded evidence request repeats the same key from two regions, drops the first response after commit, varies the payload, and observes the provider ledger. Suppose the result establishes merchant-wide scope, identical-result replay for 24 hours, and rejection of a changed payload. That evidence keeps the journal candidate alive but also creates a design requirement: local duplicate suppression and reconciliation history must outlive 24 hours so an old client retry cannot be issued as new.

```mermaid
flowchart LR
    Frame["FRAME: at most one charge<br/>per merchant intent"] --> Diagnose["HYP: pool saturation<br/>or unstable identity?"]
    Diagnose --> LossTest["Drop response after commit"]
    LossTest -->|duplicates remain without pool wait| Identity["Unstable identity supported"]
    Identity --> Explore["Explore authority<br/>cache, provider, global writer"]
    Explore --> ContractTest["Learn provider key<br/>scope and retention"]
    ContractTest -->|guarantee inadequate| Explore
    ContractTest -->|guarantee adequate| Arrange["Arrange authority and<br/>reconciliation boundaries"]
    Arrange --> Dynamics["Model retry storm,<br/>queue bounds, and recovery"]
    Dynamics --> Select["Select provider key<br/>plus durable journal"]
    Select --> Verify["Fault, property, load,<br/>and rollout evidence"]
    Verify -->|counterexample| Diagnose
```

#### 6. Arrange authority and dependencies

The merchant key identifies the customer intent. A deterministic provider key derived from the merchant and that key identifies the external effect. The journal stores the key, a payload hash, provider charge ID, status, and evidence needed for reconciliation. Every region must reuse the derived identity; no retry path may invent a replacement key after accepting the original intent. The provider is authoritative for whether the external charge occurred, while the local journal is authoritative for what the application has recognized and returned.

Payload-hash comparison prevents a caller from reusing one key for a different amount. A reconciliation worker may repair `pending` local state from the provider result, but it cannot create a new payment identity. These boundaries turn “idempotency middleware” from a vague layer into explicit ownership and contracts.

#### 7. Model the retry dynamics

A lost response can produce `timeout → retry → more provider calls → higher latency → more timeouts`. Stable identity preserves safety but does not prevent wasted load. The design therefore adds a bounded retry budget, jitter, one in-flight attempt per key where locally observable, a capped reconciliation queue, and admission control. When the provider is unreachable, the API returns `pending`; recovery drains reconciliation before traffic is ramped. Queue depth, offered calls, unique payment intents, provider calls per intent, and time to resolve pending results become required telemetry.

#### 8. Select with uncertainty visible

Both the global writer and provider-backed journal can preserve the safety invariant. The provider-backed candidate uses an established external uniqueness guarantee and avoids a new cross-region coordination service. It wins only while the measured contract, retention, and provider availability assumptions remain valid. The decision record therefore reopens if the provider changes key scope, maximum client retry age exceeds journal retention, or reconciliation cannot meet its recovery objective.

#### 9. Verify and transition

Evidence must attack the ambiguous boundary, not merely the happy path:

- a property test generates arbitrary repeated attempts and asserts one derived provider key for one merchant key and payload;
- a contract test proves same-key replay and different-payload rejection against the provider environment;
- a fault test drops the response after provider commit, kills the worker, and retries through another region;
- a load test injects retry storms and verifies bounded queues, useful throughput, and recovery time;
- a shadow phase computes keys and journal decisions without sending secondary provider effects, then compares them with the old path;
- canaries advance only while duplicate-charge, mismatch, pending-age, and provider-call-per-intent gates pass.

The transition first adds optional journal fields and stable-key computation, then observes shadow parity, then routes canary traffic only to compatible binaries. Before authority shifts, traffic can return to the old path. After stable keys become the safety mechanism, an old binary that generates fresh provider keys is **not** a valid rollback target; recovery must roll forward using the journal. That point of no return is recorded rather than hidden behind an “instant rollback” claim.

The case produces a small chain, not nine ceremonial documents: one frame, three hypotheses, two decisive evidence results, four candidate rows, one authority map, one dynamics model, one decision, and one transition record. The important loop is visible: if cross-region fault injection produces a second charge, it invalidates the candidate and sends the work back to diagnosis or exploration.

## 3.3 Selecting the next operation

For each uncertainty \(u\), estimate:

\[
Priority(u)\approx\frac{P(u\ is\ wrong)\times Loss(u\ is\ wrong)\times Irreversibility}{Cost(reducing\ u)}
\]

Choose the highest credible priority. The estimate can be qualitative. Its purpose is to prevent a cheap, visible detail from consuming attention while a foundational assumption threatens the whole decision.

Typical precedence rules:

- unresolved safety, legal, or data-integrity invariants outrank preference optimization;
- a cheap test that can kill an expensive branch outranks polishing that branch;
- a binding capacity constraint outranks local micro-optimization;
- unknown rollback or destructive migration behavior outranks target-state elegance;
- for reversible low-blast-radius choices, execution with observation may be cheaper than analysis.

## 3.4 Depth modes

Rigor scales with defect probability, blast radius, and reversal cost:

\[
Expected\ risk\approx P(defect)\times Impact\times Irreversibility
\]

| Mode | Use when | Minimum practice |
|---|---|---|
| **Fast** | Local, reversible, no persistent or public-contract change | Behavioral delta, caller/root-cause check, existing-resource scan, smallest fitting test, rollback check |
| **Standard** | Multi-module feature, internal contract, non-destructive schema evolution, moderate operational risk | Frame, diagnosis/evidence, distinct candidates, dependency and dynamics checks as relevant, selection record, verified transition |
| **Deep** | Distributed state, money, authorization, safety, cryptography, breaking external contract, high-cost migration | Formalized invariants, independent candidate and adversarial review, property/model tests, load/fault evidence, canary/shadowing, rehearsed recovery, full provenance |

Escalate when hidden state, a wider caller set, an irreversible boundary, or an unmodeled failure mode appears. Do not force three candidate architectures or ten test rungs onto a trivial one-line change. Do not use “small diff” to under-test a security or money path.

## 3.5 Completion conditions

A significant task is complete when the applicable conditions below pass with reproducible evidence:

1. Required behavior is independent of a premature tool choice.
2. The causal explanation or constraint is grounded rather than guessed.
3. Consequential decisions considered genuinely different mechanisms.
4. No unresolved unknown remains whose value justifies obtaining it before commitment.
5. The change preserves boundaries and keeps change radius acceptable.
6. Queues, retries, tails, and recovery are bounded where dynamics matter.
7. Hard invariants screened candidates before preferences.
8. Verification methods match the claims.
9. Persistent-state and contract changes have a safe transition and honest point of no return.
10. The decision and its reopening conditions are recorded when future maintainers need them.
11. Temporary shims have been removed or have an owner and deletion condition.

These are predicates, not paperwork requirements. A Fast task may satisfy them in a test and a commit message. A Deep task may need the full artifact graph.

---

# Part 4. Working artifacts

## 4.1 Artifact economy

Artifacts preserve decision state across people, agents, and time. They are useful only when they prevent forgotten assumptions, duplicated investigation, or unsafe execution. Create the fewest that preserve the decision.

| Artifact | Purpose | Consumed by |
|---|---|---|
| `TASK-` | Decision, scope, stakes, owner, deadline | All work |
| `FRAME-` | Actual/required behavior and invariants | Diagnosis, candidates, verification |
| `DIAG-`, `HYP-`, `CTR-` | Causes, constraint, contradictions | Evidence and transformation |
| `TRF-`, `SPACE-`, `CAN-` | Structural edits and candidates | Dependency, dynamics, selection |
| `UNK-`, `ASM-`, `EVDREQ-`, `EVD-` | Knowledge gaps and results | All downstream decisions |
| `DEP-` | Contracts, state owners, coupling, change radius | Architecture and transition |
| `DYN-` | Stocks, flows, delays, feedback, recovery | Selection and verification |
| `VAL-SELECT-` | Invariant screen and candidate choice | ADR and implementation |
| `VAL-` | Executable claim verification | Decision and rollout |
| `TRANS-` | Phase safety, compatibility, rollback, cleanup | Deployment |
| `DEC-` | Context, chosen action, consequences, reopening triggers | Future work |
| `STATE-`, `HANDOFF-` | Current branch of reasoning and next action | Long or multi-agent work |

```mermaid
flowchart TD
    OBS["OBS-01"] -->|supports| HYP1["HYP-01"]
    HYP1 -->|contradicts| HYP2["HYP-02"]
    HYP1 -->|depends on| ASM["ASM-01"]
    EVD["EVD-01"] -->|supports / falsifies| VAL["VAL-01"]
    VAL --> CAN["CAN-02"] --> DEC["DEC-01"] --> TRANS["TRANS-01"]

    subgraph Project["Project and delivery state"]
        P["Architecture → Migration → Cutover"]
    end

    subgraph Code["Code and infrastructure state"]
        C["domain code → migrations → tests → deploy"]
    end

    DEC -. epistemic overlay .-> P
    P -. implementation realization .-> C
```

## 4.2 Lean task card

Use one card for a small task:

```markdown
# LEAN-TASK-ID — Title

## Decision and frame
- Actual → required behavior:
- Invariants and measure:
- Scope / callers inspected:

## Diagnosis
- Cause or constraint:
- Evidence / reproduction:
- Assumptions:

## Options and choice
- Existing or native resource:
- Distinct alternatives considered:
- Selected mechanism and why:

## Verification
- Falsifying check and command:
- Result:
- Rollback:

## Outcome
- Change made:
- Residual risk / reopen when:
```

## 4.3 Full task record

For higher-risk work, expand only the relevant sections:

```markdown
# TASK-ID — Title

## 1. Decision passport
- Decision, owner, deadline:
- Reversibility and blast radius:
- Included / excluded scope:

## 2. FRAME
- Observed behavior and provenance:
- Required behavior and conditions:
- Safety / liveness invariants:
- Response measures:

## 3. DIAG
| ID | Hypothesis / contradiction | Depends on | Falsification | State |

- Binding constraint:
- Hidden assumptions:

## 4. SPACE
| Candidate | Operating principle | State owner | Added mechanisms | Invariant status |

## 5. UNKNOWNS AND EVIDENCE
| ID | Claim / unknown | Decision impact | Procedure | Result / provenance |

## 6. DEPENDENCIES
| Source | Target | Vector | Essential? | Contract / owner | Change-radius action |

## 7. DYNAMICS
| Phase | Stock / flow | Bound | Feedback | Recovery |

## 8. SELECTION
| Candidate | Hard constraints | Useful effect | Lifecycle cost | Harm | Uncertainty |

- Decision and rejected alternatives:
- Reopen when:

## 9. VERIFICATION
| Claim | Evidence method | Environment | Threshold | Result |

## 10. TRANSITION
| Phase | Authority | Compatibility | Gate | Rollback | Cleanup |

## 11. COMPLETION
- Applicable conditions and receipts:
- Accepted risks:
- Temporary items, owner, deletion condition:
```

## 4.4 Evidence and decision records

A result without its environment is anecdote. A minimal `EVD-` includes:

```markdown
# EVD-ID
- Resolves/tests:
- Provenance: FACT | MEASURED
- Environment and versions:
- Procedure / command:
- Raw artifact:
- Observed result:
- Supports / falsifies:
- Nodes invalidated:
```

A minimal ADR includes:

```markdown
# DEC-ID — Decision
- Status and date:
- Context and hard invariants:
- Candidates considered:
- Decision and evidence:
- Consequences and accepted risks:
- Transition / rollback boundary:
- Reopen or invalidate when:
```

Do not rewrite history when evidence changes. Supersede the decision and link the falsifying evidence.

## 4.5 Transition record

```markdown
# TRANS-ID — Transition
- Initial and target state:
- Point of no return:

| Phase | Old/new read authority | Old/new writes | Backfill/parity gate | Rollback | Owner |

- Canary SLO gates:
- Side effects disabled in shadow path:
- Rollback rehearsal and maximum time:
- Cleanup inventory and deletion condition:
```

## 4.6 Human–AI handoff

A handoff should transfer epistemic state, not a conversation transcript:

```markdown
# HANDOFF-ID
- Decision required / next action:
- Locked invariants:
- FACT and MEASURED nodes:
- Active assumptions and unknowns:
- Surviving / invalidated candidates with reasons:
- Commands and artifacts needed to reproduce evidence:
- Authority limits and prohibited changes:
- Stop condition:
```

---

# Part 5. Software-specific guidance

## 5.1 Existing resources before new machinery

A software resource is a capability already present inside the relevant boundary:

| Resource | Typical useful mechanisms |
|---|---|
| Language/type system | Algebraic types, ownership, exhaustiveness, compile-time validation |
| Standard library | Parsing, collections, concurrency, cryptography primitives where appropriate |
| Database | `UNIQUE`, `CHECK`, foreign keys, transactions, MVCC, indexes, WAL, CDC |
| Runtime/OS | Schedulers, memory mapping, file locks, sockets, process isolation, zero-copy I/O |
| Protocol | Cache validators, idempotency keys, status codes, backpressure, trace context |
| Existing application | Current queue, event log, cache, policy engine, job runner, observability |
| Operational time/capacity | Off-peak work, spare read replicas, staged rollout, idle client compute |

Reuse is not automatically correct. Confirm capacity, semantics, ownership, and failure mode. A database constraint is excellent for uniqueness because it is at the serialization boundary; a client-side check is not.

## 5.2 Software contradictions

Common contradiction families include:

- consistency vs. availability or latency;
- throughput vs. coordination;
- isolation vs. sharing/reuse;
- freshness vs. caching;
- extensibility vs. a small stable surface;
- observability vs. cost, privacy, or perturbation;
- security controls vs. usability or latency;
- delivery speed vs. transition safety;
- local simplicity vs. system-wide operational complexity.

Do not assume every trade-off can be “eliminated.” Physical limits and impossibility results remain. Separation clarifies where each requirement applies and reveals whether the compromise is necessary or merely inherited.

## 5.3 Effects database

An effects database maps a required effect to mechanism classes before products:

| Required effect | Mechanism classes to inspect |
|---|---|
| Uniqueness/idempotency | Unique constraint, compare-and-set, idempotency record, single writer |
| Burst absorption | Bounded memory/disk buffer, admission control, queue, client pacing |
| Read latency | Data locality, index, precomputation, caching, representation change |
| Independent change | Information hiding, stable contract, state ownership, translation boundary |
| Fault isolation | Process/privilege boundary, bulkhead, partitioning, load shedding |
| Ordered durable history | WAL, append-only log, journal, consensus log where required |
| Backpressure | Bounded queue, credit/window protocol, adaptive concurrency, rejection |
| Safe evolution | Additive schema, version tolerance, shadowing, expand/contract |
| High read concurrency | Immutable snapshot, copy-on-write, MVCC, partitioned ownership |

The table prompts search; it does not select a mechanism. Apply workload, invariant, and transition evidence.

## 5.4 Adversarial contradiction review

Before locking a consequential candidate, attack it along seven vectors:

1. **Complexity displacement:** did simple code become fragile infrastructure or operations?
2. **Hidden state:** where does state really live during concurrency, crash, replay, and partition?
3. **Invariant weakening:** was a conflict “solved” by silently relaxing the original requirement?
4. **Fragility shift:** did a visible fast failure become silent corruption, backlog, or tail latency?
5. **Unbudgeted transition:** can current state reach the target incrementally and reversibly?
6. **Unverified resource:** does the design rely on an API, capacity, ordering, or platform guarantee not yet established?
7. **Telemetry confabulation:** are means and synthetic happy paths hiding tails, bursts, cold starts, or skew?

The reviewer returns `PASS`, `EVIDENCE_REQUIRED`, or `REJECT`, with a falsifying check for every material finding. One reproducible invariant failure outweighs a majority preference.

## 5.5 AI-agent roles and controls

Use separate roles only when independence is worth the coordination cost. Possible responsibilities are:

| Role | Responsibility |
|---|---|
| Framing | Remove premature mechanisms; define behavior, boundary, and invariants |
| Diagnostic | Build competing causes and differentiating evidence requests |
| Exploration | Generate mechanism-level candidates and reuse existing resources |
| Architecture | Map state ownership, dependencies, contracts, and change radius |
| Dynamics | Model queues, tails, feedback, degraded modes, and recovery |
| Implementation | Build the selected minimal change or spike |
| Verification | Test behavioral claims independently of implementation convenience |
| Adversarial review | Search for displaced complexity, weakened invariants, and unproven assumptions |

```mermaid
flowchart TD
    UserReq["User / system request"] --> Framing["Framing<br/>behavior, invariants, boundary"]
    Framing --> Diagnostic["Diagnosis<br/>causes and differentiating tests"]
    Diagnostic --> Exploration["Exploration<br/>distinct mechanisms and resource reuse"]
    Exploration --> Architecture["Architecture<br/>dependencies and change radius"]
    Exploration --> Dynamics["Dynamics<br/>queues, tails, and recovery"]
    Architecture --> Implementation["Implementation<br/>minimal candidate"]
    Dynamics --> Implementation
    Architecture --> Verification["Independent verification<br/>properties, load, and faults"]
    Dynamics --> Verification
    Implementation --> Adversarial["Adversarial review<br/>displaced complexity and weakened invariants"]
    Verification --> Adversarial
    Adversarial -->|falsified| Diagnostic
    Adversarial -->|corroborated| Decision["Decision and transition"]
```

For small work, one agent can execute several roles sequentially. For high-stakes work, independence between implementation and verification reduces self-confirming tests.

Agent messages should carry: node ID, provenance, statement, dependencies, falsification condition, evidence reference, and requested next action. Typed Markdown is usually sufficient; a JSON schema is justified only when software validates or routes the envelopes.

### Twelve operational rules for developer agents

1. If a request embeds a solution, restate the behavioral need before editing.
2. Inspect repository facts and every relevant caller before making a causal claim or shared fix.
3. Mark significant claims as fact, measured, derived, assumed, proposed, unknown, or decided.
4. Keep diagnosis separate from the fix; reproduce or distinguish causes first when diagnosing.
5. Count architectural diversity by mechanism, not by number of named products.
6. Search existing code, standard library, database, runtime, OS, and installed platform before adding a dependency or service.
7. For significant decisions, attack at least the seven adversarial vectors.
8. Match the verification method to the claim and failure mode.
9. Prefer tests capable of falsifying the favored explanation or implementation.
10. Keep competing candidates for expensive, irreversible choices; avoid ceremony for trivial reversible ones.
11. Make mixed-version, data migration, cutover, rollback, and cleanup explicit.
12. Conclude with execution receipts and residual uncertainty, not confidence language alone.

---

# Appendix A. The 36 techniques

This catalog is a retrieval index. The operation chapters define how to use the techniques and when to stop.

| ID | Technique | Compact procedure |
|---:|---|---|
| 1.1 | Separate function from implementation | Replace the requested product or design with the observable function and constraints it is meant to provide. |
| 1.2 | Describe actual and required behavior | State precondition/stimulus, current response, required response, measures, safety, and liveness. |
| 1.3 | Shift the boundary | Reframe across function, module, process, service, datastore, platform, workflow, and operations. |
| 1.4 | Shift perspective | Inspect the frame as user, owner, operator, adversary, neighbor, regulator, and maintainer. |
| 2.1 | Identify requirement contradictions | Name the improvement, degradation, affected parameter, and conditions requiring opposed states. |
| 2.2 | Locate the limiting constraint | Measure end-to-end flow; use queue and scalability laws to distinguish saturation, serialization, and coherency. |
| 2.3 | Construct a causal chain | Build competing mechanism graphs and choose an intervention whose outcomes distinguish them. |
| 2.4 | Uncover hidden assumptions | Extract imperatives, invert them, and search for an enabler that makes the opposite safe. |
| 3.1 | Remove or reduce | Delete code, state, layers, intermediaries, checks, or coordination whose function is obsolete or can be carried elsewhere. |
| 3.2 | Split or localize | Separate by data owner, volatility, time, condition, criticality, privilege, or execution environment. |
| 3.3 | Combine or delegate | Co-locate functions sharing an invariant or move them to an existing component/platform primitive. |
| 3.4 | Replace the mechanism | Substitute storage, communication, concurrency, compute, recovery, or representation principle. |
| 3.5 | Change quantity, order, time, or placement | Batch, reorder, defer, precompute, change partition count, or move computation nearer data. |
| 4.1 | Generate distinct directions | Force candidates to differ in state ownership, consistency, timing, placement, coordination, or recovery. |
| 4.2 | Isolate dimensions | Express independent mechanism choices with mutually distinguishable values and full functional coverage. |
| 4.3 | Combine branches | Assemble a few coherent vectors, including baseline and minimal/native-resource candidates. |
| 4.4 | Prune combinations | Reject invariant violations, physical impossibilities, incompatible pairs, and irreducibly coupled designs. |
| 5.1 | Formulate decision-significant unknowns | Ask a bounded question whose possible answers lead to different decisions; state the threshold. |
| 5.2 | Extract existing knowledge | Inspect repository, versions, schemas, history, runtime, incidents, and primary technical sources. |
| 5.3 | Transfer from other domains | Abstract the invariant, match a proven mechanism, and preserve its preconditions and limits. |
| 5.4 | Generate empirical knowledge | Run the smallest severe spike, benchmark, characterization test, profile, fault injection, or shadow trial. |
| 6.1 | Map dependencies and contracts | Record static, data, temporal, operational, infrastructure, vendor, release, and ownership edges. |
| 6.2 | Link requirements to mechanisms | For each invariant name its enforcing mechanism; for each mechanism name the requirement it serves. |
| 6.3 | Eliminate accidental coupling | Localize volatility, assign state authority, invert unstable edges, translate foreign models, or merge false boundaries. |
| 7.1 | Model accumulations and rates | Inventory stocks, inflows, useful outflows, expiry, capacity, overload behavior, and drain time. |
| 7.2 | Model feedback loops | Identify reinforcing and balancing loops, sensing/actuation delays, saturation, and quench controls. |
| 7.3 | Model latency, ordering, and phases | Evaluate tails, deadlines, causal order, cold start, failure, recovery, rolling versions, and migration. |
| 7.4 | Model evolution and adaptation | Account for growth, skew, client behavior, aging data, controller response, and the next constraint. |
| 8.1 | Separate hard constraints from preferences | Apply pass/fail invariants before optimizing latency, cost, convenience, or familiarity. |
| 8.2 | Compare useful effect with cost | Include code, state, infrastructure, operations, cognition, maintenance, and transition. |
| 8.3 | Account for harm and blast radius | Price cascading failure, silent inconsistency, security exposure, lock-in, and organizational impact. |
| 8.4 | Decide with uncertainty visible | Use bounds and provenance, Pareto dominance, EVOI for separating unknowns, and reversibility for close calls. |
| 9.1 | Predict consequences | Search for displaced complexity, secondary contradictions, next bottlenecks, and new failure modes. |
| 9.2 | Validate by execution | Match unit, property, mutation, integration, load, chaos, shadow, or production evidence to the claim. |
| 9.3 | Design transition architecture | Specify additive expansion, synchronization, backfill, parity, cutover, contract, rollback, and cleanup. |
| 9.4 | Anchor with observation | Gate rollout on SLOs and parity, retain raw receipts, detect drift, and remove transition scaffolding. |

---

# Appendix B. Practice × operation map

`●` means the discipline has strong native techniques for the operation; `○` means useful secondary coverage. Blank cells are common blind spots, not claims that the discipline can never contribute.

| Discipline | 1 Frame | 2 Diagnose | 3 Transform | 4 Explore | 5 Learn | 6 Arrange | 7 Dynamics | 8 Select | 9 Verify |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Architecture | ● | ○ | ○ | ● | ○ | ● | ● | ● | ○ |
| Domain-driven design | ● | ○ | ○ | ○ | ● | ● | ○ | ● | ○ |
| Refactoring | ○ | ○ | ● | ○ |  | ● |  | ○ | ● |
| Test-driven development | ● | ○ | ● |  | ● | ○ |  | ○ | ● |
| Property-based testing | ○ | ○ |  | ● | ● |  | ○ |  | ● |
| Mutation testing |  | ● |  |  | ● |  |  |  | ● |
| Performance engineering | ○ | ● | ● | ● | ● | ○ | ● | ● | ● |
| Site reliability engineering | ● | ● | ○ | ○ | ● | ○ | ● | ● | ● |
| Observability |  | ● |  |  | ● | ○ | ● |  | ● |
| DevOps / CI/CD | ○ | ● | ● | ○ | ● | ● | ● | ● | ● |
| Threat modeling | ● | ● | ○ | ● | ● | ● | ● | ● | ● |
| Database design | ○ | ● | ● | ● | ● | ● | ● | ○ | ● |
| Distributed systems | ○ | ● | ● | ● | ● | ● | ● | ○ | ● |
| TRIZ | ● | ● | ● | ○ | ● | ○ | ○ | ● | ○ |
| Systems thinking | ● | ● | ○ | ○ | ○ | ○ | ● | ○ | ○ |

Use the map diagnostically:

- strong unit tests but repeated outages suggest missing dynamics or fault evidence;
- much implementation with no stable explanation suggests diagnosis and observability;
- elegant diagrams with no receipts suggest executable verification;
- recurring co-change suggests dependency and domain-boundary work;
- long research with no decision suggests a bounded evidence request;
- many products with one topology suggest morphological exploration.

For agents with modular knowledge packs, detect the active operation first and load only the disciplines that can change the current decision.

---

# Appendix C. Glossary

| Term | Definition |
|---|---|
| **Epistemic state** | Auditable representation of knowledge, uncertainty, constraints, claims, evidence, and decisions at a point in work. |
| **Engineering uncertainty** | Missing, contradictory, or unproven information that creates decision risk. |
| **Reasoning operation** | One of the nine transformations selected to reduce the active uncertainty. |
| **Causal hypothesis (`HYP-`)** | Falsifiable explanation of a symptom through a physical, algorithmic, or structural mechanism. |
| **Contradiction (`CTR-`)** | Required properties that conflict under the present mechanism, or one parameter requiring opposed states under different conditions. |
| **Candidate mechanism (`CAN-`)** | Structurally distinct option naming computation, state ownership, representation, boundaries, or failure behavior. |
| **Decision-significant unknown (`UNK-`)** | Missing fact whose plausible values can change the chosen action. |
| **Evidence request (`EVDREQ-`)** | Bounded executable procedure and threshold intended to support or falsify a claim. |
| **Evidence result (`EVD-`)** | Raw and interpreted output of an evidence request, with environment and provenance. |
| **Falsification** | A reproducible result showing that a hypothesis, assumption, candidate, or invariant claim is false. |
| **Transitive invalidation** | Reopening downstream candidates and decisions when a premise they depend on is falsified. |
| **Epistemic overlay** | Lightweight provenance and dependency metadata attached to existing engineering work rather than a second project tracker. |
| **Degradation by capability** | Narrowing claims and recording missing checks when tools or data are unavailable instead of fabricating evidence or halting unrelated work. |
| **Two-stage routing** | Detect the active operation, then load only the techniques or knowledge needed for it. |
| **GSD adapter** | Projection between an existing `.planning/` source of truth and Ariadne nodes without duplicating planning state. |
| **External skill ingestion** | Normalization of reproductions, designs, and test logs from another method into typed Ariadne evidence and artifacts. |
| **Separation principles** | Resolve opposed needs by separating them in time, state/space, operating condition, or structural level. |
| **Downstream handoff** | Transfer of decisions, invariants, evidence, unknowns, commands, and rollback limits into implementation or delivery. |
| **Invariant** | Non-compensatory property required across all relevant valid states or executions. |
| **Safety / liveness** | “Nothing forbidden occurs” / “required progress eventually occurs.” |
| **Function carrier** | Component or platform mechanism responsible for a required function. |
| **Change radius** | Artifacts and owners forced to change by one requirement or mechanism change. |
| **Blast radius** | Users, capabilities, data, and systems affected when a mechanism fails. |
| **Ideality** | Useful effect relative to total harm and lifecycle cost. |
| **Morphological space** | Cross-product of independently choosable design dimensions used to discover candidate classes. |
| **Essential coupling** | Dependency required by a domain or mathematical invariant. |
| **Accidental coupling** | Dependency introduced by a replaceable representation, tool, boundary, or coordination choice. |
| **Provenance type** | `FACT`, `MEASURED`, `DERIVED`, `ASSUMED`, `PROPOSED`, `UNKNOWN`, or `DECIDED`. |
| **Epistemic risk governance** | Scaling reasoning and evidence to defect likelihood, failure impact, and reversal difficulty. |
| **Two-way / one-way door** | Cheaply reversible choice / choice whose reversal is costly, slow, destructive, or externally constrained. |
| **Dark launch / shadow traffic** | Running a candidate on copied real traffic without user-visible side effects and comparing results. |
| **Transition architecture (`TRANS-`)** | Temporary compatibility, synchronization, observation, and rollback system connecting current and target states. |
| **Rollback invariant** | Property guaranteeing reversal at a named phase without violating the promised data and availability bounds. |
| **Transition shim** | Temporary adapter, flag, dual path, or synchronizer with explicit retirement criteria. |
| **Blast-radius containment** | Bulkheads, limits, isolation, and controls that prevent a local failure from propagating. |
| **Metastability** | Degraded state sustained by internal feedback after the initiating disturbance disappears. |

---

# Appendix D. Selected bibliography

## Architecture, modularity, and design

1. Bass, L., Clements, P., & Kazman, R. (2021). *Software Architecture in Practice* (4th ed.). Addison-Wesley.
2. Brooks, F. P. (1987). “No Silver Bullet: Essence and Accidents of Software Engineering.” *IEEE Computer*, 20(4), 10–19.
3. Evans, E. (2003). *Domain-Driven Design*. Addison-Wesley.
4. Fowler, M. (2018). *Refactoring* (2nd ed.). Addison-Wesley.
5. Gamma, E., Helm, R., Johnson, R., & Vlissides, J. (1994). *Design Patterns*. Addison-Wesley.
6. Parnas, D. L. (1972). “On the Criteria to Be Used in Decomposing Systems into Modules.” *CACM*, 15(12), 1053–1058.
7. Shaw, M., & Garlan, D. (1996). *Software Architecture: Perspectives on an Emerging Discipline*. Prentice Hall.

## Distributed systems and data

8. Brewer, E. A. (2012). “CAP Twelve Years Later.” *IEEE Computer*, 45(2), 23–29.
9. Gray, J., & Reuter, A. (1992). *Transaction Processing*. Morgan Kaufmann.
10. Helland, P. (2007). “Life Beyond Distributed Transactions.” *CIDR*.
11. Kleppmann, M. (2017). *Designing Data-Intensive Applications*. O'Reilly.
12. Lamport, L. (1978). “Time, Clocks, and the Ordering of Events in a Distributed System.” *CACM*, 21(7), 558–565.
13. Lynch, N. A. (1996). *Distributed Algorithms*. Morgan Kaufmann.
14. Ongaro, D., & Ousterhout, J. (2014). “In Search of an Understandable Consensus Algorithm.” *USENIX ATC*.
15. Vogels, W. (2009). “Eventually Consistent.” *CACM*, 52(1), 40–44.

## Verification and formal methods

16. Ammann, P., & Offutt, J. (2016). *Introduction to Software Testing* (2nd ed.). Cambridge University Press.
17. Claessen, K., & Hughes, J. (2000). “QuickCheck.” *ICFP*.
18. DeMillo, R. A., Lipton, R. J., & Sayward, F. G. (1978). “Hints on Test Data Selection.” *IEEE Computer*.
19. Dijkstra, E. W. (1976). *A Discipline of Programming*. Prentice-Hall.
20. Hoare, C. A. R. (1969). “An Axiomatic Basis for Computer Programming.” *CACM*, 12(10), 576–580.
21. Lamport, L. (2002). *Specifying Systems*. Addison-Wesley.
22. Popper, K. (1959). *The Logic of Scientific Discovery*. Hutchinson.

## Reliability, performance, safety, and human factors

23. Allspaw, J. (2015). *Trade-Offs Under Pressure*. Lund University.
24. Basiri, A., et al. (2016). “Chaos Engineering.” *IEEE Software*.
25. Beyer, B., Jones, C., Petoff, J., & Murphy, N. R. (2016). *Site Reliability Engineering*. O'Reilly.
26. Bronson, N., et al. (2021). “Metastable Failures in Distributed Systems.” *HotOS*.
27. Dekker, S. (2014). *The Field Guide to Understanding Human Error* (3rd ed.). Ashgate.
28. Gregg, B. (2020). *Systems Performance* (2nd ed.). Addison-Wesley.
29. Leveson, N. G. (2011). *Engineering a Safer World*. MIT Press.
30. Little, J. D. C. (1961). “A Proof for the Queuing Formula: L = λW.” *Operations Research*, 9(3), 383–387.
31. Nygard, M. T. (2018). *Release It!* (2nd ed.). Pragmatic Bookshelf.
32. Perrow, C. (1984). *Normal Accidents*. Basic Books.

## Systems thinking, constraints, and invention

33. Altshuller, G. (1984). *Creativity as an Exact Science*. Gordon and Breach.
34. Goldratt, E. M. (1984). *The Goal*. North River Press.
35. Howard, R. A. (1966). “Information Value Theory.” *IEEE Transactions on Systems Science and Cybernetics*.
36. Meadows, D. H. (2008). *Thinking in Systems*. Chelsea Green.
37. Simon, H. A. (1962). “The Architecture of Complexity.” *Proceedings of the American Philosophical Society*, 106(6), 467–482.
38. Sterman, J. D. (2000). *Business Dynamics*. McGraw-Hill.
39. Suh, N. P. (1990). *The Principles of Design*. Oxford University Press.

## Security and AI

40. Anderson, R. (2020). *Security Engineering* (3rd ed.). Wiley.
41. Pearl, J. (2009). *Causality* (2nd ed.). Cambridge University Press.
42. Russell, S., & Norvig, P. (2020). *Artificial Intelligence: A Modern Approach* (4th ed.). Pearson.
43. Saltzer, J. H., & Schroeder, M. D. (1975). “The Protection of Information in Computer Systems.” *Proceedings of the IEEE*, 63(9), 1278–1308.
44. Shostack, A. (2014). *Threat Modeling*. Wiley.

---

# Conclusion

The nine operations impose a simple discipline on difficult software work:

- name behavior before tools;
- test causes before treating symptoms;
- transform existing resources before adding machinery;
- compare different mechanisms rather than different labels;
- buy evidence only when it can change the action;
- align boundaries with state authority and reasons for change;
- model running systems through time, load, failure, and recovery;
- reject invariant violations before optimizing preferences;
- prove claims at the appropriate execution level and move through reversible states.

Ariadne does not eliminate uncertainty. It makes uncertainty visible, directs effort toward the uncertainty that matters, and ensures that evidence can change the plan. The final product of engineering reasoning is not confidence. It is a smaller set of surviving claims, a system that behaves as required, and a safe path by which reality can prove the design wrong.
