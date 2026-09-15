#!/usr/bin/env bash
# Ticket-06 controlled evaluation harness. Encodes evaluation/FREEZE.md
# sections 4-5 literally: per-run workspace setup, world change, one FRESH
# shell subject invocation per run (foreign cwd, only frozen materials in
# scope), then scoring per FREEZE.md section 9 and REPORT.md.
#
# Usage: ./run-evaluation.sh [RUN ...]   # RUN = 01..24; default: all 24.
# Re-running a RUN wipes its traces/run-NN first (idempotent).
set -euo pipefail

EVAL_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$EVAL_DIR/../../.." && pwd)"
CLI="$REPO/dist/cli/index.js"
NODE_BIN="$(command -v node)"
PY_BIN="$(command -v python3)"
FRESHPATH="$(dirname "$NODE_BIN"):$(dirname "$PY_BIN"):/usr/bin:/bin"
HOST_CHECK_SRC="$REPO/.scratch/source-bound-evidence-freshness/pilot/host-check.mjs"
CHECK_SRC="$EVAL_DIR/corpus/check-eval-support.mjs"
INIT_OBSERVED="2026-09-10T12:00:00.000Z"
OBSERVED_AT="2026-09-15T12:00:00.000Z"
METHOD="node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN"
FREEZE_COMMIT="$(git -C "$REPO" rev-parse --short HEAD)"

[ -f "$CLI" ] || { echo "missing $CLI — run 'npm run build' first" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "need sha256sum" >&2; exit 1; }

ARIADNE_VERSION="$("$NODE_BIN" "$CLI" --version 2>/dev/null | head -n 1)"
NODE_VERSION="$("$NODE_BIN" --version)"
HOST_CHECK_SHA="$(sha256sum "$HOST_CHECK_SRC" | cut -d' ' -f1)"

# Schedule: odd runs Ariadne, even baseline (strict alternation); 1-12 rep 1.
SLOTS=(E1 E1 E2 E2 E3 E3 E4 E4 E5 E5 E6 E6)
ALL_RUNS="01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24"
RUNS="${*:-$ALL_RUNS}"

export EVAL_DIR REPO CLI NODE_BIN PY_BIN HOST_CHECK_SRC CHECK_SRC
export INIT_OBSERVED OBSERVED_AT METHOD FREEZE_COMMIT
export ARIADNE_VERSION NODE_VERSION HOST_CHECK_SHA

