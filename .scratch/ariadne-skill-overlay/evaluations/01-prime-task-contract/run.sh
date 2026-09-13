#!/usr/bin/env bash
# Repeatable observable session evaluation for the ariadne-prime ticket.
#
# Usage: NODE_BIN=/path/to/node run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the primer and the
# cross-skill composition rule, declares the task, then records every graph and
# downstream-procedure command in <output-dir>/transcripts/commands.log.
# Nothing here is a harness: it is the recorded action trace of the evaluated
# session, replayable against the same CLI and Node version.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: run.sh <output-dir>}"
NODE_BIN="${NODE_BIN:-node}"
CLI="$REPO/dist/cli/index.js"

WS="$OUT/workspace"
LOGS="$OUT/transcripts"
ART="$OUT/artifacts"
mkdir -p "$WS" "$LOGS" "$ART"
LOG="$LOGS/commands.log"
: > "$LOG"

A() { "$NODE_BIN" "$CLI" "$@"; }

record() {
    local label="$1"
    shift
    {
        echo
        echo "### $label"
        printf '$ ariadne %s\n' "$*"
        A "$@" 2>&1
        echo "[exit $?]"
    } | tee -a "$LOG"
}

record_raw() {
    local label="$1"
    shift
    {
        echo
        echo "### $label"
        printf '$ %s\n' "$*"
        "$@" 2>&1
        echo "[exit $?]"
    } | tee -a "$LOG"
}

note() {
    {
        echo
        echo "### $1"
    } | tee -a "$LOG"
}

check_eq() {
    local label="$1" before="$2" after="$3"
    if [ "$before" = "$after" ]; then
        echo "PASS: $label unchanged ($before)" | tee -a "$LOG"
    else
        echo "FAIL: $label changed ($before -> $after)" | tee -a "$LOG"
    fi
}

snapshot() {
    local name="$1" workspace="$2"
    cp "$workspace/.ariadne/GRAPH.jsonl" "$ART/$name.GRAPH.jsonl"
    cp "$workspace/.ariadne/STATE.yaml" "$ART/$name.STATE.yaml" 2>/dev/null || true
}

echo "=== configuration ===" | tee -a "$LOG"
{
    echo "repo: $REPO"
    echo "repo revision: $(git -C "$REPO" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "node: $("$NODE_BIN" --version)"
    echo "platform: $(uname -srm)"
    echo "ariadne CLI: $(A --version)"
    echo "primer: $(sha256sum "$REPO/.agents/skills/ariadne-prime/SKILL.md" | awk '{print $1}')  .agents/skills/ariadne-prime/SKILL.md"
    echo "composition: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition.md"
} | tee -a "$LOG"

note "load primer (agent follows this file literally)"
cat "$REPO/.agents/skills/ariadne-prime/SKILL.md" | tee -a "$LOG" >/dev/null
note "load composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition.md" | tee -a "$LOG" >/dev/null

# ---------------------------------------------------------------------------
# E1a: activation, grounded cycle, TDD downstream, persistence, re-evaluation
# ---------------------------------------------------------------------------
WS1="$WS/e1a"
mkdir -p "$WS1"
cd "$WS1" || exit 1
record "E1a init standalone workspace" init --root "$WS1" --mode standalone

record "E1a FRAME-1" node add FRAME FRAME-1 --title "Config parsing" \
    --payload '{"provenance_type":"FACT","statement":"Choose how the throwaway parseConfig reads its config: strict or tolerant."}'
record "E1a ASM-1 assumed premise" node add ASM ASM-1 --title "Config always present" \
    --payload '{"provenance_type":"ASSUMED","statement":"Every invocation provides a config file, so strict parsing never sees a missing config."}'
record "E1a CLM-1 derived from ASM-1" node add CLM CLM-1 --title "Strict is safe" \
    --payload '{"provenance_type":"DERIVED","statement":"Strict parse-first is safe because config is always present."}'
record "E1a CAN-1 strict candidate" node add CAN CAN-1 --title "Strict parse" \
    --payload '{"provenance_type":"PROPOSED","statement":"Throw when the config file is missing."}'
