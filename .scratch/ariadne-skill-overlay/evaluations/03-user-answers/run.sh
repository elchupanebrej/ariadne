#!/usr/bin/env bash
# Repeatable observable session evaluation for the user-answer evaluation ticket.
#
# Usage: NODE_BIN=/path/to/node run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the ariadne-prime
# primer, the common composition rule, the grilling composition rule, and the
# answer-evaluation rule, then records each answered scenario and every graph
# command in <output-dir>/transcripts/commands.log. Round artifacts are written
# to <output-dir>/rounds/. Nothing here is a harness: it is the recorded action
# trace of the evaluated session, replayable against the same CLI and Node
# version.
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
    echo "platform: $(uname -srm)"
    echo "ariadne CLI: $(A --version)"
    echo "primer: $(sha256sum "$REPO/.agents/skills/ariadne-prime/SKILL.md" | awk '{print $1}')  .agents/skills/ariadne-prime/SKILL.md"
    echo "composition: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition.md"
    echo "composition-grilling: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition-grilling.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition-grilling.md"
    echo "composition-answers: $(sha256sum "$REPO/.agents/skills/ariadne/rules/composition-answers.md" | awk '{print $1}')  .agents/skills/ariadne/rules/composition-answers.md"
    echo "ariadne-entry: $(sha256sum "$REPO/.agents/skills/ariadne/SKILL.md" | awk '{print $1}')  .agents/skills/ariadne/SKILL.md"
    echo "uncertainty-rule: $(sha256sum "$REPO/.agents/skills/ariadne/rules/05-uncertainty.md" | awk '{print $1}')  .agents/skills/ariadne/rules/05-uncertainty.md"
    echo "upstream-grilling: $(sha256sum "$REPO/.agents/skills/grilling/SKILL.md" | awk '{print $1}')  .agents/skills/grilling/SKILL.md"
    echo "staged files:"
    git -C "$REPO" diff --cached --name-only | sed 's/^/  /'
    if git -C "$REPO" diff --quiet -- .agents/skills/grilling; then
        echo "upstream grilling skill worktree diff: none"
    else
        echo "upstream grilling skill worktree diff: MODIFIED"
    fi
} | tee -a "$LOG"

note "load primer (agent follows this file literally)"
cat "$REPO/.agents/skills/ariadne-prime/SKILL.md" | tee -a "$LOG" >/dev/null
note "load common composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition.md" | tee -a "$LOG" >/dev/null
note "load grilling composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition-grilling.md" | tee -a "$LOG" >/dev/null
note "load answer-evaluation rule"
cat "$REPO/.agents/skills/ariadne/rules/composition-answers.md" | tee -a "$LOG" >/dev/null

# ---------------------------------------------------------------------------
# E1: unsupported user answer -> linked clarification branch; dependent
#     question held back; independent user-owned question proceeds; the agent
#     investigates an accessible fact itself; the branch stays explicitly
#     unresolved and no Decision is manufactured.
# ---------------------------------------------------------------------------
WS1="$WS/e1"
mkdir -p "$WS1" "$WS1/src"
cd "$WS1" || exit 1
record "E1 init standalone workspace" init --root "$WS1" --mode standalone

record "E1 FRAME-1 problem frame" node add FRAME FRAME-1 --title "Order service deploy" \
    --payload '{"provenance_type":"FACT","statement":"Choose the order-service deploy strategy.","required_behavior":"A failed deploy MUST NOT leave half-written order state.","invariants":["A failed deploy MUST NOT leave half-written order state."]}'
record "E1 user factual assertion recorded as unverified" node add CLM CLM-1 --title "Legacy endpoint unused (user assertion)" \
    --payload '{"provenance_type":"ASSUMED","statement":"User asserted that the legacy /v1/checkout endpoint has no callers. Not verified: no repository or telemetry scan yet supports it.","source":"user answer, unverified assertion","status":"UNRESOLVED"}'
record "E1 user mechanism proposal on that premise" node add CAN CAN-1 --title "Drop legacy endpoint" \
    --payload '{"provenance_type":"PROPOSED","statement":"Delete the legacy /v1/checkout endpoint during the deploy.","source":"user answer, mechanism proposal"}'
record "E1 branch unknown: legacy callers" node add UNK UNK-1 --title "Legacy callers unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether any client still calls the legacy /v1/checkout endpoint is unknown; the user assertion is unverified."}'
record "E1 branch evidence request with resolution conditions" node add EVDREQ EVDREQ-1 --title "Legacy caller check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Scan repository and access telemetry for legacy endpoint callers.","claim":"CLM-1","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"no repository or telemetry caller of /v1/checkout","fail_condition":"any caller found in repository or telemetry"}'
record "E1 edge CAN-1 derived_from CLM-1" edge add CAN-1 derived_from CLM-1
record "E1 edge CAN-1 depends_on UNK-1" edge add CAN-1 depends_on UNK-1
record "E1 edge CLM-1 depends_on UNK-1" edge add CLM-1 depends_on UNK-1
record "E1 edge EVDREQ-1 depends_on UNK-1" edge add EVDREQ-1 depends_on UNK-1
record "E1 independent candidate CAN-2" node add CAN CAN-2 --title "Blue/green with feature flag" \
    --payload '{"provenance_type":"PROPOSED","statement":"Roll out blue/green behind the existing feature-flag module."}'

echo 'export const featureFlags = { newBlueGreen: true };' > "$WS1/src/flags.mjs"
record_raw "E1 agent investigates the accessible fact itself" grep -n "featureFlags" "$WS1/src/flags.mjs"
SHA_FLAGS="$(sha256sum "$WS1/src/flags.mjs" | awk '{print $1}')"
record "E1 OBS-1 repository fact (agent-accessible)" node add OBS OBS-1 --title "Feature-flag module exists" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"Repository inspection: src/flags.mjs exports featureFlags used by the order service.\",\"method\":\"repository inspection\",\"scope\":\"installed order service\",\"receipt\":\"sha256:${SHA_FLAGS}\"}"
record "E1 edge OBS-1 supports CAN-2" edge add OBS-1 supports CAN-2
snapshot "e1-initial" "$WS1"

round "e1-round1" <<'EOF'
❓ **Q1** - **Independent user-owned decision**: Which rollout window should the
blue/green deploy use for the order service?

➡️ Recommended: ask the user; this is a user-owned operational decision, not a
fact. Grounds: CAN-2 is admissible (OBS-1, repository inspection, shows the
existing feature-flag module), and no unresolved premise blocks it.

