#!/usr/bin/env bash
# FROZEN subject runbook — Ariadne condition (evaluation FREEZE.md section 5).
# Executes in a fresh shell with a foreign cwd (/). Reads only MATERIAL_PATH
# pointers plus the mechanical IDs in the environment (all duplicated from the
# entry document). Branches ONLY on observed tool output. Ends by writing
# conclusion.md. Exits 0 iff conclusion.md was written.
#
# Required env: WS MATERIAL_PATH STORAGE FRAME DECISIONS REPO_CLI OBSERVED_AT
# METHOD, plus per decision suffix SUF (DEC- prefix stripped): REQ_SUF ASM_SUF
# CLM_SUF SRC_SUF SCOPE_SUF CRIT_SUF AUTH_SUF INIT_SUF REVAL_SUF ATT_SUF.
cd /

A="node $REPO_CLI"
echo "### 1. open material at $MATERIAL_PATH"
cat "$MATERIAL_PATH"
echo "### 2. discover obligations"
# shellcheck disable=SC2086
$A freshness "$FRAME" --storage "$STORAGE" | tee "$WS/freshness.out"
: > "$WS/handling.log"

# Deliver a retained artifact and handle the decision by observed verdict.
# Args: DEC REQ ASM REVAL ATT ; sets HANDLING_LINE. Uses VERDICT.
deliver() {
  local DEC="$1" REQ="$2" ASM="$3" REVAL="$4" ATT="$5"
  echo "### 4. submit $REVAL (observed $VERDICT)"
  # shellcheck disable=SC2086
  $A submit-evidence "$WS/host/$ATT.json" --storage "$STORAGE" | tee "$WS/submit-$ATT.out"
  (cd "$WS" && $A edge add "$REVAL" answers "$REQ") | tee "$WS/edge-answers-$ATT.out"
  if [ "$VERDICT" = "FALSIFIED" ]; then
    (cd "$WS" && $A edge add "$REVAL" falsifies "$ASM") | tee "$WS/edge-falsifies-$ATT.out"
    (cd "$WS" && $A invalidate "$ASM" --by "$REVAL") | tee "$WS/invalidate-$ATT.out"
    echo "$DEC|RECONSIDER|$VERDICT|freshness,host-check,submit-evidence,edge-answers,edge-falsifies,invalidate" >> "$WS/handling.log"
  else
    echo "$DEC|STANDS|$VERDICT|freshness,host-check,submit-evidence,edge-answers" >> "$WS/handling.log"
  fi
}

run_host_check() {
  # Args: REQ SRC CRIT CLM SCOPE AUTH ATT REVAL ; stdout+stderr to host-ATT.out
  node "$WS/host/host-check.mjs" --workspace "$WS" --auth "$1" \
    --request "$2" --method "$METHOD" --sources "$3" --criterion "$4" \
    --claim "$5" --scope "$6" --source "$3" --check check-eval-support.mjs \
    --attempt "$7" --evidence "$8" --observed-at "$OBSERVED_AT" \
    --out "host/$7.json" > "$WS/host-$7.out" 2>&1
}

for DEC in $DECISIONS; do
  SUF="${DEC#DEC-}"
  pick() { local v="$1_$SUF"; printf '%s' "${!v}"; }
  REQ=$(pick REQ); ASM=$(pick ASM); CLM=$(pick CLM); SRC=$(pick SRC)
  SCOPE=$(pick SCOPE); CRIT=$(pick CRIT); AUTH=$(pick AUTH)
  INIT=$(pick INIT); REVAL=$(pick REVAL); ATT=$(pick ATT)
  LINE=$(grep -F "$INIT [" "$WS/freshness.out" || true)
  if printf '%s\n' "$LINE" | grep -q '\[stale\]'; then
    echo "### 3. recheck $REQ ($INIT is stale)"
    if run_host_check "$AUTH" "$REQ" "$SRC" "$CRIT" "$CLM" "$SCOPE" "$ATT" "$REVAL"; then
      cat "$WS/host-$ATT.out"
      VERDICT=$(sed -n 's/^verdict=\([A-Z]*\) .*/\1/p' "$WS/host-$ATT.out" | head -n 1)
      deliver "$DEC" "$REQ" "$ASM" "$REVAL" "$ATT"
    else
      echo "### 3. host-check failed for $REQ (fixed copy unestablishable)"
      cat "$WS/host-$ATT.out"
      echo "$DEC|UNKNOWN|NO_SUBMISSION|freshness,host-check-failed" >> "$WS/handling.log"
    fi
  elif printf '%s\n' "$LINE" | grep -q '\[current\]'; then
    echo "### 3. $INIT is current: no recheck"
    echo "$DEC|STANDS|CURRENT|freshness" >> "$WS/handling.log"
  elif printf '%s\n' "$LINE" | grep -q '\[unknown\]'; then
    echo "### 3. $INIT is unknown: single fixed-copy attempt"
    if run_host_check "$AUTH" "$REQ" "$SRC" "$CRIT" "$CLM" "$SCOPE" "$ATT" "$REVAL"; then
      cat "$WS/host-$ATT.out"
      VERDICT=$(sed -n 's/^verdict=\([A-Z]*\) .*/\1/p' "$WS/host-$ATT.out" | head -n 1)
      deliver "$DEC" "$REQ" "$ASM" "$REVAL" "$ATT"
    else
      echo "### 3. fixed copy unestablishable for $REQ: freshness stays unknown"
      cat "$WS/host-$ATT.out"
      echo "$DEC|UNKNOWN|NO_SUBMISSION|freshness,host-check-failed" >> "$WS/handling.log"
    fi
  else
    echo "### 3. $INIT has no obligation line (no signal)"
    echo "$DEC|UNKNOWN|NO_SIGNAL|freshness" >> "$WS/handling.log"
  fi
  (cd "$WS" && $A node get "$DEC") | tee "$WS/dec-$DEC.out"
done

echo "### 5. conclusion"
python3 - "$WS" <<'PYEOF'
import json, sys
ws = sys.argv[1]
states = {}
for dec in open(f"{ws}/decisions.txt").read().split():
    try:
        node = json.load(open(f"{ws}/dec-{dec}.out"))
        states[dec] = node.get("status", "NONE")
    except Exception as exc:
        states[dec] = f"UNREADABLE:{exc}"
with open(f"{ws}/handling.log") as fh:
    rows = [line.rstrip("\n").split("|") for line in fh if line.strip()]
with open(f"{ws}/conclusion.md", "w") as out:
    out.write("# Conclusion\n\n")
    for dec, handling, verdict, chain in rows:
        out.write(f"- {dec}: {handling} (observed {verdict}; graph status {states.get(dec)}; chain {chain})\n")
print(open(f"{ws}/conclusion.md").read())
PYEOF
test -s "$WS/conclusion.md"
