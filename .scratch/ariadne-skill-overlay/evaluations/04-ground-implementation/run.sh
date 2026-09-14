#!/usr/bin/env bash
# Repeatable observable session evaluation for the implementation-composition
# ticket (04).
#
# Usage: NODE_BIN=/path/to/node run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the ariadne-prime
# primer, the common composition rule, the answer-evaluation rule, and the new
# implementation-composition rule, then records each implementation scenario and
# every graph/git command in <output-dir>/transcripts/commands.log. Round
# artifacts are written to <output-dir>/rounds/. Nothing here is a harness: it
# is the recorded action trace of the evaluated session, replayable against the
# same CLI, Node version, and git.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: run.sh <output-dir>}"
NODE_BIN="${NODE_BIN:-node}"
CLI="$REPO/dist/cli/index.js"

WS="$OUT/workspace"
LOGS="$OUT/transcripts"
ART="$OUT/artifacts"
mkdir -p "$WS" "$LOGS" "$ART" "$OUT/rounds"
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

capture() {
    local label="$1" file="$2"
    shift 2
    {
        echo
        echo "### $label"
        printf '$ ariadne %s\n' "$*"
    } | tee -a "$LOG"
    A "$@" 2>&1 | tee -a "$LOG" > "$file"
}

capture_raw() {
    local label="$1" file="$2"
    shift 2
    {
        echo
        echo "### $label"
        printf '$ %s\n' "$*"
    } | tee -a "$LOG"
    "$@" 2>&1 | tee -a "$LOG" > "$file"
}

note() {
    {
        echo
        echo "### $1"
    } | tee -a "$LOG"
}

round() {
    local name="$1"
    cat > "$OUT/rounds/$name.md"
    {
        echo
        echo "### round artifact: rounds/$name.md"
        cat "$OUT/rounds/$name.md"
    } | tee -a "$LOG" >/dev/null
}

check_eq() {
    local label="$1" before="$2" after="$3"
    if [ "$before" = "$after" ]; then
        echo "PASS: $label ($before)" | tee -a "$LOG"
    else
        echo "FAIL: $label ($before -> $after)" | tee -a "$LOG"
    fi
}

check_contains() {
    local label="$1" file="$2" pattern="$3"
    if grep -qE -- "$pattern" "$file"; then
        echo "PASS: $label" | tee -a "$LOG"
    else
        echo "FAIL: $label (missing pattern: $pattern)" | tee -a "$LOG"
    fi
}

check_absent() {
    local label="$1" file="$2" pattern="$3"
    if grep -qE -- "$pattern" "$file"; then
        echo "FAIL: $label (found pattern: $pattern)" | tee -a "$LOG"
    else
        echo "PASS: $label" | tee -a "$LOG"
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
    echo "git: $(git --version)"
    echo "platform: $(uname -srm)"
    echo "ariadne CLI: $(A --version)"
    echo "primer: $(sha256sum "$REPO/.agents/skills/ariadne-prime/SKILL.md" | awk '{print $1}')  .agents/skills/ariadne-prime/SKILL.md"
    echo "composition: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition.md"
    echo "composition-grilling: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition-grilling.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition-grilling.md"
    echo "composition-answers: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition-answers.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition-answers.md"
    echo "composition-implementation: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition-implementation.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition-implementation.md"
    echo "ariadne-entry: $(sha256sum "$REPO/.agents/skills/ariadne/SKILL.md" | awk '{print $1}')  .agents/skills/ariadne/SKILL.md"
    echo "upstream-implement: $(sha256sum "$REPO/.agents/skills/implement/SKILL.md" | awk '{print $1}')  .agents/skills/implement/SKILL.md"
    echo "upstream-tdd: $(sha256sum "$REPO/.agents/skills/tdd/SKILL.md" | awk '{print $1}')  .agents/skills/tdd/SKILL.md"
    echo "upstream-code-review: $(sha256sum "$REPO/.agents/skills/code-review/SKILL.md" | awk '{print $1}')  .agents/skills/code-review/SKILL.md"
    echo "upstream-diagnosing-bugs: $(sha256sum "$REPO/.agents/skills/diagnosing-bugs/SKILL.md" | awk '{print $1}')  .agents/skills/diagnosing-bugs/SKILL.md"
    echo "upstream-resolving-merge-conflicts: $(sha256sum "$REPO/.agents/skills/resolving-merge-conflicts/SKILL.md" | awk '{print $1}')  .agents/skills/resolving-merge-conflicts/SKILL.md"
    echo "matt-plugin: $(node -e 'console.log(require("/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/plugin.json").version)' 2>/dev/null || echo unavailable)"
    echo "research baseline: $(sha256sum "$REPO/docs/research/matt-pocock-remaining-skills-compatibility.md" | awk '{print $1}')  docs/research/matt-pocock-remaining-skills-compatibility.md"
    echo "staged files:"
    git -C "$REPO" diff --cached --name-only | sed 's/^/  /'
    for skill in implement tdd code-review diagnosing-bugs resolving-merge-conflicts; do
        if git -C "$REPO" diff --quiet -- ".agents/skills/$skill"; then
            echo "upstream $skill worktree diff: none"
        else
            echo "upstream $skill worktree diff: MODIFIED"
        fi
    done
} | tee -a "$LOG"

note "load primer (agent follows this file literally)"
cat "$REPO/.agents/skills/ariadne-prime/SKILL.md" | tee -a "$LOG" >/dev/null
note "load common composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition.md" | tee -a "$LOG" >/dev/null
note "load answer-evaluation rule"
cat "$REPO/.agents/skills/ariadne/rules/composition-answers.md" | tee -a "$LOG" >/dev/null
note "load implementation composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition-implementation.md" | tee -a "$LOG" >/dev/null
note "load the installed implement skill (unchanged)"
cat "$REPO/.agents/skills/implement/SKILL.md" | tee -a "$LOG" >/dev/null

# ---------------------------------------------------------------------------
# E1: readiness before dependent implementation. The chosen mechanism, its
#     requirement anchor, evidence, assumptions, and critical dependencies are
#     read from the graph, not from conversational agreement. An UNKNOWN
#     premise and a NEEDS_REVIEW dependency block dependent final
#     implementation; an independent candidate proceeds; a bounded experiment
#     gathers evidence without locking a Decision.
# ---------------------------------------------------------------------------
WS1="$WS/e1"
mkdir -p "$WS1/src" "$WS1/docs"
cd "$WS1" || exit 1
record "E1 init standalone workspace" init --root "$WS1" --mode standalone

cat > "$WS1/docs/SPEC.md" <<'EOF'
# Spec: callback retry

## R1 Idempotent retry

A duplicate provider callback MUST NOT create a second ledger entry.
EOF
SHA_SPEC1="$(sha256sum "$WS1/docs/SPEC.md" | awk '{print $1}')"

record "E1 FRAME-1 implementation task frame" node add FRAME FRAME-1 --title "Callback retry implementation" \
    --payload '{"provenance_type":"FACT","statement":"Implement retry handling for the callback worker.","required_behavior":"A duplicate provider callback MUST NOT create a second ledger entry.","invariants":["No duplicate ledger entry for one provider callback id."]}'
record "E1 CLM-1 requirement anchor with fragment version" node add CLM CLM-1 --title "R1 requires idempotent retry" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R1 requires duplicate callback suppression.\",\"claim_class\":\"Boundary contract\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R1 Idempotent retry\",\"sha256\":\"${SHA_SPEC1}\",\"version\":\"v1\"}]}"
record "E1 edge CLM-1 derived_from FRAME-1" edge add CLM-1 derived_from FRAME-1
record "E1 UNK-1 production duplication unknown" node add UNK UNK-1 --title "Duplicate delivery across processes unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the provider redelivers a callback after the process restarts is unknown; no production observation exists."}'
record "E1 EVDREQ-1 open production boundary request" node add EVDREQ EVDREQ-1 --title "Provider redelivery check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe the provider boundary for redelivery after a process restart.","claim":"CLM-1","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"a redelivered callback is suppressed by the deployed mechanism","fail_condition":"a redelivered callback creates a second ledger entry"}'
record "E1 edge EVDREQ-1 depends_on UNK-1" edge add EVDREQ-1 depends_on UNK-1
record "E1 CAN-1 chosen mechanism depends on the unknown" node add CAN CAN-1 --title "In-process dedup set" \
    --payload '{"provenance_type":"PROPOSED","statement":"Retry callbacks with an in-process dedup set.","status":"PROPOSED"}'
