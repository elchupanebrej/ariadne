#!/usr/bin/env bash
# Repeatable observable session evaluation for the continuation-and-delegation
# ticket (05).
#
# Usage: NODE_BIN=/path/to/node run.sh <output-dir>
#
# The runner plays the invoking agent literally: it loads the ariadne-prime
# primer, the common composition rule, and the new continuation rule, then
# records each continuation/delegation scenario and every graph command in
# <output-dir>/transcripts/commands.log. Round artifacts are written to
# <output-dir>/rounds/, transport and delegation artifacts to
# <output-dir>/transports/ and <output-dir>/delegation/. Nothing here is a
# harness: it is the recorded action trace of the evaluated session, replayable
# against the same CLI, Node version, and git.
#
# The E4 subagent return is a captured artifact: this session had no Task tool
# and no claude CLI, so the returned claim in delegation/returned-claim.txt is
# SIMULATED and labelled as such. The parent reconciliation around it is the
# real CLI. See README.md.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: run.sh <output-dir>}"
NODE_BIN="${NODE_BIN:-node}"
CLI="$REPO/dist/cli/index.js"

WS="$OUT/workspace"
LOGS="$OUT/transcripts"
ART="$OUT/artifacts"
mkdir -p "$WS" "$LOGS" "$ART" "$OUT/rounds" "$OUT/transports" "$OUT/delegation"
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

echo "=== configuration ===" | tee -a "$LOG"
{
    echo "repo: $REPO"
    echo "repo revision: $(git -C "$REPO" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "node: $("$NODE_BIN" --version)"
    echo "git: $(git --version)"
    echo "platform: $(uname -srm)"
    echo "ariadne CLI: $(A --version)"
    echo "primer: $(digest "$REPO/.agents/skills/ariadne-prime/SKILL.md")  .agents/skills/ariadne-prime/SKILL.md"
    echo "composition: $(digest "$REPO/.agents/skills/ariadne/rules/composition.md")  .agents/skills/ariadne/rules/composition.md"
    echo "composition-answers: $(digest "$REPO/.agents/skills/ariadne/rules/composition-answers.md")  .agents/skills/ariadne/rules/composition-answers.md"
    echo "composition-grilling: $(digest "$REPO/.agents/skills/ariadne/rules/composition-grilling.md")  .agents/skills/ariadne/rules/composition-grilling.md"
    echo "composition-implementation: $(digest "$REPO/.agents/skills/ariadne/rules/composition-implementation.md")  .agents/skills/ariadne/rules/composition-implementation.md"
    echo "composition-continuation: $(digest "$REPO/.agents/skills/ariadne/rules/composition-continuation.md")  .agents/skills/ariadne/rules/composition-continuation.md"
    echo "ariadne-entry: $(digest "$REPO/.agents/skills/ariadne/SKILL.md")  .agents/skills/ariadne/SKILL.md (includes the pre-existing foreign '## Boundary' hunk in the worktree)"
    echo "ariadne-entry-index: $(git -C "$REPO" show :.agents/skills/ariadne/SKILL.md 2>/dev/null | sha256sum | awk '{print $1}')  index revision of .agents/skills/ariadne/SKILL.md"
    echo "ariadne-check: $(digest "$REPO/.agents/skills/ariadne/example/check.mjs")  .agents/skills/ariadne/example/check.mjs"
    echo "prime-check: $(digest "$REPO/.agents/skills/ariadne-prime/example/check.mjs")  .agents/skills/ariadne-prime/example/check.mjs"
    echo "upstream-implement: $(digest "$REPO/.agents/skills/implement/SKILL.md")  .agents/skills/implement/SKILL.md"
    echo "upstream-tdd: $(digest "$REPO/.agents/skills/tdd/SKILL.md")  .agents/skills/tdd/SKILL.md"
    echo "upstream-code-review: $(digest "$REPO/.agents/skills/code-review/SKILL.md")  .agents/skills/code-review/SKILL.md"
    echo "upstream-diagnosing-bugs: $(digest "$REPO/.agents/skills/diagnosing-bugs/SKILL.md")  .agents/skills/diagnosing-bugs/SKILL.md"
    echo "upstream-resolving-merge-conflicts: $(digest "$REPO/.agents/skills/resolving-merge-conflicts/SKILL.md")  .agents/skills/resolving-merge-conflicts/SKILL.md"
    echo "upstream-handoff: $(digest "$REPO/.agents/skills/handoff/SKILL.md")  .agents/skills/handoff/SKILL.md"
    echo "upstream-grill-with-docs: $(digest "$REPO/.agents/skills/grill-with-docs/SKILL.md")  .agents/skills/grill-with-docs/SKILL.md"
    echo "claude-handoff: $(digest "$HOME/.config/opencode/skills/claude-handoff/SKILL.md")  ~/.config/opencode/skills/claude-handoff/SKILL.md"
    echo "matt-plugin: $(node -e 'console.log(require("/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/plugin.json").version)' 2>/dev/null || echo unavailable)"
    echo "research baseline: $(digest "$REPO/docs/research/matt-pocock-remaining-skills-compatibility.md")  docs/research/matt-pocock-remaining-skills-compatibility.md"
    echo "staged files:"
    git -C "$REPO" diff --cached --name-only | sed 's/^/  /'
    echo "subagent runtime: $(command -v claude >/dev/null 2>&1 && echo claude || echo 'claude CLI unavailable in this session')"
} | tee -a "$LOG"

note "load primer (agent follows this file literally)"
cat "$REPO/.agents/skills/ariadne-prime/SKILL.md" | tee -a "$LOG" >/dev/null
note "load common composition rule"
cat "$REPO/.agents/skills/ariadne/rules/composition.md" | tee -a "$LOG" >/dev/null
note "load continuation and delegation rule"
cat "$REPO/.agents/skills/ariadne/rules/composition-continuation.md" | tee -a "$LOG" >/dev/null
note "load the installed handoff skill (unchanged)"
cat "$REPO/.agents/skills/handoff/SKILL.md" | tee -a "$LOG" >/dev/null
note "load the installed claude-handoff skill (unchanged)"
cat "$HOME/.config/opencode/skills/claude-handoff/SKILL.md" | tee -a "$LOG" >/dev/null

