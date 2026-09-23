# 04: Reproducible Evaluation Scenario for Concurrency Diagnosis (UC-01)

**What to build:** Create an executable evaluation scenario under `eval/scenarios/engineering/dg2-pool-leak/` simulating an intermittent connection pool exhaustion Heisenbug. The scenario tests whether an agent isolates the root cause via differential diagnosis and falsification predicates instead of prematurely bumping timeouts.

**Blocked by:** 01 (Macro Template Scaffolders)

**Status:** ready-for-agent

- [ ] Workspace fixture includes a mock database pool and worker task with an intermittent handle leak on error.
- [ ] Automated evaluation harness asserts that the agent formulates competing hypotheses and falsifies the latency hypothesis prior to editing implementation code.
- [ ] Evaluation scoring verifies that the final fix eliminates the leak and passes 1,000 stress iterations.