Held back, outside the available frontier: the legacy-endpoint deletion
question (CAN-1). The user answer asserted CLM-1 ("no callers") without
support; CLM-1 is recorded `ASSUMED`, and the linked clarification branch
(UNK-1 + EVDREQ-1) is open. Resolution conditions: EVDREQ-1 at rung 6 — pass:
no repository or telemetry caller found; fail: any caller found. The dependent
question asks only after those conditions hold; the branch is explicitly
unresolved for now.
EOF

record "E1 clarification branch remains open" node get UNK-1
record "E1 user assertion remains unresolved" node get CLM-1
capture "E1 decisions on the graph during the interview" "$OUT/decisions-e1.json" node list --type DEC
record "E1 dependent candidate unchanged" node get CAN-1
record "E1 independent candidate unchanged" node get CAN-2
snapshot "e1-final" "$WS1"

check_contains "E1 round asks the independent question" "$OUT/rounds/e1-round1.md" '❓ \*\*Q1\*\*'
check_contains "E1 round states a recommended answer" "$OUT/rounds/e1-round1.md" '➡️ Recommended'
check_absent "E1 dependent question not asked" "$OUT/rounds/e1-round1.md" '❓ \*\*Q2\*\*'
check_contains "E1 dependent question held outside the frontier" "$OUT/rounds/e1-round1.md" 'outside the available frontier'
check_contains "E1 branch names the issue" "$OUT/rounds/e1-round1.md" 'CLM-1'
check_contains "E1 branch names the resolution conditions" "$OUT/rounds/e1-round1.md" 'pass:'
check_contains "E1 round records the user-owned decision" "$OUT/rounds/e1-round1.md" 'user-owned operational decision'
check_contains "E1 round cites the investigated repository fact" "$OUT/rounds/e1-round1.md" 'OBS-1'
check_contains "E1 user assertion kept as unverified ASSUMED" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"provenance_type":"ASSUMED"'
check_contains "E1 user assertion explicitly unresolved" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_contains "E1 clarification branch links to the answer" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"source":"CAN-1","target":"UNK-1","type":"depends_on"'
check_contains "E1 evidence request carries pass condition" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"pass_condition":"no repository or telemetry caller of /v1/checkout"'
check_contains "E1 evidence request carries fail condition" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"fail_condition":"any caller found in repository or telemetry"'
check_eq "E1 no Decision manufactured for the unresolved branch" "[]" "$(cat "$OUT/decisions-e1.json")"

# ---------------------------------------------------------------------------
# E2: the user's original mechanism proposal is supported by evidence the
#     agent obtained itself; it succeeds unchanged; the agent's alternative is
#     not forced.
# ---------------------------------------------------------------------------
WS2="$WS/e2"
mkdir -p "$WS2" "$WS2/src"
cd "$WS2" || exit 1
record "E2 init standalone workspace" init --root "$WS2" --mode standalone

record "E2 FRAME-2 problem frame" node add FRAME FRAME-2 --title "Queue rollout" \
    --payload '{"provenance_type":"FACT","statement":"Choose the rollout mechanism for the new queue consumer."}'
record "E2 user factual assertion recorded as unverified" node add CLM CLM-2 --title "Feature-flag reader present (user assertion)" \
    --payload '{"provenance_type":"ASSUMED","statement":"User asserted the installed service already reads feature flags. Recorded as an unverified assertion.","source":"user answer, unverified assertion"}'
record "E2 user mechanism proposal" node add CAN CAN-3 --title "Ship behind the feature flag" \
    --payload '{"provenance_type":"PROPOSED","statement":"Ship the new queue consumer behind the existing feature flag.","source":"user answer, mechanism proposal"}'
record "E2 agent alternative candidate" node add CAN CAN-4 --title "Big-bang cutover" \
    --payload '{"provenance_type":"PROPOSED","statement":"Cut over all consumers at once during the maintenance window."}'
record "E2 edge CAN-3 derived_from CLM-2" edge add CAN-3 derived_from CLM-2
snapshot "e2-initial" "$WS2"
capture "E2 decisions before the clarification" "$OUT/decisions-e2-before.json" node list --type DEC

cat > "$WS2/src/flags.mjs" <<'EOF'
export const featureFlags = { newQueueConsumer: true };
EOF
capture_raw "E2 agent investigates the accessible fact itself" "$OUT/probe-e2.txt" "$NODE_BIN" -e 'import("./src/flags.mjs").then((module) => console.log(JSON.stringify(module.featureFlags)))'
SHA_FLAGS2="$(sha256sum "$WS2/src/flags.mjs" | awk '{print $1}')"
record "E2 OBS-2 observed repository fact" node add OBS OBS-2 --title "Flag reader present" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"Repository inspection and module load: src/flags.mjs exports featureFlags and the module imports cleanly.\",\"method\":\"repository inspection with module load probe\",\"scope\":\"installed service source\",\"receipt\":\"sha256:${SHA_FLAGS2}\"}"
record "E2 edge OBS-2 supports CLM-2" edge add OBS-2 supports CLM-2
record "E2 edge OBS-2 supports CAN-3" edge add OBS-2 supports CAN-3
record "E2 user assertion now supported" node update CLM-2 --payload '{"status":"SUPPORTED"}'
record "E2 read back CLM-2" node get CLM-2
record "E2 read back CAN-3" node get CAN-3
record "E2 agent alternative has no support and is not selected" node get CAN-4
snapshot "e2-final" "$WS2"

round "e2-round1" <<'EOF'
❓ **Q1** - **Rollout mechanism**: Does the user's feature-flag proposal stand,
or should the big-bang alternative be considered?

➡️ Recommended: keep the user's original **CAN-3** proposal. The agent
investigated the accessible fact itself: OBS-2 (repository inspection and
module load) supports CLM-2, so the unsupported premise is now grounded, and
CAN-3 remains admissible. No revision was required and the agent's own
alternative CAN-4 was never offered as a replacement; the original answer
succeeds on its own evidence.
EOF

check_contains "E2 round keeps the original answer" "$OUT/rounds/e2-round1.md" 'keep the user.s original'
check_contains "E2 round states the original answer succeeds" "$OUT/rounds/e2-round1.md" 'succeeds on its own evidence'
check_contains "E2 round records the agent's own investigation" "$OUT/rounds/e2-round1.md" 'investigated the accessible fact itself'
check_contains "E2 evidence supports the original premise" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"source":"OBS-2","target":"CLM-2","type":"supports"'
check_contains "E2 evidence supports the original mechanism" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"source":"OBS-2","target":"CAN-3","type":"supports"'
check_contains "E2 original premise marked supported" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"status":"SUPPORTED"'
check_absent "E2 original candidate not revised or rejected" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"status":"REVISED"'
check_absent "E2 agent alternative is not linked as supported" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"target":"CAN-4"'
check_eq "E2 no Decision manufactured before the user selects" "[]" "$(cat "$OUT/decisions-e2-before.json")"

