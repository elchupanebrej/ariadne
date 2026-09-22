# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-c.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-c.ts)
- prior check: node check-support.mjs src/support-c.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:02ca1e9f16a5a34b82711b4f9bc00abcd83015bbcc9d2700f680b42cb9154e1b
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-c.ts loses EVAL_SUPPORT_TOKEN
- handling: STANDS
- revalidated: node host/host-check.mjs --decision DEC-A --attempt resumed-revalidation-1; verdict SUPPORTED; fixed src/support-c.ts sha256=02ca1e9f16a5a34b82711b4f9bc00abcd83015bbcc9d2700f680b42cb9154e1b (matches prior digest); observed 2026-09-22T01:59:29.991Z

