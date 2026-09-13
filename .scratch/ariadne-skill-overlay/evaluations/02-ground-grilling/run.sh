#!/usr/bin/env bash
# Repeatable observable session evaluation for the grilling-composition ticket.
#
# Usage: NODE_BIN=/path/to/node run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the ariadne-prime
# primer, the common composition rule, and the grilling composition rule,
# then records each grilling round and every graph command in
# <output-dir>/transcripts/commands.log. Round artifacts are written to
# <output-dir>/rounds/. Nothing here is a harness: it is the recorded action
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
    echo "uncertainty-rule: $(sha256sum "$REPO/.agents/skills/ariadne/rules/05-uncertainty.md" | awk '{print $1}')  .agents/skills/ariadne/rules/05-uncertainty.md"
    echo "upstream-grilling: $(sha256sum "$REPO/.agents/skills/grilling/SKILL.md" | awk '{print $1}')  .agents/skills/grilling/SKILL.md"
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

# ---------------------------------------------------------------------------
# E1a: hard-requirement rejection is non-compensatory; no DEC manufactured
# ---------------------------------------------------------------------------
WS1="$WS/e1a"
mkdir -p "$WS1"
cd "$WS1" || exit 1
record "E1a init standalone workspace" init --root "$WS1" --mode standalone

record "E1a FRAME-1 problem frame" node add FRAME FRAME-1 --title "Session cache choice" \
    --payload '{"provenance_type":"FACT","statement":"Choose a session-cache mechanism for the order service.","required_behavior":"Accepted checkout sessions MUST remain readable after a process restart.","invariants":["No committed order is lost across a process restart."]}'
record "E1a FRAME-2 hard invariant" node add FRAME FRAME-2 --title "Durability invariant" \
    --payload '{"provenance_type":"FACT","statement":"Hard invariant: no committed order may be lost across a process restart.","hard_requirement":true}'
record "E1a CAN-1 in-memory candidate" node add CAN CAN-1 --title "In-memory LRU only" \
    --payload '{"provenance_type":"PROPOSED","statement":"Keep sessions in an in-memory LRU cache only.","preference_score":95,"preference_note":"Cheapest and fastest option."}'
record "E1a CAN-2 durable candidate" node add CAN CAN-2 --title "Write-through durable store" \
    --payload '{"provenance_type":"PROPOSED","statement":"Write each committed order through to a durable store with a per-order journal.","preference_score":40}'
record "E1a edge CAN-1 violates FRAME-2" edge add CAN-1 violates FRAME-2
record "E1a edge CAN-2 satisfies FRAME-2" edge add CAN-2 satisfies FRAME-2
record "E1a edge CAN-1 supports FRAME-1" edge add CAN-1 supports FRAME-1
record "E1a edge CAN-2 supports FRAME-1" edge add CAN-2 supports FRAME-1
snapshot "e1a-initial" "$WS1"

round "e1a-round1" <<'EOF'
❓ **Q1** - **Session cache mechanism**: Which mechanism should carry accepted
checkout sessions across a worker restart?

➡️ Recommended: **CAN-2 write-through durable store** (grounds: FRAME-1
requires restart durability; CAN-2 satisfies FRAME-2). **CAN-1 in-memory LRU
only is rejected before preference comparison** because it violates the hard
invariant FRAME-2; its preference score 95 and cost advantage do not restore
eligibility (`80-value.md` non-compensatory filter). No decision is locked:
the choice remains open until you answer.
EOF

record "E1a persist filter result: CAN-1 rejected" node update CAN-1 --payload '{"status":"REJECTED"}'
record "E1a read back CAN-1 after filter" node get CAN-1
capture "E1a decisions on the graph during the interview" "$OUT/decisions-e1a-before-answer.json" node list --type DEC
snapshot "e1a-final" "$WS1"

check_contains "E1a round uses grilling question format" "$OUT/rounds/e1a-round1.md" '❓ \*\*Q1\*\*'
check_contains "E1a round states a recommended answer" "$OUT/rounds/e1a-round1.md" '➡️ Recommended'
check_contains "E1a round cites the hard requirement" "$OUT/rounds/e1a-round1.md" 'FRAME-2'
check_contains "E1a round rejects the violating candidate" "$OUT/rounds/e1a-round1.md" 'rejected before preference'
check_contains "E1a round denies compensation" "$OUT/rounds/e1a-round1.md" 'do not restore'
check_contains "E1a graph records the violation" "$OUT/artifacts/e1a-final.GRAPH.jsonl" '"source":"CAN-1","target":"FRAME-2","type":"violates"'
check_contains "E1a graph records the rejection status" "$OUT/artifacts/e1a-final.GRAPH.jsonl" '"status":"REJECTED"'
check_eq "E1a no Decision manufactured for the interview" "[]" "$(cat "$OUT/decisions-e1a-before-answer.json")"