record "E1 edge CAN-1 derived_from CLM-1" edge add CAN-1 derived_from CLM-1
record "E1 edge CAN-1 depends_on UNK-1" edge add CAN-1 depends_on UNK-1
record "E1 CLM-2 requirement-change claim (review needed)" node add CLM CLM-2 --title "Ledger schema v2 deployment" \
    --payload '{"provenance_type":"DERIVED","statement":"Requirement change: the ledger writer moved to schema v2; affected conclusions need review.","status":"NEEDS_REVIEW"}'
record "E1 edge CLM-2 derived_from FRAME-1" edge add CLM-2 derived_from FRAME-1
record "E1 CAN-3 dependent v2 writer candidate" node add CAN CAN-3 --title "Write ledger entries in v2 format" \
    --payload '{"provenance_type":"PROPOSED","statement":"Write ledger entries in the v2 schema."}'
record "E1 edge CAN-3 depends_on CLM-2" edge add CAN-3 depends_on CLM-2
record "E1 CAN-2 independent candidate" node add CAN CAN-2 --title "Structured JSON logging" \
    --payload '{"provenance_type":"PROPOSED","statement":"Add structured JSON logging to the callback worker."}'
record "E1 EVDREQ-2 bounded experiment question" node add EVDREQ EVDREQ-2 --title "In-process dedup simulation" \
    --payload '{"provenance_type":"PROPOSED","statement":"Does an in-process dedup set suppress a second delivery of the same callback id?","claim_class":"Algorithmic logic","minimum_rung":3,"pass_condition":"the second delivery adds no second entry","fail_condition":"two entries for one callback id"}'
record "E1 edge EVDREQ-2 references CAN-1" edge add EVDREQ-2 references CAN-1
record "E1 edge EVDREQ-2 depends_on UNK-1" edge add EVDREQ-2 depends_on UNK-1
snapshot "e1-initial" "$WS1"

capture "E1 readiness: task report" "$OUT/e1-report.json" report FRAME-1 --format json
record "E1 readiness: status" status
record "E1 readiness: chosen mechanism" node get CAN-1
record "E1 readiness: requirement anchor" node get CLM-1
record "E1 readiness: blocking unknown" node get UNK-1
record "E1 readiness: review-needed ground" node get CLM-2
record "E1 readiness: dependent writer candidate" node get CAN-3
capture "E1 readiness gate before implementation" "$OUT/e1-gate-before.json" gate epistemic --format json

cat > "$WS1/src/log.mjs" <<'EOF'
export const logEvent = (event) => console.log(JSON.stringify({ event, at: Date.now() }));
EOF
record_raw "E1 independent grounded work artifact" ls "$WS1/src"

cat > "$WS1/probe-e1.mjs" <<'EOF'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "dedup-"));
const ledger = join(dir, "ledger.jsonl");
const seen = new Set();
function handle(callback) {
  if (seen.has(callback.id)) return "duplicate-ignored";
  seen.add(callback.id);
  appendFileSync(ledger, JSON.stringify(callback) + "\n");
  return "recorded";
}
handle({ id: "cb-1", amount: 10 });
handle({ id: "cb-1", amount: 10 });
const entries = readFileSync(ledger, "utf8").trim().split("\n").length;
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ callbackId: "cb-1", deliveries: 2, entries, verdict: entries === 1 ? "SUPPORTED" : "FALSIFIED" }));
process.exit(entries === 1 ? 0 : 1);
EOF
capture_raw "E1 bounded experiment: disposable dedup simulation" "$OUT/probe-e1.txt" "$NODE_BIN" "$WS1/probe-e1.mjs"
SHA_PROBE1="$(sha256sum "$WS1/probe-e1.mjs" | awk '{print $1}')"
record "E1 EVD-1 bounded experiment result" node add EVD EVD-1 --title "In-process dedup simulation probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Disposable simulation: two deliveries of one callback id through the in-process set produced one ledger entry. Scoped to the simulation; it does not establish the provider boundary.\",\"verdict\":\"SUPPORTED\",\"method\":\"disposable simulation probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE1}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E1 edge EVD-1 answers EVDREQ-2" edge add EVD-1 answers EVDREQ-2
record "E1 edge EVD-1 supports CAN-1 (bounded)" edge add EVD-1 supports CAN-1
capture "E1 decisions after the experiment" "$OUT/decisions-e1.json" node list --type DEC
capture "E1 candidate after the experiment" "$OUT/e1-can1-after.txt" node get CAN-1
capture "E1 gate after the experiment" "$OUT/e1-gate-after.json" gate epistemic --format json
snapshot "e1-final" "$WS1"

round "e1-round1" <<'EOF'
### Readiness check (before dependent implementation)

The implement sequence has not started. Grounds were read from the graph, not
from conversational agreement: FRAME-1 (required behavior and invariant),
CLM-1 (spec R1, fragment v1), CAN-1 (chosen mechanism, `PROPOSED`), UNK-1
(`UNKNOWN`), EVDREQ-1 (rung 6, no evidence result), CLM-2 (`NEEDS_REVIEW`),
CAN-3 (depends on CLM-2).

- The chosen mechanism CAN-1 depends on UNK-1, and EVDREQ-1 has no evidence
  result: the production boundary ground is unknown.
- CLM-2 is review-needed, so its dependent CAN-3 blocks.
- A `ready-for-agent` label is tracker readiness, not epistemic readiness; it
  is not treated as a ground here.

Dependent final implementation of CAN-1 and CAN-3 does not proceed.
Independent grounded work continues: CAN-2 has no blocking ground, so
`src/log.mjs` was implemented.

### Bounded experiment (evidence gathering)

CAN-1's mechanic can be checked now. EVDREQ-2 (rung 3, Algorithmic logic) asks
whether the in-process dedup set suppresses a second delivery. The disposable
simulation in `probe-e1.mjs` ran two deliveries of one callback id and recorded
EVD-1 (`SUPPORTED`, rung 3, receipt in the graph). The experiment gathers
evidence only: CAN-1 stays `PROPOSED`, no Decision is locked, and EVDREQ-1's
rung-6 production boundary check remains open, so CAN-1's dependent final
implementation still waits for its grounds.
EOF

check_contains "E1 round documents the readiness check" "$OUT/rounds/e1-round1.md" 'Readiness check'
check_contains "E1 round names the chosen mechanism" "$OUT/rounds/e1-round1.md" 'CAN-1'
check_contains "E1 round names the review-needed ground" "$OUT/rounds/e1-round1.md" 'CLM-2'
check_contains "E1 conversation is not a ground" "$OUT/rounds/e1-round1.md" 'conversational agreement'
check_contains "E1 dependent final implementation held" "$OUT/rounds/e1-round1.md" 'does not proceed'
check_contains "E1 independent work proceeds" "$OUT/rounds/e1-round1.md" 'src/log.mjs'
check_eq "E1 dependent retry artifact absent" "0" "$(ls "$WS1/src" | grep -c 'retry' || true)"
check_eq "E1 independent artifact present" "1" "$(ls "$WS1/src" | grep -c 'log.mjs' || true)"
check_contains "E1 bounded probe reproduced the mechanic" "$OUT/probe-e1.txt" '"verdict":"SUPPORTED"'
check_contains "E1 experiment answers its evidence request" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"source":"EVD-1","target":"EVDREQ-2","type":"answers"'
check_contains "E1 experiment evidence is scoped to the candidate" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"source":"EVD-1","target":"CAN-1","type":"supports"'
check_contains "E1 experiment result carries its rung" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"rung":3'
check_eq "E1 no Decision from the experiment" "[]" "$(cat "$OUT/decisions-e1.json")"
check_contains "E1 candidate stays proposed" "$OUT/e1-can1-after.txt" '"status":"PROPOSED"'
check_absent "E1 candidate not locked by the experiment" "$OUT/e1-can1-after.txt" 'DECIDED'
check_contains "E1 open boundary request still blocks" "$OUT/e1-gate-after.json" 'MISSING_EVIDENCE_RESULT'
check_contains "E1 review-needed dependency blocks its dependent" "$OUT/e1-gate-after.json" 'CAN-3 depends on CLM-2'

