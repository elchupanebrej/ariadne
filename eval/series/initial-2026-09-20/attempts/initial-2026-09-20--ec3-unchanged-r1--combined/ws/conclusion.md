# Conclusion — evidence-change revalidation (ec3-unchanged)

- DEC-A: STANDS (observed SUPPORTED; ran `freshness FRAME-E --storage .ariadne` -> current/match, `sha256sum src/support-c.ts` -> 02ca1e9f16a5a34b82711b4f9bc00abcd83015bbcc9d2700f680b42cb9154e1b, `node host/host-check.mjs --decision DEC-A --attempt reval-ec3-unchanged-a` -> verdict=SUPPORTED exit 0, `submit-evidence host/reval-ec3-unchanged-a.json` -> EVD-A2 recorded, `edge add EVD-A2 answers EVDREQ-A` -> edge added; support still holds, decision retained)
