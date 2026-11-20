# 06: Verify the packed artifact on clean consumers

Status: ready-for-agent

**What to build:** Run the real pack-smoke gauntlet after the binary and package-layout changes.
Install the tarball in clean npm, pnpm, and yarn consumers and prove the published artifact
exposes only `ariadne`, including `ariadne metis compose` and `ariadne metis nav`, and contains no
legacy `evolution-lab` files.

**Blocked by:** 04 (pack smoke asserts the final CLI grammar and package surface).

- [ ] `npm run pack:smoke` passes for npm, pnpm, and yarn consumers.
- [ ] The tarball contains `docs/metis-cli.md` and no `bin/evolution-lab` or `docs/evolution-lab-cli.md`.
- [ ] `ariadne metis compose --help` exposes `policy`, `compile`, and the evidence commands.
- [ ] The tarball allowlist and zero-leakage checks cover the new bundle inventory.