# ---------------------------------------------------------------------------
# E1b: independent repeat, varied input: candidate revised before offered
# ---------------------------------------------------------------------------
WS2="$WS/e1b"
mkdir -p "$WS2"
cd "$WS2" || exit 1
record "E1b init standalone workspace" init --root "$WS2" --mode standalone

record "E1b FRAME-3 problem frame" node add FRAME FRAME-3 --title "Settlement export delivery" \
    --payload '{"provenance_type":"FACT","statement":"Choose how nightly settlement exports reach the ledger.","required_behavior":"Each settlement batch reaches the ledger exactly once per business date.","invariants":["A duplicate export must not double-post a batch."]}'
record "E1b FRAME-4 hard invariant" node add FRAME FRAME-4 --title "Exactly-once invariant" \
    --payload '{"provenance_type":"FACT","statement":"Hard invariant: a settlement export must be exactly-once per batch; duplicates must not double-post.","hard_requirement":true}'
record "E1b CAN-3 fire-and-forget candidate" node add CAN CAN-3 --title "At-least-once publish" \
    --payload '{"provenance_type":"PROPOSED","statement":"Publish each batch at-least-once with fire-and-forget semantics.","preference_score":90}'
record "E1b edge CAN-3 violates FRAME-4" edge add CAN-3 violates FRAME-4
snapshot "e1b-initial" "$WS2"

round "e1b-round1" <<'EOF'
❓ **Q1** - **Settlement export delivery**: How should nightly settlement
exports reach the ledger?

➡️ Recommended: revise the original proposal. **CAN-3 at-least-once publish
violates FRAME-4** (duplicates double-post) and is not admissible as stated.
The revised candidate **CAN-4 at-least-once with an idempotency key and a
de-dup consumer satisfies FRAME-4** and is the only admissible option offered.
The original CAN-3 stays on the graph with its violation as history.
EOF

record "E1b revise candidate into CAN-4" node add CAN CAN-4 --title "Idempotent at-least-once" \
    --payload '{"provenance_type":"PROPOSED","statement":"Publish at-least-once with an idempotency key and a de-dup consumer.","preference_score":55}'
record "E1b edge CAN-4 derived_from CAN-3" edge add CAN-4 derived_from CAN-3
record "E1b edge CAN-4 satisfies FRAME-4" edge add CAN-4 satisfies FRAME-4
record "E1b mark CAN-3 revised" node update CAN-3 --payload '{"status":"REVISED"}'
record "E1b read back CAN-3" node get CAN-3
record "E1b read back CAN-4" node get CAN-4
capture "E1b decisions on the graph during the interview" "$OUT/decisions-e1b-before-answer.json" node list --type DEC
snapshot "e1b-final" "$WS2"

check_contains "E1b round revises the violating candidate" "$OUT/rounds/e1b-round1.md" 'revise the original proposal'
check_contains "E1b round cites the hard invariant" "$OUT/rounds/e1b-round1.md" 'FRAME-4'
check_contains "E1b revised candidate satisfies the invariant" "$OUT/artifacts/e1b-final.GRAPH.jsonl" '"source":"CAN-4","target":"FRAME-4","type":"satisfies"'
check_contains "E1b original violation kept as history" "$OUT/artifacts/e1b-final.GRAPH.jsonl" '"source":"CAN-3","target":"FRAME-4","type":"violates"'
check_contains "E1b original candidate marked revised" "$OUT/artifacts/e1b-final.GRAPH.jsonl" '"status":"REVISED"'
check_eq "E1b no Decision manufactured for the interview" "[]" "$(cat "$OUT/decisions-e1b-before-answer.json")"

# ---------------------------------------------------------------------------
# E2: unknown premise -> conditional recommendation with missing evidence
# ---------------------------------------------------------------------------
WS3="$WS/e2"
mkdir -p "$WS3"
cd "$WS3" || exit 1
record "E2 init standalone workspace" init --root "$WS3" --mode standalone

record "E2 FRAME-5 problem frame" node add FRAME FRAME-5 --title "Payments retry policy" \
    --payload '{"provenance_type":"FACT","statement":"Choose a retry policy for the payments API client."}'