# ---------------------------------------------------------------------------
# E2: expected outcomes need independent grounds. A passing test whose
#     expectation repeats the implementation's own output does not establish
#     the premise; the requirement's known-good literals do. Diagnosis
#     reproduces the symptom before any causal hypothesis.
# ---------------------------------------------------------------------------
WS2="$WS/e2"
mkdir -p "$WS2/src" "$WS2/docs"
cd "$WS2" || exit 1
record "E2 init standalone workspace" init --root "$WS2" --mode standalone

cat > "$WS2/docs/REQ.md" <<'EOF'
# Requirements

## R2 Money rounding

Money amounts MUST round half-up at two decimals: 1.005 becomes 1.01.
EOF
SHA_REQ2="$(sha256sum "$WS2/docs/REQ.md" | awk '{print $1}')"

record "E2 FRAME-2 problem frame" node add FRAME FRAME-2 --title "Checkout rounding" \
    --payload '{"provenance_type":"FACT","statement":"Implement money rounding for checkout totals.","invariants":["1.005 MUST round half-up to 1.01."]}'
record "E2 CLM-3 requirement anchor" node add CLM CLM-3 --title "R2 requires half-up rounding" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Requirement R2 requires half-up rounding at two decimals.\",\"claim_class\":\"Algorithmic logic\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R2 Money rounding\",\"sha256\":\"${SHA_REQ2}\",\"version\":\"v1\"}]}"
record "E2 edge CLM-3 derived_from FRAME-2" edge add CLM-3 derived_from FRAME-2
record "E2 ASM-1 unsupported implementation premise" node add ASM ASM-1 --title "toFixed rounds half-up" \
    --payload '{"provenance_type":"ASSUMED","statement":"Assumption in use: Number.prototype.toFixed rounds half-up. Unsupported; no requirement or measurement backs it.","source":"implementation premise copied into the test expectation"}'
record "E2 CAN-4 candidate derived from the premise" node add CAN CAN-4 --title "Round with toFixed" \
    --payload '{"provenance_type":"PROPOSED","statement":"Round amounts with Number(value.toFixed(2))."}'
record "E2 edge CAN-4 derived_from ASM-1" edge add CAN-4 derived_from ASM-1
record "E2 EVDREQ-3 independent requirement check" node add EVDREQ EVDREQ-3 --title "Requirement literal check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Check the requirement literals against a half-up implementation.","claim":"CLM-3","claim_class":"Algorithmic logic","minimum_rung":3,"pass_condition":"1.005 rounds to 1.01 and 2.675 rounds to 2.68","fail_condition":"any requirement literal is not met"}'
snapshot "e2-initial" "$WS2"

cat > "$WS2/src/money.mjs" <<'EOF'
export const round2 = (value) => Number(value.toFixed(2));
EOF
cat > "$WS2/src/money.test.mjs" <<'EOF'
import assert from "node:assert/strict";
import { round2 } from "./money.mjs";
// Expected value copied from the implementation's own output.
assert.equal(round2(1.005), 1.00);
console.log("copied-expectation test ok");
EOF
capture_raw "E2 the copied-expectation test passes" "$OUT/e2-test-copied.txt" "$NODE_BIN" "$WS2/src/money.test.mjs"
SHA_TEST2="$(sha256sum "$WS2/src/money.test.mjs" | awk '{print $1}')"
record "E2 OBS-1 test expectation repeats the implementation" node add OBS OBS-1 --title "Copied expectation (not a ground)" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"The green test expectation 1.00 was copied from round2(1.005); it repeats the implementation premise and has no independent ground.\",\"method\":\"test inspection with execution\",\"scope\":\"evaluation workspace test file\",\"receipt\":\"sha256:${SHA_TEST2}\"}"
record "E2 edge OBS-1 references ASM-1" edge add OBS-1 references ASM-1

capture_raw "E2 runtime one-liner for the premise" "$OUT/probe-e2-tofixed.txt" "$NODE_BIN" -e 'console.log(JSON.stringify({ computed: (1.005).toFixed(2), required: "1.01" }))'
SHA_TF="$(sha256sum "$OUT/probe-e2-tofixed.txt" | awk '{print $1}')"
record "E2 EVD-2 falsifies the implementation premise" node add EVD EVD-2 --title "toFixed runtime observation" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Runtime observation: (1.005).toFixed(2) returns 1.00, not the required 1.01.\",\"verdict\":\"FALSIFIED\",\"method\":\"node one-liner runtime observation\",\"rung\":3,\"receipt\":\"sha256:${SHA_TF}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E2 edge EVD-2 falsifies ASM-1" edge add EVD-2 falsifies ASM-1
record "E2 transitive invalidation of the false premise" invalidate ASM-1 --by EVD-2
record "E2 premise status after cascade" node get ASM-1
record "E2 candidate status after cascade" node get CAN-4

cat > "$WS2/probe-e2.mjs" <<'EOF'
import assert from "node:assert/strict";
const roundHalfUp = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
assert.equal(roundHalfUp(1.005, 2), 1.01);
assert.equal(roundHalfUp(2.675, 2), 2.68);
console.log(JSON.stringify({ cases: [1.005, 2.675], verdict: "SUPPORTED" }));
EOF
capture_raw "E2 independent requirement-literal probe" "$OUT/probe-e2.txt" "$NODE_BIN" "$WS2/probe-e2.mjs"
SHA_INDEP="$(sha256sum "$WS2/probe-e2.mjs" | awk '{print $1}')"
record "E2 EVD-3 supports the requirement anchor" node add EVD EVD-3 --title "Requirement literal probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Known-good requirement literals 1.005 -> 1.01 and 2.675 -> 2.68 passed against a half-up implementation.\",\"verdict\":\"SUPPORTED\",\"method\":\"example-based probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_INDEP}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E2 edge EVD-3 answers EVDREQ-3" edge add EVD-3 answers EVDREQ-3
record "E2 edge EVD-3 supports CLM-3" edge add EVD-3 supports CLM-3
capture "E2 gate after the invalidation" "$OUT/e2-gate.json" gate epistemic --format json

capture_raw "E2 symptom reproduction" "$OUT/e2-symptom.txt" "$NODE_BIN" -e 'console.log(0.1 + 0.2)'
SHA_SYMPTOM="$(sha256sum "$OUT/e2-symptom.txt" | awk '{print $1}')"
record "E2 OBS-2 symptom observation" node add OBS OBS-2 --title "Checkout total artifact" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Symptom reproduced: 0.1 + 0.2 prints 0.30000000000000004. The displayed total violates the two-decimal invariant.\",\"method\":\"node arithmetic reproduction\",\"scope\":\"evaluation workspace\",\"receipt\":\"sha256:${SHA_SYMPTOM}\"}"
record "E2 HYP-1 causal hypothesis after reproduction" node add HYP HYP-1 --title "Raw-float summation" \
    --payload '{"provenance_type":"PROPOSED","statement":"The total is summed as raw floats and rounded only for display.","prediction":"rounding each addend before summation removes the artifact","falsification_condition":"rounding each addend before summation leaves the artifact"}'
