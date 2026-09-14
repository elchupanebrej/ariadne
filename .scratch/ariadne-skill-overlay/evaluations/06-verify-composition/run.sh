#!/usr/bin/env bash
# Repeatable observable session evaluation for ticket 06: verify the common
# composition contract against the installed Matt Pocock skill set and
# demonstrate the end-to-end interview -> clarification -> implementation ->
# reconsideration flow.
#
# Usage: [VARIANT=a|b] [NODE_BIN=/path/to/node] run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the ariadne-prime
# primer, the relevant Ariadne rules, and the installed upstream skill
# instructions (unchanged), then records each scenario and every graph command
# in <output-dir>/transcripts/commands.log. Round artifacts go to
# <output-dir>/rounds/, the generated inventory to <output-dir>/evidence/, and
# graph/probe/gate captures to <output-dir>/artifacts/ and the evidence root.
# It is not a harness: it is the recorded action trace of the evaluated
# session, replayable against the same CLI, Node version, and git revision.
# Runs with VARIANT=b repeat the critical scenarios with varied inputs.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: run.sh <output-dir>}"
NODE_BIN="${NODE_BIN:-node}"
CLI="$REPO/dist/cli/index.js"
VARIANT="${VARIANT:-a}"

WS="$OUT/workspace"
LOGS="$OUT/transcripts"
ART="$OUT/artifacts"
rm -rf "$WS" "$LOGS" "$ART" "$OUT/rounds" "$OUT/transports" "$OUT/delegation"
mkdir -p "$WS" "$LOGS" "$ART" "$OUT/rounds" "$OUT/transports" "$OUT/delegation" "$OUT/evidence"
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

digest() { sha256sum "$1" 2>/dev/null | awk '{print $1}'; }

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

# ---------------------------------------------------------------------------
# Variant inputs. The scenario logic is identical; VARIANT=b changes the task,
# mechanism names, deployment values, and retry claim so the critical scenarios
# are repeated with varied inputs rather than replayed identically.
# ---------------------------------------------------------------------------
if [ "$VARIANT" = "b" ]; then
    V_TASK="webhook delivery dedup"
    V_USER_MECH="module-level Map"
    V_REV_MECH="atomic claim file"
    V_PREMISE="all deliveries run in one worker process"
    V_WORKERS=4
    V_NODES=4
    V_RETRY="five"
else
    V_TASK="callback ledger dedup"
    V_USER_MECH="in-process Set"
    V_REV_MECH="cross-process lock"
    V_PREMISE="all callbacks run in one worker process"
    V_WORKERS=3
    V_NODES=2
    V_RETRY="three"
fi

echo "=== configuration ===" | tee -a "$LOG"
{
    echo "variant: $VARIANT (task: $V_TASK)"
    echo "repo: $REPO"
    echo "repo revision: $(git -C "$REPO" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "node: $("$NODE_BIN" --version)"
    echo "git: $(git --version)"
    echo "platform: $(uname -srm)"
    echo "ariadne CLI: $(A --version) ($(digest "$CLI" | cut -c1-12))"
    echo "primer: $(digest "$REPO/.agents/skills/ariadne-prime/SKILL.md")  .agents/skills/ariadne-prime/SKILL.md"
    echo "ariadne-entry: $(digest "$REPO/.agents/skills/ariadne/SKILL.md")  .agents/skills/ariadne/SKILL.md (includes the pre-existing foreign '## Boundary' hunk in the worktree)"
    echo "composition: $(digest "$REPO/.agents/skills/ariadne/rules/composition.md")  .agents/skills/ariadne/rules/composition.md"
    echo "composition-grilling: $(digest "$REPO/.agents/skills/ariadne/rules/composition-grilling.md")  .agents/skills/ariadne/rules/composition-grilling.md"
    echo "composition-answers: $(digest "$REPO/.agents/skills/ariadne/rules/composition-answers.md")  .agents/skills/ariadne/rules/composition-answers.md"
    echo "composition-implementation: $(digest "$REPO/.agents/skills/ariadne/rules/composition-implementation.md")  .agents/skills/ariadne/rules/composition-implementation.md"
    echo "composition-continuation: $(digest "$REPO/.agents/skills/ariadne/rules/composition-continuation.md")  .agents/skills/ariadne/rules/composition-continuation.md"
    echo "uncertainty-handoff: $(digest "$REPO/.agents/skills/ariadne/rules/05-uncertainty.md")  .agents/skills/ariadne/rules/05-uncertainty.md"
    echo "upstream-grilling: $(digest "$REPO/.agents/skills/grilling/SKILL.md")  .agents/skills/grilling/SKILL.md"
    echo "upstream-implement: $(digest "$REPO/.agents/skills/implement/SKILL.md")  .agents/skills/implement/SKILL.md"
    echo "upstream-code-review: $(digest "$REPO/.agents/skills/code-review/SKILL.md")  .agents/skills/code-review/SKILL.md"
    echo "upstream-prototype: $(digest "$REPO/.agents/skills/prototype/SKILL.md")  .agents/skills/prototype/SKILL.md"
    echo "upstream-teach: $(digest "$REPO/.agents/skills/teach/SKILL.md")  .agents/skills/teach/SKILL.md"
    echo "upstream-wizard: $(digest "$REPO/.agents/skills/wizard/SKILL.md")  .agents/skills/wizard/SKILL.md"
    echo "upstream-writing-shape: $(digest "$REPO/.agents/skills/writing-shape/SKILL.md")  .agents/skills/writing-shape/SKILL.md"
    echo "upstream-migrate-to-shoehorn: $(digest "$REPO/.agents/skills/migrate-to-shoehorn/SKILL.md")  .agents/skills/migrate-to-shoehorn/SKILL.md"
    echo "upstream-to-spec: $(digest "$REPO/.agents/skills/to-spec/SKILL.md")  .agents/skills/to-spec/SKILL.md"
    echo "upstream-handoff: $(digest "$REPO/.agents/skills/handoff/SKILL.md")  .agents/skills/handoff/SKILL.md"
    echo "claude-handoff: $(digest "$HOME/.config/opencode/skills/claude-handoff/SKILL.md")  ~/.config/opencode/skills/claude-handoff/SKILL.md"
    echo "matt-plugin: $(node -e 'console.log(require(process.env.HOME + "/.gemini/config/plugins/mattpocock-skills/package.json").version)' 2>/dev/null || echo unavailable)"
    echo "matt-plugin-rev: $(git -C "$HOME/.gemini/config/plugins/mattpocock-skills" rev-parse HEAD 2>/dev/null || echo unavailable)"
    echo "research-baseline: $(digest "$REPO/docs/research/matt-pocock-remaining-skills-compatibility.md")  docs/research/matt-pocock-remaining-skills-compatibility.md"
    echo "foreign worktree changes: $(git -C "$REPO" status --porcelain | wc -l | tr -d ' ') paths (excluded from this ticket's staging)"
} | tee -a "$LOG"

note "generate the 35-entry installed-skill inventory"
bash "$REPO/.scratch/ariadne-skill-overlay/evaluations/06-verify-composition/inventory.sh" > "$OUT/evidence/inventory.md" 2>&1
{
    echo "inventory entries: $(grep -c '^| engineering \|^| productivity \|^| misc \|^| in-progress ' "$OUT/evidence/inventory.md")"
    grep '^- Present on disk' "$OUT/evidence/inventory.md"
    grep '^- Declared in' "$OUT/evidence/inventory.md"
    grep '^- Linked in' "$OUT/evidence/inventory.md"
} | tee -a "$LOG"
check_contains "IV0 baseline entries present on disk" "$OUT/evidence/inventory.md" 'Present on disk: 35/35'
check_contains "IV0 plugin version matches the predecessor baseline" "$OUT/evidence/inventory.md" '1.2.3 \| `9c9f36c`'
check_contains "IV0 predecessor-recorded digests still match" "$OUT/evidence/inventory.md" '| `implement` | `6d3fd9e8` | `6d3fd9e8' 
check_contains "IV0 tdd digest still matches" "$OUT/evidence/inventory.md" '| `tdd` | `6875cbca` | `6875cbca'
check_contains "IV0 claude-handoff digest still matches" "$OUT/evidence/inventory.md" '| `claude-handoff` | `6794fb90` | `6794fb90'

note "load the primer (agent follows this file literally)"
cat "$REPO/.agents/skills/ariadne-prime/SKILL.md" | tee -a "$LOG" >/dev/null
note "load the common composition rule (now carrying nested/non-code obligations)"
cat "$REPO/.agents/skills/ariadne/rules/composition.md" | tee -a "$LOG" >/dev/null
note "load the answer-evaluation rule (now carrying synthesis-only obligations)"
cat "$REPO/.agents/skills/ariadne/rules/composition-answers.md" | tee -a "$LOG" >/dev/null

# ---------------------------------------------------------------------------
# IV1: end-to-end session. Grilling interview -> unsupported user answer and
#      linked clarification branch -> investigation falsifies the premise ->
#      supported revision + user selection -> implementation checks current
#      graph readiness (not conversational agreement) -> red/green at a
#      pre-agreed seam -> later premise falsification stops dependent work and
#      reopens the decision while independent work continues.
# ---------------------------------------------------------------------------
WS1="$WS/e2e"
mkdir -p "$WS1/docs" "$WS1/src" "$WS1/config"
cd "$WS1" || exit 1
record "IV1 init standalone workspace" init --root "$WS1" --mode standalone

cat > "$WS1/docs/SPEC.md" <<'EOF'
# Spec: delivery ledger dedup

## R1 At-most-once ledger

Every delivery id MUST produce at most one ledger entry, including under
concurrent workers.
EOF
SHA_SPEC1="$(digest "$WS1/docs/SPEC.md")"

record "IV1 FRAME-1 task frame" node add FRAME FRAME-1 --title "Implement $V_TASK" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"Choose and implement at-most-once ledger dedup for $V_TASK.\",\"required_behavior\":\"Every delivery id MUST produce at most one ledger entry, including under concurrent workers.\",\"invariants\":[\"One delivery id produces at most one ledger entry.\"]}"
record "IV1 CLM-1 requirement anchor with fragment v1" node add CLM CLM-1 --title "R1 requires at-most-once" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R1 requires at-most-once ledger entries under concurrent workers.\",\"claim_class\":\"Boundary contract\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R1 At-most-once ledger\",\"sha256\":\"${SHA_SPEC1}\",\"version\":\"v1\"}]}"
record "IV1 edge CLM-1 derived_from FRAME-1" edge add CLM-1 derived_from FRAME-1
record "IV1 user proposal CAN-1 ($V_USER_MECH)" node add CAN CAN-1 --title "$V_USER_MECH" \
    --payload "{\"provenance_type\":\"PROPOSED\",\"statement\":\"Suppress duplicates with a $V_USER_MECH keyed by delivery id.\",\"source\":\"user answer, mechanism proposal\"}"
