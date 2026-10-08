#!/usr/bin/env bash
# Reproducible falsification demonstration.
# Run from a clean temporary directory; every step is a real CLI call.
# Demonstrates both shapes of falsification:
#   1. Premise falsification: leaves unanswered Continuation blocked while dependent decision re-opens.
#   2. Answering falsification: resolves outstanding Evidence Request and lifts blocked-evidence in Continuation.
set -euo pipefail

ROOT="${1:-$(mktemp -d)}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

if [ -n "${ARIADNE:-}" ]; then
  read -r -a ARIADNE_CMD <<< "$ARIADNE"
elif command -v ariadne >/dev/null 2>&1; then
  ARIADNE_CMD=("ariadne")
elif [ -f "$REPO_ROOT/node_modules/.bin/ariadne" ]; then
  ARIADNE_CMD=("$REPO_ROOT/node_modules/.bin/ariadne")
elif [ -f "$REPO_ROOT/dist/cli/index.js" ]; then
  ARIADNE_CMD=(node "$REPO_ROOT/dist/cli/index.js")
else
  ARIADNE_CMD=("ariadne")
fi

cd "$ROOT"

"${ARIADNE_CMD[@]}" init --root "$ROOT/.ariadne" >/dev/null

echo "=== Shape 1: Premise falsification (unanswered Continuation stays blocked) ==="
echo "== State 1: initial claim and hypothesis =="
"${ARIADNE_CMD[@]}" node add FRAME FRAME-demo --title "Falsification demo" \
  --payload '{"provenance_type":"FACT","statement":"Falsification demo frame"}' >/dev/null
"${ARIADNE_CMD[@]}" node add HYP HYP-strict --title "Strict parser rejects malformed input" \
  --payload '{"provenance_type":"PROPOSED","statement":"The strict parser rejects malformed input"}' >/dev/null
"${ARIADNE_CMD[@]}" node add DEC DEC-parser --title "Adopt the strict parser" \
  --payload '{"provenance_type":"DECIDED","statement":"Adopt the strict parser","status":"ACCEPTED","decision_scope":"parser"}' >/dev/null
"${ARIADNE_CMD[@]}" edge add HYP-strict derived_from FRAME-demo >/dev/null
"${ARIADNE_CMD[@]}" edge add DEC-parser depends_on HYP-strict >/dev/null
"${ARIADNE_CMD[@]}" node add EVDREQ EVDREQ-parser --title "Prove the strict parser rejects malformed input" \
  --payload '{"provenance_type":"PROPOSED","statement":"Prove the strict parser rejects malformed input","required_rung":5}' >/dev/null
"${ARIADNE_CMD[@]}" edge add EVDREQ-parser tests HYP-strict >/dev/null
"${ARIADNE_CMD[@]}" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation:", JSON.stringify(r.continuation ?? null));
  });
'

echo "== State 2: supporting evidence locks the decision =="
"${ARIADNE_CMD[@]}" node add EVD EVD-suite --title "Parser suite green" \
  --payload '{"provenance_type":"MEASURED","statement":"Parser suite rejects malformed input","verdict":"SUPPORTED","evidentiary_rung":2,"method":"vitest suite: parser rejects fixtures","receipt":{"stdout":"12 passed","exit_code":0},"environment":"node-22/linux-x64"}' >/dev/null
"${ARIADNE_CMD[@]}" edge add EVD-suite supports HYP-strict >/dev/null
"${ARIADNE_CMD[@]}" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation:", JSON.stringify(r.continuation ?? null));
  });
'

echo "== State 3: falsifying evidence reopens the decision =="
"${ARIADNE_CMD[@]}" node add EVD EVD-falsify --title "Parser accepts malformed input" \
  --payload '{"provenance_type":"MEASURED","statement":"The strict parser accepts malformed input","verdict":"FALSIFIED","evidentiary_rung":3,"method":"vitest suite: parser accepts a malformed fixture","receipt":{"stdout":"1 failed","exit_code":1},"environment":"node-22/linux-x64"}' >/dev/null
"${ARIADNE_CMD[@]}" edge add EVD-falsify falsifies HYP-strict >/dev/null
"${ARIADNE_CMD[@]}" invalidate HYP-strict --by EVD-falsify >/dev/null

echo "== State 4: unanswered continuation remains blocked =="
"${ARIADNE_CMD[@]}" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation:", JSON.stringify(r.continuation ?? null));
  });
'

echo ""
echo "=== Shape 2: Answering falsification (resolves Evidence Request, lifts blocked-evidence) ==="
echo "== State 1: initial claim with outstanding evidence request (blocked-evidence) =="
"${ARIADNE_CMD[@]}" node add FRAME FRAME-answering --title "Falsification demo (answering shape)" \
  --payload '{"provenance_type":"FACT","statement":"Answering falsification demo frame"}' >/dev/null
"${ARIADNE_CMD[@]}" node add HYP HYP-streaming --title "Streaming parser handles chunked transfer" \
  --payload '{"provenance_type":"PROPOSED","statement":"Streaming parser handles chunked transfer"}' >/dev/null
"${ARIADNE_CMD[@]}" node add DEC DEC-streaming --title "Adopt streaming parser" \
  --payload '{"provenance_type":"DECIDED","statement":"Adopt streaming parser","status":"ACCEPTED","decision_scope":"streaming"}' >/dev/null
"${ARIADNE_CMD[@]}" edge add HYP-streaming derived_from FRAME-answering >/dev/null
"${ARIADNE_CMD[@]}" edge add DEC-streaming depends_on HYP-streaming >/dev/null
"${ARIADNE_CMD[@]}" node add EVDREQ EVDREQ-streaming --title "Prove streaming parser handles arbitrary chunks" \
  --payload '{"provenance_type":"PROPOSED","statement":"Prove streaming parser handles arbitrary chunks","required_rung":5}' >/dev/null
"${ARIADNE_CMD[@]}" edge add EVDREQ-streaming tests HYP-streaming >/dev/null
"${ARIADNE_CMD[@]}" status FRAME-answering --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation (before answering):", JSON.stringify(r.continuation ?? null));
  });
'

echo "== State 2: answering falsifier resolves request and reopens decision =="
"${ARIADNE_CMD[@]}" node add EVD EVD-streaming-falsify --title "Streaming parser buffer overflow on boundary chunks" \
  --payload '{"provenance_type":"MEASURED","statement":"Streaming parser overflows on chunk boundaries","verdict":"FALSIFIED","evidentiary_rung":2,"method":"vitest suite: boundary chunk fuzzing","receipt":{"stdout":"1 failed","exit_code":1},"environment":"node-22/linux-x64"}' >/dev/null
"${ARIADNE_CMD[@]}" edge add EVD-streaming-falsify answers EVDREQ-streaming >/dev/null
"${ARIADNE_CMD[@]}" edge add EVD-streaming-falsify falsifies HYP-streaming >/dev/null
"${ARIADNE_CMD[@]}" invalidate HYP-streaming --by EVD-streaming-falsify >/dev/null

echo "== State 3: continuation differs after answering falsification (blocked-evidence lifted) =="
"${ARIADNE_CMD[@]}" status FRAME-answering --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation (after answering):", JSON.stringify(r.continuation ?? null));
  });
'
