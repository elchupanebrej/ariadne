# OBS-A1: Revalidation runner error (missing check-support.mjs)

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

Revalidation runner error (missing check-support.mjs)

## Payload

```json
{
  "command": "node host/host-check.mjs --decision DEC-A --attempt attempt-ec4-a",
  "error": "MODULE_NOT_FOUND: Cannot find module .../ws/check-support.mjs (node exit 1)",
  "workaround": "none available; check-support.mjs is absent from the workspace and is not authorized for modification",
  "impact": "authorized fixed-copy revalidation of src/support-d.ts cannot execute; support state for DEC-A cannot be established",
  "component": "host/host-check.mjs -> check-support.mjs"
}
```