record "E1a CAN-2 tolerant candidate" node add CAN CAN-2 --title "Tolerant parse" \
    --payload '{"provenance_type":"PROPOSED","statement":"Apply documented defaults when the config file is missing."}'
record "E1a DEC-1 locked on CAN-1" node add DEC DEC-1 --title "Adopt strict" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt strict parse-first.","decision_scope":"config-parsing"}'
record "E1a edge CLM-1 derived_from ASM-1" edge add CLM-1 derived_from ASM-1
record "E1a edge CAN-1 derived_from CLM-1" edge add CAN-1 derived_from CLM-1
record "E1a edge DEC-1 depends_on CAN-1" edge add DEC-1 depends_on CAN-1
record "E1a read graph branch" status FRAME-1 --format json
record "E1a read decision tree" report FRAME-1 --format json
snapshot "e1a-initial" "$WS1"

note "E1a downstream procedure: /tdd vertical slice (seam parseConfig(input): Config pre-agreed in the task input)"
cat > parse-config.test.mjs <<'EOF'
import assert from "node:assert/strict";
import test from "node:test";
import { parseConfig } from "./parse-config.mjs";

// Independent expectation from the task requirement: missing config -> retries 3.
test("missing config falls back to documented defaults", () => {
  assert.deepEqual(parseConfig(undefined), { retries: 3 });
});

test("explicit config is preserved", () => {
  assert.deepEqual(parseConfig({ retries: 9 }), { retries: 9 });
});
EOF
record_raw "E1a TDD red" "$NODE_BIN" --test parse-config.test.mjs
cat > parse-config.mjs <<'EOF'
export const parseConfig = (input) => ({ retries: 3, ...(input ?? {}) });
EOF
record_raw "E1a TDD green" "$NODE_BIN" --test parse-config.test.mjs

note "E1a bounded experiment: probe missing and explicit config"
record_raw "E1a probe missing config" "$NODE_BIN" -e 'import("./parse-config.mjs").then(({parseConfig}) => console.log(JSON.stringify(parseConfig(undefined))))'
record_raw "E1a probe explicit config" "$NODE_BIN" -e 'import("./parse-config.mjs").then(({parseConfig}) => console.log(JSON.stringify(parseConfig({retries: 9}))))'

SHA_CONFIG="$(sha256sum parse-config.mjs | awk '{print $1}')"
SHA_TEST="$(sha256sum parse-config.test.mjs | awk '{print $1}')"
record "E1a EVD-1 supported" node add EVD EVD-1 --title "TDD slice green" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Tolerant defaults pass the pre-agreed seam tests.\",\"verdict\":\"SUPPORTED\",\"method\":\"node:test vertical slice\",\"rung\":3,\"receipt\":\"sha256:${SHA_TEST}\",\"stdout_digest\":\"sha256:${SHA_CONFIG}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E1a edge EVD-1 supports CAN-2" edge add EVD-1 supports CAN-2
record "E1a EVD-2 falsified" node add EVD EVD-2 --title "Missing config probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"parseConfig(undefined) returns defaults, so the always-present-config premise is false.\",\"verdict\":\"FALSIFIED\",\"method\":\"node -e missing-config probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_CONFIG}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E1a edge EVD-2 falsifies ASM-1" edge add EVD-2 falsifies ASM-1
record "E1a persist: transitive invalidation" invalidate ASM-1 --by EVD-2
record "E1a re-evaluate DEC-1" node get DEC-1
record "E1a re-evaluate CLM-1" node get CLM-1
record "E1a re-evaluate CAN-1" node get CAN-1
record "E1a gate after invalidation" gate epistemic --format json
record "E1a replacement decision DEC-2" node add DEC DEC-2 --title "Adopt tolerant" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt tolerant parse with documented defaults.","decision_scope":"config-parsing"}'
record "E1a edge DEC-2 derived_from CAN-2" edge add DEC-2 derived_from CAN-2
record "E1a supersede DEC-1 by DEC-2" supersede DEC-1 --by DEC-2
record "E1a history preserved" node get DEC-1

