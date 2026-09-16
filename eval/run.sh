#!/usr/bin/env bash
# Isolated-attempt evaluation suite — public entry point (host-side, ADR-0018).
# Orchestration stays outside the Epistemic Graph Engine.
#
#   eval/run.sh preflight [--condition all|baseline|ariadne|matt|combined]
#   eval/run.sh attempt --condition NAME [--live] [--id ID]
#   eval/run.sh verify ATTEMPT_DIR
#   eval/run.sh tests
#
# preflight and offline attempts spend nothing. A live attempt makes exactly
# one bounded model call (15 min SIGKILL, 100k token post-hoc check).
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
  help|--help|-h|*)
    sed -n '2,13p' "$0"
    ;;
esac