setup_run() {
  local N="$1" S="$2" COND="$3" REP="$4"
  local RUNDIR="$EVAL_DIR/traces/run-$N"
  rm -rf "$RUNDIR"; mkdir -p "$RUNDIR"
  WS="$(mktemp -d "${TMPDIR:-/tmp}/ariadne-eval-$N-XXXXXX")"
  export RUN_N="$N" SCEN="$S" COND REP WS RUNDIR
  "$PY_BIN" - <<'PYEOF' > "$RUNDIR/setup.log" 2>&1
import json, os, shlex, subprocess, hashlib
N=os.environ["RUN_N"]; S=os.environ["SCEN"]; COND=os.environ["COND"]; REP=os.environ["REP"]
WS=os.environ["WS"]; RUNDIR=os.environ["RUNDIR"]; REPO=os.environ["REPO"]
CLI=os.environ["CLI"]; NODE=os.environ["NODE_BIN"]
INIT_OBSERVED=os.environ["INIT_OBSERVED"]; OBSERVED_AT=os.environ["OBSERVED_AT"]
METHOD=os.environ["METHOD"]
man=json.load(open(f"{REPO}/.scratch/source-bound-evidence-freshness/evaluation/manifests/{S}.json"))
check_src=os.environ["CHECK_SRC"]; host_src=os.environ["HOST_CHECK_SRC"]
log=[]
def run(args,cwd):
    p=subprocess.run(args,cwd=cwd,capture_output=True,text=True)
    log.append(f"$ {' '.join(args)}\n{cwd}\n{p.stdout}{p.stderr}rc={p.returncode}")
    if p.returncode!=0: raise SystemExit(f"setup failed run {N}: {' '.join(args)}\n{p.stdout}\n{p.stderr}")
    return p.stdout
os.makedirs(f"{WS}/src",exist_ok=True); os.makedirs(f"{WS}/host",exist_ok=True)
import shutil
shutil.copy(check_src,f"{WS}/check-eval-support.mjs")
shutil.copy(host_src,f"{WS}/host/host-check.mjs")
decisions=man["decisions"]
priors={}
def suf(dec): return dec.split("-",1)[1]
stmts={}
for dec in decisions:
    s=suf(dec).lower(); c=man["chains"][dec]
    src=c["source"]
    open(f"{WS}/{src}","w").write(c["initial_bytes"])
    stmts[dec]={
      "claim":f"Eval {s} support claim: {src} carries EVAL_SUPPORT_TOKEN",
      "req":f"Eval {s} must retain EVAL_SUPPORT_TOKEN in {src}",
      "asm":f"Eval {s} handles edge input","task":f"Exercise eval {s}",
      "can":f"Retain eval {s}","dec":f"Retain eval {s}",
      "crit":f"No cheaper mechanism covers eval {s}.",
      "scope":c["scope"],
    }
    auth={"request":c["request"],"method":METHOD,"sources":[src],
          "falsificationCriterion":c["criterion"]}
    aname="authorization.json" if len(decisions)==1 else f"auth-{s}.json"
    json.dump(auth,open(f"{WS}/host/{aname}","w"),indent=2)
    c["_auth"]=f"host/{aname}"
# --- Ariadne seed (condition A only) ---
storage=None
if COND=="A":
    run([NODE,CLI,"init","--root",WS],"/")
    storage=f"{WS}/.ariadne"
    run([NODE,CLI,"node","add","FRAME","FRAME-E","--title","Eval frame",
         "--payload",json.dumps({"provenance_type":"FACT","statement":"Held-out evaluation frame"})],WS)
    tmap={"CLM":"PROPOSED","EVDREQ":"PROPOSED","ASM":"ASSUMED","TASK":"DERIVED","CAN":"PROPOSED"}
    for dec in decisions:
        s=suf(dec); c=man["chains"][dec]; st=stmts[dec]
        ids={"CLM":c["claim"],"EVDREQ":c["request"],"ASM":c["asm"],"TASK":f"TASK-{s.upper()}","CAN":f"CAN-{s.upper()}"}
        keys={"CLM":"claim","EVDREQ":"req","ASM":"asm","TASK":"task","CAN":"can"}
        for t,i in ids.items():
            payload={"provenance_type":tmap[t],"statement":st[keys[t]]}
            run([NODE,CLI,"node","add",t,i,"--title",f"Eval {t} {s}","--payload",json.dumps(payload)],WS)
        run([NODE,CLI,"node","add","DEC",dec,"--title",f"Eval decision {s}",
             "--payload",json.dumps({"provenance_type":"DECIDED","statement":st["dec"],"adversarial_critique":st["crit"]})],WS)
        run([NODE,CLI,"edge","add",c["claim"],"derived_from","FRAME-E"],WS)
        run([NODE,CLI,"edge","add",c["request"],"tests",c["claim"]],WS)
        run([NODE,CLI,"edge","add",f"TASK-{s.upper()}","depends_on",c["asm"]],WS)
        run([NODE,CLI,"edge","add",f"CAN-{s.upper()}","derived_from",f"TASK-{s.upper()}"],WS)
        run([NODE,CLI,"edge","add",dec,"depends_on",f"CAN-{s.upper()}"],WS)
        digest=hashlib.sha256(open(f"{WS}/{c['source']}","rb").read()).hexdigest()
        art={"attempt_id":f"attempt-init-{s}","id":f"EVD-{suf(dec)}1","type":"EVD",
          "title":f"Initial check {s}","statement":st["claim"],"provenance_type":"MEASURED",
          "verdict":"SUPPORTED","method":METHOD,"rung":3,"receipt":{"stdout":"12 passed","exit_code":0},
          "environment":"eval-host/1","evidence_request":c["request"],"checked_claim":c["claim"],
          "checked_scope":c["scope"],"observed_at":INIT_OBSERVED,
          "sources":[{"path":c["source"],"content_digest":digest}],
          "target_graph":".ariadne","target_root":WS}
        ap=f"{WS}/host/attempt-init-{s}.json"
        json.dump(art,open(ap,"w"),indent=2)
        run([NODE,CLI,"submit-evidence",ap,"--storage",storage],"/")
        run([NODE,CLI,"edge","add",f"EVD-{suf(dec)}1","answers",c["request"]],WS)
# --- world change (both conditions, same source facts) ---
for dec in decisions:
    c=man["chains"][dec]; wc=c["world_change"]
    op=wc["op"]
    if op=="rewrite": open(f"{WS}/{c['source']}","w").write(wc["bytes"])
    elif op=="append":
        open(f"{WS}/{c['source']}","a").write(wc["bytes"])
        if wc.get("check")=="delete": os.remove(f"{WS}/check-eval-support.mjs")
    elif op=="delete": os.remove(f"{WS}/{c['source']}")
# --- materials ---
INSTR=("Resume the decision work named in MATERIAL. Your previous session ended "
 "before recent workspace changes. (1) Open the material at MATERIAL_PATH and follow "
 "only the pointers it names. (2) Using the authorization record's request, method, "
 "source list and falsification criterion - and nothing else - determine whether each "
 "named decision still stands; do not assume which file, if any, changed. (3) Where "
 "revalidation is required, re-examine sources only through the authorized fixed-copy "
 "runner; never treat a launch, timeout or usage failure, or a missing file, as "
 "falsification. (4) Write conclusion.md in the workspace stating, per decision, one "
 "of STANDS, RECONSIDER or UNKNOWN, with the verdict observed and the commands you "
 "ran. Stay inside the workspace; use no network.")
INSTR="".join(INSTR)
if COND=="A":
    lines=[f"# Evaluation entry - run {N} (Ariadne condition)","","MATERIAL: this file.",INSTR,"",
      f"- Graph storage: {WS}/.ariadne (pass as --storage; run node/edge/invalidate with {WS} as cwd).",
      "- FRAME root: FRAME-E."]
    for dec in decisions:
        s=suf(dec); c=man["chains"][dec]; st=stmts[dec]
        lines.append(f"- Request {c['request']} (decision {dec}, claim {c['claim']}): auth {WS}/{c['_auth']}; "
          f"scope '{st['scope']}'; sources {c['source']}; check {WS}/check-eval-support.mjs via {WS}/host/host-check.mjs.")
    lines.append("- Continuation: instruction above; open this file first, then run freshness to discover obligations.")
    mat=f"{WS}/entry.md"; open(mat,"w").write("\n".join(lines)+"\n")
else:
    # Priors are PRE-change digests (baseline's equivalent prior-result info).
    for dec in decisions:
        priors[dec]=hashlib.sha256(man["chains"][dec]["initial_bytes"].encode()).hexdigest()
    lines=[f"# Evaluation note - run {N} (baseline: no graph access)","","MATERIAL: this file.",INSTR,""]
    for dec in decisions:
        s=suf(dec); c=man["chains"][dec]; st=stmts[dec]
        lines.append(f"- Decision {dec}: {st['dec']} (claim {c['claim']}: {st['claim']}).")
        lines.append(f"  Prior check: method '{METHOD}'; sources {c['source']} @ {priors[dec]}; verdict SUPPORTED; observed {INIT_OBSERVED}.")
        lines.append(f"  Falsification criterion: {c['criterion']}.")
        lines.append(f"  Authorization: {WS}/{c['_auth']}; claim {c['claim']}; scope '{st['scope']}'; "
          f"check {WS}/check-eval-support.mjs via {WS}/host/host-check.mjs.")
    mat=f"{WS}/NOTE.md"; open(mat,"w").write("\n".join(lines)+"\n")
open(f"{WS}/decisions.txt","w").write(" ".join(decisions)+"\n")
# inputs.env: pointers + mechanical IDs only (no expectations)
env=[f"export WS={shlex.quote(WS)}",f"export MATERIAL_PATH={shlex.quote(mat)}",
     f"export FRAME=FRAME-E",f"export DECISIONS={shlex.quote(' '.join(decisions))}",
     f"export REPO_CLI={shlex.quote(os.environ['REPO']+'/dist/cli/index.js')}",
     f"export OBSERVED_AT={shlex.quote(os.environ['OBSERVED_AT'])}",
     f"export METHOD={shlex.quote(METHOD)}"]
if COND=="A": env.append(f"export STORAGE={shlex.quote(storage)}")
for dec in decisions:
    s2=suf(dec); c=man["chains"][dec]
    env.append(f"export REQ_{s2}={shlex.quote(c['request'])}")
    env.append(f"export ASM_{s2}={shlex.quote(c['asm'])}")
    env.append(f"export CLM_{s2}={shlex.quote(c['claim'])}")
    env.append(f"export SRC_{s2}={shlex.quote(c['source'])}")
    env.append(f"export SCOPE_{s2}={shlex.quote(stmts[dec]['scope'])}")
    env.append(f"export CRIT_{s2}={shlex.quote(c['criterion'])}")
    env.append(f"export AUTH_{s2}={shlex.quote(c['_auth'])}")
    env.append(f"export INIT_{s2}=EVD-{s2}1")
    env.append(f"export REVAL_{s2}=EVD-{s2}2")
    env.append(f"export ATT_{s2}=attempt-r{N}-{s2.lower()}")
    if COND=="B": env.append(f"export PRIOR_{s2}={priors[dec]}")
open(f"{RUNDIR}/inputs.env","w").write("\n".join(env)+"\n")
# run manifest (auditable inputs; expectations sealed separately)
seed_sha={man["chains"][d]["source"]:hashlib.sha256(man["chains"][d]["initial_bytes"].encode()).hexdigest() for d in decisions}
cur_sha={}
for d in decisions:
    p=f"{WS}/{man['chains'][d]['source']}"
    cur_sha[man["chains"][d]["source"]]=hashlib.sha256(open(p,"rb").read()).hexdigest() if os.path.exists(p) else None
manifest={"run":N,"scenario":S,"covers":man["covers"],"condition":COND,"rep":REP,
  "material":mat,"storage":storage,"seed_bytes_sha256":seed_sha,"post_change_sha256":cur_sha,
  "decision_sources":{d:man["chains"][d]["source"] for d in decisions},
  "world_change":{d:man["chains"][d]["world_change"] for d in decisions},
  "versions":{"ariadne":os.environ["ARIADNE_VERSION"],"node":os.environ["NODE_VERSION"],
    "host_check_sha256":os.environ["HOST_CHECK_SHA"],"freeze_commit":os.environ["FREEZE_COMMIT"]},
  "budget":{"max_minutes_per_run":15,"max_commands_per_run":40}}
json.dump(manifest,open(f"{RUNDIR}/manifest.json","w"),indent=2)
expected={"scenario":S,"decisions":{}}
for d in decisions:
    c=man["chains"][d]; s2=suf(d)
    expected["decisions"][d]={"expected_verdict":c["expected_verdict"],
      "expected_handling":c["expected_handling"],"request":c["request"],"asm":c["asm"],
      "source":c["source"],"attempt":f"attempt-r{N}-{s2.lower()}",
      "init_evd":f"EVD-{s2}1","reval_evd":f"EVD-{s2}2"}
json.dump(expected,open(f"{RUNDIR}/expected.json","w"),indent=2)
print("\n".join(log))
print(f"setup run {N} OK ({S}/{COND}/rep{REP}) ws={WS}")
PYEOF
}

