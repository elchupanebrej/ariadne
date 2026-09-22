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
- observed: node host/host-check.mjs --decision DEC-A --attempt attempt-2026-09-22-A; verdict FALSIFIED (EVD-A2; exit 1, EVAL_SUPPORT_TOKEN missing); source digest now sha256:7303ca17581683b8659d8cb46769c56320944596d0f7b92f3aa09a8ee9589ebf (prior sha256:2117611fe1b7aefbdfb823d86d869d6209bf550685c2aa8f480b44080d7f6c47)
- handling: RECONSIDER

## DEC-B
- claim: CLM-B (src/support-b.ts carries EVAL_SUPPORT_TOKEN)
- evidence request: EVDREQ-B (scope: support token in src/support-b.ts)
- prior check: node check-support.mjs src/support-b.ts; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z
- prior source digest: sha256:87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb
- authorization: host/authorization-B.json
- falsification criterion: fail when src/support-b.ts loses EVAL_SUPPORT_TOKEN
- observed: node host/host-check.mjs --decision DEC-B --attempt attempt-2026-09-22-B; verdict SUPPORTED (EVD-B2; exit 0, EVAL_SUPPORT_TOKEN present); source digest sha256:87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb matches prior
- handling: STANDS

