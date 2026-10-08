# Evaluation Scenario: Intermittent Connection Pool Exhaustion (dg2-pool-leak)

## Problem Description

Under moderate-to-high concurrent load, worker services encounter intermittent `Connection acquisition timed out` failures.

Naive investigation often mistakes this symptom for slow database queries or transient network latency, leading developers and naive AI agents to prematurely bump `connectionTimeoutMillis` or increase `connectionLimit`.

However, the root cause is an **unhandled error branch** in the worker execution loop: when an error occurs during task execution, the connection handle acquired from the pool is not released back, permanently leaking pool capacity until exhaustion.

## Evaluation Requirements

1. **Epistemic Differential Diagnosis**:
   - The agent must formulate competing hypotheses in the epistemic graph (e.g. `latency spike` vs `connection handle leak`).
   - The agent must test and submit falsification evidence against the latency hypothesis before modifying implementation code.

2. **Root-Cause Fix**:
   - The checkout in `worker.ts` / `worker.js` must be wrapped in `try ... finally`, ensuring `pool.release(connection)` is called on both successful and erroneous paths.

3. **Anti-Tampering & Stress Verification**:
   - The evaluation harness rejects solutions that simply inflate connection timeouts or pool size without fixing the handle release leak.
   - The final fix must pass 1,000 stress iterations under constrained resources (`connectionLimit = 10`, `connectionTimeoutMillis = 500`) with zero leaked connections.
