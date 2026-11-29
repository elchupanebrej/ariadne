---
name: ariadne-dynamics
description: "Ariadne: Dynamic systems modeling. Analyzes time, load, queue accumulation, retry storms, metastable failures, and version skew. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Dynamics

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Dynamics when system behavior depends on time, load, retries, queues, resource accumulation, version skew, failure recovery, or stateful transitions. A static architectural diagram is never evidence of dynamic safety.

## Dynamics Procedure

1. **Operational Profile:** Define workload arrival profile ($\lambda$), service capacity ($\mu$), time horizon, and operational bounds.
2. **Stocks and Flows:** Model accumulation: $\frac{dS}{dt} = \text{inflow} - \text{outflow}$. Identify which resource stock grows unbounded when capacity is exceeded.
3. **Queueing Equations:** For queues, record arrival rate $\lambda$, service rate $\mu$, utilization $\rho = \frac{\lambda}{\mu}$, queue length, wait time, and capacity limits. Apply Little's Law ($L = \lambda W$) where valid.
4. **Tail Latency Cliffs:** Measure tail latency ($p95$, $p99$, $p99.9$), not just arithmetic means. Identify the utilization cliff as $\rho \to 1.0$.
5. **Feedback Loops & Metastability:** Model feedback loops: client retries, timeouts, backpressure, resource exhaustion. Verify whether the system can enter a metastable failure state where overload persists after the trigger ceases.
6. **Protocol & Version Skew:** Model event ordering, propagation lag, version skew between nodes during rollout, and migration phases.
7. **Mitigation Predicates:** Specify bounded backpressure, load shedding, retry budgets, and recovery predicates. Link each predicate to an `EVDREQ-*`.

## Metastable Failure Checks

Every dynamic evaluation MUST test for:
- Client retries multiplying arrival rate after timeouts;
- Unbounded queue or resource stocks without drain paths;
- System remaining stuck in degraded/saturated state after trigger removal;
- Single dependency outage triggering synchronized retry storms or cascading crashes;
- Rolling updates altering event order or protocol semantics;
- Load shedding or circuit breaking violating hard behavioral invariants.

## DYN Card Schema

A `DYN-*` card MUST contain:
- Workload parameters ($\lambda, \mu, \rho$), stocks, and flows;
- Queue bounds, backpressure limits, and tail latency metrics;
- Feedback loops, failure modes, and version skew risks;
- Explicit recovery predicates and falsification thresholds.

## CLI Operations

* `ariadne node add DYN <DYN-id> --title "<Title>" --payload '{"statement": "<Dynamic Model>", "provenance_type": "PROPOSED", "arrival_rate": 100, "service_rate": 200, "p99": 50, "recovery_gate": "..."}'` — Record dynamic performance and concurrency model.
* `ariadne edge add <CAN-id> references <DYN-id>` — Link the candidate to its dynamics record. Persist a binding constraint as a `CLM-*` proposition and use `depends_on` when the candidate relies on it.

Run `ariadne node add --help` or `ariadne edge add --help` to inspect payload schemas and edge types.

## Dynamics Gate

The Dynamics Gate MUST reject any dynamic or high-load claim that lacks explicit workload specifications, service capacity bounds, tail metrics, or failure predicates.