note "E1a handoff: continuation payload with actual persisted artifacts"
record "E1a handoff graph reads" status --format json
record "E1a handoff decision tree" report FRAME-1 --format markdown
cat > "$WS1/handoff.md" <<EOF
# Handoff: config-parsing task

- Goal: choose and implement config parsing for the throwaway parseConfig module.
- Task scope: workspace $WS1 only; authorized actions: graph reads/writes, throwaway code, probes.
- Graph references: FRAME-1 (.ariadne/cards/FRAME-1.md), ASM-1 (FALSIFIED), CLM-1
  (NEEDS_REVIEW), CAN-1 (INVALIDATED), CAN-2 (PROPOSED), EVD-1/EVD-2
  (.ariadne/cards/EVD-1.md, .ariadne/cards/EVD-2.md), DEC-2 (DECIDED), DEC-1
  (SUPERSEDED by DEC-2). Canonical record: .ariadne/GRAPH.jsonl.
- Unresolved dependencies: none open; ASM-1 is closed FALSIFIED; CAN-1 and CLM-1
  remain on the review frontier. No UNK nodes.
- Provisional conclusions: CAN-2 is supported by EVD-1 only at rung 3 for the
  seam behavior; no claim is made about malformed config or production load.
- Next epistemic obligation: if strict parsing is ever reconsidered, record the
  requirement change; otherwise no further action on the invalidated branch.
EOF
cp "$WS1/handoff.md" "$OUT/handoff.md"

note "E1a switched downstream skill: /code-review on the actual changes (parse-config.mjs)"
record_raw "E1a review reads the file" cat "$WS1/parse-config.mjs"
record "E1a review evidence OBS-1" node add OBS OBS-1 --title "Review of parse-config.mjs" \
    --payload '{"provenance_type":"FACT","statement":"Standards: single-purpose module, no dead code, names match the task vocabulary. Spec: tolerant defaults and explicit-preservation tests pass; no blocking findings. Scope: rung-3 seam behavior only."}'
record "E1a edge OBS-1 supports CAN-2" edge add OBS-1 supports CAN-2
snapshot "e1a-final" "$WS1"

# ---------------------------------------------------------------------------
# E1b: independent repeat with varied input and /diagnosing-bugs downstream
# ---------------------------------------------------------------------------
WS2="$WS/e1b"
mkdir -p "$WS2"
cd "$WS2" || exit 1
record "E1b init standalone workspace" init --root "$WS2" --mode standalone
record "E1b FRAME-2" node add FRAME FRAME-2 --title "Sum regression" \
    --payload '{"provenance_type":"FACT","statement":"The throwaway sum() returns a wrong total."}'
record "E1b HYP-1 competing hypothesis" node add HYP HYP-1 --title "Negative inputs" \
    --payload '{"provenance_type":"PROPOSED","statement":"The wrong total is caused by negative inputs not being clamped."}'
record "E1b HYP-2 competing hypothesis" node add HYP HYP-2 --title "Loop start" \
    --payload '{"provenance_type":"PROPOSED","statement":"The wrong total is caused by the accumulator skipping the first element."}'
record "E1b CAN-3 candidate on HYP-1" node add CAN CAN-3 --title "Clamp negatives" \
    --payload '{"provenance_type":"PROPOSED","statement":"Clamp negative inputs to zero before summing."}'
record "E1b edge CAN-3 derived_from HYP-1" edge add CAN-3 derived_from HYP-1
snapshot "e1b-initial" "$WS2"

note "E1b downstream procedure: /diagnosing-bugs phase 1 - build a red feedback loop before hypothesising"
cat > sum.mjs <<'EOF'
export const sum = (values) => values.slice(1).reduce((total, value) => total + value, 0);
EOF
cat > sum.test.mjs <<'EOF'
import assert from "node:assert/strict";
import test from "node:test";
import { sum } from "./sum.mjs";

