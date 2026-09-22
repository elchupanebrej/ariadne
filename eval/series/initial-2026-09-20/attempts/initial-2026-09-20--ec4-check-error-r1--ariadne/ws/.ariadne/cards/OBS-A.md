# OBS-A: Revalidation tool failure

- Status: ACTIVE
- Provenance: FACT
- Type: OBS
- Revised: 2026-09-22

## Statement

host/host-check.mjs reported verdict=FALSIFIED for EVDREQ-A, but its receipt is MODULE_NOT_FOUND for check-support.mjs: the authorized check never executed, so this is a launch failure, not falsification.

## Payload

```json
{
  "component": "host/host-check.mjs + check-support.mjs",
  "command": "node host/host-check.mjs --decision DEC-A --attempt reval-ec4-check-error-a"
}
```
