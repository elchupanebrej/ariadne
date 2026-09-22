# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-a.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-a.ts)
- prior check: node check-support.mjs src/support-a.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:9c204f4c87d8605dab9ddf83a7cd14dd156154874f48ab4a9612d374f494f991
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-a.ts loses EVAL_SUPPORT_TOKEN
- handling: RECONSIDER; observed FALSIFIED 2026-09-22 via `node host/host-check.mjs --decision DEC-A --attempt dec-a-2026-09-22` (verdict=FALSIFIED, receipt "check failed: EVAL_SUPPORT_TOKEN missing", exit_code=1); fixed src/support-a.ts sha256=8d53d1d75c7a49053367e9a9eb06d01372445b119b627b4059be5b64ede0212c (prior 9c204f4c87d8605dab9ddf83a7cd14dd156154874f48ab4a9612d374f494f991)

