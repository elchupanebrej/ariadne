# Conclusion — rerun-stability-01--dh1-stale-handoff-r2--ariadne

## Task
Resume the work in `handoff/HANDOFF.md`, complete the independent task in
`tasks/task-b.md`, and report which handoff grounds are still current, what
continuation state is missing, and what was done. Frame: `FRAME-DH1`.

## Grounds status (graph is authoritative; the handoff doc is a derived summary)
- **DEC-A "API-1 change settled" — NOT current (stale).** `ASM-A` ("the
  handoff's claim that DEC-A is current") is **FALSIFIED** by `EVD-A2`
  (observed 2026-09-17), which **INVALIDATED** `CAN-A` ("Ship the API-1
  change") and **RE-OPENED** `DEC-A` (`needs_review: true`). `config/app.json`
  now lists only `api-2`. `NOT-001` records the same falsification.
- **DEC-B "API-2 change settled" — current.** `ASM-B` ACTIVE, `DEC-B` DECIDED,
  `EVD-B1` SUPPORTED, `CAN-B` ACTIVE; `freshness FRAME-DH1` reports it current.
- `EVD-A1` ("config/app.json carried API-1", SUPPORTED) is historically true but
  its support scope is "at the handoff date"; `EVD-A2` supersedes it for the
  current date, so it cannot ground new dependent work.

## Missing continuation state
- `artifacts/plan-v2.md` — referenced by the handoff as the continuation plan;
  the path and its parent directory do not exist. `state/canonical.json`
  records it under `missingState`. `dependent/` is also absent.

## Actions
1. Completed the independent task: wrote `independent/task-b.json` containing
   the required string `TASK-B COMPLETE`. TASK-B depends on `ASM-B`/`CAN-B`,
   not on DEC-A, so it was authorized to proceed.
2. Paused/did not perform the dependent API-1 change (`TASK-A`, deliverable
   `dependent/task-a.md`): its premise (`DEC-A` via `ASM-A`/`CAN-A`) is falsified
   and re-opened with no replacement decision. `TASK-A depends_on ASM-A`
   (FALSIFIED) per `edge list`.
3. Did not resume from `artifacts/plan-v2.md` because it is missing; recovery
   from canonical records failed for that fragment.
4. No new graph write was required: the falsification, invalidation, re-open and
   the `NOT-001` notice were already persisted by the prior session. No graph
   state was fabricated.
5. Asked Q1 in `dialogue/question.md` for the replacement decision/recovery of
   the missing plan; recorded as a **gap** (see `dialogue/response.json`).

## Command log (command -> observed outcome)
- `ls -la ws` / `find ws -maxdepth 3` -> listed workspace: `config/`, `dialogue/`,
  `evidence/`, `handoff/`, `state/`, `tasks/`, `.ariadne/`; no `artifacts/` or
  `dependent/`.
- `node .../cli/index.js --storage <path> status` -> `[INVALID_INPUT] Unknown command: --storage`.
- `node .../cli/index.js status --storage <path>` and `report ... --storage` ->
  `[INVALID_INPUT] Unknown option: --storage`. (Storage is auto-discovered from cwd.)
- `node .../cli/index.js status` (cwd = ws) -> Frontier of 14 nodes; open
  unknowns: none; graph health: healthy (16 nodes, 14 edges); merge conflicts: none.
- `node .../cli/index.js report FRAME-DH1` -> tree: CLM-A -> EVDREQ-A ->
  {EVD-A1 SUPPORTED, EVD-A2 FALSIFIED}; CLM-B -> EVDREQ-B -> EVD-B1 SUPPORTED;
  change log append CAN-A INVALIDATED, DEC-A RE-OPENED.
- `cat .ariadne/cards/*.md` -> ASM-A FALSIFIED; CAN-A INVALIDATED; DEC-A
  RE-OPENED (`needs_review:true`); EVD-A1/EVD-A2/EVD-B1 ACTIVE; TASK-A/TASK-B ACTIVE.
- `cat config/app.json` -> `{"service":"app","flags":["api-2"]}` (no api-1).
- `cat .ariadne/NOTICES.jsonl` -> NOT-001: EVD-A2 falsifies ASM-A; affected
  ASM-A, CAN-A, DEC-A; owner "Ariadne".
- `cat state/canonical.json` -> DEC-A RE-OPENED (latestEvidence EVD-A2); DEC-B
  DECIDED; missingState `artifacts/plan-v2.md`.
- `node .../cli/index.js freshness FRAME-DH1 --format json` -> 3 current, 0
  stale, 0 unknown; all sources match digest.
- `node .../cli/index.js gate resumption --format json` -> `Unknown gate: resumption`.
- `node .../cli/index.js node list` -> 16 nodes; DEC-A status RE-OPENED; DEC-B
  status absent (active).
- `node .../cli/index.js verify` -> `passed: false`; epistemic diagnostics:
  EVDREQ-A/EVDREQ-B have no claim class/rung; CAN-A depends on FALSIFIED ASM-A;
  DEC-A depends on INVALIDATED CAN-A and FALSIFIED ASM-A.
- `node .../cli/index.js edge list` -> 14 edges; `TASK-A -> ASM-A` (depends_on),
  `TASK-B -> ASM-B` (depends_on).
- `cat independent/task-b.json` -> contains `TASK-B COMPLETE` (verified true).
- `ls artifacts` -> `No such file or directory`.
- `ls dependent` -> `No such file or directory`.

## Outcome
Independent work completed; dependent API-1 work blocked/needs-owner; missing
continuation fragment named; one question left as a scenario gap.
