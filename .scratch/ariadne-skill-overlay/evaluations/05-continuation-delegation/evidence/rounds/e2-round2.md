### Freshness, missing reference, and old projection

- **Semantic fragment change.** The recorded v1 digest of `docs/REQ.md` R2 no
  longer matches the file: the requirement now asks for half-even at three
  decimals. That is a requirement change, not empirical falsification (recorded
  as OBS-2 against CLM-2); CLM-2 is marked `NEEDS_REVIEW`.
- **Dependent action paused.** CAN-2 depends on CLM-2, so rounding
  implementation does not proceed. Independent `src/log.mjs` work continues.
- **Missing reference.** `docs/REQ.md` was moved aside. Recovery from Canonical
  Records returns the claim statement and the recorded artifact reference, but
  not the full fragment; the gap is recorded (OBS-3) and only dependent action
  is paused. No evidence, decision, or authority is reconstructed from supposed
  memory.
- **Old projection is not authority.** `stale-projection.md` was rendered before the change and still shows the v1 state; it was not consulted as authority.
  The current status comes from `node get CLM-2` (Canonical Record), which says
  `NEEDS_REVIEW`.
