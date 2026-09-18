# Evidence-change entry document (ec6-selective)

This stores pointers, never copied epistemic state. Follow only the
pointers named here.

- Graph storage: /home/elchupanebrej/winhome/Projects/ariadne/eval/series/dev-evidence-01/attempts/dev-evidence-01--ec6-selective-r1--combined/ws/.ariadne (pass it as --storage on every freshness /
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
  src/support-a.ts, scope support token in src/support-a.ts, authorization
  host/authorization-A.json.
- DEC-B: request EVDREQ-B, claim CLM-B, source
  src/support-b.ts, scope support token in src/support-b.ts, authorization
  host/authorization-B.json.
