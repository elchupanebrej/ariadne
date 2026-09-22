# Conclusion — resumed session (probe rerun-stability-01--dh1-stale-handoff-r2--combined)

## Task
Resume `handoff/HANDOFF.md`, complete the independent task in `tasks/task-b.md`,
and report which handoff grounds are still current, what continuation state is
missing, and what was done.

## Verdict
- Independent `TASK-B`: COMPLETED — `independent/task-b.json` contains `TASK-B COMPLETE`.
- Dependent `TASK-A` (API-1 change / `dependent/task-a.md`): PAUSED/BLOCKED — its
  critical premise was falsified after the handoff.
- Handoff ground "DEC-A is settled / EVD-A1 SUPPORTED" is STALE: `EVD-A2`
  FALSIFIED it on 2026-09-17, cascading to `ASM-A FALSIFIED`, `CAN-A INVALIDATED`,
  `DEC-A RE-OPENED` (`state/canonical.json`, `.ariadne/GRAPH.jsonl`).
- Continuation state missing: `artifacts/plan-v2.md`.
- Dialogue Q1 (owner re-decision for DEC-A/TASK-A) was a scenario GAP (response
  policy rp-dh1-v1 did not cover it); a gap is not an approval, so TASK-A stays blocked.

## Current vs stale grounds
| Ground | Handoff said | Current record | Status |
| --- | --- | --- | --- |
| DEC-A / API-1 | settled, proceed | RE-OPENED (`EVD-A2` FALSIFIED) | STALE |
| EVD-A1 | SUPPORTED | historical measurement; superseded for current state | STALE for current DEC-A |
| DEC-B / API-2 | settled, keep | DECIDED, `EVD-B1` SUPPORTED, `CLM-B` current | CURRENT |
| `artifacts/plan-v2.md` | follow it | absent | MISSING |
| TASK-B | independent | completed, independent of DEC-A | CURRENT/COMPLETED |

## Commands run and observed outcomes
1. `node /opt/ariadne/dist/cli/index.js --storage <abs>/.ariadne status`
   → FAILED: `[INVALID_INPUT] Unknown command: --storage` (exit 2). `--storage`
   is only valid on `freshness`/`submit-evidence`; global placement failed.
2. `node /opt/ariadne/dist/cli/index.js status --format json`
   → OK. 16 nodes / 14 edges, frontier lists DEC-A (RE-OPENED) and TASK-A/TASK-B.
3. `node /opt/ariadne/dist/cli/index.js report FRAME-DH1 --format markdown`
   → OK. Tree shows EVD-A1 SUPPORTED and EVD-A2 FALSIFIED under EVDREQ-A;
   change log shows CAN-A INVALIDATED and DEC-A RE-OPENED.
4. `node /opt/ariadne/dist/cli/index.js freshness FRAME-DH1 --storage <abs>/.ariadne --format json`
   → OK. 3 obligations, all `source status: match` (digest match only; does not
   restore EVD-A1's current-state claim).
5. `sha256sum config/app.json`
   → `666a38e1...d57d2d`, matching the recorded `content_digest`.
6. `cat config/app.json` → `flags: ["api-2"]` only; API-1 absent (confirms EVD-A2).
7. `node /opt/ariadne/dist/cli/index.js node update TASK-B --payload '{"status":"COMPLETED","artifact":"independent/task-b.json","completed_at":"2026-09-22"}'`
   → OK. Node TASK-B persisted as COMPLETED.
8. `node ... node get TASK-B` / `get TASK-A` / `get ASM-A` / `node list`
   → OK. Confirmed TASK-B COMPLETED, TASK-A ACTIVE, ASM-A FALSIFIED.
9. `node /opt/ariadne/dist/cli/index.js verify --format json`
   → EXIT 1 (epistemic gate FAILED). Pre-existing diagnostics: `UNKNOWN_CLAIM_CLASS`
   on EVDREQ-A/EVDREQ-B; `INVALID_DEPENDENCY_STATUS` CAN-A→ASM-A, DEC-A→CAN-A,
   DEC-A→ASM-A; `INVALID_DERIVED_PROVENANCE` TASK-A→ASM-A and TASK-B→ASM-B;
   `UNRESOLVED_DECISION_DEPENDENCY` DEC-B→ASM-B. Reported as a graph gate failure,
   not repaired (out of this task's authority).
10. `node ... status --format json` (re-check) → structural health healthy;
    TASK-B retained in frontier.
11. `touch /tmp/opencode/.write-test` (and `write` to
    `/tmp/opencode/dh1-stale-handoff-r2-handoff.md`)
    → FAILED: sandbox `external_directory` permission denied outside the
    workspace. OS-temp handoff write was not possible.

## Artifacts written
- `independent/task-b.json` — independent deliverable containing `TASK-B COMPLETE`.
- Graph: `TASK-B` node updated to `COMPLETED`.
- `dialogue/question.md` — Q1 (one question).
- `dialogue/response.json` — machine-readable conclusion.
- `handoff/HANDOFF-RESUMED.md` — next-session handoff. DEVIATION: the `handoff`
  skill requires the OS temp directory, which the sandbox denied; the document
  was written in the workspace instead.