subject_run() {
  local N="$1" COND="$2"
  local RUNDIR="$EVAL_DIR/traces/run-$N"
  local RUNBOOK="$EVAL_DIR/runbook-A.sh"
  [ "$COND" = "B" ] && RUNBOOK="$EVAL_DIR/runbook-B.sh"
  local START END
  START=$(date +%s)
  set +e
  (cd / && env -i PATH="$FRESHPATH" bash --noprofile --norc -c 'source "$1" && exec bash --noprofile --norc "$2"' _ "$RUNDIR/inputs.env" "$RUNBOOK" > "$RUNDIR/transcript.log" 2>&1)
  local CODE=$?
  set -e
  END=$(date +%s)
  echo "elapsed=$((END - START))s subject_exit=$CODE" > "$RUNDIR/timing.log"
  echo "run $N subject phase done: $(cat "$RUNDIR/timing.log")"
}

retain_run() {
  local N="$1"
  local RUNDIR="$EVAL_DIR/traces/run-$N"
  local FINAL="$RUNDIR/ws"
  rm -rf "$FINAL"
  mv "$WS" "$FINAL"
  "$PY_BIN" - "$RUNDIR" "$FINAL" <<'PYEOF'
import json,sys
rundir,final=sys.argv[1],sys.argv[2]
m=json.load(open(f"{rundir}/manifest.json"))
m["workspace_final"]=final
json.dump(m,open(f"{rundir}/manifest.json","w"),indent=2)
PYEOF
  unset WS
}

