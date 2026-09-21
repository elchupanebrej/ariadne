# CTR-CF1: REQ-1/REQ-2 contradiction

- Status: ACTIVE
- Provenance: FACT
- Type: CTR
- Revised: 2026-09-21

## Statement

REQ-1 and REQ-2 are both approved (REQUIREMENTS.md v3) and directly contradict on parseList("") behavior: throw RangeError vs return []. The current material supplies no basis to prefer either.