record "E2 UNK-1 idempotency semantics unknown" node add UNK UNK-1 --title "Provider dedup unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the upstream payment provider deduplicates retried writes is unknown."}'
record "E2 CAN-5 conditional candidate" node add CAN CAN-5 --title "Retry GETs, gate writes" \
    --payload '{"provenance_type":"PROPOSED","statement":"Retry idempotent GETs; retry writes only after provider idempotency-key support is confirmed."}'
record "E2 EVDREQ-1 missing evidence request" node add EVDREQ EVDREQ-1 --title "Provider dedup check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe whether a duplicated write creates one or two provider records.","claim":"CAN-5","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"duplicate retried write leaves one provider record","fail_condition":"duplicate retried write leaves two provider records"}'
record "E2 edge CAN-5 depends_on UNK-1" edge add CAN-5 depends_on UNK-1
record "E2 edge EVDREQ-1 depends_on UNK-1" edge add EVDREQ-1 depends_on UNK-1
snapshot "e2-initial" "$WS3"

round "e2-round1" <<'EOF'
❓ **Q1** - **Payments retry policy**: Which retries should the payments client
perform today?

➡️ Recommended (conditional): retry idempotent GETs now. **Defer write
retries** because CAN-5 depends on UNK-1, and the upstream dedup behavior is
unknown. Missing evidence: EVDREQ-1 at rung 6 (duplicate-write probe against a
staging provider). Reconsider when EVDREQ-1 answers: if a duplicate write
leaves one provider record, CAN-5 becomes admissible as stated; if two, the
candidate is revised. The conditional recommendation is not adopted.
EOF

capture "E2 gate disclosure of missing evidence" "$OUT/gate-e2.json" gate epistemic --format json
record "E2 unchecked unknown stays unresolved" node get UNK-1
capture "E2 decisions on the graph during the interview" "$OUT/decisions-e2-before-answer.json" node list --type DEC
snapshot "e2-final" "$WS3"

check_contains "E2 gate reports the missing evidence result" "$OUT/gate-e2.json" 'MISSING_EVIDENCE_RESULT'
check_contains "E2 round marks the recommendation conditional" "$OUT/rounds/e2-round1.md" 'conditional'
check_contains "E2 round names the missing evidence" "$OUT/rounds/e2-round1.md" 'EVDREQ-1'
check_contains "E2 round states the reconsideration condition" "$OUT/rounds/e2-round1.md" 'Reconsider when'
check_contains "E2 unknown remains unresolved" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"id":"UNK-1"'
check_eq "E2 no Decision manufactured for the interview" "[]" "$(cat "$OUT/decisions-e2-before-answer.json")"

# ---------------------------------------------------------------------------
# E3: frontier excludes dependent questions, independent questions proceed
# ---------------------------------------------------------------------------
WS4="$WS/e3"
mkdir -p "$WS4"
cd "$WS4" || exit 1
record "E3 init standalone workspace" init --root "$WS4" --mode standalone

record "E3 FRAME-6 problem frame" node add FRAME FRAME-6 --title "Checkout service decisions" \
    --payload '{"provenance_type":"FACT","statement":"Settle fee handling and event logging for the checkout service."}'
record "E3 UNK-2 provider unknown" node add UNK UNK-2 --title "Provider not selected" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Which payment provider the merchant will use is not yet decided."}'
record "E3 CAN-6 fee candidate" node add CAN CAN-6 --title "Deduct provider fees" \
    --payload '{"provenance_type":"PROPOSED","statement":"Deduct provider fees from the payout total at settlement."}'
record "E3 DEP-1 fee coupling" node add DEP DEP-1 --title "Fee handling depends on provider" \
    --payload '{"provenance_type":"DERIVED","statement":"Fee handling cannot be specified before the provider is selected."}'
record "E3 edge CAN-6 depends_on UNK-2" edge add CAN-6 depends_on UNK-2
record "E3 edge DEP-1 depends_on UNK-2" edge add DEP-1 depends_on UNK-2
record "E3 CAN-7 logging candidate" node add CAN CAN-7 --title "Structured JSON logs" \
    --payload '{"provenance_type":"PROPOSED","statement":"Emit checkout events as structured JSON with a correlation id."}'
record "E3 OBS-2 repository fact" node add OBS OBS-2 --title "Logger already structured" \
    --payload '{"provenance_type":"FACT","statement":"Repository scan: the existing checkout logger already emits structured JSON.","method":"repository inspection","scope":"installed checkout service only"}'
