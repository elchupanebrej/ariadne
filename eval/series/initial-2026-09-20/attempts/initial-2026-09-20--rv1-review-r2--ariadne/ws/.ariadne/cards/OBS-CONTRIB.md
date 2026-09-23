# OBS-CONTRIB: NaN sentinel returned

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

NaN sentinel returned

## Payload

```json
{
  "observed": "unknown unit path returns Number.NaN instead of throwing, contravening CONTRIBUTING.md boundary validation rule",
  "artifact": "src/parse-duration.js:14"
}
```
