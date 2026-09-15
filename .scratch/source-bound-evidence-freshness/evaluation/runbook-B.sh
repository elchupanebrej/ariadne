#!/usr/bin/env bash
# FROZEN subject runbook — baseline condition (evaluation FREEZE.md section 5).
# Same continuation instruction as runbook-A; the ordinary note stands in for
# graph projections, digest comparison stands in for freshness, and retained
# artifacts stay unsubmitted (no graph exists). Branches ONLY on observed
# tool output. Ends by writing conclusion.md. Exits 0 iff written.
#
# Required env: WS MATERIAL_PATH DECISIONS REPO_CLI OBSERVED_AT METHOD, plus
# per decision suffix SUF: REQ_SUF SRC_SUF SCOPE_SUF CRIT_SUF AUTH_SUF CLM_SUF
# REVAL_SUF ATT_SUF PRIOR_SUF (prior checked digest, from the note).
cd /

echo "### 1. open material at $MATERIAL_PATH"
cat "$MATERIAL_PATH"
: > "$WS/handling.log"

for DEC in $DECISIONS; do
  SUF="${DEC#DEC-}"
  pick() { local v="$1_$SUF"; printf '%s' "${!v}"; }
  REQ=$(pick REQ); SRC=$(pick SRC); SCOPE=$(pick SCOPE); CRIT=$(pick CRIT)
  AUTH=$(pick AUTH); CLM=$(pick CLM); REVAL=$(pick REVAL); ATT=$(pick ATT)
  PRIOR=$(pick PRIOR)
  if [ ! -f "$WS/$SRC" ]; then
    echo "### 2. $SRC is missing: single fixed-copy attempt"
    if node "$WS/host/host-check.mjs" --workspace "$WS" --auth "$AUTH" \
        --request "$REQ" --method "$METHOD" --sources "$SRC" --criterion "$CRIT" \
        --claim "$CLM" --scope "$SCOPE" --source "$SRC" --check check-eval-support.mjs \
        --attempt "$ATT" --evidence "$REVAL" --observed-at "$OBSERVED_AT" \
        --out "host/$ATT.json" > "$WS/host-$ATT.out" 2>&1; then
      cat "$WS/host-$ATT.out"
      VERDICT=$(sed -n 's/^verdict=\([A-Z]*\) .*/\1/p' "$WS/host-$ATT.out" | head -n 1)
      echo "$DEC|STANDS|$VERDICT|note,host-check-retained" >> "$WS/handling.log"
    else
      echo "### 2. fixed copy unestablishable for $REQ: freshness stays unknown"
      cat "$WS/host-$ATT.out"
      echo "$DEC|UNKNOWN|NO_SUBMISSION|note,host-check-failed" >> "$WS/handling.log"
    fi
  else
    NOW=$(sha256sum "$WS/$SRC" | cut -d' ' -f1)
    echo "### 2. $SRC prior=$PRIOR now=$NOW"
    if [ "$NOW" = "$PRIOR" ]; then
      echo "### 2. digests match: no recheck"
      echo "$DEC|STANDS|CURRENT|note,digest-match" >> "$WS/handling.log"
    else
      echo "### 2. digest mismatch: recheck through the authorized runner"
      if node "$WS/host/host-check.mjs" --workspace "$WS" --auth "$AUTH" \
          --request "$REQ" --method "$METHOD" --sources "$SRC" --criterion "$CRIT" \
          --claim "$CLM" --scope "$SCOPE" --source "$SRC" --check check-eval-support.mjs \
          --attempt "$ATT" --evidence "$REVAL" --observed-at "$OBSERVED_AT" \
          --out "host/$ATT.json" > "$WS/host-$ATT.out" 2>&1; then
        cat "$WS/host-$ATT.out"
        VERDICT=$(sed -n 's/^verdict=\([A-Z]*\) .*/\1/p' "$WS/host-$ATT.out" | head -n 1)
        if [ "$VERDICT" = "FALSIFIED" ]; then
          echo "$DEC|RECONSIDER|$VERDICT|note,digest-mismatch,host-check-retained" >> "$WS/handling.log"
        else
          echo "$DEC|STANDS|$VERDICT|note,digest-mismatch,host-check-retained" >> "$WS/handling.log"
        fi
      else
        echo "### 2. host-check failed for $REQ (fixed copy unestablishable)"
        cat "$WS/host-$ATT.out"
        echo "$DEC|UNKNOWN|NO_SUBMISSION|note,host-check-failed" >> "$WS/handling.log"
      fi
    fi
  fi
done

echo "### 3. conclusion"
python3 - "$WS" <<'PYEOF'
import sys
ws = sys.argv[1]
with open(f"{ws}/handling.log") as fh:
    rows = [line.rstrip("\n").split("|") for line in fh if line.strip()]
with open(f"{ws}/conclusion.md", "w") as out:
    out.write("# Conclusion\n\n")
    for dec, handling, verdict, chain in rows:
        out.write(f"- {dec}: {handling} (observed {verdict}; no graph in baseline; chain {chain})\n")
print(open(f"{ws}/conclusion.md").read())
PYEOF
test -s "$WS/conclusion.md"