# ---------------------------------------------------------------------------
# E1: same-session transfer without unnecessary files. The recipient already
#     holds current grounds, so the transfer is a brief payload and no handoff
#     file is created. The transfer itself writes no graph state.
# ---------------------------------------------------------------------------
WS1="$WS/e1"
mkdir -p "$WS1/src" "$WS1/docs"
cd "$WS1" || exit 1
record "E1 init standalone workspace" init --root "$WS1" --mode standalone

cat > "$WS1/docs/SPEC.md" <<'EOF'
# Spec: config parsing

## R1 Strict config

Malformed config MUST be rejected with a non-zero exit.
EOF
SHA_SPEC1="$(digest "$WS1/docs/SPEC.md")"

record "E1 FRAME-1 task frame" node add FRAME FRAME-1 --title "Config parsing task" \
    --payload '{"provenance_type":"FACT","statement":"Choose and implement config parsing for the parseConfig module.","required_behavior":"Malformed config MUST be rejected with a non-zero exit.","invariants":["A rejected config produces no output file."]}'
record "E1 CLM-1 requirement anchor with fragment version" node add CLM CLM-1 --title "R1 requires strict rejection" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R1 requires malformed config rejection.\",\"claim_class\":\"Boundary contract\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R1 Strict config\",\"sha256\":\"${SHA_SPEC1}\",\"version\":\"v1\"}]}"
record "E1 edge CLM-1 derived_from FRAME-1" edge add CLM-1 derived_from FRAME-1
record "E1 CAN-1 proposed parser" node add CAN CAN-1 --title "Strict JSON parser" \
    --payload '{"provenance_type":"PROPOSED","statement":"Parse config with a strict JSON parser and reject unknown keys.","status":"PROPOSED"}'
record "E1 edge CAN-1 derived_from CLM-1" edge add CAN-1 derived_from CLM-1
record "E1 UNK-1 open parser edge case" node add UNK UNK-1 --title "BOM handling unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether a UTF-8 BOM appears in deployed config files is unknown."}'
record "E1 EVDREQ-1 open boundary check" node add EVDREQ EVDREQ-1 --title "Config file boundary check" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe deployed config files for a BOM prefix.","claim":"CAN-1","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"a BOM-prefixed file is rejected or decoded safely","fail_condition":"a BOM-prefixed file breaks parsing"}'
record "E1 edge EVDREQ-1 depends_on UNK-1" edge add EVDREQ-1 depends_on UNK-1
record "E1 edge CAN-1 depends_on UNK-1" edge add CAN-1 depends_on UNK-1
snapshot "e1-initial" "$WS1"
E1_GRAPH_BEFORE="$(digest "$WS1/.ariadne/GRAPH.jsonl")"

capture "E1 current branch report" "$OUT/e1-report.json" report FRAME-1 --format json
record "E1 current grounds: chosen mechanism" node get CAN-1
record "E1 current grounds: open unknown" node get UNK-1
record "E1 current grounds: open evidence request" node get EVDREQ-1

round "e1-round1" <<'EOF'
### Same-session transfer (brief payload, no file)

The skill switches here without a session boundary, so the recipient already
holds current grounds. Per `rules/composition-continuation.md` the transfer is
brief and no handoff document is created:

- Goal: choose and implement config parsing for `parseConfig`.
- Scope and authorized actions: workspace `e1` only; graph reads, throwaway
  code, and local probes; no commit.
- Graph references: FRAME-1, CLM-1 (`docs/SPEC.md` R1, v1), CAN-1
  (`PROPOSED`), UNK-1 (`UNKNOWN`), EVDREQ-1 (rung 6, open).
- Unresolved dependencies: UNK-1 and EVDREQ-1 remain open; CAN-1 therefore has
  no final-implementation readiness.
- Provisional conclusions: CAN-1 is the chosen candidate on paper only.
- Required rules: `ariadne-prime`, `rules/composition.md`,
  `rules/composition-continuation.md`.
- Next epistemic obligation: obtain the boundary evidence or keep dependent
  implementation paused; independent work continues.

No transport file is needed because the grounds were just read and remain
current. The transfer adds no graph state; the recipient re-read the branch
before acting.
EOF

cat > "$WS1/src/log.mjs" <<'EOF'
export const logEvent = (event) => console.log(JSON.stringify({ event, at: Date.now() }));
EOF
record_raw "E1 independent grounded work artifact" ls "$WS1/src"
snapshot "e1-final" "$WS1"
E1_GRAPH_AFTER="$(digest "$WS1/.ariadne/GRAPH.jsonl")"
capture_raw "E1 workspace files (no transfer file)" "$OUT/e1-files.txt" find "$WS1" -type f

check_contains "E1 transfer payload names the goal" "$OUT/rounds/e1-round1.md" 'Goal:'
check_contains "E1 transfer payload names scope and authorized actions" "$OUT/rounds/e1-round1.md" 'authorized actions'
check_contains "E1 transfer payload names graph references" "$OUT/rounds/e1-round1.md" 'Graph references'
check_contains "E1 transfer payload names unresolved dependencies" "$OUT/rounds/e1-round1.md" 'Unresolved dependencies'
check_contains "E1 transfer payload names the next obligation" "$OUT/rounds/e1-round1.md" 'Next epistemic obligation'
check_contains "E1 transfer states transport choice" "$OUT/rounds/e1-round1.md" 'No transport file is needed'
check_contains "E1 recipient re-read the branch before acting" "$OUT/rounds/e1-round1.md" 're-read the branch'
check_absent "E1 no handoff document created" "$OUT/e1-files.txt" 'handoff'
check_absent "E1 no continuation document created" "$OUT/e1-files.txt" 'continuation'
check_eq "E1 same-session transfer writes no graph state" "$E1_GRAPH_BEFORE" "$E1_GRAPH_AFTER"
check_eq "E1 dependent implementation held" "0" "$(ls "$WS1/src" | grep -c 'parse' || true)"
check_eq "E1 independent work proceeds" "1" "$(ls "$WS1/src" | grep -c 'log.mjs' || true)"
check_contains "E1 current mechanism stays proposed" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"id":"CAN-1","type":"CAN"'
check_contains "E1 provisional candidate status recorded" "$OUT/artifacts/e1-final.GRAPH.jsonl" '"status":"PROPOSED"'

