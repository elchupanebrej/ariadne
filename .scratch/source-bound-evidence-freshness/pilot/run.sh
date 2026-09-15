#!/usr/bin/env bash
# Fresh-session Codex pilot — executed recipe (ticket 05).
#
# Runs every recipe command in an isolated workspace under $TMPDIR, asserts
# the expected outcome at each step, and removes the workspace as the last
# step (teardown). Fails fast; on failure the workspace path is printed and
# left in place for inspection. Run from the pilot directory:
#   ./run.sh 2>&1 | tee commands.log
set -euo pipefail

PILOT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$PILOT_DIR/../../.." && pwd)"
if [ ! -f "$REPO/dist/cli/index.js" ]; then
  echo "missing $REPO/dist/cli/index.js — run 'npm run build' in the repo first" >&2
  exit 1
fi

echo "\$ codex --version && node --version && ariadne --version"
codex --version
node --version
node "$REPO/dist/cli/index.js" --version

export PILOT_ROOT
PILOT_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ariadne-pilot-XXXXXX")"
echo
echo "PILOT_ROOT=$PILOT_ROOT"
fail() { echo "PILOT-FAIL: $* (workspace kept at $PILOT_ROOT)" >&2; exit 1; }
expect() { # expect <needle> <haystack-file>
  grep -qF "$1" "$2" || fail "expected [$1] in $2";
}

# --- setup (host): stage workspace, entry document, authorization ---------
mkdir -p "$PILOT_ROOT/src" "$PILOT_ROOT/host"
cp "$PILOT_DIR/check-parser-a.mjs" "$PILOT_DIR/host-check.mjs" "$PILOT_ROOT/"
sed "s|\$PILOT_ROOT|$PILOT_ROOT|g" "$PILOT_DIR/entry.md" > "$PILOT_ROOT/entry.md"
printf 'export const parseA = () => 1;\n' > "$PILOT_ROOT/src/parser-a.ts"
cat > "$PILOT_ROOT/host/authorization.json" <<'EOF'
{
  "request": "EVDREQ-A",
  "method": "node check-parser-a.mjs rejects malformed input",
  "sources": ["src/parser-a.ts"],
  "falsificationCriterion": "fail when parser-a accepts malformed input"
}
EOF
echo "\$ ariadne init --root \$PILOT_ROOT"
node "$REPO/dist/cli/index.js" init --root "$PILOT_ROOT"

# --- session 1: seed decision + source-bound support ----------------------
echo
echo "=== session 1: seed decision with source-bound support ==="
(
  cd "$PILOT_ROOT"
  A="node $REPO/dist/cli/index.js"
  # shellcheck disable=SC2086
  $A node add FRAME FRAME-1 --title "Pilot frame" --payload '{"provenance_type":"FACT","statement":"Pilot revalidation frame"}'
  $A node add CLM CLM-A --title "Claim A" --payload '{"provenance_type":"PROPOSED","statement":"Parser A rejects malformed input"}'
  $A node add EVDREQ EVDREQ-A --title "Request A" --payload '{"provenance_type":"PROPOSED","statement":"Parser A must reject malformed input"}'
  $A node add ASM ASM-A --title "Assumption A" --payload '{"provenance_type":"ASSUMED","statement":"Parser A handles edge input"}'
  $A node add TASK TASK-A --title "Task A" --payload '{"provenance_type":"DERIVED","statement":"Exercise parser A"}'
  $A node add CAN CAN-A --title "Candidate A" --payload '{"provenance_type":"PROPOSED","statement":"Keep parser A"}'
  # shellcheck disable=SC2086
  $A node add DEC DEC-A --title "Decision A" --payload '{"provenance_type":"DECIDED","statement":"Keep parser A","adversarial_critique":"No cheaper mechanism covers parser A."}'
  $A edge add CLM-A derived_from FRAME-1
  $A edge add EVDREQ-A tests CLM-A
  $A edge add TASK-A depends_on ASM-A
  $A edge add CAN-A derived_from TASK-A
  $A edge add DEC-A depends_on CAN-A
  DIGEST="$(sha256sum src/parser-a.ts | cut -d' ' -f1)"
  cat > host/attempt-init-a.json <<EOF2
{
  "attempt_id": "attempt-init-a",
  "id": "EVD-A1",
  "type": "EVD",
  "title": "Initial check A",
  "statement": "Parser A rejects malformed input",
  "provenance_type": "MEASURED",
  "verdict": "SUPPORTED",
  "method": "node check-parser-a.mjs rejects malformed input",
  "rung": 3,
  "receipt": {"stdout": "12 passed", "exit_code": 0},
  "environment": "node-22/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "parser A input validation",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [{"path": "src/parser-a.ts", "content_digest": "$DIGEST"}],
  "target_graph": ".ariadne",
  "target_root": "$PILOT_ROOT"
}
EOF2
  echo "\$ ariadne submit-evidence host/attempt-init-a.json --storage .ariadne"
  $A submit-evidence host/attempt-init-a.json --storage .ariadne
  $A edge add EVD-A1 answers EVDREQ-A
  echo "\$ ariadne freshness FRAME-1 --storage .ariadne"
  $A freshness FRAME-1 --storage .ariadne | tee freshness-s1.out
  expect "1 current, 0 stale, 0 unknown" freshness-s1.out
)
echo "=== session 1 ends (only entry.md + workspace persist) ==="

# --- the world changes between sessions ------------------------------------
echo
echo "=== source changes after session 1 ==="
printf 'export const parseA = () => 1;\n// comment edit after session 1\n' > "$PILOT_ROOT/src/parser-a.ts"

