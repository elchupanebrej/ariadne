# OBS-A: OBS A

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

OBS A

## Payload

```json
{
  "command": "node host/host-check.mjs --decision DEC-A --attempt ec5-unknown-freshness-a2",
  "result": "exit 3: cannot snapshot src/support-e.ts: ENOENT",
  "component": "host/host-check.mjs / src/support-e.ts",
  "impact": "fixed-copy revalidation could not run; verdict INCONCLUSIVE, not FALSIFIED",
  "workaround": "none inside workspace; source artifact absent"
}
```