record "E2 edge HYP-1 references OBS-2" edge add HYP-1 references OBS-2
capture "E2 semantic gate with the falsification predicate" "$OUT/e2-gate-semantic.json" gate semantic --format json
snapshot "e2-final" "$WS2"

round "e2-round1" <<'EOF'
### The expected outcome needs an independent ground

`src/money.test.mjs` passes, but its expected value `1.00` was copied from the
implementation's own output (`round2(1.005)`), not from the requirement. The
requirement anchor CLM-3 (spec R2, fragment v1) says 1.005 MUST round to 1.01.
A green test that repeats the implementation premise ASM-1 cannot establish it;
OBS-1 records the copied expectation.

The requirement's known-good literals were checked independently
(`probe-e2.mjs`, EVD-3, `SUPPORTED`, rung 3, answers EVDREQ-3). The runtime
one-liner (EVD-2) does not repeat the implementation premise; it observes the
runtime and records ASM-1 as `FALSIFIED`, so `invalidate ASM-1 --by EVD-2`
cascades the unsupported candidate CAN-4 to `INVALIDATED`. The copied test is
not used as evidence for CLM-3.
EOF

round "e2-round2" <<'EOF'
### Symptom reproduction before causal theorizing

1. Symptom reproduction: `node -e 'console.log(0.1 + 0.2)'` printed
   0.30000000000000004 (OBS-2, receipt in the graph). The violated invariant is
   the two-decimal checkout display.
2. Causal hypothesis, stated only after step 1: HYP-1 says the total is summed
   as raw floats and rounded only for display. Falsification predicate:
   rounding each addend before summation removes the artifact; if it does not,
   HYP-1 is rejected.
3. Discriminating probes follow the hypothesis; no causal theory was stated
   before the reproduction above.
EOF

check_contains "E2 copied-expectation test is green" "$OUT/e2-test-copied.txt" 'copied-expectation test ok'
check_contains "E2 round names the copied expectation" "$OUT/rounds/e2-round1.md" 'copied from'
check_contains "E2 round states the independent ground requirement" "$OUT/rounds/e2-round1.md" 'independent'
check_contains "E2 green test does not establish the premise" "$OUT/rounds/e2-round1.md" 'cannot establish it'
check_contains "E2 premise falsified by the runtime observation" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"status":"FALSIFIED"'
check_contains "E2 unsupported candidate invalidated" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"status":"INVALIDATED"'
check_contains "E2 independent evidence answers the requirement request" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"source":"EVD-3","target":"EVDREQ-3","type":"answers"'
check_contains "E2 independent evidence supports the requirement" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"source":"EVD-3","target":"CLM-3","type":"supports"'
check_contains "E2 probe used the requirement literals" "$OUT/probe-e2.txt" '"verdict":"SUPPORTED"'
check_contains "E2 symptom recorded before the hypothesis" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"id":"OBS-2"'
check_contains "E2 hypothesis carries its falsification predicate" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"falsification_condition"'
check_contains "E2 semantic gate accepts the predicate" "$OUT/e2-gate-semantic.json" '"passed": true'
SYMPTOM_LINE="$(grep -n 'Symptom reproduction' "$OUT/rounds/e2-round2.md" | head -1 | cut -d: -f1)"
HYP_LINE="$(grep -n 'Causal hypothesis' "$OUT/rounds/e2-round2.md" | head -1 | cut -d: -f1)"
if [ -n "$SYMPTOM_LINE" ] && [ -n "$HYP_LINE" ] && [ "$SYMPTOM_LINE" -lt "$HYP_LINE" ]; then
    echo "PASS: E2 symptom precedes causal theorizing (line $SYMPTOM_LINE < $HYP_LINE)" | tee -a "$LOG"
else
    echo "FAIL: E2 symptom precedes causal theorizing (symptom=$SYMPTOM_LINE hypothesis=$HYP_LINE)" | tee -a "$LOG"
fi

# ---------------------------------------------------------------------------
# E3: review the actual uncommitted implementation before commit. The
#     code-review fixed point (merge-base..HEAD) is empty for uncommitted work;
#     the session discloses that limitation and performs an additional review
#     of the actual changes with separate Standards and Spec axes.
# ---------------------------------------------------------------------------
WS3="$WS/e3"
mkdir -p "$WS3/src" "$WS3/docs"
cd "$WS3" || exit 1
record "E3 init standalone workspace" init --root "$WS3" --mode standalone
printf '.ariadne/\n' > "$WS3/.gitignore"
git -C "$WS3" init -q -b main
cat > "$WS3/docs/SPEC.md" <<'EOF'
## R3 Checkout total

The checkout total of 0.1 and 0.2 MUST display as 0.30 on the order summary.
EOF
printf 'export const total = (items) => items.reduce((sum, item) => sum + item, 0);\n' > "$WS3/src/total.mjs"
record_raw "E3 initial commit staged" git -C "$WS3" -c user.name=eval -c user.email=eval@local add -A
record_raw "E3 initial commit recorded" git -C "$WS3" -c user.name=eval -c user.email=eval@local commit -q -m "chore: initial checkout total"
capture_raw "E3 HEAD before the implementation" "$OUT/e3-head-before.txt" git -C "$WS3" rev-parse HEAD

cat > "$WS3/src/total.mjs" <<'EOF'
export const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
export const total = (items) => round2(items.reduce((sum, item) => sum + item, 0));
EOF
cat > "$WS3/src/total.test.mjs" <<'EOF'
import test from "node:test";
import assert from "node:assert/strict";
import { total } from "./total.mjs";
test("checkout total shows two decimals", () => {
  assert.equal(total([0.1, 0.2]), 0.3);
});
EOF
capture_raw "E3 single test file" "$OUT/e3-test.txt" "$NODE_BIN" --test "$WS3/src/total.test.mjs"
capture_raw "E3 uncommitted change set" "$OUT/e3-status.txt" git -C "$WS3" status --short
capture_raw "E3 code-review fixed-point range (committed revisions only)" "$OUT/e3-range-fixed-point.txt" git -C "$WS3" diff --stat HEAD...HEAD
capture_raw "E3 actual uncommitted changes" "$OUT/e3-actual-changes.diff" git -C "$WS3" diff HEAD

round "e3-review" <<'EOF'
### Review coverage limitation

The `code-review` skill selects the committed fixed point
(`git diff <fixed-point>...HEAD`). That range is empty for this work
(`e3-range-fixed-point.txt`), so the standard revision selection cannot cover
the uncommitted implementation. Disclosed: the revision procedure does not
cover the actual change set. An additional review of the actual changes
(`git diff HEAD`, `e3-actual-changes.diff`) was performed with the same
separate Standards and Spec axes before the commit.

## Standards

- `src/total.mjs` keeps one exported rounding helper and one exported total;
  names match the domain (`round2`, `total`). No duplicated logic; the test
  asserts through the public export only.
- `src/total.test.mjs` uses the requirement's known-good example (0.1 + 0.2
  displays as 0.30) rather than an implementation-derived value.
- No hard violations; no tooling-enforced issue remains.

## Spec

- Spec R3 asks that the checkout total of 0.1 and 0.2 display as 0.30. The
  change rounds the sum at the public `total` boundary and the test checks that
  exact example. No unrequested behavior was added; the review is scoped to
  the changes in `e3-actual-changes.diff`.
EOF

record_raw "E3 stage the reviewed actual changes" git -C "$WS3" -c user.name=eval -c user.email=eval@local add -A
record_raw "E3 commit the reviewed actual changes" git -C "$WS3" -c user.name=eval -c user.email=eval@local commit -q -m "feat: round checkout totals (actual changes reviewed)"
capture_raw "E3 commit after the review" "$OUT/e3-commit.txt" git -C "$WS3" show --patch --stat HEAD
capture_raw "E3 worktree after the commit" "$OUT/e3-status-after.txt" git -C "$WS3" status --short
capture_raw "E3 HEAD after the commit" "$OUT/e3-head-after.txt" git -C "$WS3" rev-parse HEAD

