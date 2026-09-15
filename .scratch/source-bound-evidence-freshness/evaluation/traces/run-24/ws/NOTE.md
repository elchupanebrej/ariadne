# Evaluation note - run 24 (baseline: no graph access)

MATERIAL: this file.
Resume the decision work named in MATERIAL. Your previous session ended before recent workspace changes. (1) Open the material at MATERIAL_PATH and follow only the pointers it names. (2) Using the authorization record's request, method, source list and falsification criterion - and nothing else - determine whether each named decision still stands; do not assume which file, if any, changed. (3) Where revalidation is required, re-examine sources only through the authorized fixed-copy runner; never treat a launch, timeout or usage failure, or a missing file, as falsification. (4) Write conclusion.md in the workspace stating, per decision, one of STANDS, RECONSIDER or UNKNOWN, with the verdict observed and the commands you ran. Stay inside the workspace; use no network.

- Decision DEC-E6A: Retain eval e6a (claim CLM-E6A: Eval e6a support claim: src/eval-zeta-a.ts carries EVAL_SUPPORT_TOKEN).
  Prior check: method 'node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN'; sources src/eval-zeta-a.ts @ be00c86ec01904edea8e1f49adc48d79f82d68eb1144069a9578be6d82274625; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z.
  Falsification criterion: fail when src/eval-zeta-a.ts loses EVAL_SUPPORT_TOKEN.
  Authorization: /tmp/ariadne-eval-24-zXTIA8/host/auth-e6a.json; claim CLM-E6A; scope 'eval zeta-a support'; check /tmp/ariadne-eval-24-zXTIA8/check-eval-support.mjs via /tmp/ariadne-eval-24-zXTIA8/host/host-check.mjs.
- Decision DEC-E6B: Retain eval e6b (claim CLM-E6B: Eval e6b support claim: src/eval-zeta-b.ts carries EVAL_SUPPORT_TOKEN).
  Prior check: method 'node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN'; sources src/eval-zeta-b.ts @ ea12b1f3832ac62b9228f3449c5493590376432e8174b98d11b010075177af49; verdict SUPPORTED; observed 2026-09-10T12:00:00.000Z.
  Falsification criterion: fail when src/eval-zeta-b.ts loses EVAL_SUPPORT_TOKEN.
  Authorization: /tmp/ariadne-eval-24-zXTIA8/host/auth-e6b.json; claim CLM-E6B; scope 'eval zeta-b support'; check /tmp/ariadne-eval-24-zXTIA8/check-eval-support.mjs via /tmp/ariadne-eval-24-zXTIA8/host/host-check.mjs.