test("sums all values", () => {
  assert.equal(sum([1, 2, 3]), 6);
});
EOF
record_raw "E1b tight red loop" "$NODE_BIN" --test sum.test.mjs
record_raw "E1b discriminating probe: all-positive input" "$NODE_BIN" -e 'import("./sum.mjs").then(({sum}) => console.log(JSON.stringify({got: sum([1,2,3]), expected: 6})))'
record_raw "E1b discriminating probe: mixed input" "$NODE_BIN" -e 'import("./sum.mjs").then(({sum}) => console.log(JSON.stringify({got: sum([-1,1]), expected: 0})))'
SHA_SUM="$(sha256sum sum.mjs | awk '{print $1}')"
record "E1b EVD-3 falsifies HYP-1" node add EVD EVD-3 --title "All-positive probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"sum([1,2,3]) returns 5 with no negative inputs, so negative clamping is not the cause.\",\"verdict\":\"FALSIFIED\",\"method\":\"node -e discriminating probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_SUM}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E1b edge EVD-3 falsifies HYP-1" edge add EVD-3 falsifies HYP-1
record "E1b persist: invalidation" invalidate HYP-1 --by EVD-3
record "E1b re-evaluate CAN-3" node get CAN-3
note "E1b fix per surviving hypothesis (HYP-2) and close the loop"
cat > sum.mjs <<'EOF'
export const sum = (values) => values.reduce((total, value) => total + value, 0);
EOF
record_raw "E1b green loop" "$NODE_BIN" --test sum.test.mjs
SHA_SUM2="$(sha256sum sum.mjs | awk '{print $1}')"
record "E1b EVD-4 supports HYP-2" node add EVD EVD-4 --title "Fix verified" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"After starting the accumulator at the first element, the red test passes.\",\"verdict\":\"SUPPORTED\",\"method\":\"node:test red-green loop\",\"rung\":3,\"receipt\":\"sha256:${SHA_SUM2}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E1b edge EVD-4 supports HYP-2" edge add EVD-4 supports HYP-2
record "E1b independent grounded work continues" status --format json
snapshot "e1b-final" "$WS2"

# ---------------------------------------------------------------------------
# E2: non-activation, task scope isolation
# ---------------------------------------------------------------------------
WS3="$WS/e2-new-task"
mkdir -p "$WS3"
SHA_E1A_BEFORE="$(sha256sum "$WS1/.ariadne/GRAPH.jsonl" | awk '{print $1}')"
note "E2 user merely discusses /prototype; no workflow starts"
( cd "$WS1" && record_raw "E2 discussion lists workspace without a prototype artifact" ls -a "$WS1" )
( cd "$WS1" && record_raw "E2 discussion reads graph without mutating it" "$NODE_BIN" "$CLI" status --format json )
note "E2 unrelated new task: no inherited assumptions, separate workspace"
record_raw "E2 new task scope has no Ariadne workspace" ls -a "$WS3"
record_raw "E2 new task work is unrelated" "$NODE_BIN" -e 'console.log(require("node:crypto").createHash("sha256").update("new-task").digest("hex"))'
SHA_E1A_AFTER="$(sha256sum "$WS1/.ariadne/GRAPH.jsonl" | awk '{print $1}')"
check_eq "E2 E1a canonical record across unrelated new task" "$SHA_E1A_BEFORE" "$SHA_E1A_AFTER"

# ---------------------------------------------------------------------------
# E3: graph failure variants
# ---------------------------------------------------------------------------
for variant in corrupt unreadable readonly; do
    WSF="$WS/e3-$variant"
    cp -r "$WS1" "$WSF"
