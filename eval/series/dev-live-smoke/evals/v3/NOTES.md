# Eval v3 notes — dev-live-smoke (fixed judge path, live judgment)

Known-valid retained attempt `dev-live-smoke--dev-r1--baseline`, judged under
the fixed runner (judge workspace under `/tmp` outside any repo,
`OPENCODE_MODELS_PATH` catalog, `small_model` aligned, telemetry retained
pre-cleanup, event-text extraction fix for `--format json`).

- `packets/p00.json`: rebuilt from the frozen schedule (seed 7; 1 usable
  trace of 4 planned).
- `judgments/p00.json`: ONE live `opencode-go/glm-5.3` / `high` call —
  exit=0, 22 s, `step_start` within seconds, 8,493 tokens observed,
  $0.0129, no retry needed. Judgment validates clean (all 4 mandatory
  criteria pass with trace citations) → final `success`.
- Telemetry retained beside the record: `p00.judge-events.jsonl`,
  `p00.judge-stderr.log`, `p00.judge-usage.json` (events + session-DB
  cross-check + cwd/env fingerprint, secrets excluded).

v2 in this series holds the earlier fixed-path call whose valid judgment the
old extractor missed (retained as evidence of the extraction defect; the
fixed extractor recovers it offline as `success`). v1 holds the pre-fix
stalled records. No version was overwritten.

`report.md` / `report.json`: rebuilt offline inside a network-less jail
(`bwrap --unshare-net`); rerun verified deterministic (identical except
`generatedAt`/`digest`). Coverage 1/4 judged; unjudged rows shown, never
passed.