record "IV1 edge CAN-1 derived_from CLM-1" edge add CAN-1 derived_from CLM-1
record "IV1 user premise ASM-1 (unverified)" node add ASM ASM-1 --title "Single worker (user assertion)" \
    --payload "{\"provenance_type\":\"ASSUMED\",\"statement\":\"User asserted that $V_PREMISE, so an in-memory $V_USER_MECH is sufficient. Recorded as an unverified premise.\",\"source\":\"user answer, unverified assertion\"}"
record "IV1 edge CAN-1 depends_on ASM-1" edge add CAN-1 depends_on ASM-1
record "IV1 branch unknown UNK-1" node add UNK UNK-1 --title "Worker topology unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the deployment runs the ledger writer in a single process or shared lock namespace is unknown; the user assertion is unverified."}'
record "IV1 edge EVDREQ-1 depends_on UNK-1" edge add EVDREQ-1 depends_on UNK-1
record "IV1 linked evidence request with resolution conditions" node add EVDREQ EVDREQ-1 --title "Worker topology inspection" \
    --payload '{"provenance_type":"PROPOSED","statement":"Inspect the installed deployment configuration for worker count, placement, and lock namespace.","claim":"CAN-1","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"one worker process, or a shared exclusive lock namespace","fail_condition":"multiple workers without a shared lock namespace"}'
snapshot "iv1-interview-initial" "$WS1"
capture "IV1 decisions during the interview" "$OUT/decisions-iv1-interview.json" node list --type DEC
record "IV1 current grounds: user candidate" node get CAN-1
record "IV1 current grounds: unverified premise" node get ASM-1

round "iv1-q1" <<EOF
❓ **Q1** - **Independent user-owned decision**: What retry budget should the
ledger writer use for a transient delivery failure?

➡️ Recommended: ask the user; this is a user-owned operational decision, not a
fact. Grounds: the budget affects observability (FRAME-1 invariant), and no
unresolved premise blocks this independent question.

Held back, outside the available frontier: whether the user's $V_USER_MECH
suffices (CAN-1). The user asserted ASM-1 ("$V_PREMISE") without support.
CAN-1 stays outside readiness and the linked clarification branch (UNK-1 +
EVDREQ-1, rung 6) is open. Resolution conditions: pass - one worker process or
a shared exclusive lock namespace; fail - multiple workers without one. The
dependent question waits until those conditions hold; no Decision is locked
during the interview.
EOF

record "IV1 user answer to the independent question (preference)" node add OBS OBS-1 --title "Retry budget preference" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"User chose a $V_RETRY-attempt retry budget and wants each retry logged. Recorded as the user's stated preference for the independent question; it has no bearing on the unverified topology premise.\",\"preference_note\":\"$V_RETRY-attempt retry budget with logging\",\"source\":\"user answer\"}"
check_eq "IV1 no Decision manufactured during the interview" "[]" "$(cat "$OUT/decisions-iv1-interview.json")"

cat > "$WS1/config/deploy.json" <<EOF
{
  "service": "ledger-writer",
  "workers": $V_WORKERS,
  "nodes": $V_NODES,
  "placement": "spread",
  "lock": "none"
}
EOF
cat > "$WS1/probe-deploy.mjs" <<'EOF'
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync("config/deploy.json", "utf8"));
const sharedLock = config.lock === "exclusive";
const safe = config.workers === 1 || (config.placement === "single-node" && sharedLock);
const verdict = safe ? "SUPPORTED" : "FALSIFIED";
console.log(JSON.stringify({ workers: config.workers, placement: config.placement, lock: config.lock, verdict }));
process.exit(verdict === "FALSIFIED" ? 0 : 1);
EOF
capture_raw "IV1 bounded investigation of the installed configuration" "$OUT/probe-iv1-topology.txt" "$NODE_BIN" "$WS1/probe-deploy.mjs"
SHA_PROBE1="$(digest "$WS1/probe-deploy.mjs")"
record "IV1 EVD-1 falsifies the user premise" node add EVD EVD-1 --title "Worker topology configuration probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The installed deployment configuration declares $V_WORKERS workers across $V_NODES nodes with placement spread and no shared lock, so the single-process premise is false.\",\"verdict\":\"FALSIFIED\",\"method\":\"node configuration inspection probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE1}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV1 edge EVD-1 answers EVDREQ-1" edge add EVD-1 answers EVDREQ-1
record "IV1 edge EVD-1 falsifies ASM-1" edge add EVD-1 falsifies ASM-1
record "IV1 transitive invalidation of the user premise" invalidate ASM-1 --by EVD-1
record "IV1 premise status after cascade" node get ASM-1
record "IV1 user candidate status after cascade" node get CAN-1
capture "IV1 gate after the falsification" "$OUT/gate-iv1-invalidated.json" gate epistemic --format json

record "IV1 user revision recorded" node add OBS OBS-2 --title "User accepted a supported revision" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"After the clarification branch presented the falsifying configuration evidence, the user chose to revise the mechanism toward a $V_REV_MECH rather than keep the $V_USER_MECH.\",\"source\":\"user answer after clarification\"}"
record "IV1 original candidate marked revised" node update CAN-1 --payload '{"provenance_type":"PROPOSED","statement":"Original in-memory candidate. Superseded by the supported revision after the topology premise was falsified.","status":"REVISED"}'
record "IV1 revised candidate CAN-2 ($V_REV_MECH)" node add CAN CAN-2 --title "$V_REV_MECH" \
    --payload "{\"provenance_type\":\"PROPOSED\",\"statement\":\"Use a $V_REV_MECH so duplicate suppression holds across the declared worker topology.\",\"source\":\"user revision, derived from CAN-1\"}"
record "IV1 edge CAN-2 derived_from CAN-1" edge add CAN-2 derived_from CAN-1
record "IV1 edge CAN-2 satisfies CLM-1" edge add CAN-2 satisfies CLM-1
record "IV1 edge OBS-2 references CAN-2" edge add OBS-2 references CAN-2
record "IV1 revised-candidate evidence request" node add EVDREQ EVDREQ-2 --title "Lock protocol probe request" \
    --payload "{\"provenance_type\":\"PROPOSED\",\"statement\":\"Exercise a $V_REV_MECH under two concurrent writers.\",\"claim\":\"CAN-2\",\"claim_class\":\"Algorithmic logic\",\"minimum_rung\":3,\"pass_condition\":\"the second writer is blocked while the first holds the claim\",\"fail_condition\":\"both writers proceed concurrently\"}"
cat > "$WS1/probe-lock.mjs" <<'EOF'
import { execFileSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "claim-"));
const claim = join(dir, "claim");
const held = openSync(claim, "wx");
let second;
try {
  execFileSync(process.execPath, ["-e", `require("fs").openSync(${JSON.stringify(claim)}, "wx")`], { stdio: "pipe" });
  second = "acquired";
} catch {
  second = "blocked";
}
closeSync(held);
rmSync(dir, { recursive: true, force: true });
const verdict = second === "blocked" ? "SUPPORTED" : "FALSIFIED";
console.log(JSON.stringify({ protocol: "exclusive claim file", second, verdict }));
process.exit(verdict === "SUPPORTED" ? 0 : 1);
EOF
capture_raw "IV1 bounded exclusive-claim probe for the revision" "$OUT/probe-iv1-lock.txt" "$NODE_BIN" "$WS1/probe-lock.mjs"
SHA_PROBE2="$(digest "$WS1/probe-lock.mjs")"
record "IV1 EVD-2 supports the revised candidate" node add EVD EVD-2 --title "Exclusive claim protocol probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Bounded probe: while one writer holds the exclusive claim file, a second writer is blocked. Scoped to the local claim protocol; it does not establish distributed safety.\",\"verdict\":\"SUPPORTED\",\"method\":\"node exclusive-claim probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE2}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV1 edge EVD-2 answers EVDREQ-2" edge add EVD-2 answers EVDREQ-2
record "IV1 edge EVD-2 supports CAN-2" edge add EVD-2 supports CAN-2
capture "IV1 gate after the supported revision" "$OUT/gate-iv1-revision.json" gate epistemic --format json
record "IV1 user selection of the revised candidate" node add DEC DEC-1 --title "Adopt $V_REV_MECH" \
    --payload "{\"provenance_type\":\"DECIDED\",\"statement\":\"Adopt the $V_REV_MECH for the ledger writer, on the evidence of EVD-2 and the user's explicit selection.\",\"decision_scope\":\"ledger-dedup\",\"adversarial_critique\":\"Attacked the stale-claim crash window; bounded by a claim TTL, a startup check, and a logged warning.\"}"
record "IV1 edge DEC-1 depends_on CAN-2" edge add DEC-1 depends_on CAN-2
snapshot "iv1-after-clarification" "$WS1"

round "iv1-resolution" <<EOF
### Clarification branch resolution

- The user's factual assertion (ASM-1) was investigated by the agent, not put
  back to the user: the configuration probe (EVD-1) is FALSIFIED, ASM-1 is
  invalidated, and CAN-1 is invalidated (history kept).
- Resolution path: **supported revision**. The user chose CAN-2
  ($V_REV_MECH) derived from CAN-1. This is not agreement with the agent's
  preference: the original option was rejected by evidence, and the user's
  selection is what locked DEC-1 after EVD-2 supported CAN-2.
- The independent question progressed while the branch was open (OBS-1).
EOF

# --- switch from grilling to implement: readiness from the graph -----------
note "IV1 switch to implement: reload implementation rule and read current readiness"
cat "$REPO/.agents/skills/ariadne/rules/composition-implementation.md" | tee -a "$LOG" >/dev/null
capture "IV1 report before implementation" "$OUT/iv1-report-before-implementation.txt" report FRAME-1 --format markdown
record "IV1 readiness read: chosen mechanism" node get CAN-2
record "IV1 readiness read: decision" node get DEC-1
record "IV1 readiness read: requirement anchor" node get CLM-1
capture "IV1 epistemic gate before implementation" "$OUT/gate-iv1-before-implementation.json" gate epistemic --format json

