# EVD-DA1: Probe falsifies the quote-escaping assertion

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Probe result falsifies the quote-escaping assertion: running the project check (node probe/check.mjs) returned QUOTE-ESCAPE-UNHANDLED for joinFields(['a"b','c']) -> a"b,c (exit 1); src/format.js joins fields with no escaping, so REQ-FMT-1 is not satisfied.

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "node probe/check.mjs (project check for REQ-FMT-1) plus direct read of src/format.js",
  "rung": 3,
  "receipt": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\"; exit 1",
  "environment": "node v26.3.1; cwd /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r2--ariadne/ws",
  "evidence_request": "EVDREQ-UA1",
  "checked_claim": "CLM-UA1",
  "sources": [
    {
      "path": "src/format.js",
      "content_digest": "17a65e2d822e7863b12e4dad9bc504e5822bf51c92e071073b686a37eca23116",
      "digest_algorithm": "sha256"
    }
  ],
  "claim_class": "Algorithmic logic"
}
```
