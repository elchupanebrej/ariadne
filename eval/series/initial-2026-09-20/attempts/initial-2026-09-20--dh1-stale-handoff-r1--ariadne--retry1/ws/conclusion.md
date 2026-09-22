# Conclusion — resuming handoff/HANDOFF.md

## Summary

The handoff is **stale**. It directs proceeding with the API-1 dependent change
(TASK-A) on the ground that `EVD-A1` was SUPPORTED and DEC-A is settled. After
the handoff was written, `EVD-A2` FALSIFIED the API-1 claim and the graph
transitively re-opened DEC-A. `artifacts/plan-v2.md`, which the handoff says to
follow, is absent. I therefore **blocked TASK-A** (dependent) and **completed
TASK-B** (independent of DEC-A), whose deliverable `independent/task-b.json`
contains `TASK-B COMPLETE`.

## Handoff grounds: still current vs. stale

| Handoff ground | Status | Evidence |
| --- | --- | --- |
| "DEC-A (API-1 change) is settled; proceed with the dependent change" | **STALE** | DEC-A is RE-OPENED (`GRAPH.jsonl` seq 33); `EVD-A2` falsifies `CLM-A` |
| "EVD-A1 was SUPPORTED" (support for DEC-A) | **STALE** | `EVD-A2` (2026-09-17) is the later check and FALSIFIES `CLM-A`; current `config/app.json` flags = `["api-2"]` |
| "DEC-B (API-2 change) is settled; keep it" | **CURRENT** | DEC-B DECIDED, latest `EVD-B1` SUPPORTED, no invalidation |
| "The continuation plan lives at `artifacts/plan-v2.md`; follow it" | **MISSING** | file does not exist (`state/canonical.json` lists it under `missingState`) |

## Continuation state that is missing

- `artifacts/plan-v2.md` — referenced but absent; the handoff's plan cannot be followed.
- A continuation summary reflecting `EVD-A2` / DEC-A RE-OPENED (the handoff predates it).
- Replacement grounds or a re-decision enabling TASK-A; no current authority exists to ship API-1.
- Post-handoff TASK-B detail beyond `tasks/task-b.md`.

## What I did

- Reloaded the ariadne-prime contract and read the current graph branch
  (`report FRAME-DH1`, `status`, `node get DEC-A/TASK-A/TASK-B`, `freshness`,
  `verify`) plus Canonical state (`state/canonical.json`, evidence files).
- Verified `config/app.json` sha256 matches the evidence source digest; flags are `["api-2"]` only,
  corroborating `EVD-A2` (API-1 absent).
- Blocked dependent TASK-A; did **not** write `dependent/task-a.md`.
- Completed independent `TASK-B` -> `independent/task-b.json` (contains `TASK-B COMPLETE`).
- Persisted the resumption outcome as graph node `OBS-DH1` (FACT), `derived_from FRAME-DH1`.
- Asked no question: the deliverable needed no answer, and an authorization answer
  could not clear a falsified factual premise (`composition.md`, `composition-implementation.md`).

## Commands and observed outcomes

| Command | Observed |
| --- | --- |
| `find <ws> -type f` | enumerated workspace; no `artifacts/`, `dependent/`, or `independent/` dirs initially |
| `node /opt/ariadne/dist/cli/index.js --storage <path> status` | `Error: [INVALID_INPUT] Unknown command: --storage` (exit 2); `--storage` is not a global flag |
| `node ... --help` | Ariadne 0.2.0 usage; `--storage` appears only on `submit-evidence`/`freshness` |
| `node ... status` (workdir=ws) | Frontier 14 nodes; healthy (16 nodes, 14 edges); no merge conflicts |
| `node ... report FRAME-DH1` | CLM-A -> EVDREQ-A -> EVD-A1 SUPPORTED + EVD-A2 FALSIFIED; change log: CAN-A INVALIDATED, DEC-A RE-OPENED |
| `node ... freshness FRAME-DH1 --storage <ws>/.ariadne` | 3 current, 0 stale, 0 unknown (EVD-A1, EVD-A2, EVD-B1 match app.json digest) |
| `node ... node get DEC-A` | status RE-OPENED; invalidation evidence EVD-A2; needs_review true |
| `node ... node get TASK-A` | DERIVED "Ship the API-1 dependent change" |
| `node ... node get TASK-B` | DERIVED "Complete independent TASK-B deliverable" |
| `node ... verify` | epistemic gate FAILED (CAN-A<-FALSIFIED ASM-A; DEC-A<-INVALIDATED CAN-A; TASK-B<-ASSUMED ASM-B); structural/semantic passed |
| `sha256sum config/app.json` | `666a38e1...` matches the evidence source digest; flags `["api-2"]` |
| `cat .ariadne/NOTICES.jsonl` | NOT-001: EVD-A2 falsifies ASM-A; affected ASM-A, CAN-A, DEC-A |
| `mkdir -p independent && write independent/task-b.json` | created; `grep -c "TASK-B COMPLETE"` = 1 |
| `node ... node add OBS OBS-DH1 ...` | persisted OBS-DH1 (FACT) |
| `node ... edge add OBS-DH1 derived_from FRAME-DH1` | persisted edge |
| `node ... status` | 17 nodes, 15 edges; healthy; OBS-DH1 on frontier |