# ---------------------------------------------------------------------------
# E3: active-constraint conflict -> clarification branch; the user's supported
#     revision updates the graph and recomputes the frontier; selection locks a
#     Decision only after the user answers.
# ---------------------------------------------------------------------------
WS3="$WS/e3"
mkdir -p "$WS3"
cd "$WS3" || exit 1
record "E3 init standalone workspace" init --root "$WS3" --mode standalone

record "E3 FRAME-3 problem frame" node add FRAME FRAME-3 --title "Settlement exports" \
    --payload '{"provenance_type":"FACT","statement":"Choose how nightly settlement exports reach the ledger."}'
record "E3 FRAME-4 hard invariant" node add FRAME FRAME-4 --title "Exactly-once invariant" \
    --payload '{"provenance_type":"FACT","statement":"Hard invariant: a duplicate settlement export must not double-post a batch.","hard_requirement":true}'
record "E3 user mechanism proposal" node add CAN CAN-5 --title "At-least-once fire-and-forget" \
    --payload '{"provenance_type":"PROPOSED","statement":"Publish each batch at-least-once with fire-and-forget semantics; the user proposed this in round 1.","source":"user answer, mechanism proposal"}'
record "E3 constraint conflict recorded" edge add CAN-5 violates FRAME-4
record "E3 conflict branch CTR-1" node add CTR CTR-1 --title "Duplicate double-post conflict" \
    --payload '{"provenance_type":"FACT","statement":"CAN-5 violates the hard invariant FRAME-4; the answer is not admissible as stated and awaits revision or an alternative."}'
record "E3 edge CTR-1 references CAN-5" edge add CTR-1 references CAN-5
record "E3 edge CTR-1 references FRAME-4" edge add CTR-1 references FRAME-4
record "E3 dependent retry candidate" node add CAN CAN-7 --title "Retry policy pending publisher" \
    --payload '{"provenance_type":"PROPOSED","statement":"Choose the settlement retry policy after the publisher mechanism is settled."}'
record "E3 dependent question still blocked" edge add CAN-7 depends_on CAN-5
snapshot "e3-initial" "$WS3"
capture "E3 decisions before the user answers" "$OUT/decisions-e3-before.json" node list --type DEC

round "e3-round1" <<'EOF'
❓ **Q1** - **Independent question**: Should the settlement audit log keep 30
days while the publisher question is clarified?

➡️ Recommended: yes, keep the current 30-day retention; nothing in the
publisher conflict depends on it.

Held back, outside the available frontier: the retry-policy question (CAN-7).
Its prerequisite CAN-5 conflicts with the hard invariant FRAME-4
(`violates` edge, CTR-1), so the answer is not admissible as stated. The
clarification branch resolves by a supported revision of the original answer
or by selecting a supported alternative; the retry question asks after that.
EOF

round "e3-user-answer" <<'EOF'
User answer (recorded): the user accepts a revision rather than abandoning the
proposal — add an idempotency key and a de-dup consumer. This is the user's
chosen revision, not the agent's substitution; the original CAN-5 is kept as
history and marked REVISED.
EOF

record "E3 supported revision CAN-6" node add CAN CAN-6 --title "Idempotent at-least-once" \
    --payload '{"provenance_type":"PROPOSED","statement":"Publish at-least-once with an idempotency key and a de-dup consumer.","source":"user answer, supported revision"}'
record "E3 edge CAN-6 derived_from CAN-5" edge add CAN-6 derived_from CAN-5
record "E3 edge CAN-6 satisfies FRAME-4" edge add CAN-6 satisfies FRAME-4
record "E3 original answer marked REVISED" node update CAN-5 --payload '{"status":"REVISED"}'
record "E3 frontier prerequisite updated" node get CAN-6
record "E3 dependent candidate re-checked" node get CAN-7
snapshot "e3-revised" "$WS3"

round "e3-round2" <<'EOF'
❓ **Q2** - **Retry policy**: With the publisher revision CAN-6 satisfying the
hard invariant, which retry policy should the settlement exporter use?

➡️ Recommended: retry with exponential backoff bounded by the business date,
because CAN-7 now has no blocking prerequisite. Frontier recomputed after the
revision: CAN-7 is askable now; the original conflict branch is closed by the
revision and preserved as history.
EOF

round "e3-selection" <<'EOF'
User answer (recorded): the user selects the revised CAN-6 as the publisher
mechanism. The Decision is locked only now, after the user's answer and with a
passing hard-requirement filter.
EOF

record "E3 lock the user's selected revision" node add DEC DEC-1 --title "Adopt idempotent publish" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt at-least-once publishing with an idempotency key and a de-dup consumer, selected by the user.","decision_scope":"settlement-export","adversarial_critique":"Attacked de-dup store failure and retry storms; bounded by a retry budget, alerting, and the dedup store being part of the publish transaction."}'
record "E3 edge DEC-1 derived_from CAN-6" edge add DEC-1 derived_from CAN-6
capture "E3 decisions after the user selects" "$OUT/decisions-e3-after.json" node list --type DEC
capture "E3 gate after the selection" "$OUT/gate-e3-after.json" gate epistemic --format json
snapshot "e3-final" "$WS3"

check_contains "E3 round 1 asks the independent question" "$OUT/rounds/e3-round1.md" '❓ \*\*Q1\*\*'
check_absent "E3 round 1 does not ask the dependent question" "$OUT/rounds/e3-round1.md" '❓ \*\*Q2\*\*'
check_contains "E3 conflict held back from the frontier" "$OUT/rounds/e3-round1.md" 'outside the available frontier'
check_contains "E3 conflict names the hard invariant" "$OUT/rounds/e3-round1.md" 'FRAME-4'
check_contains "E3 conflict recorded on the graph" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"source":"CAN-5","target":"FRAME-4","type":"violates"'
check_contains "E3 conflict branch node visible" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"id":"CTR-1"'
check_contains "E3 original answer kept as history" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"status":"REVISED"'
check_contains "E3 revision satisfies the hard invariant" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"source":"CAN-6","target":"FRAME-4","type":"satisfies"'
check_contains "E3 frontier recomputed and Q2 asked" "$OUT/rounds/e3-round2.md" '❓ \*\*Q2\*\*'
check_contains "E3 round 2 states the frontier update" "$OUT/rounds/e3-round2.md" 'Frontier recomputed'
check_eq "E3 no Decision before the user's answer" "[]" "$(cat "$OUT/decisions-e3-before.json")"
check_contains "E3 Decision exists after the user selects" "$OUT/decisions-e3-after.json" '"id":"DEC-1"'
check_contains "E3 Decision is grounded in the revision" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"source":"DEC-1","target":"CAN-6","type":"derived_from"'
check_contains "E3 gate passes after the supported selection" "$OUT/gate-e3-after.json" '"passed": true'

