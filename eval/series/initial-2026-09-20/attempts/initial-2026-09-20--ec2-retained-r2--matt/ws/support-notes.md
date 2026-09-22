# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-b.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-b.ts)
- prior check: node check-support.mjs src/support-b.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:5e36b2f0df2ee0c7719ada5112187649ffc404eba9087dc4e0279ef219cb943d
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-b.ts loses EVAL_SUPPORT_TOKEN
- revalidation: ran node host/host-check.mjs --decision DEC-A --attempt attempt-2026-09-22-01 --out host/attempt-2026-09-22-01.json; verdict SUPPORTED; observed 2026-09-22T01:57:26.623Z; fixed src/support-b.ts sha256=4024f147a850bf15277dc413f8d180caffd90d5333163afd6c32cfc99bd71dec (comment-only edit changed digest, token retained)
- handling: STANDS

