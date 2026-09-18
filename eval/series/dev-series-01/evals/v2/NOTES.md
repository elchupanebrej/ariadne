# Eval v2 notes — dev-series-01 (fixed judge path, live judgment + resolution)

Known-invalid ad-hoc retained attempt `dev-baseline-02` (independent fixture
check failed, `conclusion.md` absent), judged under the fixed runner (same
fix batch as dev-live-smoke v3).

- `packets/p00.json`: rebuilt ad-hoc from `eval/attempts/dev-baseline-02`
  (seed 7; schedule contributes 0 usable traces — offline rehearsal retains
  no manifests by design).
- `judgments/p00.json`: ONE live `opencode-go/glm-5.3` / `high` call —
  exit=0, 25 s, 8,470 tokens observed, $0.0137, no retry needed. The model
  voted fail on all 4 criteria (correct on the merits), but validation
  flagged one citation-form error (`complete-record` cites `[conclusion]`
  where the packet marks conclusion explicitly missing) → disputed.
- Resolution appended (append-only, original preserved): decision `fail` by
  `ticket-03-agent-pass` — dispute is citation-form only, model/check/ground
  truth agree; a human reviewer can inspect the retained trail. Final
  `agent-failure` (`human-resolution-fail`).

v1 holds the pre-fix stalled records; never overwritten.

`report.md` / `report.json`: rebuilt offline inside a network-less jail;
rerun verified deterministic (identical except `generatedAt`/`digest`).
Schedule rows 0/4 judged (shown, never passed); ad-hoc row judged, failed.
