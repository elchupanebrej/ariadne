# 08: Skill Catalog and Recommendation Ranking

Status: ready-for-agent

**What to build:** Let a developer describe a task and receive an explainable recommendation from the gate-approved skill catalog, including a shortlist when candidates trade off.

**Blocked by:** None (can start immediately).

- [ ] Build a structured candidate catalog from approved skills, including gate state, task-fit metadata, skill contracts, host-runtime requirements, and verification evidence.
- [ ] Exclude skills that failed their gates or have a hard task mismatch, explicit contract violation, or unavailable required host capability.
- [ ] Keep partial fit, soft contract/runtime differences, and weak verification evidence as comparison criteria rather than exclusion rules.
- [ ] Compare task fit, contract compatibility, runtime compatibility, and verification evidence independently. Use Pareto dominance; do not impose a scalar score or lexicographic priority.
- [ ] Explain the criteria and describe verification evidence on the existing 10-rung Evidentiary Ladder.
- [ ] Surface trade-offs and shortlist incomparable candidates. Ask a targeted question only when its answer could change the recommendation.
- [ ] Add a versioned fixed conformance set for positive and negative recommendation cases; every required assertion must pass without relying on exact explanation prose.