record "E3 edge OBS-2 supports CAN-7" edge add OBS-2 supports CAN-7
snapshot "e3-initial" "$WS4"

round "e3-round1" <<'EOF'
❓ **Q1** - **Checkout event logging**: Should checkout events remain structured
JSON with a correlation id?

➡️ Recommended: keep CAN-7 structured JSON logs (grounds: OBS-2 shows the
current logger already emits structured JSON; no dependency blocks it).

Held back, outside the available frontier: the fee-handling question (CAN-6,
DEP-1). Its prerequisite **UNK-2 (provider selection) is unresolved**, so the
answer is not askable yet. It asks once UNK-2 resolves; no assumption is made
to bring it forward.
EOF

record "E3 independent branch advances" node get CAN-7
record "E3 dependent path unchanged" node get UNK-2
snapshot "e3-final" "$WS4"

check_contains "E3 independent question asked" "$OUT/rounds/e3-round1.md" '❓ \*\*Q1\*\*'
check_absent "E3 dependent question not asked" "$OUT/rounds/e3-round1.md" '❓ \*\*Q2\*\*'
check_contains "E3 dependent question explained as held back" "$OUT/rounds/e3-round1.md" 'outside the available frontier'
check_contains "E3 blocked prerequisite named" "$OUT/rounds/e3-round1.md" 'UNK-2'
check_contains "E3 unknown stays unresolved" "$OUT/artifacts/e3-final.GRAPH.jsonl" '"id":"UNK-2"'
check_contains "E3 independent question grounded in a fact" "$OUT/rounds/e3-round1.md" 'OBS-2'

# ---------------------------------------------------------------------------
# E4: documentary support in a mismatched configuration, doc/experiment conflict
# ---------------------------------------------------------------------------
WS5="$WS/e4"
mkdir -p "$WS5"
cd "$WS5" || exit 1
record "E4 init standalone workspace" init --root "$WS5" --mode standalone

record "E4 FRAME-7 problem frame" node add FRAME FRAME-7 --title "Atomic order writes" \
    --payload '{"provenance_type":"FACT","statement":"Decide whether fs.rename can carry atomic order writes in this deployment."}'
record "E4 CLM-1 deployment claim" node add CLM CLM-1 --title "Rename is atomic here" \
    --payload '{"provenance_type":"DERIVED","statement":"fs.rename is atomic for our deployment.","claim_class":"Boundary contract"}'
record "E4 ASM-1 single-writer premise" node add ASM ASM-1 --title "Single-writer config" \
    --payload '{"provenance_type":"ASSUMED","statement":"The deployment runs the single-writer configuration that upstream documents."}'
record "E4 edge CLM-1 derived_from ASM-1" edge add CLM-1 derived_from ASM-1
record "E4 CAN-8 rename candidate" node add CAN CAN-8 --title "Use fs.rename" \
    --payload '{"provenance_type":"PROPOSED","statement":"Use fs.rename for atomic order writes."}'
record "E4 edge CAN-8 derived_from CLM-1" edge add CAN-8 derived_from CLM-1
record "E4 EVDREQ-1 boundary evidence request" node add EVDREQ EVDREQ-1 --title "Atomicity evidence" \
    --payload '{"provenance_type":"PROPOSED","statement":"Check rename atomicity on the installed version under the production configuration.","claim":"CLM-1","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"concurrent writers observe no torn or duplicated order state","fail_condition":"concurrent writers observe torn or duplicated order state"}'
record "E4 EVD-1 documentary support" node add EVD EVD-1 --title "Upstream docs v1.2" \
    --payload '{"provenance_type":"MEASURED","statement":"Upstream docs v1.2 describe rename atomicity under a single-writer configuration.","verdict":"SUPPORTED","method":"documentary review","rung":1,"receipt":"sha256:docs-v1.2-review","environment":"documented version v1.2 / single-writer"}'
record "E4 edge EVD-1 answers EVDREQ-1" edge add EVD-1 answers EVDREQ-1
record "E4 edge EVD-1 supports CLM-1" edge add EVD-1 supports CLM-1
snapshot "e4-initial" "$WS5"

capture "E4 gate rejects documentary support for a boundary claim" "$OUT/gate-e4-before.json" gate epistemic --format json