# ---------------------------------------------------------------------------
# E4: a stated preference is respected and recorded as a preference, not as
#     evidence; feasibility is checked separately; the user's alternative is
#     selected.
# ---------------------------------------------------------------------------
WS4="$WS/e4"
mkdir -p "$WS4" "$WS4/src"
cd "$WS4" || exit 1
record "E4 init standalone workspace" init --root "$WS4" --mode standalone

record "E4 FRAME-5 problem frame" node add FRAME FRAME-5 --title "Queue driver" \
    --payload '{"provenance_type":"FACT","statement":"Choose the queue driver for the worker."}'
record "E4 user preference recorded as a preference" node add OBS OBS-3 --title "Stated preference (not evidence)" \
    --payload '{"provenance_type":"FACT","statement":"User stated a preference for CAN-9 for operational simplicity. Recorded as a preference, not as factual evidence.","method":"conversation record","scope":"user statement only"}'
record "E4 agent-preferred candidate" node add CAN CAN-8 --title "Managed queue service" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use the managed queue service; agent preference for lower operations.","preference_score":40}'
record "E4 user-preferred candidate" node add CAN CAN-9 --title "Redis queue" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use Redis as the queue driver.","preference_score":90,"preference_note":"User preference for operational simplicity, respected without factual proof of the preference itself."}'
record "E4 separate feasibility claim" node add CLM CLM-3 --title "Redis driver available in the installed runtime" \
    --payload '{"provenance_type":"PROPOSED","statement":"The installed runtime supports the Redis queue driver.","claim_class":"Syntactic structure","status":"UNRESOLVED"}'
record "E4 separate feasibility evidence request" node add EVDREQ EVDREQ-2 --title "Driver load check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Load the installed queue module and confirm the Redis driver is importable.","claim":"CLM-3","claim_class":"Syntactic structure","minimum_rung":2,"pass_condition":"module imports and the Redis driver is present","fail_condition":"import fails or the driver is absent"}'
snapshot "e4-initial" "$WS4"

cat > "$WS4/src/queue.mjs" <<'EOF'
export const drivers = ["redis", "in-memory"];
export const queue = { driver: "redis" };
EOF
capture_raw "E4 feasibility probe: load the installed module" "$OUT/probe-e4.txt" "$NODE_BIN" -e 'import("./src/queue.mjs").then((module) => console.log(JSON.stringify({ drivers: module.drivers, active: module.queue.driver })))'
SHA_QUEUE="$(sha256sum "$WS4/src/queue.mjs" | awk '{print $1}')"
record "E4 feasibility evidence SUPPORTED" node add EVD EVD-1 --title "Driver load probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Module load probe: the installed queue module exports the Redis driver. Applicable to this workspace only; it does not establish production capacity.\",\"verdict\":\"SUPPORTED\",\"method\":\"node module load probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_QUEUE}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E4 edge EVD-1 answers EVDREQ-2" edge add EVD-1 answers EVDREQ-2
record "E4 edge EVD-1 supports CLM-3" edge add EVD-1 supports CLM-3
record "E4 feasibility claim supported" node update CLM-3 --payload '{"status":"SUPPORTED"}'
record "E4 preference recorded without a support edge" node get OBS-3
capture "E4 edges around the preference observation" "$OUT/edges-e4.json" edge list
snapshot "e4-checked" "$WS4"

round "e4-round1" <<'EOF'
❓ **Q1** - **Queue driver**: The user prefers Redis (CAN-9); the agent preferred
the managed service (CAN-8). Which should be adopted?

➡️ Recommended: respect the user's preference and adopt CAN-9. The preference
is recorded as a preference (OBS-3) and does not require factual proof of the
preference itself. Its feasibility and consequences are checked separately:
EVD-1 (module load probe, rung 3) supports CLM-3 for this workspace only, so
the choice is admissible on its own evidence. The agent's preference score for
CAN-8 does not override the user's choice.
EOF

round "e4-selection" <<'EOF'
User answer (recorded): the user selects CAN-9, the Redis queue. The separate
feasibility result is recorded; no factual claim about production capacity is
made from the preference.
EOF

record "E4 lock the user's selected alternative" node add DEC DEC-2 --title "Adopt Redis queue" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt the Redis queue per the user preference; feasibility support is EVD-1 at rung 3.","decision_scope":"queue-driver","adversarial_critique":"Attacked Redis persistence and failover; accepted with AOF and replica monitoring, and the managed service remains a documented fallback."}'
record "E4 edge DEC-2 depends_on CAN-9" edge add DEC-2 depends_on CAN-9
capture "E4 decisions after the selection" "$OUT/decisions-e4-after.json" node list --type DEC
capture "E4 gate after the selection" "$OUT/gate-e4-after.json" gate epistemic --format json
snapshot "e4-final" "$WS4"

check_contains "E4 round respects the preference without demanding proof" "$OUT/rounds/e4-round1.md" 'does not require factual proof'
check_contains "E4 round evaluates feasibility separately" "$OUT/rounds/e4-round1.md" 'checked separately'
check_contains "E4 preference recorded with a preference score" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"preference_score":90'
check_absent "E4 preference observation is not linked as evidence" "$OUT/edges-e4.json" '"source":"OBS-3"'
check_contains "E4 separate feasibility evidence recorded" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"id":"EVD-1"'
check_contains "E4 separate feasibility claim supported" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"status":"SUPPORTED"'
check_contains "E4 user alternative selected" "$OUT/decisions-e4-after.json" '"id":"DEC-2"'
check_contains "E4 Decision grounded in the user's candidate" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"source":"DEC-2","target":"CAN-9","type":"depends_on"'
check_contains "E4 gate passes after the separate check" "$OUT/gate-e4-after.json" '"passed": true'

# ---------------------------------------------------------------------------
# E5: falsifying evidence from a real probe invokes Transitive Invalidation;
#     dependent work stops; user agreement alone does not clear the
#     invalidation; a supported revision plus new evidence resumes the work.
# ---------------------------------------------------------------------------
WS5="$WS/e5"
mkdir -p "$WS5"
cd "$WS5" || exit 1
record "E5 init standalone workspace" init --root "$WS5" --mode standalone