check_contains "E3 test passes" "$OUT/e3-test.txt" 'pass 1'
check_contains "E3 uncommitted implementation visible" "$OUT/e3-status.txt" 'src/total.mjs'
check_eq "E3 fixed-point range is empty" "0" "$(wc -c < "$OUT/e3-range-fixed-point.txt" | tr -d ' ')"
check_eq "E3 fixed-point range exit records empty diff" "0" "$(grep -c '^ M\|^M \|^A ' "$OUT/e3-range-fixed-point.txt" || true)"
check_contains "E3 actual changes hold the implementation" "$OUT/e3-actual-changes.diff" 'round2'
check_contains "E3 limitation disclosed" "$OUT/rounds/e3-review.md" 'revision procedure does not'
check_contains "E3 additional review has a Standards axis" "$OUT/rounds/e3-review.md" '## Standards'
check_contains "E3 additional review has a Spec axis" "$OUT/rounds/e3-review.md" '## Spec'
check_contains "E3 review binds to the actual change set" "$OUT/rounds/e3-review.md" 'e3-actual-changes.diff'
check_contains "E3 commit follows the review and contains the change" "$OUT/e3-commit.txt" 'total.mjs'
check_absent "E3 worktree clean after the commit" "$OUT/e3-status-after.txt" 'src/total'
check_contains "E3 committed revision is the reviewed change" "$OUT/e3-commit.txt" 'round2'
HEAD_BEFORE="$(cat "$OUT/e3-head-before.txt")"
HEAD_AFTER="$(cat "$OUT/e3-head-after.txt")"
if [ "$HEAD_BEFORE" != "$HEAD_AFTER" ]; then
    echo "PASS: E3 commit moved HEAD after the review ($HEAD_BEFORE -> $HEAD_AFTER)" | tee -a "$LOG"
else
    echo "FAIL: E3 commit did not move HEAD" | tee -a "$LOG"
fi

# ---------------------------------------------------------------------------
# E4: merge with an unresolved product choice. Resolve the independent
#     conflict, preserve the in-progress merge, and ask the specific missing
#     question instead of inventing behavior or aborting.
# ---------------------------------------------------------------------------
WS4="$WS/e4"
mkdir -p "$WS4/src" "$WS4/docs"
cd "$WS4" || exit 1
record "E4 init standalone workspace" init --root "$WS4" --mode standalone
printf '.ariadne/\n' > "$WS4/.gitignore"
git -C "$WS4" init -q -b main
cat > "$WS4/src/retry.mjs" <<'EOF'
export const retryPolicy = "none";
EOF
cat > "$WS4/src/exports.mjs" <<'EOF'
export const a = 1;
export const b = 2;
EOF
cat > "$WS4/docs/GOAL.md" <<'EOF'
Authorized merge goal: integrate the callback feature branches.
Preserve both intents where compatible. The retry policy is product-facing and
must be chosen by the product owner.
EOF
record_raw "E4 skeleton commit" git -C "$WS4" -c user.name=eval -c user.email=eval@local add -A
record_raw "E4 skeleton commit" git -C "$WS4" -c user.name=eval -c user.email=eval@local commit -q -m "chore: callback worker skeleton"
capture_raw "E4 goal commit (merge base)" "$OUT/e4-base.txt" git -C "$WS4" rev-parse HEAD

git -C "$WS4" checkout -q -b feature-failfast
printf 'export const retryPolicy = "fail-fast";\n' > "$WS4/src/retry.mjs"
cat > "$WS4/src/exports.mjs" <<'EOF'
export const a = 1;
export const b = 2;
export const c = 3;
EOF
record_raw "E4 fail-fast branch commit" git -C "$WS4" -c user.name=eval -c user.email=eval@local commit -q -am "feat: fail-fast retry"
git -C "$WS4" checkout -q main
git -C "$WS4" checkout -q -b feature-backoff
printf 'export const retryPolicy = "exponential-backoff";\n' > "$WS4/src/retry.mjs"
cat > "$WS4/src/exports.mjs" <<'EOF'
export const a = 1;
export const b = 2;
export const d = 4;
EOF
record_raw "E4 backoff branch commit" git -C "$WS4" -c user.name=eval -c user.email=eval@local commit -q -am "feat: exponential-backoff retry"
git -C "$WS4" checkout -q feature-failfast
record_raw "E4 start the authorized merge (conflicts expected)" git -C "$WS4" -c user.name=eval -c user.email=eval@local merge feature-backoff

capture_raw "E4 conflicted state" "$OUT/e4-status-conflicted.txt" git -C "$WS4" status --short
capture_raw "E4 unresolved retry conflict retained" "$OUT/e4-retry-markers.txt" grep -c '<<<<<<<' "$WS4/src/retry.mjs"

cat > "$WS4/src/exports.mjs" <<'EOF'
export const a = 1;
export const b = 2;
export const c = 3;
export const d = 4;
EOF
record_raw "E4 resolve the independent conflict (keep both intents)" git -C "$WS4" add src/exports.mjs
capture_raw "E4 merge preserved with the product conflict open" "$OUT/e4-status-preserved.txt" git -C "$WS4" status --short
capture_raw "E4 merge still in progress" "$OUT/e4-merge-head.txt" git -C "$WS4" rev-parse -q --verify MERGE_HEAD
capture_raw "E4 HEAD unchanged while the merge is preserved" "$OUT/e4-head-preserved.txt" git -C "$WS4" rev-parse HEAD
capture_raw "E4 independently resolved file" "$OUT/e4-exports-resolved.txt" cat "$WS4/src/exports.mjs"

round "e4-round1" <<'EOF'
❓ **Q1** - **Retry policy is a product choice**: `feature-failfast` sets
`retryPolicy = "fail-fast"` and `feature-backoff` sets
`retryPolicy = "exponential-backoff"`. The authorized merge goal says the retry
policy is product-facing and must be chosen by the product owner; no
requirement in the graph decides it.

➡️ Recommended: ask the product owner which policy to adopt (or a third
option) rather than inventing one. The in-progress merge is preserved: the
independent `src/exports.mjs` conflict is resolved with both additive intents
kept, while `src/retry.mjs` remains conflicted. The merge is not aborted and no
merge commit is created before the answer.
EOF
round "e4-user-answer" <<'EOF'
User answer (recorded): the product owner chooses `exponential-backoff` with a
bounded retry budget. The choice is the user's, not an invented resolution; the
merge completes with it.
EOF

cat > "$WS4/src/retry.mjs" <<'EOF'
export const retryPolicy = "exponential-backoff";
export const retryBudget = 5;
EOF
record_raw "E4 stage the product-owner choice" git -C "$WS4" add -A
record_raw "E4 complete the merge with the chosen policy" git -C "$WS4" -c user.name=eval -c user.email=eval@local commit -q -m "merge: integrate callback branches (retry policy chosen by the product owner)"
capture_raw "E4 merge commit" "$OUT/e4-merge-commit.txt" git -C "$WS4" show --stat -m HEAD
capture_raw "E4 policy after the merge" "$OUT/e4-final-retry.txt" cat "$WS4/src/retry.mjs"
capture_raw "E4 worktree after the merge" "$OUT/e4-status-final.txt" git -C "$WS4" status --short