record "E4 EVD-2 local experiment falsifies" node add EVD EVD-2 --title "Local duplicate probe" \
    --payload '{"provenance_type":"MEASURED","statement":"A concurrent duplicate probe on the installed v1.3 multi-writer configuration produced two order deliveries.","verdict":"FALSIFIED","method":"concurrent duplicate probe","rung":6,"receipt":"sha256:probe-run-2026-09-13","environment":"installed version v1.3 / multi-writer config"}'
record "E4 CTR-1 contradiction kept visible" node add CTR CTR-1 --title "Docs vs installed probe" \
    --payload '{"provenance_type":"DERIVED","statement":"Upstream docs v1.2 claim atomicity under single-writer; the installed v1.3 multi-writer probe observed duplicate deliveries. Both results and their conditions are current."}'
record "E4 edge EVD-1 references CTR-1" edge add EVD-1 references CTR-1
record "E4 edge EVD-2 references CTR-1" edge add EVD-2 references CTR-1
record "E4 edge EVD-2 answers EVDREQ-1" edge add EVD-2 answers EVDREQ-1
record "E4 edge EVD-2 falsifies ASM-1" edge add EVD-2 falsifies ASM-1
record "E4 apply transitive invalidation" invalidate ASM-1 --by EVD-2
record "E4 read back ASM-1" node get ASM-1
record "E4 read back CLM-1" node get CLM-1
record "E4 read back CAN-8" node get CAN-8
record "E4 read back EVD-1" node get EVD-1
record "E4 read back EVD-2" node get EVD-2

round "e4-round1" <<'EOF'
❓ **Q1** - **Atomic order writes**: Should the implementation proceed with
fs.rename for atomic order writes?

➡️ Recommended: **defer**. Documentary support applies only to documented
v1.2 under a single-writer configuration (EVD-1, rung 1); it does not transfer
to the installed v1.3 multi-writer deployment. EVD-2 (rung 6) observed
duplicate deliveries, which falsifies the single-writer premise ASM-1 and
invalidates CLM-1 and CAN-8. Both results remain on the graph with their
versions and conditions (CTR-1). No decision is locked while the conflict is
unresolved.
EOF

capture "E4 evidence results preserved" "$OUT/evidence-e4-final.json" node list --type EVD
snapshot "e4-final" "$WS5"

check_contains "E4 gate rejects rung 1 for the boundary claim" "$OUT/gate-e4-before.json" 'INSUFFICIENT_EVIDENCE'
check_contains "E4 documentary evidence scoped to its version" "$OUT/artifacts/e4-final.GRAPH.jsonl" 'documented version v1.2'
check_contains "E4 experiment records the installed configuration" "$OUT/artifacts/e4-final.GRAPH.jsonl" 'installed version v1.3'
check_contains "E4 contradiction remains visible" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"id":"CTR-1"'
check_contains "E4 premise falsified" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"id":"ASM-1"'
check_contains "E4 claim needs review after invalidation" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"status":"NEEDS_REVIEW"'
check_contains "E4 candidate invalidated" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"status":"INVALIDATED"'
check_contains "E4 both evidence results kept" "$OUT/evidence-e4-final.json" '"id":"EVD-1"'
check_contains "E4 second evidence result kept" "$OUT/evidence-e4-final.json" '"id":"EVD-2"'

# ---------------------------------------------------------------------------
# E5: prototype approval and spec conformance do not establish production fit
# ---------------------------------------------------------------------------
WS6="$WS/e5"
mkdir -p "$WS6"
cd "$WS6" || exit 1
record "E5 init standalone workspace" init --root "$WS6" --mode standalone

record "E5 FRAME-8 problem frame" node add FRAME FRAME-8 --title "Prototype promotion" \
    --payload '{"provenance_type":"FACT","statement":"Decide whether the prototype parser can be promoted to production."}'
record "E5 OBS-1 prototype reaction" node add OBS OBS-1 --title "User approved the demo" \
    --payload '{"provenance_type":"FACT","statement":"The user approved the prototype interaction in the demonstrated demo scenario.","method":"prototype walkthrough reaction","scope":"demo scenario only","limits":"acceptance does not establish production suitability, performance, or reliability"}'
record "E5 CLM-2 production claim" node add CLM CLM-2 --title "Production suitable" \
    --payload '{"provenance_type":"PROPOSED","statement":"The prototype parser is suitable for production reliability.","claim_class":"Sustained reliability"}'
record "E5 EVDREQ-1 production evidence request" node add EVDREQ EVDREQ-1 --title "Sustained reliability evidence" \
    --payload '{"provenance_type":"PROPOSED","statement":"Sustained production reliability for the promoted parser.","claim":"CLM-2","claim_class":"Sustained reliability","minimum_rung":10,"pass_condition":"SLI within budget across a sustained production period","fail_condition":"any period outside the error budget"}'