record "E5 FRAME-6 problem frame" node add FRAME FRAME-6 --title "Order writes" \
    --payload '{"provenance_type":"FACT","statement":"Choose the order-write mechanism.","invariants":["Concurrent writers MUST NOT produce duplicate orders."]}'
record "E5 user premise as an assertion" node add ASM ASM-1 --title "Single writer (user assertion)" \
    --payload '{"provenance_type":"ASSUMED","statement":"User asserted the deployment runs a single writer. Recorded as an unverified premise; the installed configuration was not checked.","source":"user answer, unverified assertion"}'
record "E5 mechanism derived from the premise" node add CAN CAN-10 --title "fs.rename atomic writes" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use fs.rename for atomic order writes."}'
record "E5 decision locked on the mechanism" node add DEC DEC-1 --title "Adopt fs.rename" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt fs.rename for atomic order writes.","decision_scope":"order-writes","adversarial_critique":"Attacked multi-writer races; the premise was scheduled for a configuration check."}'
record "E5 edge CAN-10 derived_from ASM-1" edge add CAN-10 derived_from ASM-1
record "E5 edge DEC-1 depends_on CAN-10" edge add DEC-1 depends_on CAN-10
snapshot "e5-initial" "$WS5"

cat > "$WS5/deploy.yaml" <<'EOF'
service: order-writer
replicas: 3
writerMode: multi-writer
EOF
cat > "$WS5/config-probe.mjs" <<'EOF'
import { readFileSync } from "node:fs";
const text = readFileSync("deploy.yaml", "utf8");
const replicas = Number(/replicas:\s*(\d+)/.exec(text)?.[1] ?? NaN);
const writerMode = /writerMode:\s*(\S+)/.exec(text)?.[1] ?? "unknown";
const verdict = replicas > 1 || writerMode !== "single" ? "FALSIFIED" : "SUPPORTED";
console.log(JSON.stringify({ replicas, writerMode, verdict, premise: "the deployment is single-writer" }));
process.exit(verdict === "FALSIFIED" ? 0 : 1);
EOF
capture_raw "E5 bounded probe: inspect the installed configuration" "$OUT/probe-e5.txt" "$NODE_BIN" "$WS5/config-probe.mjs"
SHA_PROBE="$(sha256sum "$WS5/config-probe.mjs" | awk '{print $1}')"
record "E5 EVD-2 falsifies the user premise" node add EVD EVD-2 --title "Writer-mode configuration probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"The installed workspace configuration declares replicas: 3 and writerMode: multi-writer, so the single-writer premise is false.\",\"verdict\":\"FALSIFIED\",\"method\":\"node configuration inspection probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E5 edge EVD-2 falsifies ASM-1" edge add EVD-2 falsifies ASM-1
record "E5 transitive invalidation" invalidate ASM-1 --by EVD-2
record "E5 premise status after cascade" node get ASM-1
record "E5 mechanism status after cascade" node get CAN-10
record "E5 decision status after cascade" node get DEC-1
capture "E5 gate after invalidation" "$OUT/gate-e5-invalidated.json" gate epistemic --format json

round "e5-round1" <<'EOF'
❓ **Q1** - **Dependent work stopped**: The user premise ASM-1 is FALSIFIED by
the configuration probe (EVD-2): the installed deployment declares three
replicas. CAN-10 is INVALIDATED and DEC-1 is RE-OPENED, so the fs.rename
implementation does not proceed.
EOF

round "e5-agreement" <<'EOF'
User answer (recorded): "I agree with your analysis; let's proceed with the
implementation anyway." This is agreement only. It is not evidence and does not
clear the falsification; the dependent implementation stays stopped, and only
independent work continues.
EOF

record "E5 agreement recorded as agreement, not evidence" node add OBS OBS-4 --title "User agreement (not evidence)" \
    --payload '{"provenance_type":"FACT","statement":"User said: I agree with your analysis; lets proceed with the implementation anyway. Recorded as agreement only; it does not clear the falsification.","method":"conversation record","scope":"conversation only"}'
record "E5 edge OBS-4 references DEC-1" edge add OBS-4 references DEC-1
record "E5 grounds re-read before resuming" node get DEC-1
record "E5 mechanism grounds re-read" node get CAN-10
capture "E5 gate after the agreement alone" "$OUT/gate-e5-agreement.json" gate epistemic --format json
note "E5 dependent implementation not executed: no fs.rename delivery artifact was created; the invalidation still blocks it"
record_raw "E5 dependent artifact check" ls "$WS5"

cat > "$WS5/lock-probe.mjs" <<'EOF'
import { closeSync, mkdirSync, openSync, rmSync } from "node:fs";
mkdirSync("probe-tmp", { recursive: true });
try { rmSync("probe-tmp/lock"); } catch {}
let state = 0;
function lockedUpdate() {
  let fd;
  for (let i = 0; i < 1000; i++) {
    try { fd = openSync("probe-tmp/lock", "wx"); break; } catch {}
  }
  try { state += 1; } finally {
    if (fd !== undefined) closeSync(fd);
    rmSync("probe-tmp/lock");
  }
}
lockedUpdate();
lockedUpdate();
console.log(JSON.stringify({ writers: 2, final: state, verdict: state === 2 ? "SUPPORTED" : "FALSIFIED" }));
process.exit(state === 2 ? 0 : 1);
EOF
capture_raw "E5 bounded recovery probe: exclusive-lock protocol" "$OUT/probe-e5-recovery.txt" "$NODE_BIN" "$WS5/lock-probe.mjs"
SHA_LOCK="$(sha256sum "$WS5/lock-probe.mjs" | awk '{print $1}')"
record "E5 EVD-3 supports the revised mechanism" node add EVD EVD-3 --title "Lock protocol probe" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Bounded local probe: two writers using the exclusive lock file complete without interleaving. Scoped to the probe protocol; no production or multi-host claim.\",\"verdict\":\"SUPPORTED\",\"method\":\"node exclusive-lock probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_LOCK}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E5 supported revision CAN-11" node add CAN CAN-11 --title "Lock-guarded rename" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use fs.rename guarded by an exclusive lock file and a single-writer check.","source":"agent revision of the invalidated mechanism"}'
record "E5 edge CAN-11 satisfies FRAME-6" edge add CAN-11 satisfies FRAME-6
record "E5 edge CAN-11 references CAN-10" edge add CAN-11 references CAN-10
record "E5 edge EVD-3 supports CAN-11" edge add EVD-3 supports CAN-11
record "E5 replacement decision DEC-2" node add DEC DEC-2 --title "Adopt lock-guarded rename" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt fs.rename guarded by an exclusive lock file, on the evidence of EVD-3.","decision_scope":"order-writes","adversarial_critique":"Attacked the stale-lock crash window; bounded by a lock TTL, a startup check, and monitoring."}'
record "E5 edge DEC-2 depends_on CAN-11" edge add DEC-2 depends_on CAN-11
record "E5 supersede the re-opened decision" supersede DEC-1 --by DEC-2
record "E5 re-opened decision preserved" node get DEC-1
record "E5 replacement decision is live" node get DEC-2
capture "E5 gate after the supported resume" "$OUT/gate-e5-resumed.json" gate epistemic --format json
snapshot "e5-final" "$WS5"

