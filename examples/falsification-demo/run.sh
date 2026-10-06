#!/usr/bin/env bash
# Reproducible falsification demonstration.
# Run from a clean temporary directory; every step is a real CLI call.
set -euo pipefail

ROOT="${1:-$(mktemp -d)}"
ARIADNE="${ARIADNE:-ariadne}"
cd "$ROOT"

echo "== State 1: initial claim and hypothesis =="
"$ARIADNE" init --root "$ROOT/.ariadne" >/dev/null
"$ARIADNE" node add FRAME FRAME-demo --title "Falsification demo" \
  --payload '{"provenance_type":"FACT","statement":"Falsification demo frame"}' >/dev/null
"$ARIADNE" node add HYP HYP-strict --title "Strict parser rejects malformed input" \
  --payload '{"provenance_type":"PROPOSED","statement":"The strict parser rejects malformed input"}' >/dev/null
"$ARIADNE" node add DEC DEC-parser --title "Adopt the strict parser" \
  --payload '{"provenance_type":"DECIDED","statement":"Adopt the strict parser","status":"ACCEPTED","decision_scope":"parser"}' >/dev/null
"$ARIADNE" edge add HYP-strict derived_from FRAME-demo >/dev/null
"$ARIADNE" edge add DEC-parser depends_on HYP-strict >/dev/null
"$ARIADNE" node add EVDREQ EVDREQ-parser --title "Prove the strict parser rejects malformed input" --payload '{"provenance_type":"PROPOSED","statement":"Prove the strict parser rejects malformed input","required_rung":5}' >/dev/null
"$ARIADNE" edge add EVDREQ-parser tests HYP-strict >/dev/null
"$ARIADNE" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("decision:", JSON.stringify(r.continuation ?? null));
  });
'

echo "== State 2: supporting evidence locks the decision =="
"$ARIADNE" node add EVD EVD-suite --title "Parser suite green" \
  --payload '{"provenance_type":"MEASURED","statement":"Parser suite rejects malformed input","verdict":"SUPPORTED","evidentiary_rung":2,"method":"vitest suite: parser rejects fixtures","receipt":{"stdout":"12 passed","exit_code":0},"environment":"node-22/linux-x64"}' >/dev/null
"$ARIADNE" edge add EVD-suite supports HYP-strict >/dev/null
"$ARIADNE" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation:", JSON.stringify(r.continuation ?? null));
  });
'

echo "== State 3: falsifying evidence reopens the decision =="
"$ARIADNE" node add EVD EVD-falsify --title "Parser accepts malformed input" \
  --payload '{"provenance_type":"MEASURED","statement":"The strict parser accepts malformed input","verdict":"FALSIFIED","evidentiary_rung":3,"method":"vitest suite: parser accepts a malformed fixture","receipt":{"stdout":"1 failed","exit_code":1},"environment":"node-22/linux-x64"}' >/dev/null
"$ARIADNE" edge add EVD-falsify falsifies HYP-strict >/dev/null
"$ARIADNE" invalidate HYP-strict --by EVD-falsify >/dev/null

echo "== State 4: the continuation differs =="
"$ARIADNE" status FRAME-demo --format json | node -e '
  let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
    const r = JSON.parse(s);
    console.log("continuation:", JSON.stringify(r.continuation ?? null));
  });
'
