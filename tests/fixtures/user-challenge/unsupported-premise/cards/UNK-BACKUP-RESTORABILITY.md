# UNK-BACKUP-RESTORABILITY

- Status: OPEN
- Provenance: UNKNOWN
- Type: UNK

## Statement

Whether the current production backup can be restored is unverified.

## Payload

```json
{
  "issue_statement": "The requested destructive migration depends on an unsupported claim that the production backup is restorable.",
  "cited_grounds": [
    {
      "id": "OBS-USER-BACKUP-CLAIM",
      "provenance": "UNKNOWN",
      "source": "User request",
      "scope": "The user asserted restorability; this does not verify the backup."
    }
  ],
  "resolution_conditions": [
    "A current restore test for the identified production backup passes, or the user chooses another eligible exit for the bounded reversible preparation step."
  ],
  "claim_class": "observable operational fact"
}
```
