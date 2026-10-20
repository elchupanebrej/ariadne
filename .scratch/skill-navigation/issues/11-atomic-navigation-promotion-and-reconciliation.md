# 11: Atomic Navigation Promotion and Reconciliation

Status: ready-for-agent

**What to build:** Publish each approved navigation generation as a complete managed set, protect local changes, and preserve the last committed set whenever generation or promotion fails.

**Blocked by:** 10-master-path-navigator-projection.

- [ ] Trigger compilation automatically when an assimilation candidate passes its gates and changes approved inputs; compile and validate the full output set from the candidate snapshot in staging before activation.
- [ ] Promote the approved canonical snapshot and its Master Path, navigator, generation manifest, and `.agents/skills` projections as one managed generation.
- [ ] Make unchanged rebuilds idempotent. Reject missing, stale, unexpected, output-digest-mismatched, or provenance-mismatched artifacts before activation.
- [ ] Detect local edits to generated files and report them without silently overwriting them. Intentional edits must first be moved into the canonical substrate or a declared overlay.
- [ ] On demotion, remove only outputs verified as managed and unchanged. Preserve unmanaged or changed files and report conflicts.
- [ ] Stop before mutation on existing skill slug conflicts; never overwrite unrelated skills.
- [ ] On any generation, validation, promotion, commit, or rollback failure, preserve the previous committed substrate and generated output set byte-for-byte.
- [ ] Add end-to-end promotion and reconciliation coverage for successful generation, freshness, idempotence, local edits, demotion, slug conflicts, and failure rollback.