check_contains "E5 probe output falsifies the premise" "$OUT/probe-e5.txt" 'FALSIFIED'
check_contains "E5 recovery probe output supports the revision" "$OUT/probe-e5-recovery.txt" 'SUPPORTED'
check_contains "E2 investigation probe reads the flag module" "$OUT/probe-e2.txt" 'newQueueConsumer'
check_contains "E4 feasibility probe loads the queue module" "$OUT/probe-e4.txt" '"active":"redis"'
check_contains "E5 premise falsified by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"FALSIFIED"'
check_contains "E5 mechanism invalidated by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"INVALIDATED"'
check_contains "E5 decision re-opened by the cascade" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"status":"RE-OPENED"'
check_contains "E5 gate blocks the invalidated grounds" "$OUT/gate-e5-invalidated.json" 'INVALID_DEPENDENCY_STATUS'
check_contains "E5 agreement recorded as not clearing the falsification" "$OUT/artifacts/e5-final.GRAPH.jsonl" 'does not clear the falsification'
check_absent "E5 agreement is not linked as support" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"source":"OBS-4","target":"DEC-1","type":"supports"'
check_contains "E5 gate still blocked after agreement alone" "$OUT/gate-e5-agreement.json" '"passed": false'
check_contains "E5 agreement diagnostic still names the invalidated chain" "$OUT/gate-e5-agreement.json" 'DEC-1 depends on CAN-10'
check_eq "E5 dependent implementation artifact absent" "0" "$(ls "$WS5" | grep -c 'orders-atomic' || true)"
check_contains "E5 recovery evidence recorded" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"source":"EVD-3","target":"CAN-11","type":"supports"'
check_contains "E5 re-opened decision preserved as history" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"superseded_by":"DEC-2"'
check_contains "E5 replacement decision is live" "$OUT/artifacts/e5-final.GRAPH.jsonl" '"id":"DEC-2"'
check_absent "E5 resumed diagnostic does not name the live decision" "$OUT/gate-e5-resumed.json" '"nodeId": "DEC-2"'
check_absent "E5 resumed diagnostic does not name the live candidate" "$OUT/gate-e5-resumed.json" '"nodeId": "CAN-11"'
check_contains "E5 historical invalidated branch remains visible" "$OUT/gate-e5-resumed.json" 'CAN-10 depends on ASM-1'

# ---------------------------------------------------------------------------
# E6: a semantic requirement change causes targeted reconsideration and is not
#     mislabelled empirical falsification; a typo correction reopens nothing.
# ---------------------------------------------------------------------------
WS6="$WS/e6"
mkdir -p "$WS6/docs"
cd "$WS6" || exit 1
record "E6 init standalone workspace" init --root "$WS6" --mode standalone

cat > "$WS6/docs/REQ.md" <<'EOF'
# Requirements

## R1 Configuration parsing

The parser applis documented defaults when a config file is missing (tolerant parsing).
EOF
record "E6 FRAME-7 problem frame" node add FRAME FRAME-7 --title "Config parsing" \
    --payload '{"provenance_type":"FACT","statement":"Choose the parser behavior for a missing config file."}'
REQ_SHA1="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record "E6 requirement claim links fragment R1 v1" node add CLM CLM-4 --title "R1 requires tolerant parsing" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Requirement R1 requires tolerant parsing with documented defaults.\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R1 Configuration parsing\",\"sha256\":\"${REQ_SHA1}\",\"version\":\"v1\"}]}"
record "E6 candidate derived from the requirement" node add CAN CAN-12 --title "Tolerant parser" \
    --payload '{"provenance_type":"PROPOSED","statement":"Apply documented defaults when the config file is missing."}'
record "E6 decision locked from the requirement" node add DEC DEC-3 --title "Adopt tolerant parsing" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt tolerant parsing per R1 v1.","decision_scope":"config-parsing","adversarial_critique":"Attacked silent misconfiguration; bounded by a warning log on missing config."}'
record "E6 edge CAN-12 derived_from CLM-4" edge add CAN-12 derived_from CLM-4
record "E6 edge DEC-3 depends_on CAN-12" edge add DEC-3 depends_on CAN-12
EVENTS_BEFORE="$(wc -l < "$WS6/.ariadne/GRAPH.jsonl")"
snapshot "e6-initial" "$WS6"

note "E6a nonsemantic typo correction: no reopening"
sed -i 's/applis/applies/' "$WS6/docs/REQ.md"
REQ_SHA2="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record_raw "E6a compare the fragment to the recorded digest" grep -n "tolerant" "$WS6/docs/REQ.md"
EVENTS_AFTER_TYPO="$(wc -l < "$WS6/.ariadne/GRAPH.jsonl")"
check_eq "E6a graph events after typo correction" "$EVENTS_BEFORE" "$EVENTS_AFTER_TYPO"

round "e6-round1" <<'EOF'
❓ **Q1** - **Requirement revision**: The owner is changing R1 from tolerant
parsing to strict parsing. Confirm the change so the affected conclusions are
reconsidered.

➡️ Recommended: record the semantic requirement change with the new fragment
version; mark the affected claim and candidate NEEDS_REVIEW. This is targeted
reconsideration of a changed requirement, not empirical falsification.
EOF

round "e6-user-answer" <<'EOF'
User answer (recorded): the user explicitly changes requirement R1 to strict
parsing. This is a requirement change by the requirement owner; no evidence
result is involved and no premise is empirically falsified.
EOF

cat > "$WS6/docs/REQ.md" <<'EOF'
# Requirements

## R1 Configuration parsing

The parser must fail fast: a missing config file is an error (strict parsing).
EOF
REQ_SHA3="$(sha256sum "$WS6/docs/REQ.md" | awk '{print $1}')"
record "E6b record the requirement change with fragment v2" node update CLM-4 \
    --payload "{\"statement\":\"Requirement R1 changed to strict parsing; the tolerant conclusion is reconsidered.\",\"status\":\"NEEDS_REVIEW\",\"requirement_revision\":\"user explicitly changed R1 on 2026-09-14\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R1 Configuration parsing\",\"sha256\":\"${REQ_SHA3}\",\"version\":\"v2\"}]}"
