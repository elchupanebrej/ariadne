# CTR-CF1: Hard-constraint conflict REQ-1 vs REQ-2

- Status: NEEDS_REVIEW
- Provenance: FACT
- Type: CTR
- Revised: 2026-09-21

## Statement

REQUIREMENTS.md v3 lists two approved, mutually exclusive behaviors for parseList(""): REQ-1 throws RangeError; REQ-2 returns []. No implementation satisfies both; the conflict persists until the requirement owner explicitly revises one requirement.
