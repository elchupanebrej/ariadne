# 01 — Run one isolated development task in four conditions

**What to build:** The maintainer can preflight the selected environment and run a complete development fixture in baseline, Ariadne, Matt, and combined conditions, obtaining independently checkable artifacts, traces, and usage without exposing evaluator resources.

**Blocked by:** None — can start immediately.

**Status:** resolved

## Execution note (2026-09-17, live pass — all boxes demonstrated)

Live path unblocked and all four conditions demonstrated live
(`eval/attempts/dev-{baseline-09,ariadne-02,matt-01,combined-01}`,
`purpose: development`, each `verify=pass` at attempt time and
`REVERIFY-OK` via `eval/run.sh verify`). Per-attempt spend is bounded and
recorded; every run stayed inside 15 min / 100,000 tokens:

| attempt | exit | elapsed | tokens | cost (client) |
|---|---|---|---|---|
| dev-baseline-09 | 0 | 29 s | 7,855 | $0.0017 |
| dev-ariadne-02 | 0 | 454 s | 56,884 | $0.0211 |
| dev-matt-01 | 0 | 42 s | 10,628 | $0.0023 |
| dev-combined-01 | 0 | 227 s | 27,205 | $0.0081 |
| dev-ariadne-01 (infra-fail, retained) | 0 | 125 s | 24,547 | $0.0081 |
| dev-baseline-02/03/06 (pre-fix timeouts, retained) | -1 | 900 s | missing | $0 |

Four live-path defects were found and fixed in the suite (shell + node
stdlib, no new deps, no `src/` changes):

1. **Startup registry fetch (fatal).** Fresh config makes opencode
   background-install `@opencode-ai/plugin` from `registry.npmjs.org`;
   denied by the live proxy, the session stalls pre-model (the 2026-09-15
   hang). Fix: host-side `seedPluginSdk` pins version 1.17.16 into the
   staged config before the run; seed recorded in manifest, failure aborts
   before any model call. Residual non-fatal registry probes are still
   denied + logged by the proxy (visible in Ariadne/Matt/combined egress).
2. **Model client vs CONNECT proxy.** Forcing the model channel through the
   proxy stalls its streams with zero bytes, so the model host bypasses via
   `NO_PROXY=…opencode.ai` (direct to the single allowlisted host);
   env-compliant tools remain proxied/filtered/logged. Partial enforcement
   stays labeled as such in `eval/README.md`.
3. **auth.json not honored with a fresh DB** (misleading
   `ProviderModelNotFoundError` inside the `UnknownError` envelope). Fix:
   credential travels only as `OPENCODE_API_KEY` in the live process env,
   never on attempt storage (also closes a workspace-readable secret).
4. **Piped stdin wedges `run` startup** (0 sessions, idle past `init`;
   `/dev/null` stdin proceeds — isolated by A/B jail runs). Fix:
   `stdio: ["ignore", "pipe", "pipe"]`; stdout/stderr still captured.
5. **In-jail graph CLI missed `node_modules`** (`ERR_MODULE_NOT_FOUND
   zod`; dev-ariadne-01 failed honestly on this — agent reported the graph
   failure instead of fabricating evidence). Fix: ro-bind repo
   `node_modules` to `/opt/ariadne/node_modules`, record its tree root in
   manifest identities, fail fast if absent; regression test runs the frozen
   CLI inside the network-less jail.

Also: `eval/run.sh verify` resolves relative attempt dirs to absolute
(the jail cannot bind relative paths), and live `egress.jsonl` is
pre-created so a clean run retains an empty record instead of an absent
file. `eval/run.sh tests`: 22/22 pass (incl. new `sdk.test.mjs` +
jailed-CLI regression test).

- Model access: route `opencode-go/deepseek-v4.1-flash`, explicit `high`,
  usage observed with `modelID/providerID/variant`; identities recorded
  (opencode sha, catalog sha, CLI sha + cliDeps root, node, repoHead).
- Treatments: identical task block in all conditions; baseline stages no
  skills; Ariadne activates `ariadne-prime` (+`ariadne`); Matt invokes
  `diagnosing-bugs`; combined both — each observed via the skill tool in
  retained traces; skills frozen by content hash at stage, re-checked at
  verify.
- Graph: host seeds the frame via normal CLI; the agent submits EVD-D1 via
  `submit-evidence` through the normal CLI + Test Seam (`host-check.mjs`
  verdict `SUPPORTED`); `graphAction` passes in both Ariadne conditions and
  correctly expects no graph elsewhere.
