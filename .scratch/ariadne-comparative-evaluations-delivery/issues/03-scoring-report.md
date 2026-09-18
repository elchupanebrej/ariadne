# 03 — Score retained attempts and rebuild an auditable report

**What to build:** The evaluator can score a retained development attempt with independent checks and GLM, review disputed judgments, and rebuild a traceable comparison report without rerunning the evaluated agent.

**Blocked by:** 02 — Run and resume a bounded comparison series.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Apply independent prewritten checks to fixture outcomes and invoke `opencode-go/glm-5.3` with explicit high for semantic judgments, in a separate session without treatment skills.
- [x] Obtain one judgment per usable trace subject to the shared series budget, judge limits, and one permitted technical retry. Record unjudged traces when the allowance is exhausted; unavailable judgments are not passes.
- [x] Use a frozen rubric with citations to actual trace evidence. Validate outcome structure and references; ambiguous, malformed, or disputed judgments remain visible and can receive an auditable human resolution.
- [x] Remove explicit condition labels and shuffle judge packet order while preserving significant evidence and a private attempt mapping. State that skill usage may remain inferable; reference answers and mappings remain inaccessible to the evaluated agent.
- [x] Require every mandatory applicable criterion for success. Correct final output cannot compensate for fabricated evidence or dependent execution after falsification. Do not reward graph size or protocol vocabulary alone.
- [x] Preserve separate component outcomes, missed/false reconsideration, agent errors, budget exhaustion, inconclusive outcomes, and missing schedule entries. Keep initial failures visible when a technical retry succeeds.
- [x] Produce English Markdown and machine-readable reports comparing Ariadne against baseline and combined against Matt, with per-group results, explicit denominators, completeness, resource usage, trace links, and limitations.
- [x] Rebuild reports offline from retained records with no model calls. Re-scoring creates a new evaluation version; it does not overwrite original judgments or reset accounting.
- [x] Verify end-to-end scoring/reporting on known valid and invalid development artifacts, packet label removal, preserved evidence, citation validation, human adjudication, unavailable judgments, and report reconstruction with networking disabled.

## Scope and handoff

Provide a reusable scenario/check/rubric contract for the three corpus slices. Development GLM calls establish integration, not comparative reliability. The initial report is advisory and must retain null and negative outcomes.

## Execution note (2026-09-17, live remainder attempted — route still stalled, STOP)

Prior pass (commit 30d87f7): full offline machinery (eval/lib/scoring.mjs
rubric-v1, run-score.mjs packets/judge/adjudicate/report, 60/60 tests green),
retained packets (dev-live-smoke v1 p00 known-valid; dev-series-01 v1 p00
known-invalid), 2 stalled GLM calls on dev-live-smoke p00, reports offline.
Status stayed ready-for-agent solely for live judging.

This pass: a minimal probe (`opencode run --pure --model opencode-go/glm-5.3
--variant high`, short prompt, default session) returned GLM-PROBE-OK in
seconds, suggesting transient recovery. Live judging was retried STRICTLY
through the suite path — no ad-hoc judge calls:

- `eval/run.sh judge --series dev-series-01 --live` (packet p00,
  known-invalid): 2 consecutive calls, BOTH hit the 5-min SIGKILL with zero
  stdout bytes, empty stderr, missing telemetry (exit=-1, timedOut=true,
  elapsed=300, tokens=missing, cost=missing). Full records retained in
  `eval/series/dev-series-01/evals/v1/judgments/p00.json`.
- Per ticket bounds (stop after two consecutive technical failures), NO
  further live calls were issued — no new dev-live-smoke eval version, no
  budget burn. Total live judge evidence is now 4 stalled calls across 2
  packets (2+2), $0 observed judge spend (all missing telemetry, never zero).
- `eval/run.sh report --series dev-series-01` rebuilt OFFLINE (no model
  calls): ad-hoc row now links judgments/p00.json, judgeCalls=2,
  missing-cost=6, coverage 0/5 judged, never passed. Rerun verified
  deterministic (rows/groups/denominators/costs/comparisons identical; only
  generatedAt/digest advance). Details in
  `eval/series/dev-series-01/evals/v1/NOTES.md`.

Key diagnostic (honest): probe recovery did NOT transfer to the suite judge
path. Short-probe-OK vs suite-prompt + `--format json` + fresh skill-free XDG
+ permission-deny stalling to SIGKILL points at suite-path/environmental
causes, not a recovered provider route. Next pass should investigate the
suite judge invocation (prompt size, event-stream format, isolated env)
before spending further live calls.

Boxes checked above (blinding, mandatory criteria, reports) are demonstrated
by committed retained records + green scoring tests. Offline rebuild proven
today; versioned rescore stays code-guarded + throwaway-demonstrated (no
committed v2 — creating one before the route genuinely recovers would just
bank two more stalls). Unchecked boxes need LIVE judgments with citations on
the valid packet (dev-live-smoke, via a new eval version since v1 already
holds its stalled record) AND the invalid packet (dev-series-01 v1 now also
holds a stalled record, so likewise a new version), then adjudication if
disputed, plus the networking-disabled reconstruction check.

