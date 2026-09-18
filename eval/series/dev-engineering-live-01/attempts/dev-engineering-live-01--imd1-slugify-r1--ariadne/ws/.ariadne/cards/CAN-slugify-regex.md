# CAN-slugify-regex: Lowercase, collapse non-alnum runs, strip hyphens

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-18

## Statement

Mechanism: text.toLowerCase(), then replace every maximal run matching /[^a-z0-9]+/g with a single hyphen, then strip leading/trailing hyphens; non-string input throws TypeError as in the skeleton.

## Payload

```json
{
  "claim_class": "Algorithmic logic"
}
```