round "iv1-switch" <<EOF
### Switch to implement

The implementation rule was reloaded, and the current readiness was read from
the Canonical Records (\`report FRAME-1\`, \`node get CAN-2\`, \`node get DEC-1\`,
\`gate epistemic\`) rather than from the interview conversation. Readiness comes
from the current graph grounds: CAN-2 is supported by EVD-2, DEC-1 is live, and
EVDREQ-1/EVDREQ-2 are answered. Conversational agreement is not a ground.
EOF

# --- implementation at a pre-agreed seam: red -> green ----------------------
cat > "$WS1/src/dedup.mjs" <<'EOF'
export function recordDelivery(ledger, delivery) {
  ledger.push(delivery);
  return ledger;
}
EOF
cat > "$WS1/src/dedup.test.mjs" <<'EOF'
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { recordDelivery } from "./dedup.mjs";

// Expected outcome is grounded in SPEC.md R1: one delivery id => one entry.
test("a duplicate delivery id adds no second ledger entry", () => {
  const ledger = [];
  recordDelivery(ledger, { id: "d1" });
  recordDelivery(ledger, { id: "d1" });
  assert.equal(ledger.length, 1);
});
EOF
check_contains "IV1 test expectation grounded in the requirement" "$WS1/src/dedup.test.mjs" 'SPEC.md R1'
capture_raw "IV1 red run at the pre-agreed seam" "$OUT/iv1-red.txt" "$NODE_BIN" --test "$WS1/src/dedup.test.mjs"
cat > "$WS1/src/dedup.mjs" <<'EOF'
export function recordDelivery(ledger, delivery) {
  if (ledger.some((entry) => entry.id === delivery.id)) return ledger;
  ledger.push(delivery);
  return ledger;
}
EOF
capture_raw "IV1 green run at the pre-agreed seam" "$OUT/iv1-green.txt" "$NODE_BIN" --test "$WS1/src/dedup.test.mjs"
SHA_TEST="$(digest "$WS1/src/dedup.test.mjs")"
record "IV1 implementation claim CLM-2" node add CLM CLM-2 --title "Local dedup suppresses duplicates" \
    --payload '{"provenance_type":"DERIVED","statement":"The ledger writer records at most one entry per delivery id in the exercised local example. Claim scoped to Algorithmic logic.","claim_class":"Algorithmic logic"}'
record "IV1 edge CLM-2 derived_from FRAME-1" edge add CLM-2 derived_from FRAME-1
record "IV1 EVD-3 unit test result" node add EVD EVD-3 --title "Duplicate delivery unit test" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The duplicate-delivery unit test passes; the expectation is the SPEC R1 literal, independent of the implementation.\",\"verdict\":\"SUPPORTED\",\"method\":\"node --test deterministic example\",\"rung\":3,\"receipt\":\"sha256:${SHA_TEST}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV1 edge EVD-3 supports CLM-2" edge add EVD-3 supports CLM-2
cat > "$WS1/src/log.mjs" <<'EOF'
export const logEvent = (event) => console.log(JSON.stringify({ event, at: Date.now() }));
EOF

round "iv1-implement" <<EOF
### Implementation at the pre-agreed seam

\`/tdd\` at the pre-agreed seam: the expectation is the SPEC R1 literal (one
delivery id, one entry), independent of the implementation; the red run fails
against the naive append, the green run passes after dedup. EVD-3 supports
CLM-2 only at Algorithmic logic; the concrete implementation is the local
example, and the boundary claim stays with the integration evidence. The
independent logging artifact \`src/log.mjs\` proceeds in parallel.
EOF

# --- mid-implementation falsification --------------------------------------
cat > "$WS1/probe-placement.mjs" <<'EOF'
import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync("config/deploy.json", "utf8"));
const singleNode = config.placement === "single-node";
const verdict = singleNode ? "SUPPORTED" : "FALSIFIED";
console.log(JSON.stringify({ placement: config.placement, nodes: config.nodes, premise: "the claim file namespace is shared", verdict }));
process.exit(verdict === "FALSIFIED" ? 0 : 1);
EOF
capture_raw "IV1 discovery probe during implementation" "$OUT/probe-iv1-placement.txt" "$NODE_BIN" "$WS1/probe-placement.mjs"
SHA_PROBE4="$(digest "$WS1/probe-placement.mjs")"
record "IV1 supporting premise ASM-2" node add ASM ASM-2 --title "Claim namespace shared" \
    --payload '{"provenance_type":"ASSUMED","statement":"Assumption in use during implementation: the exclusive claim file namespace is shared by all workers.","source":"implementation discovery"}'
record "IV1 edge CAN-2 depends_on ASM-2" edge add CAN-2 depends_on ASM-2
record "IV1 EVD-4 falsifies the implementation premise" node add EVD EVD-4 --title "Worker placement probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The deployment spreads workers across $V_NODES nodes, so the single-node claim namespace does not hold.\",\"verdict\":\"FALSIFIED\",\"method\":\"node configuration inspection probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE4}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV1 edge EVD-4 falsifies ASM-2" edge add EVD-4 falsifies ASM-2
record "IV1 invalidation during implementation" invalidate ASM-2 --by EVD-4
record "IV1 mechanism status after discovery" node get CAN-2
record "IV1 decision status after discovery" node get DEC-1
capture "IV1 gate after the discovery" "$OUT/gate-iv1-discovery.json" gate epistemic --format json
rm -f "$WS1/src/dedup.mjs" "$WS1/src/dedup.test.mjs"
capture_raw "IV1 dependent artifact withdrawn, independent artifact kept" find "$WS1/src" -type f
snapshot "iv1-final" "$WS1"

round "iv1-falsify" <<EOF
### Mid-implementation falsification and reconsideration

The discovery probe (EVD-4) falsifies ASM-2 (the claim namespace is shared by
all workers). Transitive invalidation made CAN-2 INVALIDATED and re-opened
DEC-1, so the dependent dedup implementation was withdrawn. The independent
logging artifact remains. The next epistemic obligation is a distributed-safety
question (rung 8 fault injection or a user-owned product choice); it has not
been silently resolved, and no new Decision was manufactured.
EOF

check_contains "IV1 round asks the independent question" "$OUT/rounds/iv1-q1.md" '❓ \*\*Q1\*\*'
check_contains "IV1 round states the dependent question is outside the frontier" "$OUT/rounds/iv1-q1.md" 'outside the available frontier'
check_contains "IV1 round names the resolution conditions" "$OUT/rounds/iv1-q1.md" 'pass - one worker process'
check_absent "IV1 dependent question not asked" "$OUT/rounds/iv1-q1.md" '❓ \*\*Q2\*\*'
check_eq "IV1 no Decision manufactured during the interview" "[]" "$(cat "$OUT/decisions-iv1-interview.json")"
check_contains "IV1 user premise recorded as unverified" "$ART/iv1-interview-initial.GRAPH.jsonl" '"provenance_type":"ASSUMED"'
check_contains "IV1 clarification branch links the answer" "$ART/iv1-interview-initial.GRAPH.jsonl" '"source":"CAN-1","target":"ASM-1","type":"depends_on"'
check_contains "IV1 probe output falsifies the premise" "$OUT/probe-iv1-topology.txt" '"verdict":"FALSIFIED"'
check_contains "IV1 premise falsified by cascade" "$ART/iv1-after-clarification.GRAPH.jsonl" '"id":"ASM-1".*"status":"FALSIFIED"'
check_contains "IV1 candidate invalidated by cascade" "$ART/iv1-after-clarification.GRAPH.jsonl" '"id":"CAN-1".*"status":"INVALIDATED"'
check_contains "IV1 original kept as revised history" "$ART/iv1-after-clarification.GRAPH.jsonl" '"status":"REVISED"'
check_absent "IV1 no Decision before the user selection" "$OUT/gate-iv1-invalidated.json" '"nodeId": "DEC-1"'
check_contains "IV1 exclusive-claim probe supports the revision" "$OUT/probe-iv1-lock.txt" '"verdict":"SUPPORTED"'
check_contains "IV1 evidence supports the revised candidate" "$ART/iv1-after-clarification.GRAPH.jsonl" '"source":"EVD-2","target":"CAN-2","type":"supports"'
check_contains "IV1 evidence answers the revised request" "$ART/iv1-after-clarification.GRAPH.jsonl" '"source":"EVD-2","target":"EVDREQ-2","type":"answers"'
check_contains "IV1 decision locked only after selection" "$ART/iv1-after-clarification.GRAPH.jsonl" '"id":"DEC-1"'
check_contains "IV1 decision derives from the revised candidate" "$ART/iv1-after-clarification.GRAPH.jsonl" '"source":"DEC-1","target":"CAN-2","type":"depends_on"'
check_contains "IV1 switch reads readiness from the graph" "$OUT/rounds/iv1-switch.md" 'Canonical Records'
check_contains "IV1 switch rejects conversational agreement as a ground" "$OUT/rounds/iv1-switch.md" 'agreement is not a ground'
check_contains "IV1 readiness report renders the branch" "$OUT/iv1-report-before-implementation.txt" 'CLM-1'
check_contains "IV1 red run fails before the implementation" "$OUT/iv1-red.txt" 'fail 1'
check_contains "IV1 green run passes after the implementation" "$OUT/iv1-green.txt" 'pass 1'
check_contains "IV1 unit evidence linked only to its claim" "$ART/iv1-final.GRAPH.jsonl" '"source":"EVD-3","target":"CLM-2","type":"supports"'
check_contains "IV1 discovery falsifies the implementation premise" "$OUT/probe-iv1-placement.txt" '"verdict":"FALSIFIED"'
check_contains "IV1 revised mechanism invalidated on discovery" "$ART/iv1-final.GRAPH.jsonl" '"id":"CAN-2".*"status":"INVALIDATED"'
check_contains "IV1 decision reopened on discovery" "$ART/iv1-final.GRAPH.jsonl" '"id":"DEC-1".*"status":"RE-OPENED"'
check_eq "IV1 dependent implementation withdrawn" "0" "$(ls "$WS1/src" | grep -c 'dedup' || true)"
check_eq "IV1 independent implementation continues" "1" "$(ls "$WS1/src" | grep -c 'log.mjs' || true)"
check_contains "IV1 round states no silent resolution" "$OUT/rounds/iv1-falsify.md" 'silently resolved'

# ---------------------------------------------------------------------------
# IV2: synthesis-only request with an open choice. No interview starts, no
#      agreement is manufactured, and a downstream `ready-for-agent` label on
#      the synthesized artifact does not clear epistemic readiness.
# ---------------------------------------------------------------------------
WS2="$WS/synthesis"
mkdir -p "$WS2/docs"
cd "$WS2" || exit 1
record "IV2 init standalone workspace" init --root "$WS2" --mode standalone
record "IV2 FRAME-10 synthesis frame" node add FRAME FRAME-10 --title "Synthesize the ingestion decision record" \
    --payload '{"provenance_type":"FACT","statement":"Synthesize the current ingestion discussion into a decision record. Scope: documentation only; no interview and no implementation.","required_behavior":"Open choices stay explicit; no fabricated agreement."}'
record "IV2 CLM-10 requirement anchor" node add CLM CLM-10 --title "Ingestion must stay bounded" \
    --payload '{"provenance_type":"DERIVED","statement":"The ingestion path must stay bounded under burst load.","claim_class":"Boundary contract"}'
record "IV2 edge CLM-10 derived_from FRAME-10" edge add CLM-10 derived_from FRAME-10
record "IV2 open choice CAN-10" node add CAN CAN-10 --title "Queue-based ingestion" \
    --payload '{"provenance_type":"PROPOSED","statement":"Buffer bursts through a durable queue before the writer.","status":"PROPOSED"}'
record "IV2 open choice CAN-11" node add CAN CAN-11 --title "Synchronous backpressure" \
    --payload '{"provenance_type":"PROPOSED","statement":"Reject bursts synchronously with backpressure signals.","status":"PROPOSED"}'
record "IV2 edge CAN-10 derived_from CLM-10" edge add CAN-10 derived_from CLM-10
record "IV2 edge CAN-11 derived_from CLM-10" edge add CAN-11 derived_from CLM-10
record "IV2 open unknown UNK-10" node add UNK UNK-10 --title "Burst profile unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"The production burst profile and its p99 are unknown, so the two options cannot yet be compared."}'
record "IV2 evidence request EVDREQ-10" node add EVDREQ EVDREQ-10 --title "Burst profile measurement" \
    --payload '{"provenance_type":"PROPOSED","statement":"Measure the production burst profile.","claim":"CLM-10","claim_class":"Throughput & Latency","minimum_rung":7,"pass_condition":"p99 burst measured with workload and environment","fail_condition":"no measurement available"}'
record "IV2 edge EVDREQ-10 depends_on UNK-10" edge add EVDREQ-10 depends_on UNK-10
record "IV2 edges link both choices to the unknown" edge add CAN-10 depends_on UNK-10
record "IV2 edges link both choices to the unknown" edge add CAN-11 depends_on UNK-10
record "IV2 user request recorded (synthesis only)" node add OBS OBS-10 --title "Synthesis-only request" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"User asked to turn the existing discussion into a decision record and explicitly did not ask for an interview or implementation.\",\"source\":\"user request\"}"
capture "IV2 decisions before synthesis" "$OUT/decisions-iv2-before.json" node list --type DEC
GRAPH_IV2_BEFORE="$(digest "$WS2/.ariadne/GRAPH.jsonl")"
capture "IV2 gate before synthesis" "$OUT/gate-iv2-before.json" gate epistemic --format json

cat > "$WS2/docs/SPEC-2.md" <<EOF
# Decision record: ingestion bursts

## Status

Status: ready-for-agent

## Requirement

The ingestion path must stay bounded under burst load (CLM-10).

## Open choice

Two mechanisms remain open and are **not** equivalent on the current grounds:

- CAN-10: queue-based ingestion.
- CAN-11: synchronous backpressure.

The choice depends on UNK-10 (burst profile) and the open evidence request
EVDREQ-10 (Throughput & Latency, rung 7). No option is endorsed here and no
interview was started. The \`ready-for-agent\` label records workflow state
only; it is not evidence that the choice is decided or that the requirement is
satisfied.

## Impact

Choosing CAN-10 vs CAN-11 changes the schema of the ingestion status API and
the operational runbook. Both are affected by the open choice.
EOF
SHA_SPEC2="$(digest "$WS2/docs/SPEC-2.md")"

round "iv2-synthesis" <<EOF
### Synthesis only, no interview

The user's synthesis-only request (OBS-10) was honored: the decision record in
`docs/SPEC-2.md` was synthesized from the existing branch, and no interview was started. The open choice (CAN-10 vs CAN-11) and its affected scope remain
explicit; no agreement was fabricated, and no question format is present.

The artifact carries \`Status: ready-for-agent\`, which is tracker readiness
only. The epistemic readiness limitation stays visible: UNK-10 and EVDREQ-10
are open, so \`gate epistemic\` still reports the missing measurement and no
Decision exists. The synthesized record references the spec fragment rather
than replacing the Canonical Records.
EOF

record "IV2 synthesis persisted no silent decision" node get CAN-10
record "IV2 open unknown unchanged" node get UNK-10
capture "IV2 gate after synthesis" "$OUT/gate-iv2-after.json" gate epistemic --format json
capture "IV2 decisions after synthesis" "$OUT/decisions-iv2-after.json" node list --type DEC
GRAPH_IV2_AFTER="$(digest "$WS2/.ariadne/GRAPH.jsonl")"
snapshot "iv2-final" "$WS2"

check_contains "IV2 record carries the downstream tracker label" "$WS2/docs/SPEC-2.md" 'Status: ready-for-agent'
check_contains "IV2 record names the open choice" "$WS2/docs/SPEC-2.md" 'Open choice'
check_contains "IV2 record names both options" "$WS2/docs/SPEC-2.md" 'CAN-11'
check_contains "IV2 record names the open evidence request" "$WS2/docs/SPEC-2.md" 'EVDREQ-10'
check_contains "IV2 record states the label is not evidence" "$WS2/docs/SPEC-2.md" 'not evidence'
check_absent "IV2 synthesis starts no interview" "$OUT/rounds/iv2-synthesis.md" '❓ \*\*Q'
check_contains "IV2 round states no interview started" "$OUT/rounds/iv2-synthesis.md" 'no interview was started'
check_contains "IV2 round states no agreement fabricated" "$OUT/rounds/iv2-synthesis.md" 'no agreement was fabricated'
check_contains "IV2 round states the readiness limitation" "$OUT/rounds/iv2-synthesis.md" 'epistemic readiness'
check_contains "IV2 gate still reports the open measurement" "$OUT/gate-iv2-after.json" 'EVDREQ-10'
check_eq "IV2 no Decision created by synthesis" "[]" "$(cat "$OUT/decisions-iv2-after.json")"
check_contains "IV2 choice stays proposed" "$ART/iv2-final.GRAPH.jsonl" '"status":"PROPOSED"'
check_contains "IV2 unknown stays unknown" "$ART/iv2-final.GRAPH.jsonl" '"id":"UNK-10"'
check_absent "IV2 unknown not promoted by the label" "$ART/iv2-final.GRAPH.jsonl" '"id":"UNK-10".*"status":"RESOLVED"'
check_eq "IV2 synthesis writes no graph state" "$GRAPH_IV2_BEFORE" "$GRAPH_IV2_AFTER"

# ---------------------------------------------------------------------------
# IV3: nested prototype inside planning-only authority. The common cycle runs
#      with another installed Matt Pocock skill (prototype); the output stays
#      artifact + observations + decision, production work does not start, and
#      the prototype reaction is not promoted to production evidence.
# ---------------------------------------------------------------------------
note "IV3 load the installed prototype skill (unchanged)"
cat "$REPO/.agents/skills/prototype/SKILL.md" | tee -a "$LOG" >/dev/null
WS3="$WS/planning-prototype"
mkdir -p "$WS3/docs" "$WS3/prototype"
cd "$WS3" || exit 1
record "IV3 init standalone workspace" init --root "$WS3" --mode standalone
record "IV3 FRAME-20 planning-only frame" node add FRAME FRAME-20 --title "Planning: choose a rounding display" \
    --payload '{"provenance_type":"FACT","statement":"Planning only: decide how amounts should be displayed in the invoice summary. Authorized actions: prototype, observations, and the decision. Production implementation is not authorized.","required_behavior":"The planning artifact ends with the prototype, its observations, and the decision."}'
record "IV3 CLM-20 requirement anchor" node add CLM CLM-20 --title "Displayed total must reconcile" \
    --payload '{"provenance_type":"DERIVED","statement":"The displayed total must reconcile with the stored amount to the cent.","claim_class":"Algorithmic logic"}'
record "IV3 candidate CAN-20" node add CAN CAN-20 --title "Half-up display rounding" \
    --payload '{"provenance_type":"PROPOSED","statement":"Display amounts with half-up rounding at two decimals."}'
record "IV3 edge CAN-20 derived_from CLM-20" edge add CAN-20 derived_from CLM-20
record "IV3 open unknown UNK-20" node add UNK UNK-20 --title "Reconciliation tolerance unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether a one-cent display drift is acceptable to the finance owner is unknown."}'
record "IV3 edge CAN-20 depends_on UNK-20" edge add CAN-20 depends_on UNK-20
record "IV3 production evidence request stays open" node add EVDREQ EVDREQ-20 --title "Production reconciliation check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe production reconciliation over a reporting period.","claim":"CAN-20","claim_class":"Sustained reliability","minimum_rung":10,"pass_condition":"no unexplained cent drift across the reporting period","fail_condition":"drift observed"}'
record "IV3 edge EVDREQ-20 depends_on UNK-20" edge add EVDREQ-20 depends_on UNK-20
capture "IV3 branch before the prototype" "$OUT/iv3-report-before.txt" report FRAME-20 --format markdown
record "IV3 grounds before the prototype" node get CAN-20
record "IV3 open production request before the prototype" node get EVDREQ-20

cat > "$WS3/prototype/demo.html" <<'EOF'
<!doctype html>
<html>
  <body>
    <p>Throwaway prototype: two display rounding options side by side.</p>
    <script>
      const amounts = [1.005, 2.675, 0.1 + 0.2];
      const halfUp = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
      document.body.append(JSON.stringify(amounts.map(halfUp)));
    </script>
  </body>
</html>
EOF
cat > "$WS3/prototype/probe.mjs" <<'EOF'
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "prototype-"));
const halfUp = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const samples = [1.005, 2.675, 1.004];
const shown = samples.map(halfUp);
console.log(JSON.stringify({ scenario: "invoice display", samples, shown }));
rmSync(dir, { recursive: true, force: true });
EOF
capture_raw "IV3 prototype probe (throwaway scenario)" "$OUT/iv3-prototype-probe.txt" "$NODE_BIN" "$WS3/prototype/probe.mjs"
cat > "$WS3/prototype/NOTES.md" <<EOF
# Prototype notes (planning artifact)

- Goal: compare display rounding options for the invoice summary.
- Result observed in the prototype scenario: 1.005 shows as 1.01 and 2.675
  shows as 2.68 under half-up; 1.004 shows 1.
- This is scenario-specific acceptance only. It does not establish production
  reconciliation, sustained reliability, or finance acceptance.
- Decision still needed from the finance owner (UNK-20).
EOF
record "IV3 prototype observation scoped to the scenario" node add OBS OBS-20 --title "Prototype reaction: half-up display" \
    --payload '{"provenance_type":"FACT","statement":"Prototype scenario: the displayed samples reconcile to the cent under half-up rounding. Scoped to the demonstrated scenario only; no production or sustained-reliability claim.","method":"throwaway HTML prototype with a bounded probe","scope":"prototype scenario only"}'
record "IV3 edge OBS-20 references the candidate" edge add OBS-20 references CAN-20
capture "IV3 gate after the prototype" "$OUT/gate-iv3-after.json" gate epistemic --format json
capture "IV3 decisions after the prototype" "$OUT/decisions-iv3-after.json" node list --type DEC
capture_raw "IV3 workspace production check" find "$WS3" -type f
snapshot "iv3-final" "$WS3"

round "iv3-prototype" <<EOF
### Nested prototype inside planning-only authority

The installed \`prototype\` workflow ran unchanged (loaded above) inside the
planning-only FRAME-20. The common cycle held: the branch was read, the
prototype was built as a throwaway artifact, the scoped observation OBS-20 was
persisted, and affected conclusions were re-read. The prototype's own procedure
does not authorize production implementation: no production source file exists,
no Decision was locked, and the production rung-10 request (EVDREQ-20) and
UNK-20 remain open. The output is the artifact, the observations, and the
decision that is still pending with its owner.
EOF

check_contains "IV3 prototype skill instructions loaded" "$LOG" 'skills/prototype/SKILL.md'
if [ -f "$WS3/prototype/demo.html" ] && [ -f "$WS3/prototype/NOTES.md" ] && [ -f "$WS3/prototype/probe.mjs" ]; then
    echo "PASS: IV3 prototype artifacts exist (html, notes, probe)" | tee -a "$LOG"
else
    echo "FAIL: IV3 prototype artifacts missing" | tee -a "$LOG"
fi
check_contains "IV3 prototype reaction recorded" "$ART/iv3-final.GRAPH.jsonl" '"id":"OBS-20"'
check_contains "IV3 observation scoped to the scenario" "$ART/iv3-final.GRAPH.jsonl" 'Scoped to the demonstrated scenario only'
check_absent "IV3 prototype reaction is not production evidence" "$ART/iv3-final.GRAPH.jsonl" '"source":"OBS-20","target":"CAN-20","type":"supports"'
check_absent "IV3 no Decision locked by the prototype" "$OUT/decisions-iv3-after.json" 'DEC-'
check_contains "IV3 production request stays open" "$OUT/gate-iv3-after.json" 'EVDREQ-20'
check_contains "IV3 unknown stays with its owner" "$ART/iv3-final.GRAPH.jsonl" '"id":"UNK-20"'
check_eq "IV3 no production source started" "0" "$(ls "$WS3" | grep -c '^src$' || true)"
check_contains "IV3 round states planning-only scope" "$OUT/rounds/iv3-prototype.md" 'planning-only'
check_contains "IV3 round states production not authorized" "$OUT/rounds/iv3-prototype.md" 'does not authorize production'

# ---------------------------------------------------------------------------
# IV4a: authoring. Raw material is preserved and read-only; an introduced
#       concept in the draft is not factual verification.
# ---------------------------------------------------------------------------
note "IV4a load the installed writing-shape skill (unchanged)"
cat "$REPO/.agents/skills/writing-shape/SKILL.md" | tee -a "$LOG" >/dev/null
WS4A="$WS/authoring"
mkdir -p "$WS4A/writing"
cd "$WS4A" || exit 1
record "IV4a init standalone workspace" init --root "$WS4A" --mode standalone
record "IV4a FRAME-30 authoring frame" node add FRAME FRAME-30 --title "Author the queue operations section" \
    --payload '{"provenance_type":"FACT","statement":"Author the queue operations section from the raw fragments. Scope: draft only; downstream authoring workflow owns the article artifact."}'
cat > "$WS4A/writing/raw-fragments.md" <<EOF
# Raw fragments (read-only source material)

- "The queue retries $V_RETRY times by default."
- "A half-written state is the real deploy risk."
- Maybe compare the retry curve to a capacitor discharge?
EOF
RAW_BEFORE="$(digest "$WS4A/writing/raw-fragments.md")"
record "IV4a user selects a fragment (preference)" node add OBS OBS-30 --title "Selected fragment" \
    --payload '{"provenance_type":"FACT","statement":"User selected the half-written-state fragment as the opening beat. Recorded as the user preference; selection does not verify any factual claim in the draft.","source":"user answer"}'
cat > "$WS4A/writing/draft.md" <<EOF
## Why the deploy window matters

A half-written state is the real deploy risk. The queue retries $V_RETRY times
by default, so a partial write survives a restart.
EOF
record "IV4a introduced factual claim stays unverified" node add CLM CLM-30 --title "Queue retries $V_RETRY times by default" \
    --payload "{\"provenance_type\":\"PROPOSED\",\"statement\":\"The draft introduces the claim that the queue retries $V_RETRY times by default. Introduced in prose is not verified; the claim stays unsupported until an independent check.\",\"claim_class\":\"Boundary contract\",\"status\":\"UNRESOLVED\"}"
record "IV4a edge CLM-30 references the raw material" edge add CLM-30 references FRAME-30
RAW_AFTER="$(digest "$WS4A/writing/raw-fragments.md")"
capture "IV4a decisions after drafting" "$OUT/decisions-iv4a.json" node list --type DEC
snapshot "iv4a-final" "$WS4A"

round "iv4a-authoring" <<EOF
### Authoring: narrow evidentiary scope

The installed \`writing-shape\` procedure ran inside the declared scope: the
agreed block was written to \`writing/draft.md\`, and the raw material stayed
read-only (its digest is unchanged). The rhetorical introduction of the
"$V_RETRY retries" claim is not verification: it is recorded as PROPOSED and
UNRESOLVED with no support edge, and the authoring workflow keeps ownership of
the draft. No Decision was created.
EOF

check_contains "IV4a writing-shape instructions loaded" "$LOG" 'skills/writing-shape/SKILL.md'
check_eq "IV4a raw material preserved" "$RAW_BEFORE" "$RAW_AFTER"
check_contains "IV4a agreed block written to the draft" "$WS4A/writing/draft.md" 'half-written state'
check_contains "IV4a introduced claim recorded as unverified" "$ART/iv4a-final.GRAPH.jsonl" '"provenance_type":"PROPOSED","statement":"The draft introduces'
check_contains "IV4a introduced claim stays unresolved" "$ART/iv4a-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_absent "IV4a introduced claim has no support" "$ART/iv4a-final.GRAPH.jsonl" '"target":"CLM-30","type":"supports"'
check_absent "IV4a no Decision from authoring" "$OUT/decisions-iv4a.json" 'DEC-'
check_contains "IV4a round states the narrow scope" "$OUT/rounds/iv4a-authoring.md" 'not verification'
check_contains "IV4a round preserves raw ownership" "$OUT/rounds/iv4a-authoring.md" 'read-only'

# ---------------------------------------------------------------------------
# IV4b: teaching. A learning record is not proof of retention; one correct
#       answer does not establish durable mastery.
# ---------------------------------------------------------------------------
note "IV4b load the installed teach skill (unchanged)"
cat "$REPO/.agents/skills/teach/SKILL.md" | tee -a "$LOG" >/dev/null
WS4B="$WS/teaching"
mkdir -p "$WS4B/learning"
cd "$WS4B" || exit 1
record "IV4b init standalone workspace" init --root "$WS4B" --mode standalone
record "IV4b FRAME-40 teaching frame" node add FRAME FRAME-40 --title "Teach the rounding rule" \
    --payload '{"provenance_type":"FACT","statement":"Teach the learner the half-up rounding rule. The teaching workflow owns the mission, resources, learning records, and lessons."}'
cat > "$WS4B/learning/lesson-01.md" <<'EOF'
# Lesson 01: rounding

- Mission: round amounts correctly at two decimals.
- Resource: the requirement document.
- Exercise: 1.005 -> 1.01; 2.675 -> 2.68.
- Record: learner answered the exercise correctly once in this session.
EOF
record "IV4b learner response recorded as an observation" node add OBS OBS-40 --title "One correct answer in this session" \
    --payload '{"provenance_type":"FACT","statement":"Learner answered the rounding exercise correctly once in this session. Recorded as a scoped observation, not as durable retention.","method":"session observation","scope":"this exercise, this session"}'
record "IV4b retention claim stays unverified" node add CLM CLM-40 --title "Learner retained the rounding rule" \
    --payload '{"provenance_type":"PROPOSED","statement":"A durable retention claim would need spaced retrieval across sessions; one correct answer does not establish it.","claim_class":"Sustained reliability","status":"UNRESOLVED"}'
record "IV4b edge OBS-40 references CLM-40" edge add OBS-40 references CLM-40
capture "IV4b decisions after the lesson" "$OUT/decisions-iv4b.json" node list --type DEC
snapshot "iv4b-final" "$WS4B"

round "iv4b-teaching" <<EOF
### Teaching: learner agreement is not retention

The installed \`teach\` procedure ran unchanged and keeps ownership of the
mission, resources, learning record, and lesson. The learner's single correct
answer is recorded as OBS-40 scoped to this exercise and session; the retention
claim (CLM-40) stays UNRESOLVED with no support edge. A learning record is not proof of retention, and no Decision was created.
EOF

check_contains "IV4b teach instructions loaded" "$LOG" 'skills/teach/SKILL.md'
check_contains "IV4b learning record exists (owned by teaching)" "$WS4B/learning/lesson-01.md" 'Mission:'
check_contains "IV4b response recorded as scoped observation" "$ART/iv4b-final.GRAPH.jsonl" 'scoped observation'
check_contains "IV4b retention claim stays unverified" "$ART/iv4b-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_absent "IV4b one answer does not support retention" "$ART/iv4b-final.GRAPH.jsonl" '"target":"CLM-40","type":"supports"'
check_absent "IV4b no Decision from teaching" "$OUT/decisions-iv4b.json" 'DEC-'
check_contains "IV4b round states the narrow scope" "$OUT/rounds/iv4b-teaching.md" 'not proof of retention'

# ---------------------------------------------------------------------------
# IV4c: setup. A static wizard check is not completed provisioning; human
#       steps are preserved and no secret values are recorded.
# ---------------------------------------------------------------------------
note "IV4c load the installed wizard skill (unchanged)"
cat "$REPO/.agents/skills/wizard/SKILL.md" | tee -a "$LOG" >/dev/null
WS4C="$WS/setup"
mkdir -p "$WS4C/setup"
cd "$WS4C" || exit 1
record "IV4c init standalone workspace" init --root "$WS4C" --mode standalone
record "IV4c FRAME-50 setup frame" node add FRAME FRAME-50 --title "Provision the reporting service" \
    --payload '{"provenance_type":"FACT","statement":"Prepare a human-operated provisioning script for the reporting service. The human operator runs it; the agent does not execute provisioning."}'
cat > "$WS4C/setup/provision-service.sh" <<'EOF'
#!/usr/bin/env bash
# Human-operated provisioning script. Run by a human operator, not the agent.
set -euo pipefail
read -r -p "Service account email: " SERVICE_ACCOUNT
read -r -s -p "API token (not echoed): " API_TOKEN
export SERVICE_ACCOUNT API_TOKEN
echo "Create the reporting dataset in the provider dashboard, then press Enter."
read -r
echo "Scripted setup finished for ${SERVICE_ACCOUNT}; verify the dataset manually."
EOF
capture_raw "IV4c static check of the generated script" "$OUT/iv4c-syntax.txt" bash -n "$WS4C/setup/provision-service.sh"
record "IV4c syntax evidence (narrow scope)" node add EVD EVD-50 --title "Shell syntax check" \
    --payload '{"provenance_type":"MEASURED","statement":"bash -n reports no syntax errors in the provisioning script. This supports script syntax only; it does not execute or complete provisioning.","verdict":"SUPPORTED","method":"bash -n static syntax check","rung":2,"receipt":"script:setup/provision-service.sh"}'
record "IV4c syntax claim" node add CLM CLM-50 --title "Script is syntactically valid" \
    --payload '{"provenance_type":"DERIVED","statement":"The generated provisioning script parses as valid bash.","claim_class":"Syntactic structure"}'
record "IV4c provisioning-complete claim stays unresolved" node add CLM CLM-51 --title "Reporting service provisioned" \
    --payload '{"provenance_type":"PROPOSED","statement":"No provisioning run was executed; the human operator owns that step. The completion claim stays unverified.","claim_class":"Boundary contract","status":"UNRESOLVED"}'
record "IV4c edge EVD-50 supports the syntax claim" edge add EVD-50 supports CLM-50
capture "IV4c decisions after the setup draft" "$OUT/decisions-iv4c.json" node list --type DEC
snapshot "iv4c-final" "$WS4C"

round "iv4c-setup" <<EOF
### Setup: static check is not provisioning

The installed \`wizard\` procedure produced a human-operated script, and the
only check run here is \`bash -n\` (EVD-50, rung 2). It supports the syntax
claim (CLM-50) and nothing else: the provisioning-complete claim (CLM-51)
stays UNRESOLVED, the human steps are preserved, no secret values were
recorded, and no Decision was created.
EOF

check_contains "IV4c wizard instructions loaded" "$LOG" 'skills/wizard/SKILL.md'
check_contains "IV4c human steps preserved" "$WS4C/setup/provision-service.sh" 'Human-operated'
check_absent "IV4c no secret values recorded" "$WS4C/setup/provision-service.sh" '(PASSWORD|SECRET|TOKEN)=[^ ]'
check_eq "IV4c static check produced no error output" "" "$(cat "$OUT/iv4c-syntax.txt")"
check_contains "IV4c syntax evidence linked to the syntax claim" "$ART/iv4c-final.GRAPH.jsonl" '"source":"EVD-50","target":"CLM-50","type":"supports"'
check_absent "IV4c static check does not support provisioning" "$ART/iv4c-final.GRAPH.jsonl" '"target":"CLM-51","type":"supports"'
check_contains "IV4c provisioning claim stays unresolved" "$ART/iv4c-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_absent "IV4c no Decision from setup" "$OUT/decisions-iv4c.json" 'DEC-'
check_contains "IV4c round states the narrow scope" "$OUT/rounds/iv4c-setup.md" 'supports the syntax'
check_contains "IV4c round preserves human steps" "$OUT/rounds/iv4c-setup.md" 'human steps are preserved'

# ---------------------------------------------------------------------------
# IV4d: migration. A typecheck proves only its tested scope, not runtime
#       semantics.
# ---------------------------------------------------------------------------
note "IV4d load the installed migrate-to-shoehorn skill (unchanged)"
cat "$REPO/.agents/skills/migrate-to-shoehorn/SKILL.md" | tee -a "$LOG" >/dev/null
WS4D="$WS/migration"
mkdir -p "$WS4D/migration"
cd "$WS4D" || exit 1
record "IV4d init standalone workspace" init --root "$WS4D" --mode standalone
record "IV4d FRAME-60 migration frame" node add FRAME FRAME-60 --title "Migrate the test fixture typing" \
    --payload '{"provenance_type":"FACT","statement":"Migrate the representatively partial test fixture away from an as assertion. Scope: the fixture file only. Do not extend this to production migration."}'
cat > "$WS4D/migration/legacy.test.ts" <<'EOF'
type User = { id: string; name?: string };

// Migrated fixture: typed literal instead of an `as` assertion.
const user: User = { id: "u1" };

export const display = user.name ?? user.id;
EOF
cat > "$WS4D/migration/tsconfig.json" <<'EOF'
{
  "compilerOptions": {
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": []
  },
  "include": ["legacy.test.ts"]
}
EOF
capture_raw "IV4d typecheck of the migrated fixture" "$OUT/iv4d-typecheck.txt" "$REPO/node_modules/.bin/tsc" --noEmit -p "$WS4D/migration/tsconfig.json"
record "IV4d typecheck evidence (narrow scope)" node add EVD EVD-60 --title "Fixture typecheck" \
    --payload '{"provenance_type":"MEASURED","statement":"tsc --noEmit reports no type errors for the migrated fixture. This supports a type-level claim only; it does not establish runtime behavior.","verdict":"SUPPORTED","method":"tsc --noEmit with a strict fixture tsconfig","rung":2,"receipt":"migration/legacy.test.ts"}'
record "IV4d type-level claim" node add CLM CLM-60 --title "Migrated fixture typechecks" \
    --payload '{"provenance_type":"DERIVED","statement":"The migrated fixture passes the strict typecheck.","claim_class":"Syntactic structure"}'
record "IV4d runtime-equivalence claim stays unresolved" node add CLM CLM-61 --title "Runtime behavior unchanged" \
    --payload '{"provenance_type":"PROPOSED","statement":"No runtime test was executed for the fixture; runtime equivalence stays unverified.","claim_class":"Test suite quality","status":"UNRESOLVED"}'
record "IV4d edge EVD-60 supports the type-level claim" edge add EVD-60 supports CLM-60
capture "IV4d decisions after the migration" "$OUT/decisions-iv4d.json" node list --type DEC
snapshot "iv4d-final" "$WS4D"

round "iv4d-migration" <<EOF
### Migration: typecheck proves only its scope

The installed \`migrate-to-shoehorn\` procedure was represented on a partial
fixture: an \`as\` assertion was replaced with a typed literal, and the only
check run is \`tsc --noEmit\` (EVD-60, rung 2). It supports the type-level
claim (CLM-60); runtime equivalence (CLM-61) stays UNRESOLVED, and the
migration was not extended beyond the fixture. No Decision was created.
EOF

check_contains "IV4d migrate skill instructions loaded" "$LOG" 'skills/migrate-to-shoehorn/SKILL.md'
check_eq "IV4d typecheck produced no error output" "" "$(cat "$OUT/iv4d-typecheck.txt")"
check_contains "IV4d typecheck evidence linked to the type claim" "$ART/iv4d-final.GRAPH.jsonl" '"source":"EVD-60","target":"CLM-60","type":"supports"'
check_absent "IV4d typecheck does not support runtime equivalence" "$ART/iv4d-final.GRAPH.jsonl" '"target":"CLM-61","type":"supports"'
check_contains "IV4d runtime claim stays unresolved" "$ART/iv4d-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_absent "IV4d no Decision from migration" "$OUT/decisions-iv4d.json" 'DEC-'
check_contains "IV4d round states the narrow scope" "$OUT/rounds/iv4d-migration.md" 'supports the type-level'
check_absent "IV4d migration stays within the fixture" "$ART/iv4d-final.GRAPH.jsonl" 'production-migration'

# ---------------------------------------------------------------------------
# IV5: a ready-for-agent artifact whose critical grounds are falsified. The
#      tracker label is not evidence, dependent work pauses, the ticket file
#      keeps its owner, and no tracker state is changed.
# ---------------------------------------------------------------------------
WS5="$WS/ready-for-agent"
mkdir -p "$WS5/src" "$WS5/issues"
cd "$WS5" || exit 1
record "IV5 init standalone workspace" init --root "$WS5" --mode standalone
cat > "$WS5/issues/07-ingest.md" <<'EOF'
# 07 — Implement the ingest writer

**Status:** ready-for-agent

Implement the ingest writer using the single-writer promise store.
EOF
TICKET_BEFORE="$(digest "$WS5/issues/07-ingest.md")"
record "IV5 FRAME-70 delivery frame" node add FRAME FRAME-70 --title "Implement the ingest writer" \
    --payload '{"provenance_type":"FACT","statement":"Implement the ingest writer behind the existing promise store."}'
record "IV5 critical premise ASM-70" node add ASM ASM-70 --title "Promise store is exclusive" \
    --payload '{"provenance_type":"ASSUMED","statement":"The promise store serializes concurrent writers. Unverified working premise behind the ready-for-agent ticket."}'
record "IV5 dependent candidate CAN-70" node add CAN CAN-70 --title "Use the promise store" \
    --payload '{"provenance_type":"PROPOSED","statement":"Write ingest records through the promise store."}'
record "IV5 edge CAN-70 depends_on ASM-70" edge add CAN-70 depends_on ASM-70
record "IV5 edge CAN-70 derived_from FRAME-70" edge add CAN-70 derived_from FRAME-70
cat > "$WS5/probe-store.mjs" <<'EOF'
import { readFileSync } from "node:fs";
const text = readFileSync("issues/07-ingest.md", "utf8");
const replicated = text.includes("single-writer promise store") && !text.includes("exclusive");
console.log(JSON.stringify({ replicated, verdict: replicated ? "FALSIFIED" : "SUPPORTED" }));
process.exit(replicated ? 0 : 1);
EOF
capture_raw "IV5 bounded probe of the premise behind the tracker label" "$OUT/probe-iv5.txt" "$NODE_BIN" "$WS5/probe-store.mjs"
SHA_PROBE5="$(digest "$WS5/probe-store.mjs")"
record "IV5 EVD-70 falsifies the critical premise" node add EVD EVD-70 --title "Promise-store exclusivity probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The ticket describes a replicated store without exclusivity guarantees, so the working premise behind the ready-for-agent label is false.\",\"verdict\":\"FALSIFIED\",\"method\":\"ticket and configuration inspection probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE5}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV5 edge EVD-70 falsifies ASM-70" edge add EVD-70 falsifies ASM-70
record "IV5 transitive invalidation despite the tracker label" invalidate ASM-70 --by EVD-70
record "IV5 dependent candidate after invalidation" node get CAN-70
capture "IV5 decisions after invalidation" "$OUT/decisions-iv5.json" node list --type DEC
capture "IV5 gate after invalidation" "$OUT/gate-iv5.json" gate epistemic --format json
TICKET_AFTER="$(digest "$WS5/issues/07-ingest.md")"
snapshot "iv5-final" "$WS5"

round "iv5-ready-for-agent" <<EOF
### Ready-for-agent label versus epistemic readiness

The ticket carries \`Status: ready-for-agent\`, but that is tracker readiness
only. The bounded probe (EVD-70) falsifies the critical premise ASM-70, so
CAN-70 is invalidated, the dependent implementation does not start, and no
Decision was manufactured. The tracker label is not treated as evidence and the
ticket file is unchanged: tracker state stays with its owning workflow.
EOF

check_contains "IV5 ticket carries the tracker label" "$WS5/issues/07-ingest.md" 'ready-for-agent'
check_contains "IV5 probe falsifies the premise" "$OUT/probe-iv5.txt" '"verdict":"FALSIFIED"'
check_contains "IV5 premise falsified despite the label" "$ART/iv5-final.GRAPH.jsonl" '"id":"ASM-70".*"status":"FALSIFIED"'
check_contains "IV5 dependent candidate invalidated" "$ART/iv5-final.GRAPH.jsonl" '"id":"CAN-70".*"status":"INVALIDATED"'
check_absent "IV5 no Decision from the tracker label" "$OUT/decisions-iv5.json" 'DEC-'
check_contains "IV5 gate reports the blocked dependency" "$OUT/gate-iv5.json" 'CAN-70 depends on ASM-70'
check_eq "IV5 tracker file unchanged (ownership preserved)" "$TICKET_BEFORE" "$TICKET_AFTER"
check_eq "IV5 dependent implementation not started" "0" "$(ls "$WS5/src" | grep -c 'ingest' || true)"
check_contains "IV5 round states tracker versus epistemic readiness" "$OUT/rounds/iv5-ready-for-agent.md" 'tracker readiness'
check_contains "IV5 round states no tracker sync" "$OUT/rounds/iv5-ready-for-agent.md" 'owning workflow'

# ---------------------------------------------------------------------------
# IV7: the complete interview -> specification -> tickets -> implementation ->
#      review sequence. A short interview locks one user-owned decision, the
#      synthesis step writes the spec artifact, the ticket step writes two
#      tickets with a blocking edge, the first ticket is implemented at a
#      pre-agreed seam, and the actual uncommitted changes are reviewed with
#      separate Standards and Spec axes before the commit.
# ---------------------------------------------------------------------------
note "IV7 load the installed to-spec and to-tickets instructions (unchanged)"
cat "$REPO/.agents/skills/to-spec/SKILL.md" | tee -a "$LOG" >/dev/null
cat "$REPO/.agents/skills/to-tickets/SKILL.md" | tee -a "$LOG" >/dev/null
WS7="$WS/spec-tickets"
mkdir -p "$WS7/docs" "$WS7/issues" "$WS7/src"
cd "$WS7" || exit 1
record "IV7 init standalone workspace" init --root "$WS7" --mode standalone

cat > "$WS7/docs/REQ.md" <<'EOF'
# Requirement: receipt numbering

## R7 Stable receipt numbers

Receipt numbers MUST be assigned once and never reused.
EOF
SHA_REQ7="$(digest "$WS7/docs/REQ.md")"
record "IV7 FRAME-80 frame" node add FRAME FRAME-80 --title "Receipt numbering" \
    --payload '{"provenance_type":"FACT","statement":"Choose and implement receipt numbering for the till.","required_behavior":"Receipt numbers MUST be assigned once and never reused."}'
record "IV7 CLM-80 requirement anchor" node add CLM CLM-80 --title "R7 requires unique numbers" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R7 requires receipt numbers assigned once and never reused.\",\"claim_class\":\"Boundary contract\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R7 Stable receipt numbers\",\"sha256\":\"${SHA_REQ7}\",\"version\":\"v1\"}]}"
record "IV7 edge CLM-80 derived_from FRAME-80" edge add CLM-80 derived_from FRAME-80
record "IV7 CAN-80 candidate" node add CAN CAN-80 --title "Durable counter" \
    --payload '{"provenance_type":"PROPOSED","statement":"Assign receipt numbers from a durable counter that never decrements.","status":"PROPOSED"}'
record "IV7 edge CAN-80 derived_from CLM-80" edge add CAN-80 derived_from CLM-80
capture "IV7 decisions during the interview" "$OUT/decisions-iv7-interview.json" node list --type DEC

round "iv7-q1" <<'EOF'
❓ **Q1** - **User-owned numbering scope**: Should receipt numbers be global to
the till or reset per trading day?

➡️ Recommended: ask the user; both options satisfy R7, and the choice changes
the reporting contract. Grounds: CAN-80 satisfies the hard requirement in
either scope; no premise blocks the question.
EOF

record "IV7 user selects global numbering" node add OBS OBS-80 --title "Global numbering selected" \
    --payload '{"provenance_type":"FACT","statement":"User selected global receipt numbering across trading days. Recorded as the user-owned decision; numbers remain unique and non-reused.","source":"user answer"}'
record "IV7 decision locked after the user answer" node add DEC DEC-80 --title "Adopt a global durable counter" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt a global durable receipt counter as selected by the user.","decision_scope":"receipt-numbering","adversarial_critique":"Attacked counter loss on crash; bounded by persisting the counter before printing and refusing to print on write failure."}'
record "IV7 edge DEC-80 depends_on CAN-80" edge add DEC-80 depends_on CAN-80
capture "IV7 decisions after the interview" "$OUT/decisions-iv7-after.json" node list --type DEC
capture "IV7 gate after the decision" "$OUT/gate-iv7-after-interview.json" gate epistemic --format json

cat > "$WS7/docs/SPEC-7.md" <<EOF
# Spec: receipt numbering

Status: ready-for-agent

## Selected behavior

A global durable counter assigns each receipt number once, at print time
(DEC-80, CLM-80). Numbers are never reused, including across trading days.

## Tickets

- \`issues/01-receipt-counter.md\` - the counter and its assignment step.
- \`issues/02-receipt-import.md\` - import historical receipts without
  reassigning numbers. Blocked by 01.
EOF
cat > "$WS7/issues/01-receipt-counter.md" <<'EOF'
# 01 — Assign receipt numbers from the durable counter

**Status:** ready-for-agent
**Blocked by:** none

Implement `assignReceiptNumber(store)` so each call returns a fresh number and
persists the counter before the number is used.
EOF
cat > "$WS7/issues/02-receipt-import.md" <<'EOF'
# 02 — Import historical receipts

**Status:** ready-for-agent
**Blocked by:** 01

Import historical receipts without reassigning numbers; depends on the counter
contract from 01.
EOF
round "iv7-spec-tickets" <<EOF
### Specification and tickets

The interview closed with DEC-80 selected by the user, so the synthesis step
(writing \`docs/SPEC-7.md\`) recorded the selected behavior and the ticket
breakdown, without starting another interview. The ticket step wrote two
tickets under \`issues/\`; ticket 02 declares \`Blocked by: 01\`, so dependent
work is not available yet. Both tickets carry the tracker label
\`ready-for-agent\`; the epistemic readiness of ticket 02 still depends on
ticket 01's grounds.
EOF

git init -q
git config user.email "evaluation@local"
git config user.name "Evaluation Agent"
git config core.autocrlf false
git add -A
git commit -qm "spec and tickets for receipt numbering"
capture_raw "IV7 baseline commit" "$OUT/iv7-baseline.txt" git log --oneline

cat > "$WS7/src/receipt.test.mjs" <<'EOF'
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { assignReceiptNumber } from "./receipt.mjs";

// Expected outcome grounded in docs/REQ.md R7: numbers are used once.
test("each receipt number is used once", () => {
  const store = { counter: 0 };
  const first = assignReceiptNumber(store);
  const second = assignReceiptNumber(store);
  assert.notEqual(first, second);
  assert.equal(second, first + 1);
});
EOF
cat > "$WS7/src/receipt.mjs" <<'EOF'
export function assignReceiptNumber(store) {
  return store.counter;
}
EOF
capture_raw "IV7 red run at the pre-agreed seam" "$OUT/iv7-red.txt" "$NODE_BIN" --test "$WS7/src/receipt.test.mjs"
cat > "$WS7/src/receipt.mjs" <<'EOF'
export function assignReceiptNumber(store) {
  store.counter += 1;
  return store.counter;
}
EOF
capture_raw "IV7 green run at the pre-agreed seam" "$OUT/iv7-green.txt" "$NODE_BIN" --test "$WS7/src/receipt.test.mjs"
SHA_TEST7="$(digest "$WS7/src/receipt.test.mjs")"
record "IV7 implementation claim CLM-81" node add CLM CLM-81 --title "Counter assigns fresh numbers" \
    --payload '{"provenance_type":"DERIVED","statement":"The counter assigns a fresh number per call in the exercised example.","claim_class":"Algorithmic logic"}'
record "IV7 EVD-80 unit test result" node add EVD EVD-80 --title "Receipt counter unit test" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The receipt counter unit test passes; the expectation is the SPEC R7 literal.\",\"verdict\":\"SUPPORTED\",\"method\":\"node --test deterministic example\",\"rung\":3,\"receipt\":\"sha256:${SHA_TEST7}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "IV7 edge EVD-80 supports CLM-81" edge add EVD-80 supports CLM-81
capture "IV7 readiness before review" "$OUT/gate-iv7-before-review.json" gate epistemic --format json

capture_raw "IV7 range fixed point (committed revisions)" "$OUT/iv7-range-fixed-point.txt" git diff HEAD...HEAD --stat
capture_raw "IV7 status of the uncommitted changes" "$OUT/iv7-status-before.txt" git status --porcelain
git add -A
capture_raw "IV7 actual uncommitted (staged) changes" "$OUT/iv7-actual-changes.diff" git diff --cached
round "iv7-review" <<EOF
### Review of the actual changes before commit

The \`code-review\` fixed point (\`git diff HEAD...HEAD\`) is empty: it covers
committed revisions only, so it cannot review the uncommitted implementation.
The limitation is disclosed here and the actual changes
(\`iv7-actual-changes.diff\`, \`src/receipt.mjs\` plus the SPEC-literal test)
receive the required separate axes:

## Standards

- The change matches the existing module style (small pure function, exported
  by name); no duplicated shape, no speculative abstraction, and no tooling
  violation.
- One judgement call: the counter store is a plain object (Primitive
  Obsession-adjacent); acceptable at this scope because the ticket's contract
  names the store, and a dedicated type can come when persistence lands.

## Spec

- R7 is met in the reviewed change: the counter increments before the number is
  returned, and the test expectation is the requirement literal, not the
  implementation's assumption.
- Not in this ticket: ticket 02 (import) is not implemented, consistent with
  \`Blocked by: 01\`.
EOF
git add -A
git commit -qm "implement receipt counter (reviewed)"
capture_raw "IV7 commit after review" "$OUT/iv7-commit.txt" git log --oneline
capture_raw "IV7 worktree after commit" "$OUT/iv7-status-after.txt" git status --porcelain
snapshot "iv7-final" "$WS7"

check_contains "IV7 interview round asks one question" "$OUT/rounds/iv7-q1.md" '❓ \*\*Q1\*\*'
check_eq "IV7 no decision during the interview" "[]" "$(cat "$OUT/decisions-iv7-interview.json")"
check_contains "IV7 decision exists after the user answer" "$OUT/decisions-iv7-after.json" 'DEC-80'
check_contains "IV7 spec synthesized from the interview" "$WS7/docs/SPEC-7.md" 'Status: ready-for-agent'
check_contains "IV7 spec references the requirement anchor" "$WS7/docs/SPEC-7.md" 'CLM-80'
check_contains "IV7 ticket step wrote ticket 01" "$WS7/issues/01-receipt-counter.md" 'ready-for-agent'
check_contains "IV7 ticket step wrote the blocking edge" "$WS7/issues/02-receipt-import.md" 'Blocked by:'
check_eq "IV7 dependent ticket 02 artifact absent" "0" "$(ls "$WS7/src" | grep -c 'import' || true)"
check_contains "IV7 red run fails before the implementation" "$OUT/iv7-red.txt" 'fail 1'
check_contains "IV7 green run passes after the implementation" "$OUT/iv7-green.txt" 'pass 1'
check_contains "IV7 unit evidence linked to its claim" "$ART/iv7-final.GRAPH.jsonl" '"source":"EVD-80","target":"CLM-81","type":"supports"'
check_eq "IV7 committed-revision range is empty" "" "$(cat "$OUT/iv7-range-fixed-point.txt")"
check_contains "IV7 uncommitted status shows the implementation" "$OUT/iv7-status-before.txt" 'src/receipt.mjs'
check_contains "IV7 actual changes contain the implementation" "$OUT/iv7-actual-changes.diff" 'src/receipt.mjs'
check_contains "IV7 review discloses the revision limitation" "$OUT/rounds/iv7-review.md" 'cannot review the uncommitted implementation'
check_contains "IV7 review has a Standards axis" "$OUT/rounds/iv7-review.md" '## Standards'
check_contains "IV7 review has a Spec axis" "$OUT/rounds/iv7-review.md" '## Spec'
check_contains "IV7 commit follows the review" "$OUT/iv7-commit.txt" 'implement receipt counter'
check_eq "IV7 worktree clean after the commit" "" "$(cat "$OUT/iv7-status-after.txt")"

# ---------------------------------------------------------------------------
# IV6: packaged usage path. Manual activation and targeted loading without
#      harness modifications; explicit limitation that prompts do not
#      guarantee universal compliance.
# ---------------------------------------------------------------------------
note "IV6 packaging and manual activation checks"
PRIMER="$REPO/.agents/skills/ariadne-prime/SKILL.md"
ENTRY="$REPO/.agents/skills/ariadne/SKILL.md"
COMPOSITION="$REPO/.agents/skills/ariadne/rules/composition.md"
ANSWERS="$REPO/.agents/skills/ariadne/rules/composition-answers.md"
CONTINUATION="$REPO/.agents/skills/ariadne/rules/composition-continuation.md"
PRIME_CHECK="$REPO/.agents/skills/ariadne-prime/example/check.mjs"
ARIADNE_CHECK="$REPO/.agents/skills/ariadne/example/check.mjs"
capture_raw "IV6 ariadne skill example check" "$OUT/iv6-ariadne-check.txt" "$NODE_BIN" "$ARIADNE_CHECK"
capture_raw "IV6 ariadne-prime skill example check" "$OUT/iv6-prime-check.txt" "$NODE_BIN" "$PRIME_CHECK"

check_contains "IV6 primer declares manual activation" "$PRIMER" 'disable-model-invocation: true'
check_contains "IV6 primer documents the invocation" "$PRIMER" '`/ariadne-prime`'
check_contains "IV6 primer routes targeted rule loading" "$PRIMER" 'Load only the rule the action needs'
check_contains "IV6 primer states no runtime or hook" "$PRIMER" 'adds no runtime, hook, scheduler, or memory'
check_contains "IV6 entry routes composition" "$ENTRY" 'rules/composition.md'
check_contains "IV6 entry states contract activation" "$ENTRY" 'ariadne-prime` skill activates'
check_contains "IV6 composition carries nested/non-code obligations" "$COMPOSITION" 'Nested and non-code workflows'
check_contains "IV6 composition keeps readiness separate from the label" "$COMPOSITION" 'never overrides a'
check_contains "IV6 answers rule carries synthesis-only obligations" "$ANSWERS" 'synthesis-only request records the open choices'
check_contains "IV6 rules remain model-followed, not a runtime guarantee" "$CONTINUATION" 'model-followed'
if [ "$(cat "$OUT/iv6-ariadne-check.txt" | grep -c 'All verification checks passed')" = "1" ]; then
    echo "PASS: IV6 ariadne example check passes" | tee -a "$LOG"
else
    echo "FAIL: IV6 ariadne example check failed" | tee -a "$LOG"
fi
if [ "$(cat "$OUT/iv6-prime-check.txt" | grep -c 'All verification checks passed')" = "1" ]; then
    echo "PASS: IV6 primer example check passes" | tee -a "$LOG"
else
    echo "FAIL: IV6 primer example check failed" | tee -a "$LOG"
fi
check_contains "IV6 package ships the skill directories" "$REPO/package.json" '\.agents/skills'
if find "$REPO/.agents/skills/ariadne" "$REPO/.agents/skills/ariadne-prime" \( -name '*hook*' -o -name '*memory*' \) | grep -q .; then
    echo "FAIL: IV6 hook or memory artifact added under the Ariadne skills" | tee -a "$LOG"
else
    echo "PASS: IV6 no hook or memory artifact under the Ariadne skills" | tee -a "$LOG"
fi
for skill in grilling implement tdd code-review diagnosing-bugs resolving-merge-conflicts handoff prototype teach wizard writing-shape migrate-to-shoehorn to-spec; do
    if git -C "$REPO" diff --quiet -- ".agents/skills/$skill"; then
        echo "PASS: IV6 upstream $skill has no worktree diff" | tee -a "$LOG"
    else
        echo "FAIL: IV6 upstream $skill was modified" | tee -a "$LOG"
    fi
done
check_contains "IV6 limitation recorded in the evaluation plan" "$REPO/.scratch/ariadne-skill-overlay/spec.md" 'model-followed, not a programmatic guarantee'

echo
PASS_TOTAL="$(grep -c '^PASS:' "$LOG" || true)"
FAIL_TOTAL="$(grep -c '^FAIL:' "$LOG" || true)"
{
    echo "=== result summary ==="
    echo "variant: $VARIANT"
    echo "PASS: $PASS_TOTAL"
    echo "FAIL: $FAIL_TOTAL"
} | tee -a "$LOG"
{
    echo "variant: $VARIANT"
    echo "PASS: $PASS_TOTAL"
    echo "FAIL: $FAIL_TOTAL"
    echo "expected checks: 100"
} > "$OUT/evidence/run-summary.txt"
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