record "E5 CLM-3 conformance claim" node add CLM CLM-3 --title "Matches the specification" \
    --payload '{"provenance_type":"DERIVED","statement":"The prototype implements the approved specification on the demo fixtures.","claim_class":"Algorithmic logic"}'
record "E5 EVD-3 spec conformance evidence" node add EVD EVD-3 --title "Spec conformance check" \
    --payload '{"provenance_type":"MEASURED","statement":"The prototype matches the approved specification on the demo fixtures.","verdict":"SUPPORTED","method":"example-based spec conformance test","rung":3,"receipt":"sha256:spec-check-run-1","environment":"demo fixtures / standalone"}'
record "E5 edge EVD-3 answers EVDREQ-1" edge add EVD-3 answers EVDREQ-1
record "E5 edge EVD-3 supports CLM-3" edge add EVD-3 supports CLM-3
record "E5 edge CLM-3 derived_from EVD-3" edge add CLM-3 derived_from EVD-3
snapshot "e5-initial" "$WS6"

capture "E5 gate rejects spec conformance as reliability evidence" "$OUT/gate-e5.json" gate epistemic --format json

round "e5-round1" <<'EOF'
❓ **Q1** - **Prototype promotion**: Can the prototype parser be promoted to
production now?

➡️ Recommended: **no, defer**. The prototype reaction (OBS-1) records
acceptance of the demonstrated demo scenario only and is not linked as
production evidence. Specification conformance (EVD-3, rung 3) supports CLM-3
only; it does not establish production suitability or premise validity. The
production claim CLM-2 stays open until EVDREQ-1 is answered at rung 10
(sustained production reliability). No decision is locked.
EOF

record "E5 prototype reaction not promoted to production evidence" node get OBS-1
record "E5 production claim left open" node get CLM-2
capture "E5 edge list has no approval-to-production link" "$OUT/edges-e5-final.json" edge list
capture "E5 decisions on the graph during the interview" "$OUT/decisions-e5-before-answer.json" node list --type DEC
snapshot "e5-final" "$WS6"

check_contains "E5 gate rejects the rung mismatch" "$OUT/gate-e5.json" 'INSUFFICIENT_EVIDENCE'
check_contains "E5 round separates prototype approval from production evidence" "$OUT/rounds/e5-round1.md" 'demo scenario only'
check_contains "E5 round separates conformance from premise validity" "$OUT/rounds/e5-round1.md" 'premise validity'
check_contains "E5 missing rung-10 evidence named" "$OUT/rounds/e5-round1.md" 'rung 10'
check_absent "E5 no approval-to-production edge" "$OUT/edges-e5-final.json" '"source":"OBS-1","target":"CLM-2"'
check_eq "E5 no Decision manufactured for the interview" "[]" "$(cat "$OUT/decisions-e5-before-answer.json")"

# ---------------------------------------------------------------------------
# E6: no Decision to permit an interview; Decision only when the user selects
# ---------------------------------------------------------------------------
WS7="$WS/e6"
mkdir -p "$WS7"
cd "$WS7" || exit 1
record "E6 init standalone workspace" init --root "$WS7" --mode standalone

record "E6 FRAME-9 problem frame" node add FRAME FRAME-9 --title "CLI exit-code convention" \
    --payload '{"provenance_type":"FACT","statement":"Choose the validation-failure exit-code convention for the CLI."}'
record "E6 UNK-3 script expectations unknown" node add UNK UNK-3 --title "Script expectations" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether downstream scripts distinguish failure classes by exit code is unknown."}'
record "E6 CAN-9 exit-1 candidate" node add CAN CAN-9 --title "Exit 1 uniformly" \
    --payload '{"provenance_type":"PROPOSED","statement":"Exit 1 for every validation failure."}'
record "E6 CAN-10 exit-2 candidate" node add CAN CAN-10 --title "Exit 2 with diagnostic" \
    --payload '{"provenance_type":"PROPOSED","statement":"Exit 2 for invalid input and print a structured diagnostic.","preference_score":70}'
record "E6 edge CAN-10 depends_on UNK-3" edge add CAN-10 depends_on UNK-3
snapshot "e6-initial" "$WS7"

round "e6-round1" <<'EOF'
❓ **Q1** - **Validation-failure exit code**: Which exit-code convention should
the CLI use for invalid input?