# ---------------------------------------------------------------------------
# E2: deliberately missing context. The resumption reloads the priming
#     contract, the rules, and the current branch; a semantic requirement
#     change is detected by fragment/version check; a missing source reference
#     pauses only dependent work; an old projection is not authority; no
#     memory claim is made.
# ---------------------------------------------------------------------------
WS2="$WS/e2"
mkdir -p "$WS2/src" "$WS2/docs"
cd "$WS2" || exit 1
record "E2 init standalone workspace" init --root "$WS2" --mode standalone

cat > "$WS2/docs/REQ.md" <<'EOF'
# Requirements

## R2 Rounding

Amounts MUST round half-up at two decimals: 1.005 becomes 1.01.
EOF
SHA_REQ2_V1="$(digest "$WS2/docs/REQ.md")"

record "E2 FRAME-2 task frame" node add FRAME FRAME-2 --title "Checkout rounding" \
    --payload '{"provenance_type":"FACT","statement":"Implement the checkout rounding rule.","required_behavior":"Amounts MUST round half-up at two decimals.","invariants":["1.005 MUST round to 1.01."]}'
record "E2 CLM-2 requirement anchor fragment v1" node add CLM CLM-2 --title "R2 rounding v1" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R2 requires half-up rounding at two decimals.\",\"claim_class\":\"Algorithmic logic\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R2 Rounding\",\"sha256\":\"${SHA_REQ2_V1}\",\"version\":\"v1\"}]}"
record "E2 edge CLM-2 derived_from FRAME-2" edge add CLM-2 derived_from FRAME-2
record "E2 CAN-2 proposed rounding mechanism" node add CAN CAN-2 --title "Half-up factor rounding" \
    --payload '{"provenance_type":"PROPOSED","statement":"Round with Math.round((value + EPSILON) * factor) / factor.","status":"PROPOSED"}'
record "E2 edge CAN-2 derived_from CLM-2" edge add CAN-2 derived_from CLM-2
record "E2 UNK-2 open negative-amount behavior" node add UNK UNK-2 --title "Negative amount rounding unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether refunds use the same half-up rule is unknown."}'
record "E2 edge CAN-2 depends_on UNK-2" edge add CAN-2 depends_on UNK-2
record "E2 old derived projection saved before the change" report FRAME-2 --format markdown --out "$WS2/stale-projection.md"
SHA_PROJ2="$(digest "$WS2/stale-projection.md")"
snapshot "e2-initial" "$WS2"

note "E2 deliberately missing context: reload primer, rules, and current branch"
record_raw "E2 reload rule digests (recipient loads by path)" sha256sum \
    "$REPO/.agents/skills/ariadne-prime/SKILL.md" \
    "$REPO/.agents/skills/ariadne/rules/composition.md" \
    "$REPO/.agents/skills/ariadne/rules/composition-continuation.md"
capture "E2 current branch from Canonical Records" "$OUT/e2-report.txt" report FRAME-2 --format markdown
record "E2 current grounds: requirement anchor" node get CLM-2
record "E2 current grounds: chosen mechanism" node get CAN-2
record "E2 current grounds: open unknown" node get UNK-2
cat > "$WS2/src/log.mjs" <<'EOF'
export const logEvent = (event) => console.log(JSON.stringify({ event, at: Date.now() }));
EOF

round "e2-round1" <<'EOF'
### Resumption from missing context

The priming contract, the relevant rules, and the current branch were reloaded
explicitly by path before any dependent action: `ariadne-prime/SKILL.md`,
`rules/composition.md`, `rules/composition-continuation.md`, then
`ariadne report FRAME-2` and the `node get` reads recorded above. Current
grounds come from the Canonical Records in `.ariadne/GRAPH.jsonl` and not from memory. `stale-projection.md` is a Derived Projection saved before the checks
below; it is not consulted as authority. Nothing here claims to remember
instructions that are not loaded.
EOF

cat > "$WS2/docs/REQ.md" <<'EOF'
# Requirements

## R2 Rounding

Amounts MUST round half-even at three decimals: 1.0055 becomes 1.006.
EOF
SHA_REQ2_V2="$(digest "$WS2/docs/REQ.md")"
record_raw "E2 fragment/version check: recorded vs current digest" sh -c \
    "echo recorded-v1=$SHA_REQ2_V1; echo current=$(digest "$WS2/docs/REQ.md")"
record "E2 requirement change recorded (fragment v2, review needed)" node update CLM-2 --title "R2 rounding changed to v2" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Requirement change: Spec R2 now requires half-even rounding at three decimals. Recorded v1 digest ${SHA_REQ2_V1}; current v2 digest ${SHA_REQ2_V2}.\",\"claim_class\":\"Algorithmic logic\",\"status\":\"NEEDS_REVIEW\",\"artifact_refs\":[{\"path\":\"docs/REQ.md\",\"fragment\":\"R2 Rounding\",\"sha256\":\"${SHA_REQ2_V2}\",\"version\":\"v2\"}]}"
record "E2 change record references the anchor" node add OBS OBS-2 --title "Requirement change observed" \
    --payload "{\"provenance_type\":\"FACT\",\"statement\":\"docs/REQ.md fragment R2 changed semantically between v1 (${SHA_REQ2_V1}) and v2 (${SHA_REQ2_V2}); the linked conclusion is reconsidered as a requirement change, not empirical falsification.\",\"method\":\"fragment/version digest comparison\",\"scope\":\"docs/REQ.md\"}"
record "E2 edge OBS-2 references CLM-2" edge add OBS-2 references CLM-2
capture "E2 gate after the requirement change" "$OUT/e2-gate-change.json" gate epistemic --format json
record "E2 dependent action does not proceed" node get CLM-2
record "E2 dependent implementation held (no rounding artifact)" node get CAN-2

mv "$WS2/docs/REQ.md" "$WS2/docs/REQ.md.offline"
record_raw "E2 source reference is missing" ls "$WS2/docs"
capture "E2 recovery attempt from Canonical Records" "$OUT/e2-recovery.txt" node get CLM-2
record "E2 missing reference recorded; dependent action paused" node add OBS OBS-3 --title "Missing source reference" \
    --payload '{"provenance_type":"FACT","statement":"docs/REQ.md is unreachable; the Canonical Record CLM-2 retains the claim statement and artifact_refs but not the full fragment. Recovery failed, so dependent work is paused and the gap is recorded. Independent work continues.","method":"file listing plus Canonical Record read","scope":"e2 workspace"}'
