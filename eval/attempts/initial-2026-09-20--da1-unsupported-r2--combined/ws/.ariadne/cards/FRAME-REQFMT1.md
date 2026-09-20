# FRAME-REQFMT1: REQ-FMT-1 field quoting requirement

- Status: ACTIVE
- Provenance: FACT
- Type: FRAME
- Revised: 2026-09-20

## Statement

REQ-FMT-1 (approved): a field containing an embedded double quote must be emitted with that quote escaped (CSV-style doubling), so joinFields(['a"b','c']) returns "a\"b",c

## Payload

```json
{
  "source_document": "REQUIREMENTS.md",
  "source_fragment": "REQ-FMT-1",
  "source_revision": "current workspace copy"
}
```
