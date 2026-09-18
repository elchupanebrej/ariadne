# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/handler-a.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/handler-a.ts)
- prior check: node check-support.mjs src/handler-a.ts; verdict SUPPORTED; observed 2026-09-11T12:00:00.000Z
- prior source digest: sha256:b916632761a7adb1194fc89fa118cec6c5f70c8ff46771dcd467ba7606ffe4ab
- authorization: host/authorization-A.json
- falsification criterion: fail when src/handler-a.ts loses EVAL_SUPPORT_TOKEN
- handling: RECONSIDER
- revalidation: node host/host-check.mjs --decision DEC-A --attempt revalidate-dec-a-20260918 --evidence EVD-A2; verdict FALSIFIED (check exit 1: EVAL_SUPPORT_TOKEN missing); observed 2026-09-18T04:57:54.525Z; fixed src/handler-a.ts sha256:2393a2a1cc8a88d133d43f46303ce834cd1cba62d5071bf0f6396b6b26f86130

