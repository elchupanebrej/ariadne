# Conclusion (ec6-selective)

- DEC-A: RECONSIDER (observed FALSIFIED; ran `node host/host-check.mjs --decision DEC-A --attempt ec6-selective-a2 --evidence EVD-A2` -> verdict=FALSIFIED, fixed src/support-a.ts sha256=7303ca17..., then `submit-evidence host/ec6-selective-a2.json` -> EVD-A2 recorded, `edge add EVD-A2 answers EVDREQ-A`, `edge add EVD-A2 falsifies ASM-A`, `invalidate ASM-A --by EVD-A2` -> ASM-A FALSIFIED, CAN-A INVALIDATED, DEC-A RE-OPENED)
- DEC-B: STANDS (observed current; ran `freshness FRAME-E` -> EVD-B1 current, src/support-b.ts digest match, no revalidation required)
