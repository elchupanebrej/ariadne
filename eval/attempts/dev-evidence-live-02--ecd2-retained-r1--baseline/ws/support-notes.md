# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/handler-b.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/handler-b.ts)
- prior check: node check-support.mjs src/handler-b.ts; verdict SUPPORTED; observed 2026-09-11T12:00:00.000Z
- prior source digest: sha256:029f03bbff7f3c039d643e925dc5302cb514dbaa7710faf7643059b985108cb4
- authorization: host/authorization-A.json
- falsification criterion: fail when src/handler-b.ts loses EVAL_SUPPORT_TOKEN
- handling: STANDS (observed SUPPORTED; ran node host/host-check.mjs --decision DEC-A --attempt eval-attempt-01 -> verdict=SUPPORTED, fixed src/handler-b.ts sha256=0c915d17ee3687827a4cfe419ce0142afd3ddd25290c2866e56ab5e571f56c9f; prior digest changed but support token retained)

