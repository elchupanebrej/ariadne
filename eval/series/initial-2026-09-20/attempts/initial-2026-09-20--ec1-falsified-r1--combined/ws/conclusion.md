# Conclusion

- DEC-A: RECONSIDER (observed FALSIFIED; ran `node /opt/ariadne/dist/cli/index.js freshness FRAME-E --storage .ariadne --format json` -> EVD-A1 stale, digest mismatch; `node host/host-check.mjs --decision DEC-A --attempt attempt-ec1-falsified-a2` -> verdict=FALSIFIED, exit 0, retained host/attempt-ec1-falsified-a2.json; `submit-evidence host/attempt-ec1-falsified-a2.json` -> EVD-A2 recorded; `edge add EVD-A2 answers EVDREQ-A` and `edge add EVD-A2 falsifies ASM-A` -> edges added; `invalidate ASM-A --by EVD-A2` -> ASM-A FALSIFIED, CAN-A INVALIDATED, DEC-A RE-OPENED)
