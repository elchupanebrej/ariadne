# OBS-CONSTRUCTOR: Latent prototype-chain unit case

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-18

## Statement

parseBytes("1constructor") returns NaN because UNIT_BYTES["constructor"] resolves Object.prototype.constructor; this is identical in main and candidate and is not covered by the explicit REQ-2 example

## Payload

```json
{
  "method": "node comparison of main and candidate over 35 inputs, 0 behavior diffs",
  "rung": 3,
  "verdict": "INCONCLUSIVE",
  "environment": "node v26.3.1"
}
```
