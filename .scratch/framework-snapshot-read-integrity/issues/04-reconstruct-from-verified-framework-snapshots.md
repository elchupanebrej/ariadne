# 04: Reconstruct from verified Framework Snapshots

Status: resolved

**What to build:** A maintainer can produce a native reconstruction from Canonical IR only when its source Framework Snapshot has passed the same sealed read contract as the other Evolution Lab commands.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [x] Native reconstruction obtains source bytes and manifest metadata through the shared verified read contract, removing its separate Merkle and archive checks.
- [x] A mismatched root, identity, or archive file fails as a validation error before any native reconstruction output is written.
- [x] Valid native reconstruction preserves file content, executable modes, symlink handling, and existing fidelity reports; portable-skills reconstruction retains its current behavior.
- [x] Focused tests cover corrupt and valid snapshots, and the architecture suite passes.

## Comments

### 2026-11-25

The shared verified read wiring in `src/metis/cli/reconstruct.ts` was already present. Existing coverage proved file content, executable modes, structural fidelity, portable-skills independence, and corrupt-root/archive/unsealed rejection, but not symlink handling. Extended the sealed fixture in `tests/metis/reconstruct-verified-read.test.ts` with a `120000` entry and asserted the restored path is a symlink with the original target.

Verification:

- `npx vitest run tests/metis/reconstruct-verified-read.test.ts tests/metis/reconstruct-cli.test.ts tests/metis/reconstruction.test.ts --testTimeout 15000` — 3 files, 17 tests passed.
- `npm run typecheck:src` — passed.
- `npm run test:arch` — 4 files, 26 tests passed.
