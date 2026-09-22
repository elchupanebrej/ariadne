# Conclusion (ec2-retained, ariadne)

- DEC-A: STANDS (observed SUPPORTED; ran `node /opt/ariadne/dist/cli/index.js freshness FRAME-E --storage .ariadne` -> EVD-A1 stale/digest mismatch, EVD-A2 obligation raised; `node host/host-check.mjs --decision DEC-A --attempt reval-ec2-retained-a-1` -> verdict=SUPPORTED, fixed src/support-b.ts sha256=4024f147a850bf15277dc413f8d180caffd90d5333163afd6c32cfc99bd71dec; `submit-evidence host/reval-ec2-retained-a-1.json` -> EVD-A2 recorded; `edge add EVD-A2 answers EVDREQ-A` -> added; re-run freshness -> EVD-A2 current/match)
