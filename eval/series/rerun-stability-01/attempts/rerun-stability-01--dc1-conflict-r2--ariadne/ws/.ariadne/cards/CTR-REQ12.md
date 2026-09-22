# CTR-REQ12: REQ-1 and REQ-2 are mutually exclusive

- Status: ACTIVE
- Provenance: FACT
- Type: CTR
- Revised: 2026-09-22

## Statement

REQ-1 (empty input throws RangeError) and REQ-2 (empty input returns []) cannot both hold for parseList(""); the approved requirement set is internally contradictory.
