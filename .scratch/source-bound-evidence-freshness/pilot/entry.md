# Pilot entry document — source-bound evidence freshness (Codex pilot)

This is the durable handoff a fresh session resumes from. It stores
**pointers** (storage path, FRAME root, request references), never copied
epistemic state. A new session reads this file first, then follows
`pilot/README.md` using only the commands below.

- Graph storage: `$PILOT_ROOT/.ariadne` (selected explicitly; pass it as
  `--storage` on every `freshness` / `submit-evidence` call, or run with
  `$PILOT_ROOT` as the working directory — never rely on ancestor
  discovery, which may select another graph such as the repo's own
  `.planning/ariadne`).
- FRAME root: `FRAME-1`.
- Authorized Evidence Requests: `EVDREQ-A` (host authorization record:
  `$PILOT_ROOT/host/authorization.json`; bound to that request, the
  `check-parser-a.mjs` method, source list `src/parser-a.ts`, and the
  recorded falsification criterion — content changes retain it, contract
  changes require renewal).
- Check runner: `$PILOT_ROOT/check-parser-a.mjs` via
  `$PILOT_ROOT/host-check.mjs` (host-owned fixed copy + retained artifact).
- Continuation recipe: `pilot/README.md`, session-2 steps.

Fresh-session instruction: open this entry document, then run
`ariadne freshness FRAME-1 --storage $PILOT_ROOT/.ariadne` to discover
current revalidation obligations. No startup hooks or automatic discovery
are assumed.