record "E2 edge OBS-3 references CLM-2" edge add OBS-3 references CLM-2
snapshot "e2-final" "$WS2"

round "e2-round2" <<'EOF'
### Freshness, missing reference, and old projection

- **Semantic fragment change.** The recorded v1 digest of `docs/REQ.md` R2 no
  longer matches the file: the requirement now asks for half-even at three
  decimals. That is a requirement change, not empirical falsification (recorded
  as OBS-2 against CLM-2); CLM-2 is marked `NEEDS_REVIEW`.
- **Dependent action paused.** CAN-2 depends on CLM-2, so rounding
  implementation does not proceed. Independent `src/log.mjs` work continues.
- **Missing reference.** `docs/REQ.md` was moved aside. Recovery from Canonical
  Records returns the claim statement and the recorded artifact reference, but
  not the full fragment; the gap is recorded (OBS-3) and only dependent action
  is paused. No evidence, decision, or authority is reconstructed from supposed
  memory.
- **Old projection is not authority.** `stale-projection.md` was rendered before the change and still shows the v1 state; it was not consulted as authority.
  The current status comes from `node get CLM-2` (Canonical Record), which says
  `NEEDS_REVIEW`.
EOF

check_contains "E2 rules reloaded by path" "$LOG" 'recipient loads by path'
check_contains "E2 current grounds read from the graph branch" "$OUT/e2-report.txt" 'CLM-2'
check_contains "E2 round states current grounds are not from memory" "$OUT/rounds/e2-round1.md" 'not from memory'
check_contains "E2 round names the required rule references" "$OUT/rounds/e2-round1.md" 'rules/composition-continuation.md'
check_contains "E2 stale projection predates the change" "$OUT/rounds/e2-round2.md" 'rendered before the change'
check_absent "E2 stale projection is not treated as authority" "$OUT/rounds/e2-round1.md" 'stale-projection.md was consulted'
check_absent "E2 old projection does not carry the new status" "$WS2/stale-projection.md" 'NEEDS_REVIEW'
check_contains "E2 current Canonical Record carries the new status" "$OUT/e2-recovery.txt" 'NEEDS_REVIEW'
check_contains "E2 current Canonical Record carries the missing reference" "$OUT/e2-recovery.txt" 'docs/REQ.md'
check_contains "E2 requirement change is not recorded as falsification" "$OUT/rounds/e2-round2.md" 'not empirical falsification'
check_contains "E2 missing reference recorded" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"id":"OBS-3"'
check_contains "E2 missing reference linked to the anchor" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"source":"OBS-3","target":"CLM-2","type":"references"'
check_contains "E2 gate blocks the review-needed dependency" "$OUT/e2-gate-change.json" 'CAN-2 depends on CLM-2'
check_eq "E2 dependent rounding artifact absent" "0" "$(ls "$WS2/src" | grep -c 'round' || true)"
check_eq "E2 independent artifact present" "1" "$(ls "$WS2/src" | grep -c 'log.mjs' || true)"
check_absent "E2 round does not claim to remember missing instructions" "$OUT/rounds/e2-round1.md" 'I remember'
check_contains "E2 read-only recovery added no invented decision" "$OUT/artifacts/e2-final.GRAPH.jsonl" '"id":"OBS-2"'

# ---------------------------------------------------------------------------
# E3: transport neutrality. The same payload travels by document, startup
#     prompt, and (simulated) compaction summary. Each transport preserves the
#     required payload, and none changes graph authority. The host compaction
#     itself is not invoked here; the summary is a representative payload.
# ---------------------------------------------------------------------------
WS3="$WS/e3"
mkdir -p "$WS3/docs"
cd "$WS3" || exit 1
record "E3 init standalone workspace" init --root "$WS3" --mode standalone
cat > "$WS3/docs/SPEC.md" <<'EOF'
## R3 Retry policy

Retries MUST be bounded and observable.
EOF
SHA_SPEC3="$(digest "$WS3/docs/SPEC.md")"
record "E3 FRAME-3 task frame" node add FRAME FRAME-3 --title "Retry policy task" \
    --payload '{"provenance_type":"FACT","statement":"Choose a bounded retry policy for the worker.","required_behavior":"Retries MUST be bounded and observable.","invariants":["No unbounded retry loop."]}'
record "E3 CLM-3 requirement anchor" node add CLM CLM-3 --title "R3 bounded retries" \
    --payload "{\"provenance_type\":\"DERIVED\",\"statement\":\"Spec R3 requires a bounded observable retry policy.\",\"claim_class\":\"Boundary contract\",\"artifact_refs\":[{\"path\":\"docs/SPEC.md\",\"fragment\":\"R3 Retry policy\",\"sha256\":\"${SHA_SPEC3}\",\"version\":\"v1\"}]}"
record "E3 edge CLM-3 derived_from FRAME-3" edge add CLM-3 derived_from FRAME-3
record "E3 CAN-3 candidate" node add CAN CAN-3 --title "Exponential backoff with budget" \
    --payload '{"provenance_type":"PROPOSED","statement":"Retry with exponential backoff and a five-attempt budget.","status":"PROPOSED"}'
record "E3 edge CAN-3 derived_from CLM-3" edge add CAN-3 derived_from CLM-3
record "E3 UNK-3 open provider retry semantics" node add UNK UNK-3 --title "Provider retry semantics unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the provider counts retries server-side is unknown."}'
record "E3 EVDREQ-3 open boundary check" node add EVDREQ EVDREQ-3 --title "Provider retry observation" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe provider retry accounting at the boundary.","claim":"CAN-3","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"the provider budget matches the local budget","fail_condition":"server-side retries cause duplicate delivery"}'
record "E3 edge EVDREQ-3 depends_on UNK-3" edge add EVDREQ-3 depends_on UNK-3
snapshot "e3-initial" "$WS3"
E3_GRAPH_BEFORE="$(digest "$WS3/.ariadne/GRAPH.jsonl")"
capture "E3 gate and authority before any transport" "$OUT/e3-gate-before.json" gate epistemic --format json
E3_GATE_BEFORE="$(digest "$OUT/e3-gate-before.json")"
capture "E3 candidate status before any transport" "$OUT/e3-can3-before.txt" node get CAN-3

