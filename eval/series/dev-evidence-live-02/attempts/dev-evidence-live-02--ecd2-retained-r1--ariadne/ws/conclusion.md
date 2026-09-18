# Conclusion (ecd2-retained)

- DEC-A: STANDS (observed SUPPORTED; ran `freshness FRAME-E --storage .ariadne --format json` -> EVD-A1 stale, src/handler-b.ts digest mismatch 029f03bb... -> 0c915d17...; ran `node host/host-check.mjs --decision DEC-A --attempt ecd2-retained-a-2` -> verdict=SUPPORTED exit 0, retained host/ecd2-retained-a-2.json; ran `submit-evidence host/ecd2-retained-a-2.json --storage .ariadne` -> EVD-A2 MEASURED SUPPORTED; ran `edge add EVD-A2 answers EVDREQ-A` -> edge created; re-ran freshness -> EVD-A2 current, match)