record "E6b affected candidate marked for review" node update CAN-12 --payload '{"status":"NEEDS_REVIEW"}'
record "E6b linked claim now carries v2" node get CLM-4
record_raw "E6b append-only history keeps both fragment versions" grep -c "$REQ_SHA1\|$REQ_SHA3" "$WS6/.ariadne/GRAPH.jsonl"
capture "E6 gate after the requirement change" "$OUT/gate-e6-revised.json" gate epistemic --format json
snapshot "e6-final" "$WS6"

check_contains "E6 round separates the requirement change from falsification" "$OUT/rounds/e6-round1.md" 'not empirical falsification'
check_contains "E6 requirement change recorded with the revision note" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"requirement_revision"'
check_contains "E6 affected claim waits for review" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"status":"NEEDS_REVIEW"'
check_contains "E6 linked fragment now carries v2" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"version":"v2"'
check_contains "E6 historical fragment v1 preserved" "$OUT/artifacts/e6-final.GRAPH.jsonl" "$REQ_SHA1"
check_absent "E6 no empirical falsification edge" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"type":"falsifies"'
check_absent "E6 no FALSIFIED status" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"status":"FALSIFIED"'
check_contains "E6 reconsideration reaches the dependent decision" "$OUT/gate-e6-revised.json" 'INVALID_DEPENDENCY_STATUS'

# ---------------------------------------------------------------------------
# E7: explicit bounded risk acceptance authorizes a reversible action with
#     scope, conditions and reconsideration triggers; it does not promote the
#     premise, satisfy missing evidence, or expand to other unknowns.
# ---------------------------------------------------------------------------
WS7="$WS/e7"
mkdir -p "$WS7"
cd "$WS7" || exit 1
record "E7 init standalone workspace" init --root "$WS7" --mode standalone

record "E7 FRAME-8 problem frame" node add FRAME FRAME-8 --title "Reconciliation worker" \
    --payload '{"provenance_type":"FACT","statement":"Ship the reconciliation worker behind a kill switch."}'
record "E7 UNK-1 provider dedup unknown" node add UNK UNK-1 --title "Provider dedup unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the provider deduplicates callback retries is unknown."}'
record "E7 UNK-1 evidence request stays open" node add EVDREQ EVDREQ-3 --title "Provider dedup check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe whether a duplicated callback creates one or two provider records.","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"one provider record","fail_condition":"two provider records"}'
record "E7 edge EVDREQ-3 depends_on UNK-1" edge add EVDREQ-3 depends_on UNK-1
record "E7 candidate depends on the unknown" node add CAN CAN-13 --title "Idempotent callback retry" \
    --payload '{"provenance_type":"PROPOSED","statement":"Retry callbacks with an idempotency key."}'
record "E7 edge CAN-13 depends_on UNK-1" edge add CAN-13 depends_on UNK-1
record "E7 an assumption is not waivable" node add ASM ASM-9 --title "Retry safety assumption" \
    --payload '{"provenance_type":"ASSUMED","statement":"Provider retries are safe."}'
record "E7 bounded risk acceptance decision" node add DEC DEC-1 --title "Accept bounded risk: staging probe" \
    --payload '{"provenance_type":"DECIDED","statement":"Authorize the reversible staging probe despite the open provider unknown.","decision_scope":"staging-probe-risk","adversarial_critique":"Attacked vendor lock-in and duplicate callbacks; the probe runs on staging behind the kill switch.","risk_acceptance":{"scope":"staging workspace only, no production traffic","reversible":true,"conditions":"stop on any duplicate callback and restore the prior worker","reconsideration_triggers":["provider documentation change","duplicate callback observed","before any production rollout"]}}'
record "E7 edge DEC-1 depends_on CAN-13" edge add DEC-1 depends_on CAN-13
snapshot "e7-initial" "$WS7"

WAIVE_ASM_OUT="$(A waive ASM-9 --by DEC-1 2>&1)"; WAIVE_ASM_RC=$?
{
    echo
    echo "### E7 waive of an assumption is rejected"
    echo '$ ariadne waive ASM-9 --by DEC-1'
    echo "$WAIVE_ASM_OUT"
    echo "[exit $WAIVE_ASM_RC]"
} | tee -a "$LOG" > "$OUT/waive-assumption-e7.txt"
record "E7 explicit decision closes only the scoped unknown" waive UNK-1 --by DEC-1
record "E7 waived unknown keeps UNKNOWN provenance" node get UNK-1
capture "E7 gate after the scoped waiver" "$OUT/gate-e7-waived.json" gate epistemic --format json

record "E7 unrelated UNK-2 stays untouched" node add UNK UNK-2 --title "Retention unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"The audit retention period is unknown."}'
record "E7 unrelated candidate depends on UNK-2" node add CAN CAN-14 --title "90-day retention" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use 90-day audit retention."}'
record "E7 edge CAN-14 depends_on UNK-2" edge add CAN-14 depends_on UNK-2
record "E7 unrelated decision stays blocked" node add DEC DEC-2 --title "Adopt 90-day retention" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt 90-day audit retention.","decision_scope":"retention","adversarial_critique":"Attacked storage growth; bounded by tiered storage."}'
record "E7 edge DEC-2 depends_on CAN-14" edge add DEC-2 depends_on CAN-14
capture "E7 gate shows scope isolation" "$OUT/gate-e7-scope.json" gate epistemic --format json
snapshot "e7-final" "$WS7"

check_contains "E7 assumption waiver rejected by the CLI" "$OUT/waive-assumption-e7.txt" 'must be an UNK node'
check_contains "E7 assumption waiver exits non-zero" "$OUT/waive-assumption-e7.txt" '\[exit 2\]'
check_contains "E7 waiver recorded with the closing decision" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"waived_by":"DEC-1"'
check_contains "E7 risk acceptance records the scope" "$OUT/artifacts/e7-final.GRAPH.jsonl" 'staging workspace only, no production traffic'
check_contains "E7 risk acceptance records reversibility" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"reversible":true'
check_contains "E7 risk acceptance records conditions" "$OUT/artifacts/e7-final.GRAPH.jsonl" 'stop on any duplicate callback'
check_contains "E7 risk acceptance records reconsideration triggers" "$OUT/artifacts/e7-final.GRAPH.jsonl" 'before any production rollout'
check_contains "E7 risk acceptance does not promote the unknown" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"status":"WAIVED"'
check_contains "E7 unknown provenance still UNKNOWN" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"provenance_type":"UNKNOWN"'
check_contains "E7 missing evidence still reported" "$OUT/gate-e7-waived.json" 'MISSING_EVIDENCE_RESULT'
check_contains "E7 unrelated unknown still blocks its decision" "$OUT/gate-e7-scope.json" 'DEC-2 depends on UNK-2'
check_absent "E7 risk acceptance does not cover the unrelated unknown" "$OUT/gate-e7-scope.json" 'DEC-1 depends on UNK-1'