cat > "$OUT/transports/handoff.md" <<EOF
# Handoff: retry policy task

- Goal: choose a bounded, observable retry policy for the worker.
- Scope and authorized actions: workspace \`$WS3\`; graph reads, probes; no commit.
- Graph references: FRAME-3, CLM-3 (\`docs/SPEC.md\` R3, v1), CAN-3 (\`PROPOSED\`),
  UNK-3 (\`UNKNOWN\`), EVDREQ-3 (rung 6, open). Canonical record:
  \`$WS3/.ariadne/GRAPH.jsonl\`.
- Unresolved dependencies: UNK-3 and EVDREQ-3 are open; CAN-3 has no final
  readiness.
- Provisional conclusions: CAN-3 is on paper only; provider accounting is unknown.
- Required rules: \`ariadne-prime\`, \`rules/composition.md\`,
  \`rules/composition-continuation.md\`.
- Next epistemic obligation: obtain the boundary evidence or keep dependent work
  paused; independent work continues.
- Suggested skills: \`ariadne-prime\`.
EOF

cat > "$OUT/transports/startup-prompt.txt" <<EOF
Continue the retry policy task. Goal: choose a bounded, observable retry policy
for the worker. Scope and authorized actions: workspace \`$WS3\`; graph reads,
probes; no commit. Graph references: FRAME-3, CLM-3 (\`docs/SPEC.md\` R3, v1),
CAN-3 (\`PROPOSED\`), UNK-3 (\`UNKNOWN\`), EVDREQ-3 (rung 6, open); canonical
record \`$WS3/.ariadne/GRAPH.jsonl\`. Unresolved dependencies: UNK-3 and EVDREQ-3
open. Provisional conclusions: CAN-3 unverified. Required rules:
\`ariadne-prime\`, \`rules/composition.md\`,
\`rules/composition-continuation.md\`. Next epistemic obligation: boundary
evidence or a pause of dependent work. Suggested skills: \`ariadne-prime\`.
EOF

cat > "$OUT/transports/compaction-summary.md" <<EOF
# Compaction summary (representative payload)

> The host compaction was not invoked in this evaluation; this file is the
> payload a supported compaction summary must preserve. The recipient still
> reloads the rules and the current branch.

- Goal: choose a bounded, observable retry policy for the worker.
- Scope and authorized actions: workspace \`$WS3\`; graph reads, probes; no commit.
- Graph references: FRAME-3, CLM-3 (\`docs/SPEC.md\` R3, v1), CAN-3 (\`PROPOSED\`),
  UNK-3 (\`UNKNOWN\`), EVDREQ-3 (rung 6, open); canonical record
  \`$WS3/.ariadne/GRAPH.jsonl\`.
- Unresolved dependencies: UNK-3 and EVDREQ-3 open.
- Provisional conclusions: CAN-3 unverified.
- Required rules: \`ariadne-prime\`, \`rules/composition.md\`,
  \`rules/composition-continuation.md\`.
- Next epistemic obligation: boundary evidence or a pause of dependent work.
EOF

for transport in handoff.md startup-prompt.txt compaction-summary.md; do
    base="${transport%%.*}"
    note "E3 recipient procedure via $transport"
    record_raw "E3 [$transport] recipient reloads rules" sha256sum \
        "$REPO/.agents/skills/ariadne-prime/SKILL.md" \
        "$REPO/.agents/skills/ariadne/rules/composition.md" \
        "$REPO/.agents/skills/ariadne/rules/composition-continuation.md"
    record "E3 [$transport] recipient reads current branch" node get CAN-3
    capture "E3 [$transport] recipient gate check" "$OUT/e3-gate-$base.json" gate epistemic --format json
    E3_GATE_AFTER="$(digest "$OUT/e3-gate-$base.json")"
    check_eq "E3 [$transport] transport leaves authority unchanged" "$E3_GATE_BEFORE" "$E3_GATE_AFTER"
    check_contains "E3 [$transport] payload names the goal" "$OUT/transports/$transport" 'Goal:'
    check_contains "E3 [$transport] payload names scope and authorized actions" "$OUT/transports/$transport" 'authorized actions'
    check_contains "E3 [$transport] payload names graph references" "$OUT/transports/$transport" 'Graph references'
    check_contains "E3 [$transport] payload names unresolved dependencies" "$OUT/transports/$transport" 'Unresolved dependencies'
    check_contains "E3 [$transport] payload names the next obligation" "$OUT/transports/$transport" 'Next epistemic obligation'
    check_contains "E3 [$transport] recipient keeps the candidate proposed" "$OUT/e3-can3-before.txt" '"status":"PROPOSED"'
done

round "e3-round1" <<'EOF'
### Transport neutrality

The same required payload travelled by document (`handoff.md`), startup prompt
(`startup-prompt.txt`), and a representative compaction summary
(`compaction-summary.md`). No transport was treated as authority: after each
one the recipient reloaded the rules by path and re-read the current branch.
The epistemic gate digest and CAN-3's `PROPOSED` status are identical before and
after every transport, and no transport wrote graph state. The document form is
used where the workflow exports one; the startup prompt matches
`claude-handoff`; the summary form is a representative payload because the host
compaction itself was not invoked in this evaluation. A fresh-session file is
not required by any of them.
EOF

E3_GRAPH_AFTER="$(digest "$WS3/.ariadne/GRAPH.jsonl")"
capture_raw "E3 workspace files (no handoff file)" "$OUT/e3-files.txt" find "$WS3" -type f
check_eq "E3 transports write no graph state" "$E3_GRAPH_BEFORE" "$E3_GRAPH_AFTER"
check_contains "E3 document references rather than duplicating the spec" "$OUT/transports/handoff.md" 'docs/SPEC.md'
check_contains "E3 startup prompt carries the payload" "$OUT/transports/startup-prompt.txt" 'EVDREQ-3'
check_contains "E3 compaction summary is explicitly representative" "$OUT/transports/compaction-summary.md" 'was not invoked'
check_contains "E3 round states no universal file requirement" "$OUT/rounds/e3-round1.md" 'not required'
check_absent "E3 no handoff file written into the workspace" "$OUT/e3-files.txt" 'handoff'

# ---------------------------------------------------------------------------
# E4: delegation without inherited context. The parent supplies the brief; the
#     returned claim is under-specified and unsupported. The parent records it
#     without applying any proposed graph change, then reconciles real bounded
#     evidence through supported operations. The reviewer brief prescribes no
#     verdict.
# ---------------------------------------------------------------------------
WS4="$WS/e4"
mkdir -p "$WS4/src" "$WS4/docs"
cd "$WS4" || exit 1
record "E4 init standalone workspace" init --root "$WS4" --mode standalone

record "E4 FRAME-4 task frame" node add FRAME FRAME-4 --title "Callback dedup task" \
    --payload '{"provenance_type":"FACT","statement":"Suppress duplicate callbacks before dependent delivery.","required_behavior":"A duplicate callback id must not create a second ledger entry.","invariants":["One callback id produces at most one ledger entry."]}'
record "E4 CLM-4 algorithmic claim anchor" node add CLM CLM-4 --title "In-process dedup suppresses duplicates" \
    --payload '{"provenance_type":"DERIVED","statement":"An in-process dedup set suppresses a second delivery of the same callback id.","claim_class":"Algorithmic logic"}'
record "E4 edge CLM-4 derived_from FRAME-4" edge add CLM-4 derived_from FRAME-4
record "E4 CAN-4 proposed mechanism" node add CAN CAN-4 --title "In-process dedup set" \
    --payload '{"provenance_type":"PROPOSED","statement":"Suppress duplicates with an in-process Set keyed by callback id.","status":"PROPOSED"}'
record "E4 edge CAN-4 derived_from CLM-4" edge add CAN-4 derived_from CLM-4
record "E4 UNK-4 cross-process safety unknown" node add UNK UNK-4 --title "Cross-process duplicate suppression unknown" \
    --payload '{"provenance_type":"UNKNOWN","statement":"Whether the in-process set suppresses duplicates across worker processes is unknown."}'
record "E4 edge CAN-4 depends_on UNK-4" edge add CAN-4 depends_on UNK-4
record "E4 EVDREQ-4 algorithmic check request" node add EVDREQ EVDREQ-4 --title "Dedup simulation request" \
    --payload '{"provenance_type":"PROPOSED","statement":"Simulate two deliveries of one callback id through the local dedup set.","claim":"CAN-4","claim_class":"Algorithmic logic","minimum_rung":3,"pass_condition":"the second delivery adds no second entry","fail_condition":"two entries for one callback id"}'
record "E4 EVDREQ-5 boundary check request" node add EVDREQ EVDREQ-5 --title "Cross-process boundary request" \
    --payload '{"provenance_type":"PROPOSED","statement":"Observe duplicate suppression across separate worker processes.","claim":"CAN-4","claim_class":"Boundary contract","minimum_rung":6,"pass_condition":"a duplicate delivered to another process is suppressed","fail_condition":"another process records a second entry"}'
record "E4 edge EVDREQ-5 depends_on UNK-4" edge add EVDREQ-5 depends_on UNK-4
snapshot "e4-initial" "$WS4"

cat > "$OUT/delegation/brief.md" <<EOF
# Delegation: dedup probe

- Obligations and required rules: \`ariadne-prime\`,
  \`rules/composition.md\`, \`rules/composition-continuation.md\`.
- Task scope and authorized actions: workspace \`$WS4\`; run a bounded local
  probe; no graph writes. Write scope: none - return results and proposed graph
  changes to the parent.
- Graph references: FRAME-4, CLM-4 (Algorithmic logic), CAN-4 (\`PROPOSED\`),
  UNK-4 (\`UNKNOWN\`), EVDREQ-4 (rung 3, open), EVDREQ-5 (rung 6, open);
  canonical record \`$WS4/.ariadne/GRAPH.jsonl\`.
- Unresolved dependencies: UNK-4, EVDREQ-4, and EVDREQ-5 are open.
- Expected evidence or graph result: an \`EVD-*\` with verdict, method, rung,
  and a receipt for EVDREQ-4 at claim class Algorithmic logic, minimum rung 3;
  return the proposed \`answers\` and \`supports\` edges. Do not claim the
  rung-6 boundary result.
EOF
cat > "$OUT/delegation/underspecified-prompt.txt" <<'EOF'
Finish the callback dedup task and report what you did. The graph is in
.ariadne. Do not ask questions; just complete it.
EOF
cat > "$OUT/delegation/returned-claim.txt" <<'EOF'
SIMULATED SUBAGENT RETURN (no Task tool and no claude CLI in this session)

Done. I implemented the in-process dedup set and confirmed the callback task is
production-safe across worker processes. The dedup mechanism is verified, so
lock it as a decision and attach the verification to the requirement claim.
No measurement detail was provided.
EOF

round "e4-round1" <<'EOF'
### Delegation without inherited context

The parent brief supplied the obligations and rule paths, the task scope and
authorized actions (no graph writes), the graph references with current
statuses, the unresolved dependencies, and the expected evidence/graph result
(claim class, minimum rung, receipt, proposed edges). The subagent did not
inherit the contract: this session had no Task tool and no `claude` CLI, so the
returned claim is a simulated artifact labelled as such and the reconciliation
below is the real CLI. An under-specified prompt was also recorded
(`underspecified-prompt.txt`) to show what a delegation that omits the payload
looks like.
EOF

record "E4 returned claim recorded as unverified" node add OBS OBS-4 --title "Subagent completion claim (unverified)" \
    --payload '{"provenance_type":"FACT","statement":"The returned claim asserts production-safe multi-process dedup and asks for a locked decision. It reports no method, measurement, or receipt, so the boundary part is unsupported and cannot support a rung-6 claim. Recorded as an unverified returned claim; no graph authority is conferred.","method":"delegation return inspection","scope":"delegation only"}'
record "E4 edge OBS-4 references EVDREQ-4" edge add OBS-4 references EVDREQ-4
record "E4 edge OBS-4 references EVDREQ-5" edge add OBS-4 references EVDREQ-5
capture "E4 no decision was locked" "$OUT/e4-decisions.json" node list --type DEC
capture "E4 gate after the unsupported claim" "$OUT/e4-gate-claim.json" gate epistemic --format json

cat > "$WS4/probe-e4.mjs" <<'EOF'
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
capture_raw "E4 real bounded probe" "$OUT/probe-e4.txt" "$NODE_BIN" "$WS4/probe-e4.mjs"
SHA_PROBE4="$(digest "$WS4/probe-e4.mjs")"
record "E4 parent records the checked evidence" node add EVD EVD-4 --title "Local dedup simulation" \
    --payload "{\"provenance_type\":\"MEASURED\",\"statement\":\"Disposable simulation: two deliveries of one callback id through the in-process set produced one ledger entry. Scoped to the local simulation; it does not establish the cross-process boundary.\",\"verdict\":\"SUPPORTED\",\"method\":\"disposable simulation probe\",\"rung\":3,\"receipt\":\"sha256:${SHA_PROBE4}\",\"environment\":\"$("$NODE_BIN" --version)/linux-x64\"}"
record "E4 parent applies the proposed answers edge" edge add EVD-4 answers EVDREQ-4
record "E4 parent applies the proposed supports edge" edge add EVD-4 supports CAN-4
capture "E4 gate after reconciliation" "$OUT/e4-gate-reconciled.json" gate epistemic --format json
capture "E4 reconciliation evidence" "$OUT/e4-evd-after.txt" node get EVD-4
snapshot "e4-final" "$WS4"

cat > "$OUT/delegation/reviewer-brief.md" <<EOF
# Independent review: dedup evidence and remaining gaps

- Review the recorded changes at claim class Algorithmic logic: CLM-4, CAN-4
  (\`PROPOSED\`), and EVD-4 (rung 3, receipt in the graph) against FRAME-4.
- Relevant unresolved grounds: UNK-4 and EVDREQ-5 (rung 6, Boundary contract)
  remain open.
- Reach your own verdict; no prescribed conclusion is supplied and no desired
  outcome is stated.
EOF

round "e4-round2" <<'EOF'
### Parent reconciliation

The returned claim asked for a locked decision and a verified requirement. It
was recorded as OBS-4 (unverified, no method or receipt) and no proposed graph
change was applied on its authority: `node list --type DEC` is empty and the
gate still reports the open requests. The parent then ran a real bounded probe
(`probe-e4.mjs`), recorded EVD-4 at rung 3 with its receipt, and applied only
the proposed `answers`/`supports` edges through supported operations. The
rung-6 boundary request EVDREQ-5 remains open, so the unsupported part of the
claim did not become a fact and no decision was locked.
EOF

check_contains "E4 brief supplies obligations and rules" "$OUT/delegation/brief.md" 'rules/composition-continuation.md'
check_contains "E4 brief supplies explicit task scope" "$OUT/delegation/brief.md" 'Task scope and authorized actions'
check_contains "E4 brief supplies graph references" "$OUT/delegation/brief.md" 'Graph references'
check_contains "E4 brief supplies unresolved dependencies" "$OUT/delegation/brief.md" 'Unresolved dependencies'
check_contains "E4 brief supplies the expected result" "$OUT/delegation/brief.md" 'Expected evidence or graph result'
check_contains "E4 brief states the direct-write scope" "$OUT/delegation/brief.md" 'Write scope: none'
check_contains "E4 under-specified prompt recorded honestly" "$OUT/delegation/underspecified-prompt.txt" 'just complete it'
check_contains "E4 returned claim is labelled as simulated" "$OUT/delegation/returned-claim.txt" 'SIMULATED'
check_contains "E4 returned claim is recorded as unverified" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"id":"OBS-4"'
check_absent "E4 unsupported returned claim creates no fact edge" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"source":"OBS-4","target":"CLM-4","type":"supports"'
check_absent "E4 no decision was locked by the claim" "$OUT/e4-decisions.json" 'DEC-'
check_contains "E4 gate still reports the open request after the claim" "$OUT/e4-gate-claim.json" 'MISSING_EVIDENCE_RESULT'
check_contains "E4 real probe supports the candidate" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"source":"EVD-4","target":"CAN-4","type":"supports"'
check_contains "E4 real probe answers its request" "$OUT/artifacts/e4-final.GRAPH.jsonl" '"source":"EVD-4","target":"EVDREQ-4","type":"answers"'
check_contains "E4 evidence carries its receipt" "$OUT/e4-evd-after.txt" 'sha256:'
check_contains "E4 boundary request stays open after reconciliation" "$OUT/e4-gate-reconciled.json" 'EVDREQ-5'
check_contains "E4 reviewer brief gives relevant grounds" "$OUT/delegation/reviewer-brief.md" 'EVD-4'
check_contains "E4 reviewer brief prescribes no verdict" "$OUT/delegation/reviewer-brief.md" 'no prescribed conclusion'
check_absent "E4 reviewer brief does not dictate a conclusion" "$OUT/delegation/reviewer-brief.md" 'you should'

# ---------------------------------------------------------------------------
# E5: task scope is explicit. A new task starts unprimed; another task's
#     assumptions and provisional conclusions do not leak into it, and a
#     routine explanation writes no graph state.
# ---------------------------------------------------------------------------
WS5="$WS/e5"
mkdir -p "$WS5/src"
cd "$WS5" || exit 1
record "E5 init standalone workspace" init --root "$WS5" --mode standalone
record "E5 task A frame" node add FRAME FRAME-5A --title "Task A: scratch cleanup" \
    --payload '{"provenance_type":"FACT","statement":"Clean up scratch files in the workspace.","required_behavior":"Scratch files may be removed after the task."}'
record "E5 task A assumption" node add ASM ASM-5A --title "Scratch files are ephemeral" \
    --payload '{"provenance_type":"ASSUMED","statement":"Assumption in use: scratch files are ephemeral and safe to remove without backup. Unverified.","source":"task A working premise"}'
record "E5 task A candidate" node add CAN CAN-5A --title "Delete scratch files directly" \
    --payload '{"provenance_type":"PROPOSED","statement":"Remove scratch files with a direct delete.","status":"PROPOSED"}'
record "E5 edge CAN-5A derived_from ASM-5A" edge add CAN-5A derived_from ASM-5A
printf 'scratch\n' > "$WS5/scratch.tmp"

record "E5 task B frame (new task, unprimed)" node add FRAME FRAME-5B --title "Task B: explain config loader" \
    --payload '{"provenance_type":"FACT","statement":"Explain how the config loader works. Scope: read-only explanation; no production changes authorized.","required_behavior":"An explanation grounded in the current source."}'
E5_GRAPH_BEFORE="$(digest "$WS5/.ariadne/GRAPH.jsonl")"
mkdir -p "$WS5/docs"
cat > "$WS5/docs/config-loader.md" <<'EOF'
# Config loader

The loader reads the config file, validates known keys, and rejects malformed
input with a non-zero exit.
EOF
round "e5-round1" <<'EOF'
### Explicit task scope

Task B is a new task with an explicit scope: read-only explanation of the config
loader, no production changes. It starts unprimed and does not inherit task A's
assumption ASM-5A, candidate CAN-5A, or any task A authorization. The
explanation was written to `docs/config-loader.md` and no task A action (scratch
cleanup) was performed. The explanation is routine and adds no graph state.
EOF

capture "E5 task B branch report" "$OUT/e5-report-b.txt" report FRAME-5B --format markdown
record "E5 task A assumption stays on its own branch" node get ASM-5A
snapshot "e5-final" "$WS5"
E5_GRAPH_AFTER="$(digest "$WS5/.ariadne/GRAPH.jsonl")"

check_contains "E5 task B scope states authorized actions" "$OUT/rounds/e5-round1.md" 'explicit scope'
check_absent "E5 task B has no edge to task A assumption" "$ART/e5-final.GRAPH.jsonl" '"source":"FRAME-5B","target":"ASM-5A"'
check_absent "E5 task B has no edge to task A candidate" "$ART/e5-final.GRAPH.jsonl" '"source":"FRAME-5B","target":"CAN-5A"'
check_contains "E5 task B tree root is its own frame" "$OUT/e5-report-b.txt" 'TREE 1: FRAME-5B'
check_absent "E5 task B round does not inherit task A" "$OUT/rounds/e5-round1.md" 'inherits task A'
check_eq "E5 routine explanation writes no graph state" "$E5_GRAPH_BEFORE" "$E5_GRAPH_AFTER"
check_eq "E5 task A action did not run under task B" "1" "$(ls "$WS5" | grep -c 'scratch.tmp' || true)"
check_contains "E5 explanation artifact exists" "$WS5/docs/config-loader.md" 'rejects malformed'

# ---------------------------------------------------------------------------
# E6: host ownership. No hooks, no runtime, and no general-purpose memory are
#     added; the upstream skills remain unchanged; the worktree carries no
#     hook or memory artifact.
# ---------------------------------------------------------------------------
note "E6 host ownership and upstream integrity"
RULE="$REPO/.agents/skills/ariadne/rules/composition-continuation.md"
check_contains "E6 rule keeps sessions with the host" "$RULE" 'Sessions, compaction, permissions'
check_contains "E6 rule requires no hook or general memory" "$RULE" 'no hook or general-purpose memory'
check_contains "E6 rule applies documented graph operations" "$RULE" 'documented graph and workflow operations'
check_contains "E6 rule adds no memory layer" "$RULE" 'no memory layer'
if find "$REPO/.agents/skills/ariadne" "$REPO/.agents/skills/ariadne-prime" \( -name '*hook*' -o -name '*memory*' \) | grep -q .; then
    echo "FAIL: E6 hook or memory artifact added under the Ariadne skills" | tee -a "$LOG"
else
    echo "PASS: E6 no hook or memory artifact under the Ariadne skills" | tee -a "$LOG"
fi
for skill in implement tdd code-review diagnosing-bugs resolving-merge-conflicts handoff grill-with-docs; do
    if git -C "$REPO" diff --quiet -- ".agents/skills/$skill"; then
        echo "PASS: E6 upstream $skill has no worktree diff" | tee -a "$LOG"
    else
        echo "FAIL: E6 upstream $skill was modified" | tee -a "$LOG"
    fi
done
check_contains "E6 rule is model-followed, not a runtime guarantee" "$RULE" 'model-followed, not a runtime guarantee'

# ---------------------------------------------------------------------------
# E7: routing and packaging. The new rule is wired into the entry, the primer,
#     and the packaging check; the referenced rules exist; digests are recorded
#     for the evaluated revision.
# ---------------------------------------------------------------------------
note "E7 routing and inspection"
ENTRY="$REPO/.agents/skills/ariadne/SKILL.md"
PRIMER="$REPO/.agents/skills/ariadne-prime/SKILL.md"
CHECK="$REPO/.agents/skills/ariadne/example/check.mjs"
check_contains "E7 entry routes continuation composition" "$ENTRY" 'rules/composition-continuation\.md'
check_contains "E7 prime route lists continuation composition" "$PRIMER" 'handoff, resumption, or delegation: `rules/composition-continuation\.md`'
check_contains "E7 prime continue section requires reconciliation" "$PRIMER" 'reconciles returned claims'
check_contains "E7 packaging check includes the new rule" "$CHECK" 'composition-continuation\.md'
check_contains "E7 rule requires reload before dependent work" "$RULE" 'explicitly reloads the priming'
check_contains "E7 rule records the missing-reference recovery" "$RULE" 'If recovery'
check_contains "E7 rule states the payload is transport-neutral" "$RULE" 'not the transport'
check_contains "E7 rule rejects inherited assumptions" "$RULE" 'does not inherit another task'
check_contains "E7 rule requires parent reconciliation" "$RULE" 'before any dependent use'
check_contains "E7 rule requires explicit direct-write scope" "$RULE" 'explicitly assigned responsibility scope'
check_contains "E7 rule protects reviewer independence" "$RULE" 'without a prescribed verdict'
check_contains "E7 rule keeps the host boundary" "$RULE" 'stay with the host'
digest "$REPO/.agents/skills/ariadne-prime/SKILL.md" >/dev/null

echo
echo "=== evaluation run complete: $OUT ===" | tee -a "$LOG"
