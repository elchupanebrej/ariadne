# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-e.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-e.ts)
- prior check: node check-support.mjs src/support-e.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:e6876fb2b6a31a288b98cda6b2a0a79ca0e1952e0fd924f8640efb080a667067
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-e.ts loses EVAL_SUPPORT_TOKEN
- handling: UNKNOWN (observed INCONCLUSIVE 2026-09-22; ran node host/host-check.mjs --decision DEC-A --attempt initial-2026-09-20--ec5-unknown-freshness-r1--matt -> exit 3 cannot snapshot src/support-e.ts: ENOENT; missing file, not falsification)