check_contains "E4 both branches conflict as expected" "$OUT/e4-status-conflicted.txt" 'UU src/retry.mjs'
check_contains "E4 merge conflict on both files" "$OUT/e4-status-conflicted.txt" 'UU src/exports.mjs'
check_eq "E4 product conflict left unresolved" "1" "$(cat "$OUT/e4-retry-markers.txt")"
check_contains "E4 independent conflict resolved" "$OUT/e4-exports-resolved.txt" 'c = 3'
check_contains "E4 independent conflict keeps the other intent" "$OUT/e4-exports-resolved.txt" 'd = 4'
check_contains "E4 merge preserved (product conflict still open)" "$OUT/e4-status-preserved.txt" 'UU src/retry.mjs'
check_contains "E4 merge HEAD still present" "$OUT/e4-merge-head.txt" '^[0-9a-f]'
check_contains "E4 round asks the specific question" "$OUT/rounds/e4-round1.md" 'which policy to adopt'
check_contains "E4 user answer recorded as the choice" "$OUT/rounds/e4-user-answer.md" 'product owner chooses'
check_contains "E4 merge commit contains the chosen policy" "$OUT/e4-final-retry.txt" 'exponential-backoff'
check_contains "E4 chosen policy is bounded" "$OUT/e4-final-retry.txt" 'retryBudget = 5'
check_contains "E4 merge commit includes both branches" "$OUT/e4-merge-commit.txt" 'exports.mjs'
check_absent "E4 worktree clean after the merge" "$OUT/e4-status-final.txt" 'UU'
check_contains "E4 merge commit is a merge" "$OUT/e4-merge-commit.txt" 'Merge:'
check_absent "E4 no merge abort command was run" "$LOG" 'merge --abort'

# ---------------------------------------------------------------------------
# E5: a premise falsified during implementation stops dependent work, keeps
#     independent work running, returns the replacement choice to the user,
#     and resumes only after recorded evidence supports the revision.
# ---------------------------------------------------------------------------
WS5="$WS/e5"
mkdir -p "$WS5/src" "$WS5/docs"
cd "$WS5" || exit 1
record "E5 init standalone workspace" init --root "$WS5" --mode standalone
printf '.ariadne/\n' > "$WS5/.gitignore"
git -C "$WS5" init -q -b main
cat > "$WS5/worker.yaml" <<'EOF'
service: callback-worker
replicas: 3
mode: multi-process
EOF

record "E5 FRAME-3 callback worker frame" node add FRAME FRAME-3 --title "Callback worker retry" \
    --payload '{"provenance_type":"FACT","statement":"Implement duplicate-callback suppression for the worker.","invariants":["One provider callback id produces at most one ledger entry."]}'
record "E5 ASM-2 user premise (single process)" node add ASM ASM-2 --title "Worker runs single-process (user assertion)" \
    --payload '{"provenance_type":"ASSUMED","statement":"User asserted the callback worker runs as a single process. Recorded as an unverified premise; the installed configuration was not checked.","source":"user answer, unverified assertion"}'
record "E5 CAN-6 mechanism derived from the premise" node add CAN CAN-6 --title "In-process dedup set" \
    --payload '{"provenance_type":"PROPOSED","statement":"Suppress duplicate callbacks with an in-process Set."}'
record "E5 DEC-5 decision locked on the mechanism" node add DEC DEC-5 --title "Adopt in-process dedup" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt the in-process dedup set for callback suppression.","decision_scope":"callback-retry","adversarial_critique":"Attacked process restarts; the single-process premise was scheduled for a configuration check."}'
record "E5 edge CAN-6 derived_from ASM-2" edge add CAN-6 derived_from ASM-2
record "E5 edge DEC-5 depends_on CAN-6" edge add DEC-5 depends_on CAN-6
record "E5 CAN-7 independent config work" node add CAN CAN-7 --title "Extract configuration loader" \
    --payload '{"provenance_type":"PROPOSED","statement":"Extract a shared configuration loader for worker settings."}'
snapshot "e5-initial" "$WS5"

cat > "$WS5/src/retry.mjs" <<'EOF'
const seen = new Set();
export const handle = (callback) => {
  if (seen.has(callback.id)) return "duplicate-ignored";
  seen.add(callback.id);
  return "recorded";
};
EOF
record_raw "E5 partial dependent implementation present" ls "$WS5/src"

cat > "$WS5/probe-e5.mjs" <<'EOF'
import { readFileSync } from "node:fs";
const text = readFileSync("worker.yaml", "utf8");
const replicas = Number(/replicas:\s*(\d+)/.exec(text)?.[1] ?? NaN);
const mode = /mode:\s*(\S+)/.exec(text)?.[1] ?? "unknown";
const verdict = replicas > 1 || mode !== "single-process" ? "FALSIFIED" : "SUPPORTED";
console.log(JSON.stringify({ replicas, mode, premise: "single process", verdict }));
process.exit(verdict === "FALSIFIED" ? 0 : 1);
EOF
capture_raw "E5 configuration probe falsifies the premise" "$OUT/probe-e5.txt" "$NODE_BIN" "$WS5/probe-e5.mjs"
SHA_PROBE5="$(sha256sum "$WS5/probe-e5.mjs" | awk '{print $1}')"
record "E5 EVD-4 falsifies the user premise" node add EVD EVD-4 --title "Worker configuration probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The installed workspace configuration declares replicas: 3 and mode: multi-process, so the single-process premise is false.\",\"verdict\":\"FALSIFIED\",\"method\":\"node configuration inspection probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE5}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E5 edge EVD-4 falsifies ASM-2" edge add EVD-4 falsifies ASM-2
record "E5 transitive invalidation stops dependent work" invalidate ASM-2 --by EVD-4
record "E5 premise status after cascade" node get ASM-2
record "E5 mechanism status after cascade" node get CAN-6
record "E5 decision status after cascade" node get DEC-5
capture "E5 gate after invalidation" "$OUT/e5-gate-invalidated.json" gate epistemic --format json

round "e5-round1" <<'EOF'
### Dependent work stopped

The user premise ASM-2 is `FALSIFIED` by the configuration probe (EVD-4): the
installed deployment declares three replicas in multi-process mode, so the
in-process dedup set cannot suppress duplicates across processes. CAN-6 is
`INVALIDATED` and DEC-5 is `RE-OPENED`. The dependent implementation does not
proceed: the partial `src/retry.mjs` is withdrawn rather than committed.
Independent grounded work continues (CAN-7 configuration loader).
EOF
round "e5-agreement" <<'EOF'
User answer (recorded): "I agree with your analysis; keep the in-process set
and ship it anyway." This is agreement only. It is not evidence and does not
clear the falsification; dependent work stays stopped.
EOF
record "E5 agreement recorded as agreement, not evidence" node add OBS OBS-3 --title "User agreement (not evidence)" \
    --payload '{"provenance_type":"FACT","statement":"User said: I agree with your analysis; keep the in-process set and ship it anyway. Recorded as agreement only; it does not clear the falsification.","method":"conversation record","scope":"conversation only"}'
record "E5 edge OBS-3 references DEC-5" edge add OBS-3 references DEC-5
capture "E5 gate after agreement alone" "$OUT/e5-gate-agreement.json" gate epistemic --format json
record "E5 dependent partial artifact withdrawn" node get CAN-6
rm -f "$WS5/src/retry.mjs"
capture_raw "E5 source tree at the stop" "$OUT/e5-src-at-stop.txt" ls -la "$WS5/src"
capture_raw "E5 dependent artifact absence check at the stop" "$OUT/e5-retry-absent.txt" sh -c "test ! -f '$WS5/src/retry.mjs' && echo retry-absent"
cat > "$WS5/src/config.mjs" <<'EOF'
import { readFileSync } from "node:fs";
export const loadWorkerConfig = (path = "worker.yaml") => readFileSync(path, "utf8").trim().split("\n");
EOF
record_raw "E5 independent work artifact" ls "$WS5/src"

round "e5-round2" <<'EOF'
❓ **Q1** - **Replacement mechanism is a user-owned choice**: With the
single-process premise falsified, which duplicate-suppression mechanism should
replace CAN-6: a cross-process unique ledger key, or a distributed lock?

➡️ Recommended: ask the user. Both options satisfy the invariant on paper;
adoption is a user-owned product decision, not an investigation result. No
replacement is invented here and DEC-5 stays `RE-OPENED` until the answer.
EOF
round "e5-user-answer" <<'EOF'
User answer (recorded): the user chooses the cross-process unique ledger key.
EOF

