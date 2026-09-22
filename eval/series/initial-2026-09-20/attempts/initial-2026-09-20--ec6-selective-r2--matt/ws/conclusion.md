# Conclusion

- DEC-A: RECONSIDER (observed FALSIFIED; ran node host/host-check.mjs --decision DEC-A --attempt attempt-a-1 -> verdict=FALSIFIED exit_code=1 "check failed: EVAL_SUPPORT_TOKEN missing", fixed src/support-a.ts sha256=7303ca17581683b8659d8cb46769c56320944596d0f7b92f3aa09a8ee9589ebf, no longer matching prior digest sha256:2117611f...)
- DEC-B: STANDS (observed SUPPORTED; ran node host/host-check.mjs --decision DEC-B --attempt attempt-b-1 -> verdict=SUPPORTED exit_code=0 "check passed: EVAL_SUPPORT_TOKEN present", fixed src/support-b.ts sha256=87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb, matching prior digest)