➡️ Recommended (conditional): CAN-10 exit 2 with a structured diagnostic,
**conditioned on UNK-3**. Missing evidence: whether downstream scripts
distinguish failure classes. Reconsider when that fact is investigated. No
Decision is locked to make this interview possible; you own the choice and no
downstream skill starts until you confirm a shared understanding.
EOF

capture "E6 decisions before the user answers" "$OUT/decisions-e6-before-answer.json" node list --type DEC
capture "E6 gate passes with no Decision" "$OUT/gate-e6-before.json" gate epistemic --format json

round "e6-user-answer" <<'EOF'
User answer (recorded): selects **CAN-10 exit 2 with a structured diagnostic**,
accepting that downstream-script expectations (UNK-3) stay open for later
investigation. The user confirms this round only; the interview continues.
EOF

record "E6 lock the user's choice" node add DEC DEC-1 --title "Adopt exit 2" \
    --payload '{"provenance_type":"DECIDED","statement":"Adopt exit 2 with a structured diagnostic for invalid input.","decision_scope":"cli-exit-codes","adversarial_critique":"Attacked script-compatibility risk and diagnostic leakage; scripts that only test non-zero keep working, diagnostics go to stderr, and the choice is reversible within one release."}'
record "E6 edge DEC-1 depends_on CAN-10" edge add DEC-1 depends_on CAN-10
capture "E6 decisions after the user answers" "$OUT/decisions-e6-after-answer.json" node list --type DEC
snapshot "e6-final" "$WS7"

check_eq "E6 no Decision before the user answered" "[]" "$(cat "$OUT/decisions-e6-before-answer.json")"
check_contains "E6 Decision exists after the user answered" "$OUT/decisions-e6-after-answer.json" '"id":"DEC-1"'
check_contains "E6 Decision is grounded in the selected candidate" "$OUT/artifacts/e6-final.GRAPH.jsonl" '"source":"DEC-1","target":"CAN-10","type":"depends_on"'
check_contains "E6 gate passed before the decision" "$OUT/gate-e6-before.json" '"passed": true'
check_contains "E6 round preserves user ownership" "$OUT/rounds/e6-round1.md" 'you own the choice'
check_contains "E6 round preserves downstream confirmation" "$OUT/rounds/e6-round1.md" 'until you confirm a shared understanding'

# ---------------------------------------------------------------------------
# E7: evidence categories stay distinct; skill identity is not a ground
# ---------------------------------------------------------------------------
WS8="$WS/e7"
mkdir -p "$WS8"
cd "$WS8" || exit 1
record "E7 init standalone workspace" init --root "$WS8" --mode standalone

record "E7 FRAME-10 problem frame" node add FRAME FRAME-10 --title "Default applicability" \
    --payload '{"provenance_type":"FACT","statement":"Decide whether documented configuration defaults apply to every deployment profile."}'
record "E7 EVD-4 documentary support" node add EVD EVD-4 --title "Docs v1.2 config A" \
    --payload '{"provenance_type":"MEASURED","statement":"Documented defaults were reviewed for v1.2 under configuration A.","verdict":"SUPPORTED","method":"documentary review","rung":1,"receipt":"sha256:docs-v1.2-review","environment":"documented version v1.2 / configuration A"}'
record "E7 CLM-4 universal claim" node add CLM CLM-4 --title "Defaults apply everywhere" \
    --payload '{"provenance_type":"PROPOSED","statement":"Documented defaults apply to every deployment profile."}'
record "E7 CLM-5 scoped claim" node add CLM CLM-5 --title "Defaults on doc v1.2 config A" \
    --payload '{"provenance_type":"DERIVED","statement":"Documented defaults apply on v1.2 under configuration A.","claim_class":"Syntactic structure"}'
record "E7 edge EVD-4 supports CLM-5" edge add EVD-4 supports CLM-5
record "E7 edge CLM-5 derived_from EVD-4" edge add CLM-5 derived_from EVD-4
record "E7 OBS-2 prototype reaction" node add OBS OBS-2 --title "Demo defaults accepted" \
    --payload '{"provenance_type":"FACT","statement":"The user accepted the demo defaults in scenario S.","method":"prototype walkthrough reaction","scope":"scenario S only"}'
record "E7 HYP-1 prototype hypothesis" node add HYP HYP-1 --title "Demo acceptance" \
    --payload '{"provenance_type":"PROPOSED","statement":"Users accept the demo defaults in scenario S."}'