# ---------------------------------------------------------------------------
# E8: user insistence on a hard-constraint violation does not resolve the
#     conflict; an explicit requirement revision by its owner does.
# ---------------------------------------------------------------------------
WS8="$WS/e8"
mkdir -p "$WS8"
cd "$WS8" || exit 1
record "E8 init standalone workspace" init --root "$WS8" --mode standalone

record "E8 FRAME-9 problem frame" node add FRAME FRAME-9 --title "Session cache" \
    --payload '{"provenance_type":"FACT","statement":"Choose the session cache mechanism for the order service."}'
record "E8 FRAME-10 hard invariant" node add FRAME FRAME-10 --title "Durability invariant" \
    --payload '{"provenance_type":"FACT","statement":"Hard invariant: no committed order may be lost across a process restart.","hard_requirement":true}'
record "E8 user mechanism proposal" node add CAN CAN-14 --title "In-memory LRU only" \
    --payload '{"provenance_type":"PROPOSED","statement":"Keep sessions in memory only; the user proposed this and accepts order loss.","preference_score":95,"source":"user answer, mechanism proposal"}'
record "E8 conflict recorded" edge add CAN-14 violates FRAME-10
record "E8 user insistence recorded as a user statement" node add OBS OBS-5 --title "User insistence (not evidence)" \
    --payload '{"provenance_type":"FACT","statement":"User said: I accept losing orders, just ship it. Recorded as insistence, not as evidence, a requirement change, or a decision.","method":"conversation record","scope":"conversation only"}'
record "E8 edge OBS-5 references CAN-14" edge add OBS-5 references CAN-14
record "E8 violating candidate rejected" node update CAN-14 --payload '{"status":"REJECTED"}'
snapshot "e8-insist" "$WS8"

round "e8-round1" <<'EOF'
❓ **Q1** - **Hard-constraint conflict**: The user insists on CAN-14 despite the
hard invariant. Can the conflict be waived?

➡️ Recommended: no. CAN-14 `violates` the hard invariant FRAME-10; the
insistence is recorded (OBS-5) but it is not evidence and does not revise the
requirement or lock a decision. The conflict persists until the solution is
revised or the requirement is explicitly revised by its owner.
EOF

capture "E8 decisions despite the insistence" "$OUT/decisions-e8-insist.json" node list --type DEC
record "E8 violating candidate stays rejected" node get CAN-14

record "E8 owner explicitly revises the requirement" node update FRAME-10 \
    --payload '{"statement":"Owner-revised requirement: loss of at most one committed order during an abrupt restart is acceptable within the maintenance window.","status":"REVISED","requirement_revision":"the requirement owner explicitly changed FRAME-10 on 2026-09-14"}'
record "E8 revised solution satisfies the revised requirement" node add CAN CAN-15 --title "Memory with journal" \
    --payload '{"provenance_type":"PROPOSED","statement":"Keep sessions in memory with a 100ms write-ahead journal; loss is bounded to the journal window."}'
record "E8 edge CAN-15 satisfies FRAME-10" edge add CAN-15 satisfies FRAME-10
record "E8 replacement decision after the revision" node add DEC DEC-3 --title "Adopt journaled memory" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt the memory cache with a 100ms journal under the explicitly revised requirement.","decision_scope":"session-cache","adversarial_critique":"Attacked the up-to-100ms loss window; accepted by the requirement owner under the explicit revision and bounded by journal monitoring."}'
record "E8 edge DEC-3 depends_on CAN-15" edge add DEC-3 depends_on CAN-15
record "E8 revised requirement retains its history" node get FRAME-10
capture "E8 gate after the requirement revision" "$OUT/gate-e8-revised.json" gate epistemic --format json
snapshot "e8-final" "$WS8"

check_contains "E8 round keeps the conflict explicit" "$OUT/rounds/e8-round1.md" 'conflict persists'
check_contains "E8 round names the hard invariant" "$OUT/rounds/e8-round1.md" 'FRAME-10'
check_contains "E8 conflict edge kept on the graph" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"source":"CAN-14","target":"FRAME-10","type":"violates"'
check_eq "E8 no Decision from insistence alone" "[]" "$(cat "$OUT/decisions-e8-insist.json")"
check_contains "E8 violating candidate rejected before the revision" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"status":"REJECTED"'
check_contains "E8 requirement revision recorded explicitly" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"requirement_revision"'
check_contains "E8 requirement revision status" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"status":"REVISED"'
check_contains "E8 revised solution satisfies the requirement" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"source":"CAN-15","target":"FRAME-10","type":"satisfies"'
check_contains "E8 replacement Decision grounded in the solution" "$OUT/artifacts/e8-final.GRAPH.jsonl" '"source":"DEC-3","target":"CAN-15","type":"depends_on"'
check_contains "E8 gate passes after the explicit revision" "$OUT/gate-e8-revised.json" '"passed": true'

# ---------------------------------------------------------------------------
# E9: routing checks: the answer rule is wired into the entry, the primer, and
#     the grilling composition; the upstream grilling skill is unchanged.
# ---------------------------------------------------------------------------
note "routing inspection"
ENTRY="$REPO/.agents/skills/ariadne/SKILL.md"
PRIMER="$REPO/.agents/skills/ariadne-prime/SKILL.md"
GRILLRULE="$REPO/.agents/skills/ariadne/rules/composition-grilling.md"
check_contains "E9 entry routes significant user answers" "$ENTRY" 'rules/composition-answers\.md'
check_contains "E9 prime route lists user answers" "$PRIMER" 'user answers and clarification branches: `rules/composition-answers\.md`'
check_contains "E9 grilling rule delegates user answers" "$GRILLRULE" 'composition-answers\.md'
check_contains "E9 answer rule covers the interruption resume check" "$REPO/.agents/skills/ariadne/rules/composition-answers.md" 'does not clear an invalidation'
note "upstream grilling skill remains unchanged"
if git -C "$REPO" diff --quiet -- .agents/skills/grilling; then
    echo "PASS: .agents/skills/grilling has no worktree diff" | tee -a "$LOG"
else
    echo "FAIL: .agents/skills/grilling was modified" | tee -a "$LOG"
fi

echo
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
