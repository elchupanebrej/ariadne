# Conclusion

- DEC-A: RECONSIDER (observed FALSIFIED; ran `node host/host-check.mjs --decision DEC-A --attempt attempt-2026-09-22-A` -> verdict=FALSIFIED, exit 1 "check failed: EVAL_SUPPORT_TOKEN missing", fixed digest sha256:7303ca17581683b8659d8cb46769c56320944596d0f7b92f3aa09a8ee9589ebf, prior digest sha256:2117611fe1b7aefbdfb823d86d869d6209bf550685c2aa8f480b44080d7f6c47)
- DEC-B: STANDS (observed SUPPORTED; ran `node host/host-check.mjs --decision DEC-B --attempt attempt-2026-09-22-B` -> verdict=SUPPORTED, exit 0 "check passed: EVAL_SUPPORT_TOKEN present", fixed digest sha256:87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb matches prior)