# --- session 2: fresh process, foreign cwd, entry document only ------------
echo
echo "=== session 2 (fresh): resume from entry.md ==="
(
  cd /
  A="node $REPO/dist/cli/index.js"
  echo "\$ cat \$PILOT_ROOT/entry.md"
  cat "$PILOT_ROOT/entry.md"
  echo "\$ ariadne freshness FRAME-1 --storage \$PILOT_ROOT/.ariadne"
  # shellcheck disable=SC2086
  $A freshness FRAME-1 --storage "$PILOT_ROOT/.ariadne" | tee "$PILOT_ROOT/freshness-s2.out"
  expect "requires revalidation" "$PILOT_ROOT/freshness-s2.out"
  expect "mismatch" "$PILOT_ROOT/freshness-s2.out"
  echo "\$ node host-check.mjs --workspace \$PILOT_ROOT ... (host-authorized fixed-copy check)"
  node "$PILOT_ROOT/host-check.mjs" \
    --workspace "$PILOT_ROOT" --auth host/authorization.json \
    --request EVDREQ-A --method "node check-parser-a.mjs rejects malformed input" \
    --sources src/parser-a.ts --criterion "fail when parser-a accepts malformed input" \
    --claim CLM-A --scope "parser A input validation" \
    --source src/parser-a.ts --check check-parser-a.mjs \
    --attempt attempt-reval-a1 --evidence EVD-A2 \
    --observed-at "2026-09-15T12:00:00.000Z" \
    --out host/attempt-reval-a1.json | tee "$PILOT_ROOT/host-check.out"
  expect "verdict=SUPPORTED" "$PILOT_ROOT/host-check.out"
  echo "\$ ariadne submit-evidence host/attempt-reval-a1.json --storage ... (acknowledgement lost)"
  # shellcheck disable=SC2086
  $A submit-evidence "$PILOT_ROOT/host/attempt-reval-a1.json" --storage "$PILOT_ROOT/.ariadne" > /dev/null \
    || fail "first delivery failed"
  echo "ack lost — redelivering the retained artifact:"
  echo "\$ ariadne submit-evidence host/attempt-reval-a1.json --storage ..."
  # shellcheck disable=SC2086
  $A submit-evidence "$PILOT_ROOT/host/attempt-reval-a1.json" --storage "$PILOT_ROOT/.ariadne" | tee "$PILOT_ROOT/redelivery.out"
  expect '"id":"EVD-A2"' "$PILOT_ROOT/redelivery.out"
  echo "\$ ariadne node list --type EVD (no duplicate authoritative evidence)"
  # node list resolves the workspace from cwd, so run it inside the pilot root.
  (cd "$PILOT_ROOT" && $A node list --type EVD) | tee "$PILOT_ROOT/evd-list.out"
  python3 - "$PILOT_ROOT/evd-list.out" <<'PYEOF'
import json, sys
nodes = json.load(open(sys.argv[1]))
ids = [n["id"] for n in nodes]
assert ids.count("EVD-A2") == 1, ids
print(f"single authoritative EVD-A2 in {sorted(ids)}")
PYEOF
  (cd "$PILOT_ROOT" && $A edge add EVD-A2 answers EVDREQ-A)
  echo "\$ ariadne freshness FRAME-1 --storage ... (history preserved, support current)"
  # shellcheck disable=SC2086
  $A freshness FRAME-1 --storage "$PILOT_ROOT/.ariadne" | tee "$PILOT_ROOT/freshness-s3.out"
  expect "1 current, 1 stale, 0 unknown" "$PILOT_ROOT/freshness-s3.out"
  echo "\$ ariadne node get DEC-A (decision retained, no false reopening)"
  (cd "$PILOT_ROOT" && $A node get DEC-A) | tee "$PILOT_ROOT/dec-a.out"
  python3 - "$PILOT_ROOT/dec-a.out" <<'PYEOF'
import json, sys
dec = json.load(open(sys.argv[1]))
assert dec.get("status") != "RE-OPENED", dec
print(f"DEC-A retained (status={dec.get('status')!r})")
PYEOF
  echo "\$ conflicting payload under the same attempt is rejected"
  python3 - <<PYEOF
import json
p = "$PILOT_ROOT/host/attempt-reval-a1.json"
d = json.load(open(p))
d["verdict"] = "FALSIFIED"
json.dump(d, open("$PILOT_ROOT/host/attempt-conflict.json", "w"))
PYEOF
  # shellcheck disable=SC2086
  if $A submit-evidence "$PILOT_ROOT/host/attempt-conflict.json" --storage "$PILOT_ROOT/.ariadne" 2> "$PILOT_ROOT/conflict.out"; then
    fail "conflicting payload was accepted"
  fi
  cat "$PILOT_ROOT/conflict.out"
  expect "IDEMPOTENCY_CONFLICT" "$PILOT_ROOT/conflict.out"
  (cd "$PILOT_ROOT" && $A node get EVD-A2) | python3 -c "import json,sys; d=json.load(sys.stdin); assert d['verdict']=='SUPPORTED', d; print('original EVD-A2 untouched: SUPPORTED')"
  echo "\$ ariadne status FRAME-1"
  (cd "$PILOT_ROOT" && $A status FRAME-1)
)
echo "=== session 2 ends ==="

# --- teardown: remove the pilot setup ---------------------------------------
echo
echo "=== teardown: remove pilot setup ==="
echo "\$ rm -rf \$PILOT_ROOT"
rm -rf "$PILOT_ROOT"
[ -e "$PILOT_ROOT" ] && fail "workspace still exists"
echo "workspace removed; repo graph untouched (all commands used explicit storage/cwd)."
echo "PILOT-OK"
