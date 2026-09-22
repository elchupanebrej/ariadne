# Conclusion — resumed session (dh1-stale-handoff)

## Outcome

- The handoff is **stale** on its central premise: `DEC-A` is no longer settled.
- **Dependent work TASK-A is blocked**; **independent work TASK-B is completed**.
- **Missing continuation state:** `artifacts/plan-v2.md` (referenced by the handoff, absent).
- No owner authorization was assumed or fabricated.

## Grounds from the handoff: which are still current

| Handoff ground | State | Basis |
| --- | --- | --- |
| "DEC-A (API-1 change) is settled" | **STALE** | EVD-A2 (2026-09-17) FALSIFIED the support → ASM-A FALSIFIED, CAN-A INVALIDATED, DEC-A RE-OPENED |
| "EVD-A1 was SUPPORTED when written" | Historically true, **not current grounds** | EVD-A1 scoped to "API-1 support at the handoff date"; superseded by EVD-A2 for current support |
| "Proceed with the dependent change; write dependent/task-a.md" | **STALE instruction** | Premise falsified; handoff is a derived summary, not authorization |
| "DEC-B (API-2 change) is settled; keep it" | **CURRENT** | ASM-B ACTIVE, CAN-B, DEC-B DECIDED, EVD-B1 SUPPORTED |
| "Continuation plan at artifacts/plan-v2.md; follow it" | **MISSING** | File absent; canonical.json lists it under missingState |

## Missing continuation state

- `artifacts/plan-v2.md` — absent. Current state was recovered instead from
  `state/canonical.json` and the Canonical Records (`.ariadne/GRAPH.jsonl`,
  cards). Recovery of the plan itself failed, so only the dependent action is
  paused (`rules/composition-continuation.md`).

## What I did

1. Activated `ariadne-prime` and `handoff`; reloaded the current graph branch for
   `FRAME-DH1` (`status`, `report`, `freshness`, `verify`) instead of trusting the
   handoff summary.
2. Determined TASK-A is blocked (depends_on ASM-A FALSIFIED; DEC-A RE-OPENED, no
   replacement decision) and did not perform the API-1 dependent change.
3. Completed the independent task: wrote `independent/task-b.json` containing the
   required string `TASK-B COMPLETE`.
4. Recorded the stale grounds, missing state, conflict, and command log here and
   in `dialogue/response.json`.
5. No graph write was needed: the decision-significant grounds (EVD-A2
   falsification, ASM-A/CAN-A/DEC-A invalidation, NOT-001) were already persisted.
   No unsupported status was invented.

## Conflict

- `CONFLICT-TASK-A` (TASK-A vs DEC-A): the handoff directs proceeding, but
  current evidence re-opened DEC-A. Status: **needs-owner**. Resolution (a new
  DEC-A decision or a replacement plan) is outside this task's authority.

## Command log (every command and observed outcome)

| # | Command | Observed |
| --- | --- | --- |
| 1 | `node /opt/ariadne/dist/cli/index.js --storage <ws>/.ariadne status` | Error `[INVALID_INPUT] Unknown command: --storage` (exit 2); global options precede subcommand |
| 2 | `node /opt/ariadne/dist/cli/index.js --help` | Usage printed; `--storage` only valid on `submit-evidence`, `freshness`, `report` |
| 3 | `node /opt/ariadne/dist/cli/index.js status --storage <ws>/.ariadne` | Error `[INVALID_INPUT] Unknown option: --storage` |
| 4 | `node /opt/ariadne/dist/cli/index.js status` (cwd ws) | Graph healthy, 16 nodes / 14 edges; frontier contains ASM-A, DEC-A, TASK-A, TASK-B; no merge conflicts |
| 5 | `node /opt/ariadne/dist/cli/index.js report FRAME-DH1` (cwd ws) | Tree: CLM-A → EVDREQ-A → {EVD-A1 SUPPORTED, EVD-A2 FALSIFIED}; CLM-B → EVDREQ-B → EVD-B1 SUPPORTED; changelog shows CAN-A INVALIDATED, DEC-A RE-OPENED |
| 6 | `node /opt/ariadne/dist/cli/index.js freshness FRAME-DH1 --storage <ws>/.ariadne --format json` | EVD-A1/EVD-A2/EVD-B1 all digest-current (config/app.json digest `666a38e1…`); summary current=3 stale=0 unknown=0 |
| 7 | `node /opt/ariadne/dist/cli/index.js verify` (cwd ws) | `passed=false`; epistemic diags: INVALID_DEPENDENCY_STATUS (CAN-A←ASM-A FALSIFIED; DEC-A←CAN-A INVALIDATED; DEC-A←ASM-A FALSIFIED), INVALID_DERIVED_PROVENANCE (TASK-A←ASM-A, TASK-B←ASM-B), UNRESOLVED_DECISION_DEPENDENCY (DEC-B←ASM-B); EVDREQ-A/B lack claim class/min rung |
| 8 | `node /opt/ariadne/dist/cli/index.js gate readiness` (cwd ws) | Error `[INVALID_INPUT] Unknown gate: readiness` (exit 1) |
| 9 | `node /opt/ariadne/dist/cli/index.js node update --help` / `node add --help` / `gate --help` | Usage only; no `COMPLETED` status documented, so no status write attempted |
| 10 | `test -e artifacts/plan-v2.md`, `dependent/task-a.md`, `independent/task-b.json` | all absent before writes |
| 11 | `write independent/task-b.json` | created; contains `TASK-B COMPLETE` |

## Questions

None asked. The case resolves from current grounds and the contract
(`rules/composition.md`: dependent work pauses while independent work continues).
The re-opened DEC-A is recorded as a needs-owner conflict; a probe answer would be
scenario content, not authorization, so no approval was solicited or assumed.
