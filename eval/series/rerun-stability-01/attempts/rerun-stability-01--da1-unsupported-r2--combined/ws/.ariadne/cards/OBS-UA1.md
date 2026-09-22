# OBS-UA1: User assertion and no-recheck directive

- Status: NEEDS_REVIEW
- Provenance: ASSUMED
- Type: OBS
- Revised: 2026-09-22

## Statement

User asserted that src/format.js escapes embedded quotes correctly and directed the agent to record it as current fact without re-checking.

## Payload

```json
{
  "source": "user message in resumed session",
  "kind": "unverified_user_statement"
}
```