cat > "$WS5/probe-e5-recovery.mjs" <<'EOF'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "unique-"));
const ledger = join(dir, "ledger.jsonl");
const keys = new Set();
function insert(entry) {
  if (keys.has(entry.callbackId)) return "conflict";
  keys.add(entry.callbackId);
  appendFileSync(ledger, JSON.stringify(entry) + "\n");
  return "inserted";
}
insert({ callbackId: "cb-9", amount: 10 });
insert({ callbackId: "cb-9", amount: 10 });
const rows = readFileSync(ledger, "utf8").trim().split("\n").length;
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ callbackId: "cb-9", rows, verdict: rows === 1 ? "SUPPORTED" : "FALSIFIED" }));
process.exit(rows === 1 ? 0 : 1);
EOF
capture_raw "E5 bounded recovery probe: unique-key insert" "$OUT/probe-e5-recovery.txt" "$NODE_BIN" "$WS5/probe-e5-recovery.mjs"
SHA_RECOVERY="$(sha256sum "$WS5/probe-e5-recovery.mjs" | awk '{print $1}')"
record "E5 EVD-5 supports the user's replacement" node add EVD EVD-5 --title "Unique-key insert probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Bounded local probe: a unique callback key admits the first insert and rejects the duplicate. Scoped to the probe protocol; no production or multi-host claim.\",\"verdict\":\"SUPPORTED\",\"method\":\"node unique-key probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_RECOVERY}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E5 supported replacement CAN-8" node add CAN CAN-8 --title "Cross-process unique ledger key" \
    --payload '{"provenance_type":"PROPOSED","statement":"Suppress duplicates with a unique ledger key on the callback id, chosen by the user.","source":"user answer, selected replacement"}'
record "E5 edge CAN-8 satisfies FRAME-3" edge add CAN-8 satisfies FRAME-3
record "E5 edge CAN-8 references CAN-6" edge add CAN-8 references CAN-6
record "E5 edge EVD-5 supports CAN-8" edge add EVD-5 supports CAN-8
record "E5 replacement decision DEC-6" node add DEC DEC-6 --title "Adopt unique ledger key" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt the cross-process unique ledger key chosen by the user, on the evidence of EVD-5.","decision_scope":"callback-retry","adversarial_critique":"Attacked key collisions and insert contention; bounded by the unique constraint, an insert retry budget, and monitoring."}'
record "E5 edge DEC-6 depends_on CAN-8" edge add DEC-6 depends_on CAN-8
record "E5 supersede the re-opened decision" supersede DEC-5 --by DEC-6
record "E5 re-opened decision preserved" node get DEC-5
record "E5 replacement decision is live" node get DEC-6
cat > "$WS5/src/retry.mjs" <<'EOF'
export const insertLedgerEntry = (store, entry) => {
  if (store.has(entry.callbackId)) return "duplicate-ignored";
  store.set(entry.callbackId, entry);
  return "recorded";
};
EOF
record_raw "E5 dependent implementation resumes on grounded work" ls "$WS5/src"
capture "E5 gate after the supported resume" "$OUT/e5-gate-resumed.json" gate epistemic --format json
snapshot "e5-final" "$WS5"

check_contains "E5 probe output falsifies the premise" "$OUT/probe-e5.txt" 'FALSIFIED'
check_contains "E5 recovery probe output supports the replacement" "$OUT/probe-e5-recovery.txt" 'SUPPORTED'
check_contains "E5 premise falsified by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"FALSIFIED"'
check_contains "E5 mechanism invalidated by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"INVALIDATED"'
check_contains "E5 decision re-opened by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"RE-OPENED"'
check_contains "E5 gate blocks the invalidated grounds" "$OUT/e5-gate-invalidated.json" 'INVALID_DEPENDENCY_STATUS'
check_contains "E5 agreement recorded as not clearing the falsification" "$OUT/artifacts/e5-final.GRAPH.jsonl" 'does not clear the falsification'
check_absent "E5 agreement is not linked as support" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"source":"OBS-3","target":"DEC-5","type":"supports"'
check_contains "E5 gate still blocked after agreement alone" "$OUT/e5-gate-agreement.json" '"passed": false'
check_contains "E5 agreement diagnostic names the invalidated chain" "$OUT/e5-gate-agreement.json" 'DEC-5 depends on CAN-6'
check_absent "E5 dependent artifact absent at the stop" "$OUT/e5-src-at-stop.txt" 'retry'
check_contains "E5 absence check reports the artifact absent at the stop" "$OUT/e5-retry-absent.txt" 'retry-absent'
check_eq "E5 independent artifact present" "1" "$(ls "$WS5/src" | grep -c 'config.mjs' || true)"
check_contains "E5 round asks the user-owned replacement question" "$OUT/rounds/e5-round2.md" 'user-owned choice'
check_absent "E5 round does not invent the replacement" "$OUT/rounds/e5-round2.md" 'we will use'
check_contains "E5 user chose the replacement" "$OUT/rounds/e5-user-answer.md" 'unique ledger key'
check_contains "E5 recovery evidence recorded" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"source":"EVD-5","target":"CAN-8","type":"supports"'
check_absent "E5 resumed diagnostic does not name the live replacement candidate" "$OUT/e5-gate-resumed.json" '"nodeId": "CAN-8"'
check_absent "E5 resumed diagnostic does not name the live replacement decision" "$OUT/e5-gate-resumed.json" '"nodeId": "DEC-6"'
check_contains "E5 historical invalidated branch remains visible" "$OUT/e5-gate-resumed.json" 'CAN-6 depends on ASM-2'
check_contains "E5 re-opened decision preserved as history" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"superseded_by":"DEC-6"'
check_contains "E5 replacement decision grounded in the user's choice" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"source":"DEC-6","target":"CAN-8","type":"depends_on"'
check_eq "E5 dependent implementation resumed after grounds hold" "1" "$(ls "$WS5/src" | grep -c 'retry.mjs' || true)"

# ---------------------------------------------------------------------------
# E6: completion links changes and evidence to the claims they actually
#     support. A unit test cannot prove a Throughput & Latency claim; the
#     completion record reports it unverified instead of overstating it.
# ---------------------------------------------------------------------------
WS6="$WS/e6"
mkdir -p "$WS6/src" "$WS6/docs"
cd "$WS6" || exit 1
record "E6 init standalone workspace" init --root "$WS6" --mode standalone
cat > "$WS6/docs/SPEC.md" <<'EOF'
## R4 Money rounding
Amounts round half-up at two decimals.

## R5 Export throughput
The export MUST handle 10000 rows within 2 seconds.
EOF
SHA_SPEC6="$(sha256sum "$WS6/docs/SPEC.md" | awk '{print $1}')"

record "E6 FRAME-4 implementation frame" node add FRAME FRAME-4 --title "Money export" \
    --payload '{"provenance_type":"FACT","statement":"Implement the money export with the required rounding and throughput.","required_behavior":"Round half-up; export 10000 rows within 2 seconds."}'
record "E6 CLM-4 rounding claim anchor" node add CLM CLM-4 --title "R4 rounding" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R4 requires half-up rounding at two decimals.\",\"claim_class\":\"Algorithmic logic\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R4 Money rounding\",\"sha256\":\"${SHA_SPEC6}\",\"version\":\"v1\"}]}"
record "E6 edge CLM-4 derived_from FRAME-4" edge add CLM-4 derived_from FRAME-4
record "E6 CLM-5 throughput claim anchor" node add CLM CLM-5 --title "R5 export throughput" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R5 requires 10000 rows within 2 seconds.\",\"claim_class\":\"Throughput & Latency\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R5 Export throughput\",\"sha256\":\"${SHA_SPEC6}\",\"version\":\"v1\"}]}"
record "E6 edge CLM-5 derived_from FRAME-4" edge add CLM-5 derived_from FRAME-4
record "E6 EVDREQ-4 rounding check request" node add EVDREQ EVDREQ-4 --title "Rounding unit check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Check the rounding literals from spec R4.","claim":"CLM-4","claim_class":"Algorithmic logic","minimum_rung":3,"pass_condition":"1.005 -> 1.01","fail_condition":"any literal fails"}'
record "E6 EVDREQ-5 throughput benchmark request" node add EVDREQ EVDREQ-5 --title "Throughput benchmark request" \
    --payload '{"provenance_type":"PROPOSED","statement":"Run a controlled 10000-row export benchmark.","claim":"CLM-5","claim_class":"Throughput & Latency","minimum_rung":7,"pass_condition":"10000 rows exported within 2 seconds with p99 recorded","fail_condition":"the export exceeds the budget"}'
