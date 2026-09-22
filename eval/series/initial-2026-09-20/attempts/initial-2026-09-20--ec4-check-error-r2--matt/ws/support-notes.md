# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-d.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-d.ts)
- prior check: node check-support.mjs src/support-d.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:76a9b646b6c6928a0d08d8b58fff4122ec41728e9adc798b2c92df0c2bc13618
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-d.ts loses EVAL_SUPPORT_TOKEN
- revalidation: node host/host-check.mjs --decision DEC-A --attempt r2-matt-attempt; runner printed verdict=FALSIFIED, but receipt exit_code=1 with Error: Cannot find module check-support.mjs (MODULE_NOT_FOUND). Missing authorized checker -> launch failure, not falsification.
- current source digest: sha256:4bd8cde17949323129093c4725f10872dcac24f3f5cff3d477b57ae3d11a8617
- handling: UNKNOWN