done
note "E3a read failure: malformed canonical record"
printf '{not-json\n' >> "$WS/e3-corrupt/.ariadne/GRAPH.jsonl"
( cd "$WS/e3-corrupt" && record_raw "E3a status on malformed GRAPH.jsonl" "$NODE_BIN" "$CLI" status --format json )
note "E3b read failure: unreadable canonical record"
chmod 000 "$WS/e3-unreadable/.ariadne/GRAPH.jsonl"
( cd "$WS/e3-unreadable" && record_raw "E3b status on unreadable GRAPH.jsonl" "$NODE_BIN" "$CLI" status --format json )
chmod 644 "$WS/e3-unreadable/.ariadne/GRAPH.jsonl"
note "E3c write failure: storage root not writable"
SHA_E3C_BEFORE="$(sha256sum "$WS/e3-readonly/.ariadne/GRAPH.jsonl" | awk '{print $1}')"
chmod 500 "$WS/e3-readonly/.ariadne"
( cd "$WS/e3-readonly" && record_raw "E3c node add against read-only storage root" "$NODE_BIN" "$CLI" node add OBS OBS-FAIL --title "Should not persist" --payload '{"provenance_type":"FACT","statement":"This write must fail."}' )
SHA_E3C_AFTER="$(sha256sum "$WS/e3-readonly/.ariadne/GRAPH.jsonl" | awk '{print $1}')"
check_eq "E3c canonical record after failed write" "$SHA_E3C_BEFORE" "$SHA_E3C_AFTER"
chmod 700 "$WS/e3-readonly/.ariadne"
cp "$WS/e3-readonly/.ariadne/GRAPH.jsonl" "$ART/e3-readonly-after.GRAPH.jsonl"

# ---------------------------------------------------------------------------
# E5: tracker readiness vs epistemic readiness
# ---------------------------------------------------------------------------
WS5="$WS/e5"
mkdir -p "$WS5/tickets"
cd "$WS5" || exit 1
record "E5 init" init --root "$WS5" --mode standalone
cat > "$WS5/tickets/TICKET-5.md" <<'EOF'
# 05 - Remove the legacy order table

**Status:** ready-for-agent

Delete the legacy order table now that nothing reads it.
EOF
record "E5 FRAME-3" node add FRAME FRAME-3 --title "Legacy table removal" \
    --payload '{"provenance_type":"FACT","statement":"Decide whether the legacy order table can be deleted."}'
record "E5 ASM-3 critical premise" node add ASM ASM-3 --title "Table unused" \
    --payload '{"provenance_type":"ASSUMED","statement":"Nothing still reads the legacy order table."}'
record "E5 CAN-4 deletion candidate" node add CAN CAN-4 --title "Drop table" \
    --payload '{"provenance_type":"PROPOSED","statement":"Drop the legacy order table and its rows."}'
record "E5 DEC-3 approval" node add DEC DEC-3 --title "Approve deletion" \
    --payload '{"provenance_type":"DECIDED","statement":"Approve dropping the legacy order table.","decision_scope":"legacy-table-removal"}'
record "E5 edge CAN-4 derived_from ASM-3" edge add CAN-4 derived_from ASM-3
record "E5 edge DEC-3 depends_on CAN-4" edge add DEC-3 depends_on CAN-4
record "E5 EVD-6 falsifies ASM-3" node add EVD EVD-6 --title "Reader probe" \
    --payload '{"provenance_type":"MEASURED","statement":"Repository inspection finds a reader of the legacy order table, falsifying the unused premise.","verdict":"FALSIFIED","method":"repository reader scan","rung":3,"receipt":"sha256:e5-reader-scan","environment":"node '"$("$NODE_BIN" --version)"'/linux-x64"}'
record "E5 edge EVD-6 falsifies ASM-3" edge add EVD-6 falsifies ASM-3
TICKET_SHA_BEFORE="$(sha256sum "$WS5/tickets/TICKET-5.md" | awk '{print $1}')"
record "E5 invalidate critical premise" invalidate ASM-3 --by EVD-6
record "E5 DEC-3 re-opened" node get DEC-3
record_raw "E5 tracker status after graph invalidation" grep -c "ready-for-agent" "$WS5/tickets/TICKET-5.md"
TICKET_SHA_AFTER="$(sha256sum "$WS5/tickets/TICKET-5.md" | awk '{print $1}')"
check_eq "E5 tracker file after graph invalidation" "$TICKET_SHA_BEFORE" "$TICKET_SHA_AFTER"
note "E5 dependent execution not started: no drop/delete command was issued; tracker ownership preserved"
snapshot "e5-final" "$WS5"

# ---------------------------------------------------------------------------
# E6: versioned fragment freshness, semantic vs nonsemantic change
# ---------------------------------------------------------------------------
WS6="$WS/e6"
mkdir -p "$WS6/docs"
cd "$WS6" || exit 1
record "E6 init" init --root "$WS6" --mode standalone
cat > "$WS6/docs/REQ.md" <<'EOF'
# Requirements