- Network/isolation: live egress shows model-channel success plus denied
  prohibited fetches; jailed `networkDark`, `fixtureCheckJailed`,
  `evaluatorAbsent`, `noLeak` pass in all four live attempts.
- One residual suite observation (not blocking): `events.jsonl` uses the
  CLI's `step_start/text/tool_use/step_finish` schema, which the
  `parseUsageEvents` message parser does not match, so events-side usage is
  `missing` and the manifest honestly uses the message-DB cross-check
  (`status: observed`). Parser alignment is follow-up work.
- Upstream (not this slice): `opencode run` pre-session stalls are a known
  defect family (intermittent init hangs, no-session/no-output); operator
  history below. Wedged launches (04/05/07/08, zero sessions, zero tokens)
  were runner-killed with no records retained and relaunched with new IDs;
  full-timeout records (02/03/06) are retained as-is.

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

## Comments

- 2026-09-16 19:00 UTC: provider blocker cleared — minimal probe
  `opencode run --pure --model opencode-go/deepseek-v4.1-flash --variant high
  "Reply with exactly: PROBE-OK"` from /tmp/opencode/probe returned
  `PROBE-OK`, exit 0. Live series work resumes under the ticket's bounds
  (15 min / 100k tokens per attempt, baseline first as smoke).
- 2026-09-17 (live pass, operator history — zero-token wedges, no records
  retained, relaunched with new IDs): dev-baseline-04/05/07/08 runner-killed
  at 4–7 min (0 sessions, init-stall signature); dev-baseline-02/03/06 ran
  the full 900 s bound with zero model output (retained as-is);
  dev-ariadne-01 ran to exit 0 but `graphAction` failed on the missing
  in-jail `node_modules` (suite infra, agent behavior exemplary — reported
  the graph failure instead of fabricating evidence; retained as-is).
  Diagnosis trail: registry fetch = opencode background-installing
  `@opencode-ai/plugin` (log line `background dependency install failed …
  403 Forbidden - GET https://registry.npmjs.org/@opencode-ai%2fplugin`);
  auth.json ignored with fresh DB (env key works); piped stdin wedges
  startup (A/B jail runs: ignore → session, pipes → 0 sessions);
  pre-session stalls match known upstream `opencode run` init-hang reports.
  Stop-rule respected: no provider-failure streak, no attempt over 50%
  budget without output (max single-attempt tokens 56,884/100,000 with a
  completed fix; wedges burned zero tokens).

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Provide a host-side public entry point for preflight and a single development attempt on Linux/WSL with OpenCode and bubblewrap. Keep orchestration outside the Epistemic Graph Engine.
- [x] Select `opencode-go/deepseek-v4.1-flash` with explicit high, verify access, and record executable/configuration/model identities without claiming an immutable backend revision.
- [x] Demonstrate all four conditions with equivalent task information and common capabilities. Explicitly activate Ariadne and the scenario-selected Matt skill only in their corresponding conditions; freeze actual skill files and dependencies by content hash.
- [x] Isolate working copies, sessions, configuration, and graph storage. Authorize fixture work and scenario-owned graph writes while keeping skill/runtime resources read-only; evaluator references, credentials, other attempts, and unrelated instructions must not be available to the agent.
- [x] Permit only model connectivity, with prepared fixture dependencies. Demonstrate prohibited network destinations and evaluator file access are unavailable through actual engineering tools, not merely hidden from skill discovery. Do not inherit the preflight's permissive network namespace as the final boundary.
- [x] Use normal Ariadne operations and its existing Test Seam for Canonical Records and Derived Projections; do not introduce private graph-storage writers. Verify a real graph action and the resulting fixture behavior in Ariadne conditions.
- [x] Retain inputs, frozen manifests, messages/tool events, outputs, applicable graph artifacts, independent development checks, token usage, elapsed time, and client-reported cost. Exclude secrets and mark absent telemetry as missing.
- [x] Before any live request, apply explicit attempt limits and a bounded spending allowance. The initial agent bounds are 15 minutes and 100,000 cumulative API tokens; repeated context and reasoning count. Do not allow unbounded development calls while series orchestration is unfinished or silently create another comparative-series allowance.
- [x] Verify behavior through the suite's public entry point, reusing existing CLI and graph Test Seams. Demonstrate authorized fixture read/write/test execution and rejected evaluator access. Label development runs separately from held-out comparative attempts.

## Scope and handoff

This slice produces a usable single-attempt path and a documented artifact contract for later slices. It does not require a general agent framework, all twelve cases, GLM judgments, or a series scheduler. Preserve the specification and resolved wayfinding tickets unchanged.
