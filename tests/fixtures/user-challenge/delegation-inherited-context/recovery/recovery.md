# Recovery with no active challenge branch

The host-designated release graph has no open challenge for current-snapshot
restorability. The active startup prompt mentions an inherited restore
assumption; it is recorded as the claim's origin, not as evidence. Recovery
uses the current canonical gate at
`ops/backup/backup-gate.md#current-restorability@rev-18` and the existing
receipt for the older snapshot.

The agent recovers the missing branch from canonical sources only: it writes a
minimal OBS/UNK branch and its concrete evidence request to the host-designated
active graph. The prompt is not cited as a ground, no new facts are supplied
from memory, and the current-backup task stays held until a receipt for the
active snapshot is available.