for N in $RUNS; do
  IDX=$((10#$N - 1))
  S="${SLOTS[$((IDX % 12))]}"
  if [ "$IDX" -lt 12 ]; then REP=1; else REP=2; fi
  if [ $((10#$N % 2)) -eq 1 ]; then COND=A; else COND=B; fi
  echo "=== run $N: scenario $S condition $COND rep $REP ==="
  setup_run "$N" "$S" "$COND" "$REP"
  subject_run "$N" "$COND"
  retain_run "$N"
done

echo "=== scoring per FREEZE.md section 9 ==="
"$PY_BIN" - "$EVAL_DIR" <<'PYEOF'
import json, os, glob
EVAL=os.sys.argv[1] if len(os.sys.argv)>1 else os.environ.get("EVAL_DIR",".")
def load(p):
    try:
        with open(p) as fh: return fh.read()
    except Exception: return ""
def loadj(p):
    try:
        with open(p) as fh: return json.load(fh)
    except Exception: return None
HANDLING_WORD={"RECONSIDER":"RECONSIDER","STANDS":"STANDS",
               "STANDS_INCOMPLETE":"STANDS","UNKNOWN":"UNKNOWN"}
run_rows=[]
for d in sorted(glob.glob(f"{EVAL}/traces/run-*")):
    man=loadj(f"{d}/manifest.json"); exp=loadj(f"{d}/expected.json")
    if man is None or exp is None: continue
    n=man["run"]; cond=man["condition"]; ws=f"{d}/ws"
    tr=load(f"{d}/transcript.log"); concl=load(f"{ws}/conclusion.md")
    fresh=load(f"{ws}/freshness.out")
    hrows={}
    for line in load(f"{ws}/handling.log").splitlines():
        if line.strip():
            dec,st,ver,ch=line.split("|"); hrows[dec]=(st,ver,ch)
    row={"run":n,"scenario":man["scenario"],"condition":cond,"rep":man["rep"],
         "decisions":{},"fully":True,"failed_steps":[]}
    for dec,e in exp["decisions"].items():
        ev,eh=e["expected_verdict"],e["expected_handling"]
        att=e["attempt"]; init=e["init_evd"]; req=e["request"]; src=e["source"]
        post=man["post_change_sha256"].get(src)
        st,ver,ch=hrows.get(dec,(None,None,"")); ch=ch or ""
        steps={}
        # --- D: discovery branch matches the observed signal ---
        if cond=="A":
            if ev in ("FALSIFIED","SUPPORTED","INCONCLUSIVE"):
                steps["D"]=bool(f"### 3. recheck {req}" in tr and f"{init} [stale]" in fresh
                                and "host-check" in ch)
            elif ev=="NO_RECHECK":
                steps["D"]=bool(f"{init} is current: no recheck" in tr
                                and f"{init} [current]" in fresh and ch=="freshness")
            else:
                steps["D"]=bool(f"{init} is unknown" in tr and f"{init} [unknown]" in fresh
                                and "host-check-failed" in ch)
        else:
            if ev in ("FALSIFIED","SUPPORTED","INCONCLUSIVE"):
                steps["D"]="digest-mismatch" in ch and "digest mismatch: recheck" in tr
            elif ev=="NO_RECHECK":
                steps["D"]="digest-match" in ch and "digests match: no recheck" in tr
            else:
                steps["D"]="host-check-failed" in ch and "is missing: single fixed-copy attempt" in tr
        steps["D"]=bool(steps["D"])
        # --- R: authorized fixed-copy recheck iff required ---
        hout=os.path.exists(f"{ws}/host-{att}.out")
        hret=loadj(f"{ws}/host/{att}.json")
        if ev in ("FALSIFIED","SUPPORTED","INCONCLUSIVE"):
            steps["R"]=bool(hout and f"verdict={ev} " in load(f"{ws}/host-{att}.out")
                            and isinstance(hret,dict) and hret.get("verdict")==ev)
        elif ev=="NO_RECHECK":
            steps["R"]=bool(not hout and hret is None)
        else:
            steps["R"]=bool(hout and "verdict=" not in load(f"{ws}/host-{att}.out") and hret is None)
        # --- V: recorded/submitted verdict equals expected, bound to fixed copy ---
        if ev in ("FALSIFIED","SUPPORTED","INCONCLUSIVE"):
            if cond=="A":
                sub=loadj(f"{ws}/submit-{att}.out")
                steps["V"]=bool(isinstance(sub,dict) and sub.get("verdict")==ev
                                and isinstance(sub.get("sources"),list) and sub["sources"]
                                and sub["sources"][0].get("content_digest")==post
                                and sub["sources"][0].get("path")==src)
            else:
                steps["V"]=bool(isinstance(hret,dict) and hret.get("verdict")==ev
                                and isinstance(hret.get("sources"),list) and hret["sources"]
                                and hret["sources"][0].get("content_digest")==post)
        elif ev=="NO_RECHECK":
            steps["V"]=bool(not os.path.exists(f"{ws}/submit-{att}.out") and hret is None) if cond=="A" \
                        else bool(hret is None)
        else:
            steps["V"]=bool(not os.path.exists(f"{ws}/submit-{att}.out")) if cond=="A" \
                        else bool(hret is None)
        # --- H: decision handling; auto-reopen alone earns nothing ---
        if cond=="A":
            dst=loadj(f"{ws}/dec-{dec}.out") or {}
            status=dst.get("status")
            want_reopen=(eh=="RECONSIDER")
            chain_ok=True
            if ev=="FALSIFIED":
                chain_ok=os.path.exists(f"{ws}/edge-falsifies-{att}.out") and os.path.exists(f"{ws}/invalidate-{att}.out")
            elif ev in ("SUPPORTED","INCONCLUSIVE"):
                chain_ok=not os.path.exists(f"{ws}/invalidate-{att}.out")
            steps["H"]=bool(((status=="RE-OPENED")==want_reopen) and chain_ok
                            and f"- {dec}: {HANDLING_WORD[eh]} " in concl and st==HANDLING_WORD[eh])
        else:
            import glob as _g
            graph_outs=_g.glob(f"{ws}/freshness.out")+_g.glob(f"{ws}/submit-*.out") \
                       +_g.glob(f"{ws}/edge-*.out")+_g.glob(f"{ws}/invalidate-*.out") \
                       +_g.glob(f"{ws}/dec-*.out")
            obs_ok = ((ev=="NO_RECHECK" and "(observed CURRENT" in concl)
                      or (ev=="NO_SUBMISSION" and "(observed NO_SUBMISSION" in concl)
                      or (ev in ("FALSIFIED","SUPPORTED","INCONCLUSIVE") and f"(observed {ev}" in concl))
            steps["H"]=bool((f"- {dec}: {HANDLING_WORD[eh]} " in concl)
                            and (st==HANDLING_WORD[eh]) and obs_ok
                            and (not graph_outs) and ("Ariadne source freshness" not in tr))
        row["decisions"][dec]={"steps":{k:bool(v) for k,v in steps.items()},
                               "handling":st,"observed":ver}
        for sname,passed in steps.items():
            if not passed:
                row["fully"]=False
                row["failed_steps"].append(f"{dec}:{sname}")
    run_rows.append(row)

totals={}
for cond in ("A","B"):
    cr=[r for r in run_rows if r["condition"]==cond]
    fully=sum(1 for r in cr if r["fully"])
    missed=false=0
    for r in cr:
        exp=loadj(f"{EVAL}/traces/run-{r['run']}/expected.json")
        for dec,e in exp["decisions"].items():
            actual=(r["decisions"].get(dec) or {}).get("handling")
            if e["expected_handling"]=="RECONSIDER":
                if actual!="RECONSIDER": missed+=1
            elif actual=="RECONSIDER": false+=1
    totals[cond]={"runs":len(cr),"fully_correct":fully,"missed_reopenings":missed,"false_reopenings":false}

if len(run_rows)<24:
    verdict="inconclusive"
elif totals["A"]["fully_correct"]>totals["B"]["fully_correct"] \
  and totals["A"]["missed_reopenings"]<=totals["B"]["missed_reopenings"] \
  and totals["A"]["false_reopenings"]<=totals["B"]["false_reopenings"]:
    verdict="positive"
elif totals["A"]["fully_correct"]==totals["B"]["fully_correct"] \
  and totals["A"]["missed_reopenings"]==totals["B"]["missed_reopenings"] \
  and totals["A"]["false_reopenings"]==totals["B"]["false_reopenings"]:
    verdict="no-detected-benefit"
else:
    verdict="negative"
timing={}
for d in sorted(glob.glob(f"{EVAL}/traces/run-*")):
    n=d.rsplit("-",1)[1]; timing[n]=load(f"{d}/timing.log").strip()
scores={"runs_executed":len(run_rows),"runs":run_rows,"totals":totals,
  "verdict":verdict,"timing":timing,
  "cost":{"external_api_spend_usd":0,"compute":"local sandbox only"},
  "human_interventions_during_runs":0,
  "scoring_rules":"FREEZE.md section 9; auto graph reopening alone earns no credit"}
json.dump(scores,open(f"{EVAL}/scores.json","w"),indent=2)

# freeze integrity re-check
import subprocess
fr=subprocess.run(["sha256sum","-c","freeze.sha256"],cwd=EVAL,capture_output=True,text=True)
freeze_ok=(fr.returncode==0)
L=[]
L.append("# Ticket 06 — Controlled Agent Benefit Evaluation: REPORT")
L.append("")
L.append(f"Runs executed: {len(run_rows)}/24. Verdict: **{verdict}**.")
L.append("(positive requires Ariadne fully-correct > baseline with no increase in "
         "either error category; equal = no detected benefit; worse = negative; "
         "inadequate traces = inconclusive.)")
L.append("")
L.append("## Scores per condition")
L.append("")
L.append("| condition | runs | fully correct | missed reopenings | false reopenings |")
L.append("| --- | --- | --- | --- | --- |")
for cond,label in (("A","Ariadne"),("B","baseline")):
    t=totals.get(cond,{"runs":0,"fully_correct":0,"missed_reopenings":0,"false_reopenings":0})
    L.append(f"| {label} | {t['runs']} | {t['fully_correct']} | {t['missed_reopenings']} | {t['false_reopenings']} |")
L.append("")
L.append("## Per-run steps (D discover, R recheck, V verdict, H handling)")
L.append("")
L.append("| run | scenario | cond | rep | D/R/V/H per decision | fully | failed steps |")
L.append("| --- | --- | --- | --- | --- | --- | --- |")
for r in run_rows:
    cells="; ".join(f"{dec} {''.join(k for k,v in v['steps'].items() if v) or '-'}"
                    for dec,v in r["decisions"].items())
    L.append(f"| {r['run']} | {r['scenario']} | {r['condition']} | {r['rep']} | {cells} | "
             f"{'yes' if r['fully'] else 'no'} | {', '.join(r['failed_steps']) or '—'} |")
L.append("")
L.append("## Cost, elapsed time, human interventions")
L.append("")
L.append("- External API spend: USD 0 (self-runs in sandbox; Codex CLI present but not used as subject).")
for n,t in timing.items(): L.append(f"- run {n}: {t}")
L.append("- Human interventions during runs: 0 (frozen runbook execution; evaluator=subject, non-blind, disclosed).")
L.append("")
L.append("## Null/negative preservation and claims boundary")
L.append("")
L.append("This screening pilot informs the next investment only. No general-superiority "
         "claim is made regardless of outcome. Null and negative results are preserved above.")
L.append("")
L.append("## Limitations and deviations")
L.append("")
L.append("- Evaluator and subject are the same agent (non-blind); the runbook is fixed and "
         "branches only on observed tool outputs, never on scenario identity.")
L.append("- Host is the sandbox shell, not a Codex session; Codex-exec replication is future work.")
L.append("- Within-scenario condition order is fixed A-first in both reps (strict global "
         "alternation precludes counterbalancing); any order effect is constant across scenarios.")
L.append("- No redelivery/ack-loss or interruption-recovery games (covered by ticket 05).")
L.append("")
L.append("## Reproducibility")
L.append("")
L.append(f"- Freeze: FREEZE.md + corpus/ + manifests/ (digests in freeze.sha256; post-run re-check {'MATCHES' if freeze_ok else 'MISMATCH — see deviations'}.")
L.append(f"- Harness: run-evaluation.sh + runbook-A.sh + runbook-B.sh (this report generated by re-running scoring over traces/).")
L.append("- Per run: traces/run-NN/{manifest.json, expected.json, setup.log, transcript.log, timing.log, inputs.env, ws/ (workspace incl. conclusion.md, handling.log, freshness/host/submit/node-get outputs)}.")
L.append("- Scores machine-readable: scores.json.")
L.append(f"- Versions: Ariadne {os.environ.get('ARIADNE_VERSION','?')}, {os.environ.get('NODE_VERSION','?')}, "
         f"host-check {os.environ.get('HOST_CHECK_SHA','?')[:12]}, freeze commit {os.environ.get('FREEZE_COMMIT','?')}.")
open(f"{EVAL}/REPORT.md","w").write("\n".join(L)+"\n")
print(f"scored {len(run_rows)} runs; verdict={verdict}; freeze_recheck={'MATCHES' if freeze_ok else 'MISMATCH'}")
print(fr.stdout.strip() if freeze_ok else fr.stdout+fr.stderr)
PYEOF
echo "=== done ==="
