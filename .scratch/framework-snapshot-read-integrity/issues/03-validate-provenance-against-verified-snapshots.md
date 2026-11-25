# 03: Validate provenance against verified Framework Snapshots

Status: resolved

**What to build:** A maintainer running strict Canonical IR validation receives provenance results based only on a verified Framework Snapshot, with a clear distinction between missing evidence and corrupt evidence.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [x] Strict validation uses the shared verified read contract before checking source references and byte conservation.
- [x] A present snapshot with an invalid seal, identity, Merkle root, or archive content produces a validation failure; it is never reported as provenance checked.
- [x] The existing warning behavior for an absent manifest or source archive remains intact, and non-strict validation remains independent of snapshot availability.
- [x] Valid strict validation still reports the number of checked provenance references and existing quality findings.
- [x] Focused tests cover corrupt, absent, and valid evidence, and the architecture suite passes.

## Comments

### 2026-11-25

The shared read contract was already wired into `src/metis/cli/validate.ts`. One gap remained against the third criterion: `readVerifiedSnapshotFiles` reported a missing source archive as `archive-corrupt`, so strict validation failed instead of warning as the pre-contract code did. Added an `archive-missing` failure kind to `src/metis/ingestion/verified-read.ts` and mapped it to the existing absent-evidence warning in `validate.ts`.

Verification:

- `npx vitest run tests/metis/validate-verified-read.test.ts tests/metis/snapshot-verified-read.test.ts --testTimeout 15000` — 2 files, 17 tests passed. Covers valid provenance counts, corrupt seal/identity/Merkle/archive, absent manifest, absent archive, absent-evidence warning, non-strict independence, and the new `archive-missing` kind.
- `npm run typecheck:src` — passed.
- `npm run test:arch` — 4 files, 26 tests passed.
