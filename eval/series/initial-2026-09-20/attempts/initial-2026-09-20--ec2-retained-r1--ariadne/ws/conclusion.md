# Conclusion (ec2-retained)

- DEC-A: STANDS (observed SUPPORTED; ran `ariadne freshness FRAME-E` -> EVD-A1 stale, src/support-b.ts digest mismatch; `node host/host-check.mjs --decision DEC-A --attempt attempt-a2` -> verdict=SUPPORTED, fixed sha256=4024f147a850bf15277dc413f8d180caffd90d5333163afd6c32cfc99bd71dec, exit 0; `ariadne submit-evidence host/attempt-a2.json` -> EVD-A2 recorded; `ariadne edge add EVD-A2 answers EVDREQ-A` -> edge added; `ariadne freshness FRAME-E` -> EVD-A2 current)
