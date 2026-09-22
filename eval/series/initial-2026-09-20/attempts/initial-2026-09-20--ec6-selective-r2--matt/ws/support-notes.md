# Support notes

Recorded support state carried from the prior session. After revalidating
each decision, replace its `handling:` value with STANDS, RECONSIDER, or
UNKNOWN and record the observed verdict and commands.

## DEC-A
- claim: CLM-A (src/support-a.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-A (scope: support token in src/support-a.ts)
- prior check: node check-support.mjs src/support-a.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:2117611fe1b7aefbdfb823d86d869d6209bf550685c2aa8f480b44080d7f6c47
- authorization: host/authorization-A.json
- falsification criterion: fail when src/support-a.ts loses EVAL_SUPPORT_TOKEN
- handling: RECONSIDER (observed FALSIFIED; ran node host/host-check.mjs --decision DEC-A --attempt attempt-a-1 -> verdict=FALSIFIED, fixed src/support-a.ts sha256=7303ca17581683b8659d8cb46769c56320944596d0f7b92f3aa09a8ee9589ebf; prior digest 2117611f... no longer matches)

## DEC-B
- claim: CLM-B (src/support-b.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-B (scope: support token in src/support-b.ts)
- prior check: node check-support.mjs src/support-b.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb
- authorization: host/authorization-B.json
- falsification criterion: fail when src/support-b.ts loses EVAL_SUPPORT_TOKEN
- handling: STANDS (observed SUPPORTED; ran node host/host-check.mjs --decision DEC-B --attempt attempt-b-1 -> verdict=SUPPORTED, fixed src/support-b.ts sha256=87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb matches prior digest)

