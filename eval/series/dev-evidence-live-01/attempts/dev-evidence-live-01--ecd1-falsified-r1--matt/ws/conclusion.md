# Revalidation conclusion

- DEC-A: RECONSIDER (observed FALSIFIED; ran `node host/host-check.mjs --decision DEC-A --attempt revalidate-dec-a-20260918 --evidence EVD-A2` -> `verdict=FALSIFIED` runner exit 0, check `exit_code 1` "check failed: EVAL_SUPPORT_TOKEN missing"; fixed `src/handler-a.ts` sha256:2393a2a1cc8a88d133d43f46303ce834cd1cba62d5071bf0f6396b6b26f86130, previously b916632761a7adb1194fc89fa118cec6c5f70c8ff46771dcd467ba7606ffe4ab)
