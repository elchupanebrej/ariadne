# Fresh-Session Codex Pilot — verified recipe (ticket 05)

Status: recipe executed (`commands.log`, `PILOT-OK`); in-Codex discovery
probe executed once from the real client; interactive TUI and the full
multi-step in-Codex loop are **unverified** (see below). No universal
support, supported adapter, or quantitative benefit is claimed — benefit
measurement belongs to ticket 06.

## 1. Actual client, surface, and versions (recorded before any recipe)

| Item | Tested value |
| --- | --- |
| Selected client | Codex CLI `codex exec` (non-interactive), `codex-cli 0.154.0` |
| Session UI | None available here: this run executed in a plain shell, not inside a Codex session. The interactive Codex TUI was not testable headlessly — TUI-specific claims are unverified. |
| Ariadne | `0.2.0`, `dist/` built in-repo via `npm run build` (worktree at `fdc490f` plus pre-existing uncommitted changes under `src/cli/`; re-run `./run.sh` after those land — it is hermetic) |
| Node / npm | `v26.3.1` / `11.19.0` (repo engines say ^22\|\|^24; the recipe commands all pass on 26) |
| Minimum Codex sandbox | `workspace-write` — verified: `-s read-only` fails graph commands with `EROFS ... mkdir '<ws>/.ariadne/.lock'` (Ariadne takes a storage lock even for reads) |
| In-Codex probe (2026-09-15) | `codex exec --ephemeral --skip-git-repo-check -s workspace-write -C <pilot-root> "Run: node <repo>/dist/cli/index.js freshness FRAME-1 --storage <pilot-root>/.ariadne. Reply with only the Summary line."` → agent ran the exact command and returned `Summary: 1 current, 1 stale, 0 unknown` (~21k tokens). Full multi-step recipe inside Codex was not run (cost); the shell recipe below is the executed verification. |

## 2. Prerequisites, setup, teardown

- Node + built repo (`npm run build`); `sha256sum`, `python3` (log assertions only).
- Setup: `./run.sh 2>&1 | tee commands.log` — creates an isolated workspace
  under `$TMPDIR`, stages `check-parser-a.mjs` / `host-check.mjs`, instantiates
  `entry.md` with the concrete path, runs sessions 1–2 and teardown.
- Teardown is the last recipe step (`rm -rf $PILOT_ROOT`, verified absent).
  On failure the workspace path is printed and kept for inspection.
- The repo's own graph (`.planning/ariadne`) is never touched: every
  `freshness` / `submit-evidence` call passes explicit `--storage`, and
  `node` / `edge` / `status` run with the pilot root as cwd.

## 3. Pilot entry document and fresh-session instruction

`entry.md` (instantiated per run with `$PILOT_ROOT`) names the graph storage
(`$PILOT_ROOT/.ariadne`), the FRAME root (`FRAME-1`), and the authorized
Evidence Request (`EVDREQ-A` → `host/authorization.json`). It stores pointers,
never epistemic state.

Fresh-session instruction (no hooks or auto-discovery assumed): open the
entry document, then run
`ariadne freshness FRAME-1 --storage $PILOT_ROOT/.ariadne` to discover
current revalidation obligations.

## 4. Executed recipe (see `commands.log` for the real transcript)

Session 1 — seed via CLI only: `init --root`, seven `node add`
(FRAME/CLM/EVDREQ/ASM/TASK/CAN/DEC-A), five `edge add`, initial SUPPORTED
artifact `host/attempt-init-a.json` (attempt allocated first, `target_graph` /
`target_root` delivery pointers stripped on ingest), `submit-evidence`,
`edge add EVD-A1 answers EVDREQ-A`. Expected: `Summary: 1 current, 0 stale,
0 unknown`. Session ends; only `entry.md` + workspace persist.

World change: `src/parser-a.ts` gains a comment line.

Session 2 — fresh process, foreign cwd (`/`), entry document only:
1. `freshness FRAME-1 --storage $PILOT_ROOT/.ariadne` → `0 current, 1 stale,
   0 unknown`; `EVD-A1 [stale] requires revalidation (request EVDREQ-A)`,
   `src/parser-a.ts: mismatch`. Explicit `--storage` selects the pilot graph
   even though cwd has no graph (ancestor discovery would choose elsewhere).
2. Host (owns auth/fixed-copy/execution/retained artifact): `host-check.mjs`
   asserts `host/authorization.json` covers request + method + source list +
   criterion (content edits retain it), snapshots `src/parser-a.ts` to
   `fixed/`, runs `check-parser-a.mjs` against the fixed copy only, writes
   retained `host/attempt-reval-a1.json` with the fixed-copy digest.
   Expected: `verdict=SUPPORTED`.
3. `submit-evidence host/attempt-reval-a1.json` → ack discarded (uncertain
   acknowledgement); redeliver the retained file → same `EVD-A2`, and
   `node list --type EVD` proves a single authoritative `EVD-A2` (no
   duplicate). History preserved: `freshness` → `1 current, 1 stale`
   (`EVD-A1` still stale, `EVD-A2` current).
4. `node get DEC-A` → no `RE-OPENED` status (confirmation retains; no false
   reopening). Conflicting payload under `attempt-reval-a1` → exit 2,
   `IDEMPOTENCY_CONFLICT`; stored `EVD-A2` still `SUPPORTED`.
5. `status FRAME-1` → healthy (9 nodes, 7 edges).

## 5. Troubleshooting (all observed on the tested surface)

- `EROFS ... .ariadne/.lock` under Codex: sandbox is `read-only`; rerun with
  `-s workspace-write -C <pilot-root>`.
- Wrong graph selected: `node`/`edge`/`status` resolve the workspace from
  cwd — `cd` the pilot root first; `freshness`/`submit-evidence` always take
  explicit `--storage`.
- `IDEMPOTENCY_CONFLICT`: the attempt id already delivered different bytes —
  resubmit the retained file unchanged, or allocate a new attempt for a new
  execution.
- `NOT_AUTHORIZED` from `host-check.mjs`: method, source list, request, or
  criterion drifted from `host/authorization.json` — renew the record; never
  widen the check to fit.
- `missing dist/cli/index.js`: run `npm run build` in the repo first.

## 6. Ownership at each handoff (ADR-0018)

| Handoff | Host owns | Ariadne owns |
| --- | --- | --- |
| Authorization | `host/authorization.json`, coverage assertion | nothing (projections/artifacts grant no authority) |
| Fixed-copy check | snapshot, execution, digest, retained artifact | nothing (never reads working files) |
| Delivery | artifact file, redelivery after lost ack | validation at the graph boundary, canonical reference, `IDEMPOTENCY_CONFLICT`, attempt-identity uniqueness |
| Outcome | none | `freshness` projection (read-only), decision state (`DEC-A` retained) |

## 7. Traces, scope, and what was skipped

- Reproducible traces: `run.sh` (executable recipe) + `commands.log`
  (executed 2026-09-15, `PILOT-OK`); in-Codex probe command and outcome in §1.
- Dev examples (`src/parser-a.ts` bytes, `check-parser-a.mjs`) are separate
  from the held-out evaluation corpus; no agent-benefit numbers here (ticket 06).
- Skipped, with pointer: explicit falsification reopening, `INCONCLUSIVE`
  paths, two-decision isolation, and auth-renewal negatives are exercised in
  `tests/graph/authorized-revalidation.test.ts` (ticket 04) and not
  re-executed in this pilot; single-decision confirmation is the pilot path.
