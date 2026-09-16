# 01 — Run one isolated development task in four conditions

**What to build:** The maintainer can preflight the selected environment and run a complete development fixture in baseline, Ariadne, Matt, and combined conditions, obtaining independently checkable artifacts, traces, and usage without exposing evaluator resources.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

## Execution note (2026-09-16, implement pass)

Suite built host-side at `eval/` (`run.sh` + `lib/` + `fixture/` + `tests/`,
shell + node stdlib, no new deps, no `src/` changes — orchestration stays
outside the graph engine per ADR-0018).

- Environment: opencode 1.18.31 (spec inspected 1.18.30; drift recorded in
  `eval/README.md`), bubblewrap 0.6.1 present, node v26.3.1, catalog has both
  routes, `opencode-go` credential present (key name only).
- `eval/run.sh tests`: 20/20 pass. Fresh `eval/run.sh preflight`: PREFLIGHT-OK
  (19/19 checks, incl. per-condition discovery matching treatment and
  network-less jail boundary).
- Offline attempts staged + verified in all four conditions
  (`eval/attempts/dev-{baseline,ariadne,matt,combined}-offline`,
  `purpose: development`): isolation checks (`evaluatorAbsent`,
  `networkDark`, `noLeak`) pass via real tools in every condition; task checks
  fail as expected with no agent run; `graphAction` fails in Ariadne
  conditions with no submitted evidence (proving the check is real — the
  positive graph path is covered by the deterministic `verifyAttempt` test).
- BLOCKED (live): `opencode-go/deepseek-v4.1-flash` with explicit `high`
  returns provider-side `UnknownError: Unexpected server error` on minimal
  bounded probes (2 attempts, 2026-09-16; no spend observed, empty events).
  A prior 2026-09-15 live attempt (`dev-baseline-01`) consumed the full
  15-minute bound with zero output. No further live calls made. Boxes
  requiring a live agent run stay unchecked until model access recovers.
- Follow-up (not this slice): the timed-out run's `egress.jsonl` shows a
  single denied `registry.npmjs.org:443` and zero model-channel connections —
  the session never reached the model. If access recovers, find and disable
  the startup fetch before burning series budget.

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Provide a host-side public entry point for preflight and a single development attempt on Linux/WSL with OpenCode and bubblewrap. Keep orchestration outside the Epistemic Graph Engine.
- [ ] Select `opencode-go/deepseek-v4.1-flash` with explicit high, verify access, and record executable/configuration/model identities without claiming an immutable backend revision.
- [ ] Demonstrate all four conditions with equivalent task information and common capabilities. Explicitly activate Ariadne and the scenario-selected Matt skill only in their corresponding conditions; freeze actual skill files and dependencies by content hash.
- [x] Isolate working copies, sessions, configuration, and graph storage. Authorize fixture work and scenario-owned graph writes while keeping skill/runtime resources read-only; evaluator references, credentials, other attempts, and unrelated instructions must not be available to the agent.
- [ ] Permit only model connectivity, with prepared fixture dependencies. Demonstrate prohibited network destinations and evaluator file access are unavailable through actual engineering tools, not merely hidden from skill discovery. Do not inherit the preflight's permissive network namespace as the final boundary.
- [ ] Use normal Ariadne operations and its existing Test Seam for Canonical Records and Derived Projections; do not introduce private graph-storage writers. Verify a real graph action and the resulting fixture behavior in Ariadne conditions.
- [x] Retain inputs, frozen manifests, messages/tool events, outputs, applicable graph artifacts, independent development checks, token usage, elapsed time, and client-reported cost. Exclude secrets and mark absent telemetry as missing.
- [x] Before any live request, apply explicit attempt limits and a bounded spending allowance. The initial agent bounds are 15 minutes and 100,000 cumulative API tokens; repeated context and reasoning count. Do not allow unbounded development calls while series orchestration is unfinished or silently create another comparative-series allowance.
- [ ] Verify behavior through the suite's public entry point, reusing existing CLI and graph Test Seams. Demonstrate authorized fixture read/write/test execution and rejected evaluator access. Label development runs separately from held-out comparative attempts.

## Scope and handoff

This slice produces a usable single-attempt path and a documented artifact contract for later slices. It does not require a general agent framework, all twelve cases, GLM judgments, or a series scheduler. Preserve the specification and resolved wayfinding tickets unchanged.
