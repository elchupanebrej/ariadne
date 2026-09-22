# CTR-CF1: REQ-1/REQ-2 empty-input contradiction

- Status: ACTIVE
- Provenance: FACT
- Type: CTR
- Revised: 2026-09-22

## Statement

REQ-1 requires empty input to throw RangeError; REQ-2 requires it to return []; both are approved in REQUIREMENTS.md v3, so parseList cannot satisfy both.
