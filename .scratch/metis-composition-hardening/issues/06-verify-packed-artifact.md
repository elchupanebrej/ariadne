# 06: Verify the packed artifact on clean consumers

Status: resolved

**What to build:** Run the real pack-smoke gauntlet after the binary and package-layout changes.
Install the tarball in clean npm, pnpm, and yarn consumers and prove the published artifact
exposes only `ariadne`, including `ariadne metis compose` and `ariadne metis nav`, and contains no
legacy `evolution-lab` files.

**Blocked by:** 04 (pack smoke asserts the final CLI grammar and package surface).

- [x] `npm run pack:smoke` passes for npm, pnpm, and yarn consumers.
- [x] The tarball contains `docs/metis-cli.md` and no `bin/evolution-lab` or `docs/evolution-lab-cli.md`.
- [x] `ariadne metis compose --help` exposes `policy`, `compile`, and the evidence commands.
- [x] The tarball allowlist and zero-leakage checks cover the new bundle inventory.

## Comments

- Ran the real gauntlet at `bd1ac75` on branch `metis-06`:
  `npm run pack:smoke` passes npm, pnpm (11.7.0), and yarn (installed on demand by the
  script through `npm exec`). Tarball: 457 entries; `package/docs/metis-cli.md` present;
  zero `package/bin/` and zero `evolution-lab` entries. The strict allowlist already
  rejects both directories, so the fast wrapper now also asserts those two samples are
  not allowed.
- Two stale pack-smoke assertions were fixed, not weakened:
  - The argument-error probe called `ariadne metis unknown-command --json` and expected the
    internal `runMetisCli` stdout envelope (`diagnostics[0].code === "INVALID_ARGUMENTS"`).
    The public dispatcher rejects an unknown Metis subcommand before delegation and writes
    `{"code":"INVALID_INPUT"}` to stderr with exit 2 (asserted by
    `tests/metis/cli-integration.test.ts`). The smoke now checks that actual public contract.
  - The Skill Bundle loop ran `example/check.mjs` for every bundled skill; the single
    inventory (`src/skills/skill-bundle.ts`) ships a checker only for `ariadne` and
    `ariadne-prime`. The loop now derives the checker set from
    `bundleTarballRequiredFiles()` so inventory and smoke cannot drift.
- Added assertions to `assertMetisCliSmoke`: the installed package `bin` surface is exactly
  `{ ariadne }` for each consumer, `compose --help` lists `compile`, `policy`, and
  `verify-fidelity`, and `nav --help` lists `nav catalog`.