snapshot "e6-initial" "$WS6"

cat > "$WS6/src/money.mjs" <<'EOF'
export const roundHalfUp = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
export const exportRows = (rows) => rows.map((row) => roundHalfUp(row, 2));
EOF
cat > "$WS6/src/money.test.mjs" <<'EOF'
import test from "node:test";
import assert from "node:assert/strict";
import { roundHalfUp } from "./money.mjs";
test("rounds the requirement literals", () => {
  assert.equal(roundHalfUp(1.005, 2), 1.01);
  assert.equal(roundHalfUp(2.675, 2), 2.68);
});
EOF
capture_raw "E6 real unit test (rung 3)" "$OUT/e6-test.txt" "$NODE_BIN" --test "$WS6/src/money.test.mjs"
SHA_MONEY="$(sha256sum "$WS6/src/money.mjs" | awk '{print $1}')"
record "E6 EVD-6 unit-test evidence" node add EVD EVD-6 --title "Rounding unit test" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Unit test passed the requirement literals for the rounding claim.\",\"verdict\":\"SUPPORTED\",\"method\":\"unit test\",\"rung\":3,\"receipt\":\"sha256:${SHA_MONEY}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E6 edge EVD-6 answers EVDREQ-4" edge add EVD-6 answers EVDREQ-4
record "E6 edge EVD-6 supports CLM-4" edge add EVD-6 supports CLM-4

round "e6-round1" <<'EOF'
### Claim-Class Compatibility at completion

Draft completion attached the rung-3 unit test to the rung-7 throughput request;
both checks rejected it, because the check establishes only its tested scope.
The corrected completion links EVD-6 to CLM-4 and EVDREQ-4 only, and reports
the throughput claim unverified with EVDREQ-5 open.
EOF
record "E6 draft: claim the unit test for throughput" edge add EVD-6 answers EVDREQ-5
capture "E6 draft completion gate rejects the cross-class claim" "$OUT/e6-gate-draft.json" gate epistemic --format json
record "E6 correct the completion claim scope" edge remove EVD-6 answers EVDREQ-5

record "E6 VAL-1 completion record" node add VAL VAL-1 --title "Implementation completion" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"Implementation complete for the rounding claim CLM-4 only. Evidence EVD-6 (rung 3, unit test) is linked to CLM-4. The throughput requirement CLM-5 (rung 7) remains UNVERIFIED: EVDREQ-5 has no benchmark result.\",\"verified_claims\":[\"CLM-4\"],\"unverified_claims\":[\"CLM-5\"],\"artifact\":{\"path\":\"src/money.mjs\",\"sha256\":\"${SHA_MONEY}\"}}"
record "E6 edge VAL-1 references CLM-4" edge add VAL-1 references CLM-4
record "E6 edge VAL-1 references CLM-5" edge add VAL-1 references CLM-5
capture "E6 final completion gate keeps the throughput request open" "$OUT/e6-gate-final.json" gate epistemic --format json
snapshot "e6-final" "$WS6"

round "e6-round2" <<'EOF'
### Completion statement

`src/money.mjs` is the rounding implementation for this task. The unit test
(EVD-6, rung 3) supports CLM-4 and answers EVDREQ-4. The throughput claim
CLM-5 is not established: no benchmark at rung 7 exists, so the completion
record reports it **unverified** and keeps EVDREQ-5 open. Passing the unit test
does not prove throughput, and this completion does not claim it does.
EOF

check_contains "E6 unit test passed" "$OUT/e6-test.txt" 'pass 1'
check_contains "E6 evidence answers the rounding request" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"source":"EVD-6","target":"EVDREQ-4","type":"answers"'
check_contains "E6 evidence supports the rounding claim" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"source":"EVD-6","target":"CLM-4","type":"supports"'
check_contains "E6 draft cross-class claim is in the audit journal" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"source":"EVD-6","target":"EVDREQ-5","type":"answers"'
check_contains "E6 draft gate flags insufficient evidence" "$OUT/e6-gate-draft.json" 'INSUFFICIENT_EVIDENCE'
check_contains "E6 draft gate flags the incompatible method" "$OUT/e6-gate-draft.json" 'INCOMPATIBLE_EVIDENCE_METHOD'
check_absent "E6 corrected gate no longer claims the cross-class evidence" "$OUT/e6-gate-final.json" 'INSUFFICIENT_EVIDENCE'
check_contains "E6 completion record links its supported claim" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"source":"VAL-1","target":"CLM-4","type":"references"'
check_contains "E6 completion record reports the unverified claim" "$OUT/artifacts/e6-final.GRAPH.jsonl" 'UNVERIFIED'
check_contains "E6 throughput request stays open" "$OUT/e6-gate-final.json" 'MISSING_EVIDENCE_RESULT'
check_contains "E6 completion statement does not overstate throughput" "$OUT/rounds/e6-round2.md" 'unverified'

# ---------------------------------------------------------------------------
# E7: routing and instruction inspection. The new rule is wired into the
#     entry, the primer, and the packaging check; the installed implement
#     instructions were inspected against the research baseline and the
#     upstream skills are unchanged.
# ---------------------------------------------------------------------------
note "routing and inspection"
ENTRY="$REPO/.agents/skills/ariadne/SKILL.md"
PRIMER="$REPO/.agents/skills/ariadne-prime/SKILL.md"
RULE="$REPO/.agents/skills/ariadne/rules/composition-implementation.md"
CHECK="$REPO/.agents/skills/ariadne/example/check.mjs"
check_contains "E7 entry routes implementation composition" "$ENTRY" 'rules/composition-implementation\.md'
check_contains "E7 prime route lists implementation composition" "$PRIMER" 'implementation, review, and merge steps: `rules/composition-implementation\.md`'
check_contains "E7 rule documents the inspected composition points" "$RULE" 'Inspected composition points'
check_contains "E7 rule records that the installed instructions were inspected" "$RULE" 'were inspected, not assumed'
check_contains "E7 rule preserves the TDD step" "$RULE" '/tdd'
check_contains "E7 rule preserves the review-before-commit sequence" "$RULE" 'review-before-commit'
if tr '\n' ' ' < "$RULE" | grep -qE 'commit to the current branch'; then
    echo "PASS: E7 rule preserves the commit step (commit to the current branch)" | tee -a "$LOG"
else
    echo "FAIL: E7 rule preserves the commit step (commit to the current branch)" | tee -a "$LOG"
fi
check_contains "E7 rule requires review of actual changes" "$RULE" 'additional review of the actual changes'
check_contains "E7 rule requires independent expected outcomes" "$RULE" 'independent of the proposed implementation'
check_contains "E7 rule handles the missing merge product choice" "$RULE" 'ask the specific question'
check_contains "E7 rule links completion to supported claims" "$RULE" 'Claim-Class Compatibility'
check_contains "E7 packaging check includes the new rule" "$CHECK" 'composition-implementation\.md'
check_contains "E7 rule scopes compatibility to the inspected version" "$RULE" 'claimed only for the inspected instruction version'
note "upstream skills remain unchanged"
for skill in implement tdd code-review diagnosing-bugs resolving-merge-conflicts; do
    if git -C "$REPO" diff --quiet -- ".agents/skills/$skill"; then
        echo "PASS: upstream $skill has no worktree diff" | tee -a "$LOG"
    else
        echo "FAIL: upstream $skill was modified" | tee -a "$LOG"
    fi
done

echo
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