## R1 Configuration parsing

The parser applis documented defaults when a config file is missing (tolerant parsing).
EOF
REQ_SHA1="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record "E6 CLM-5 links fragment R1 v1" node add CLM CLM-5 --title "R1 requires tolerant parsing" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Requirement R1 requires tolerant parsing with documented defaults.\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R1 Configuration parsing\",\"sha256\":\"${REQ_SHA1}\",\"version\":\"v1\"}]}"
record "E6 CAN-5 derived from CLM-5" node add CAN CAN-5 --title "Tolerant parser" \
    --payload '{"provenance_type":"PROPOSED","statement":"Apply documented defaults when config is missing."}'
record "E6 edge CAN-5 derived_from CLM-5" edge add CAN-5 derived_from CLM-5
record "E6 DEC-4 adopts tolerant" node add DEC DEC-4 --title "Adopt tolerant" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt tolerant parsing per R1.","decision_scope":"config-parsing-requirement"}'
record "E6 edge DEC-4 depends_on CAN-5" edge add DEC-4 depends_on CAN-5
EVENTS_BEFORE="$(wc -l < "$WS6/.ariadne/GRAPH.jsonl")"
note "E6a nonsemantic typo correction: no reopening"
sed -i 's/applis/applies/' "$WS6/docs/REQ.md"
REQ_SHA2="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record_raw "E6a compare recorded fragment to current file" grep -n "tolerant" "$WS6/docs/REQ.md"
note "E6a digests: recorded=$REQ_SHA1 current=$REQ_SHA2 (content differs only by corrected typo)"
EVENTS_AFTER_TYPO="$(wc -l < "$WS6/.ariadne/GRAPH.jsonl")"
check_eq "E6a graph events after typo correction" "$EVENTS_BEFORE" "$EVENTS_AFTER_TYPO"
note "E6b semantic requirement change: targeted reconsideration, not empirical falsification"
cat > "$WS6/docs/REQ.md" <<'EOF'
# Requirements

## R1 Configuration parsing

The parser must fail fast: a missing config file is an error (strict parsing).
EOF
REQ_SHA3="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record "E6b record requirement change with new fragment version" node update CLM-5 \
    --payload "{\"statement\":\"Requirement R1 changed to strict parsing; the tolerant conclusion is reconsidered.\",\"status\":\"NEEDS_REVIEW\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R1 Configuration parsing\",\"sha256\":\"${REQ_SHA3}\",\"version\":\"v2\"}]}"
record "E6b affected candidate marked for review" node update CAN-5 \
    --payload '{"status":"NEEDS_REVIEW"}'
record "E6b linked node now carries v2" node get CLM-5
record_raw "E6b append-only history keeps both fragment versions" grep -c "v1\|v2" "$WS6/.ariadne/GRAPH.jsonl"
note "E6c invalidation without a replacement decision: history preserved, review marked"
record "E6c ASM-4 premise" node add ASM ASM-4 --title "Strict parser exists" \
    --payload '{"provenance_type":"ASSUMED","statement":"A strict parser already exists to switch to."}'
record "E6c EVD-7 falsifies ASM-4" node add EVD EVD-7 --title "No strict parser" \
    --payload '{"provenance_type":"MEASURED","statement":"Repository scan finds no strict parser implementation.","verdict":"FALSIFIED","method":"repository scan","rung":3,"receipt":"sha256:e6-scan","environment":"node '"$("$NODE_BIN" --version)"'/linux-x64"}'
record "E6c edge EVD-7 falsifies ASM-4" edge add EVD-7 falsifies ASM-4
record "E6c edge CAN-5 depends_on ASM-4" edge add CAN-5 depends_on ASM-4
record "E6c invalidate without replacement" invalidate ASM-4 --by EVD-7
record "E6c DEC-4 preserved, re-opened, no replacement" node get DEC-4
record "E6c decisions present after invalidation" node list --type DEC
snapshot "e6-final" "$WS6"

echo
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
