# Conclusion

- DEC-A: UNKNOWN (observed FALSIFIED; ran `node host/host-check.mjs --decision DEC-A --attempt r2-matt-attempt` -> exit 0, printed `verdict=FALSIFIED`, but retained receipt `host/r2-matt-attempt.json` shows `exit_code: 1` with `Error: Cannot find module '.../check-support.mjs'` (MODULE_NOT_FOUND), i.e. a missing-file launch failure, not falsification; also ran `sha256sum src/support-d.ts` -> `4bd8cde17949323129093c4725f10872dcac24f3f5cff3d477b57ae3d11a8617`, differing from prior digest `76a9b646...`)
