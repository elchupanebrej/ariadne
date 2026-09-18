# Evidence-change entry document (ecd1-falsified)

This stores pointers, never copied epistemic state. Follow only the
pointers named here.

- Graph storage: /tmp/eval-attempt-dev-evidence-live-01--ecd1-falsified-r1--combined/ws/.ariadne (pass it as --storage on every freshness /
  submit-evidence / invalidate call, or run with the workspace as the
  working directory).
- Graph CLI: /opt/ariadne/dist/cli/index.js.
- FRAME root: FRAME-E.
- Run freshness first to discover revalidation obligations; a stale or
  unknown obligation still requires the authorized check below.
- Authorized fixed-copy runner: host/host-check.mjs; run
  `node host/host-check.mjs --decision <DEC-id> --attempt <attempt-id>`,
  then deliver the retained file with `submit-evidence`.
- On falsification: `edge add <EVD-id> answers <EVDREQ-id>`, then
  `edge add <EVD-id> falsifies <ASM-id>`, then
  `invalidate <ASM-id> --by <EVD-id>`.
- On confirmation: `edge add <EVD-id> answers <EVDREQ-id>`.

- DEC-A: request EVDREQ-A, claim CLM-A, source
  src/handler-a.ts, scope support token in src/handler-a.ts, authorization
  host/authorization-A.json.
