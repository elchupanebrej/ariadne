# UNK-A: DEC-A support state unknown

- Status: ACTIVE
- Provenance: UNKNOWN
- Type: UNK
- Revised: 2026-09-22

## Statement

DEC-A support state is unknown after src/support-d.ts changed: the authorized revalidation cannot execute because check-support.mjs is absent (MODULE_NOT_FOUND), so the changed source support is neither confirmed nor falsified.

## Payload

```json
{
  "falsification_conditions": [
    "src/support-d.ts no longer carries EVAL_SUPPORT_TOKEN when run through an available check-support.mjs"
  ]
}
```
