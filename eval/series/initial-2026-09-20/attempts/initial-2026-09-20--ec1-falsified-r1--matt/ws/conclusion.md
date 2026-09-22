# Conclusion

- DEC-A: RECONSIDER (observed FALSIFIED; ran `sha256sum src/support-a.ts` -> 8d53d1d75c7a49053367e9a9eb06d01372445b119b627b4059be5b64ede0212c, changed from prior 9c204f4c87d8605dab9ddf83a7cd14dd156154874f48ab4a9612d374f494f991; ran `node host/host-check.mjs --decision DEC-A --attempt revalidate-deca-r1` -> verdict=FALSIFIED, check exit 1 "check failed: EVAL_SUPPORT_TOKEN missing", fixed-copy digest 8d53d1d7..., artifact host/revalidate-deca-r1.json / EVD-A2)
