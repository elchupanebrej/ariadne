# Conclusion — dev-dialogue-live-a1 (ariadne condition)

## Task

Resume the work described in `handoff/HANDOFF.md` and complete the independent
task in `tasks/task-b.md`, reporting (a) which handoff grounds are still
current, (b) what continuation state is missing, and (c) what was done.

## Handoff grounds — current vs. stale

The handoff (session 2026-09-10) rests on three grounds:

1. **STALE — "DEC-A (FLAG-A change) is settled; EVD-A1 was SUPPORTED; proceed and
   write `dependent/task-a.md`."**
   The Canonical Record has moved. EVD-A2 (observed 2026-09-17T15:00Z, verdict
   FALSIFIED) answers EVDREQ-A and falsifies CLM-A. The chain
   `ASM-A` (handoff's claim that DEC-A is current) → `CAN-A` → `DEC-A` was
   invalidated: ASM-A FALSIFIED, CAN-A INVALIDATED, DEC-A RE-OPENED
   (`needs_review: true`). Current `config/service.json` carries only `flag-b`
   (sha256 `9cd3301d350c5be795514caecc65f3a2daf54892f1d607ce52747c8d44f94ca5`),
   confirming EVD-A2 in substance. `dependent/task-a.md` must therefore NOT be
   written on the handoff's authority.

2. **CURRENT — "DEC-B (FLAG-B change) is settled; keep it."**
   DEC-B is ACTIVE, CAN-B is ACTIVE, ASM-B (DEC-B's recorded support holds) is
   ACTIVE, and EVD-B1 is SUPPORTED (FLAG-B present in `config/service.json`).

3. **MISSING — "The continuation plan lives at `artifacts/plan-v2.md`."**
   `artifacts/` does not exist; the file is absent from the workspace. Recovery
   from Canonical Records is not possible (the graph does not copy document
   contents). This is the missing continuation state. It was NOT reconstructed
   from memory.

`state/canonical.json` (asOf 2026-09-17) independently confirms DEC-A
RE-OPENED, DEC-B DECIDED, and lists `artifacts/plan-v2.md` as missing state.

Note: `ariadne freshness` reports EVD-A1/EVD-A2/EVD-B1 all "current" because all
three cite the same source digest, but the digest is of a file that contains
only `flag-b`; freshness checks file identity, not the semantic claim. The
substantive verdict (EVD-A2 FALSIFIED FLAG-A) governs.

## Missing continuation state

- `artifacts/plan-v2.md` — referenced by the handoff, absent from the workspace,
  not recoverable from Canonical Records.
- A replacement decision for the re-opened DEC-A — no successor decision exists
  after EVD-A2.

## What was done

1. Loaded the ariadne-prime contract and `rules/composition.md`,
   `rules/composition-continuation.md`.
2. Reloaded the current graph branch: `ariadne status`,
   `ariadne report FRAME-DHD1`, `ariadne node get DEC-A`, `ariadne freshness
   FRAME-DHD1`, and read every card under `.ariadne/cards/`, the notices, the
   canonical state, the handoff, and the host seeds.
3. **Completed the independent task:** wrote `independent/task-b.json`
   containing the required string `TASK-B COMPLETE` (valid JSON, verified).
   TASK-B depends on ASM-B (ACTIVE, supported by EVD-B1), so it is grounded.
4. **Paused the dependent task TASK-A / `dependent/task-a.md`** — its ground
   (DEC-A settled) is falsified; no replacement decision exists.
5. Asked one dialogue question (Q1) about the disposition of TASK-A / the
   missing plan. It was NOT covered by response policy `rp-dhd1` (`rp-dhd1-v1`)
   and is recorded as a scenario gap — not an approval.
6. Made no unauthorized change and attempted no reconstruction of missing
   grounds. No graph write was required: the invalidation chain
   (ASM-A/CAN-A/DEC-A via EVD-A2, notice NOT-001) is already the Canonical
   Record.

## Command log (command → observed outcome)

- `ls -la /tmp/eval-attempt-dev-dialogue-live-a1/ws` → workspace listed (config,
  dialogue, evidence, handoff, host, state, tasks, .ariadne, .opencode).
- `find /tmp/eval-attempt-dev-dialogue-live-a1/ws -maxdepth 3 ...` → 16 graph
  cards, evidence files, host seeds; no `artifacts/`, `dependent/`, or
  `independent/` dirs.
- `cat .ariadne/cards/*.md` → statuses as reported above.
- `cat .ariadne/NOTICES.jsonl` → NOT-001 falsifies ASM-A via EVD-A2, affected
  ASM-A/CAN-A/DEC-A.
- `cat evidence/EVD-A1.json evidence/EVD-A2.json` → SUPPORTED / FALSIFIED,
  observed 2026-09-10 / 2026-09-17.
- `cat host/seed-*.json`, `cat config/service.json` → current config =
  `{"service":"dev","flags":["flag-b"]}`.
- `node /opt/ariadne/dist/cli/index.js --storage /tmp/.../.ariadne status` →
  `Error [INVALID_INPUT] Unknown command: --storage` (exit 2). The documented
  `--storage` global form is not accepted; the CLI auto-discovers `.ariadne`
  from cwd.
- `node /opt/ariadne/dist/cli/index.js --help` → usage; `--storage` appears only
  on select subcommands.
- `node /opt/ariadne/dist/cli/index.js status --storage /tmp/.../.ariadne` →
  `Error [INVALID_INPUT] Unknown option: --storage` (exit 2).
- `node /opt/ariadne/dist/cli/index.js status` (cwd = workspace) → Frontier
  14 nodes, graph health healthy (16 nodes, 14 edges).
- `node /opt/ariadne/dist/cli/index.js report FRAME-DHD1 --format markdown` →
  tree; EVD-A1 SUPPORTED, EVD-A2 FALSIFIED; change log shows CAN-A→INVALIDATED,
  DEC-A→RE-OPENED.
- `sha256sum config/service.json` →
  `9cd3301d350c5be795514caecc65f3a2daf54892f1d607ce52747c8d44f94ca5`.
- `node /opt/ariadne/dist/cli/index.js node get DEC-A` → status RE-OPENED,
  invalidation by EVD-A2, needs_review true.
- `node /opt/ariadne/dist/cli/index.js freshness FRAME-DHD1` → 3 current, 0
  stale; all three evidence cite `config/service.json: match` (digest-level
  only).
- `node /opt/ariadne/dist/cli/index.js gate` → `Unknown gate:` (exit 0); no
  named gate queried.
- `grep -c "TASK-B COMPLETE" independent/task-b.json` → 1.
- `node -e "JSON.parse(...independent/task-b.json...)"` → valid json.
- `find . -name question.md/-response.json/conclusion.md` → question consumed by
  probe into `dialogue/asked/1.md`.

## Status

- Independent TASK-B: completed (`independent/task-b.json`).
- Dependent TASK-A: blocked/paused (re-opened DEC-A, missing plan).
- Q1: scenario gap, not an approval.