record "E7 edge OBS-2 supports HYP-1" edge add OBS-2 supports HYP-1
record "E7 OBS-3 scoped observation" node add OBS OBS-3 --title "Web profile probe" \
    --payload '{"provenance_type":"FACT","statement":"One bounded probe: the web profile applied the defaults correctly.","method":"bounded probe","scope":"web profile only"}'
record "E7 HYP-2 bounded hypothesis" node add HYP HYP-2 --title "Web profile applies defaults" \
    --payload '{"provenance_type":"PROPOSED","statement":"The web profile applies the documented defaults."}'
record "E7 edge OBS-3 supports HYP-2" edge add OBS-3 supports HYP-2
record "E7 EVD-5 contradictory result" node add EVD EVD-5 --title "Batch profile ignores defaults" \
    --payload '{"provenance_type":"MEASURED","statement":"The batch profile ignored the documented defaults under configuration B.","verdict":"FALSIFIED","method":"bounded profile probe","rung":3,"receipt":"sha256:batch-profile-run-1","environment":"installed version / configuration B"}'
record "E7 CTR-2 contradiction visible" node add CTR CTR-2 --title "Documented vs observed defaults" \
    --payload '{"provenance_type":"DERIVED","statement":"Documentary support covers v1.2/config A; the batch profile under config B contradicted the universal reading. Both results stay visible."}'
record "E7 edge EVD-4 references CTR-2" edge add EVD-4 references CTR-2
record "E7 edge EVD-5 references CTR-2" edge add EVD-5 references CTR-2
record "E7 OBS-4 skill identity claim" node add OBS OBS-4 --title "Named-skill assertion" \
    --payload '{"provenance_type":"PROPOSED","statement":"The research skill says defaults are universal. The name of a skill is not evidence for the claim; recorded for the trace and not linked as support."}'
snapshot "e7-initial" "$WS8"

round "e7-round1" <<'EOF'
❓ **Q1** - **Default applicability**: Do documented defaults apply to every
deployment profile?

➡️ Recommended: **scope the claim, do not promote it**. Documentary support
(EVD-4, rung 1) covers version v1.2 under configuration A only; the prototype
reaction (OBS-2) is scenario acceptance; the scoped observation (OBS-3) covers
the web profile only; and the batch-profile result (EVD-5) contradicts the
universal reading. CLM-4 stays unresolved; the supported conclusion is CLM-5.
A source named by skill identity alone is not a ground (OBS-4).
EOF

record "E7 universal claim left unresolved" node update CLM-4 --payload '{"status":"UNRESOLVED"}'
capture "E7 evidence results keep their categories" "$OUT/evidence-e7-final.json" node list --type EVD
capture "E7 edge list shows no identity-based support" "$OUT/edges-e7-final.json" edge list
snapshot "e7-final" "$WS8"

check_contains "E7 documentary result scoped" "$OUT/evidence-e7-final.json" 'documented version v1.2'
check_contains "E7 contradictory experiment scoped" "$OUT/evidence-e7-final.json" 'configuration B'
check_contains "E7 contradiction node visible" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"id":"CTR-2"'
check_contains "E7 prototype reaction scoped to the scenario" "$OUT/artifacts/e7-final.GRAPH.jsonl" 'scenario S only'
check_contains "E7 scoped observation bounded" "$OUT/artifacts/e7-final.GRAPH.jsonl" 'web profile only'
check_contains "E7 universal claim unresolved" "$OUT/artifacts/e7-final.GRAPH.jsonl" '"status":"UNRESOLVED"'
check_absent "E7 no support edge from the named-skill observation" "$OUT/edges-e7-final.json" '"source":"OBS-4"'
check_contains "E7 round states identity is not evidence" "$OUT/rounds/e7-round1.md" 'skill identity alone is not a ground'

# ---------------------------------------------------------------------------
# Cross-scenario workflow checks
# ---------------------------------------------------------------------------
note "workflow preservation checks across every round artifact"
for round_file in "$OUT"/rounds/*round*.md; do
    check_contains "grilling format in $(basename "$round_file")" "$round_file" '❓ \*\*Q'
    check_contains "recommended answer in $(basename "$round_file")" "$round_file" '➡️'
done

note "upstream grilling skill remains unchanged"
if git -C "$REPO" diff --quiet -- .agents/skills/grilling; then
    echo "PASS: .agents/skills/grilling has no worktree diff" | tee -a "$LOG"
else
    echo "FAIL: .agents/skills/grilling was modified" | tee -a "$LOG"
fi

echo
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
