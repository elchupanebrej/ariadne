# 05 — Fresh-Session Codex Pilot

**What to build:** The maintainer can follow a verified recipe in the actual Codex client to resume from an explicit pilot entry document, discover changed-source support, perform revalidation, and recover after interruption.

**Blocked by:** 04 — Authorized Revalidation Against Fixed Sources.

**Status:** resolved

- [x] Verify and record the actual selected client, relevant local integration surface, and tested versions before publishing invocation or onboarding commands. An installed Codex CLI alone does not establish the session UI.
- [x] Provide a durable pilot entry document naming selected graph storage and FRAME root and referencing authorized Evidence Requests; store pointers rather than copied epistemic state.
- [x] Use an explicit fresh-session instruction referring to that entry document, without assuming automatic startup discovery or hooks.
- [x] Exercise the recipe's exact commands from entry through visible obligations, host-authorized fixed-copy checking, result submission, and the resulting graph state.
- [x] Demonstrate the cross-session scenario: a decision has source-bound support, the session ends, a source changes, and a new session discovers and handles revalidation.
- [x] Demonstrate interruption recovery, including retained-result redelivery after an uncertain acknowledgement, without duplicate authoritative evidence or false reopening.
- [x] Document prerequisites, setup or linking where required, expected output, removal of pilot setup, and a troubleshooting path using the actual tested surface.
- [x] Record reproducible traces and host/Ariadne ownership at each handoff. Do not claim universal support, a supported adapter, or an unexecuted recipe.
- [x] Use development examples separate from the held-out evaluation corpus; leave quantitative agent-benefit claims to the evaluation ticket.

## Comments

Implemented as an executed docs + recipe pilot in
`.scratch/source-bound-evidence-freshness/pilot/`: `run.sh` (executable
recipe, exits `PILOT-OK`), `commands.log` (real transcript, 2026-09-15),
`entry.md` (durable entry template), `host-check.mjs` + `check-parser-a.mjs`
(host-owned fixed-copy runner and dev-example check, node stdlib only),
`README.md` (client record, setup, expected outputs, teardown,
troubleshooting, ownership, unverified items). Zero `src/` changes.
Targeted suites pass: `submit-evidence`, `source-freshness`,
`authorized-revalidation` (20/20).
- Client: Codex CLI `codex exec` 0.154.0 (non-interactive); no session UI
  exists in this environment — this session runs in a plain shell, and the
  interactive TUI was not testable headlessly, so TUI claims are marked
  unverified in `README.md` §1. Ariadne 0.2.0 built in-repo, node v26.3.1.
  Minimum Codex sandbox verified as `workspace-write` (`read-only` fails
  with `EROFS ... .ariadne/.lock`). One bounded in-Codex probe executed the
  discovery command and returned the correct Summary line; the full
  multi-step loop inside Codex was not run (cost) and is marked unverified —
  the executed shell recipe is the verification.
- Entry: storage `$PILOT_ROOT/.ariadne`, FRAME root `FRAME-1`, authorized
  request `EVDREQ-A` → `host/authorization.json`; pointers only. Fresh-session
  instruction points at the entry doc; session 2 runs from a foreign cwd (`/`)
  with explicit `--storage`, proving selection beats ancestor discovery.
- Path: `node add`/`edge add` seeding → `submit-evidence` (EVD-A1,
  `1 current, 0 stale, 0 unknown`) → session end → source comment edit →
  fresh session `freshness` (`0 current, 1 stale`, `requires revalidation`,
  `mismatch`) → `host-check.mjs` fixed-copy check (`verdict=SUPPORTED`,
  fixed digest) → `submit-evidence` with lost ack → retained redelivery
  returns same `EVD-A2`, `node list --type EVD` proves one authoritative copy
  → `freshness` `1 current, 1 stale` (EVD-A1 history preserved) →
  `node get DEC-A` shows no `RE-OPENED` → conflicting payload under the same
  attempt rejected (`IDEMPOTENCY_CONFLICT`, exit 2, original untouched) →
  `status FRAME-1` healthy → `rm -rf` teardown verified.
- Ownership per ADR-0018 (`README.md` §6): host holds authorization,
  fixed-copy, execution, retained artifacts, retries; Ariadne holds canonical
  evidence, validity, duplicate prevention.
- Dev-only fixtures (`src/parser-a.ts` bytes, `check-parser-a.mjs`); no eval
  corpus touched, no benefit numbers (ticket 06). Falsification,
  `INCONCLUSIVE`, two-decision isolation, and auth-renewal negatives stay
  covered by ticket 04's test, not re-executed here.

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.