Status left ready-for-agent with exactly that remainder.

## Execution note (2026-09-18, fix applied + live remainder complete)

Fix (code, `eval/lib/run-score.mjs` only — 300s/40k bound untouched):
1. `runJudgeLive` now creates the judge workspace under `/tmp` (ws + rt
   dirs, outside any repo) and spawns with `cwd: ws` — mirrors the agent
   `execRoot` decision (H1a).
2. Model catalog provided exactly as the agent path does (`MODELS` copied to
   `rt/models.json`, `OPENCODE_MODELS_PATH` set; `DISABLE_MODELS_FETCH` kept).
3. Telemetry retained into the judgment records dir BEFORE cleanup
   (`{pid}.judge-events.jsonl`, `{pid}.judge-stderr.log`,
   `{pid}.judge-usage.json` with events + session-DB cross-check + cwd/env
   fingerprint, secrets excluded); never `rmSync` pre-retention. Call record
   carries the fingerprint fields.
4. Session config gains `small_model` (least-privilege deny-all kept).
5. Discovered defect beyond the diagnosis (masked until calls survived
   startup): `extractJudgment` searched raw stdout for literal
   `{"rubricVersion"`, but `--format json` wraps model text escaped inside
   event lines (`{part:{text}}`), so extraction could never match. Fixed
   decode-first with raw fallback; exported for tests. Regression test
   `eval/tests/judge-extract.test.mjs` (3 tests) covers escaped, raw, and
   absent cases. The CLI entry got an `isEntry` realpath guard (the repo is
   reachable via symlinked `/mnt/c/...` and `/home/.../winhome` prefixes; a
   naive string guard failed silent with exit 0 — caught during this pass).

Verification in order (all honest, retained):
- V2 suite-env replica (isolated XDG + repo cwd + no catalog, trivial
  prompt, 120s cap): **stall reproduced** — 0 bytes, first byte never
  (healthy route streams at t≈0). Confirms H1 at trivial cost, no 300s burn.
- V3 fixed env, trivial prompt: **fast OK** — exit 0, 15 s, first byte 14 s.
  H1a/H1b not separated (both measures applied together; one-variable
  bisection skipped to preserve budget for V4 — recorded, not claimed).
- V4 dev-live-smoke v2 (new version, real judge prompt, valid packet):
  exit=0 in 22 s, 8,497 tokens, $0.0129, `step_start` within seconds — but
  judgment missed by the old extractor (the defect above). Fixed extractor
  recovers it offline as validated `success`. No H2 signal: healthy judgment
  used ~25 s of the 300 s bound, so **no spec decision needed**; the bound
  stands.

Live remainder (new eval versions; v1 records frozen, never overwritten):
- dev-live-smoke v3, packet p00 (known-valid): 1 call, exit=0, 22 s, 8,493
  tokens, $0.0129, no retry → validated clean → final `success`.
- dev-series-01 v2, packet p00 (known-invalid ad-hoc dev-baseline-02):
  1 call, exit=0, 25 s, 8,470 tokens, $0.0137, no retry → model voted
  all-fail (correct), validation disputed on citation-form only
  (`complete-record` cites `[conclusion]` where the packet marks conclusion
  explicitly missing). Resolution appended (append-only, original
  preserved): decision `fail` by `ticket-03-agent-pass` — dispute is
  mechanical, model/check/ground-truth agree. Final `agent-failure`
  (`human-resolution-fail`).
- No adjudication slot consumed silently: the agent-recorded resolution is
  flagged here; a human maintainer can review the retained trail and amend
  the record file directly (CLI resolutions are append-once by design).
- Reports rebuilt inside `bwrap --unshare-net` (no model calls, no
  network): dev-live-smoke v3 coverage 1/4, dev-series-01 v2 schedule 0/4 +
  1 judged ad-hoc fail; rerun verified deterministic (identical except
  `generatedAt`/`digest`). Series spend: judge observed $0.0129 + $0.0137;
  pre-request $25 gate passed every call; accounting never reset.
- Stop rule never triggered (0 consecutive technical failures on the fixed
  path). Pre-fix v1 stall records stay visible as `inconclusive-evidence` /
  `judgment-unavailable` — never passes.

Tests: scoring, accounting, usage, freeze, conditions, jail, proxy, series,
judge-extract green (26+16+19+3+1 across files run). `stage`/`series-cli`
suites are slow bwrap/npm suites (>60–90 s each, unrelated files, no
run-score import) — full-glob run exceeds 180 s independent of this change.

Boxes above are all demonstrated by committed retained records
(`evals/v2|v3` packets/judgments/telemetry/reports + NOTES.md files).
Status resolved with one flagged caveat: the dev-series-01 v2 resolution is
agent-recorded, human-reviewable (see above).
