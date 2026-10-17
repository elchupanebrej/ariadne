#!/usr/bin/env bash
# Isolated-attempt evaluation suite — public entry point (host-side, ADR-0018).
# Orchestration stays outside the Epistemic Graph Engine.
#
#   eval/run.sh preflight [--condition all|baseline|ariadne|matt|combined]
#   eval/run.sh attempt --condition NAME [--live] [--id ID] [--case CASE]
#   eval/run.sh verify ATTEMPT_DIR
#   eval/run.sh series-create --id ID --label LABEL [--cases a,b] [--reps N]
#                [--change TYPE] [--full] [--budget-usd N] [--budget-source S] [--reason TEXT]
#   eval/run.sh series-run --id ID [--max-entries N] [--workers N] [--live] [--acknowledge-pause] [--preflight DIR]
#   eval/run.sh series-status --id ID
#   eval/run.sh corpus list|verify|freeze|reclassify|register|plan [--root DIR] [...]
#   eval/run.sh packets --series ID [--eval V] [--seed N]
#   eval/run.sh judge --series ID [--packet PID] [--stub pass|fail|malformed|--live] [--eval V] [--budget-usd N]
#   eval/run.sh adjudicate --series ID --packet PID --decision pass|fail --rationale TEXT [--by NAME] [--eval V]
#   eval/run.sh report --series ID [--eval V]
#   eval/run.sh user-challenge create|run|status|report --id ID [...]
#   eval/run.sh tests
#
# preflight and offline attempts spend nothing. A live attempt is one bounded
# model session (15 min SIGKILL, 100k token post-hoc check); dialogue probes
# may take several question/answer rounds inside that single budget.
# Series runs are offline rehearsals unless --live is given; every live entry
# is gated on the USD 25 series cap before its request is issued.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cmd="${1:-help}"
case "$cmd" in
  preflight)
    shift
    exec node "$REPO/eval/lib/preflight.mjs" --repo "$REPO" "$@"
    ;;
  attempt)
    shift
    exec node "$REPO/eval/lib/run-attempt.mjs" --repo "$REPO" "$@"
    ;;
  verify)
    shift
    if [ "$#" -ne 1 ]; then echo "usage: eval/run.sh verify ATTEMPT_DIR" >&2; exit 2; fi
    exec node "$REPO/eval/lib/run-attempt.mjs" --repo "$REPO" --verify "$1"
    ;;
  tests)
    exec node --test --test-concurrency=1 "$REPO"/eval/tests/*.test.mjs
    ;;
  series-create|series-run|series-status)
    sub="${cmd#series-}"
    shift
    exec node "$REPO/eval/lib/run-series.mjs" "$sub" --repo "$REPO" "$@"
    ;;
  corpus)
    shift
    exec node "$REPO/eval/lib/run-corpus.mjs" "$@" --repo "$REPO"
    ;;
  packets|judge|adjudicate|report)
    shift
    exec node "$REPO/eval/lib/run-score.mjs" "$cmd" --repo "$REPO" "$@"
    ;;
  user-challenge)
    shift
    exec node "$REPO/eval/lib/run-user-challenge.mjs" "$@" --repo "$REPO"
    ;;
  help|--help|-h|*)
    sed -n '2,23p' "$0"
    ;;
esac
