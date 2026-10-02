# 03: pack-smoke test flakes under full-suite parallel load

**What to build:** `tests/pack/pack-smoke.test.ts` passes deterministically in a full-suite run (or is explicitly classified and excluded from the blocking gate with a recorded reason) — today it is a coin-flip that reddens `npm test`.

Blocked by: None (can start immediately; may interact with ticket 02 — fewer collected files means less parallel load).

Status: needs-triage

- [ ] Full-suite run reproduces or refutes the flake on the target environment
- [ ] Either the test is hardened (timeouts/concurrency) or its gate status is decided and recorded
- [ ] Two consecutive full-suite runs green, or the exemption is documented

## Evidence (captured 2026-10-02)

- Full-suite run: `tests/pack/pack-smoke.test.ts > runs scripts/pack-smoke.mjs successfully verifying npm, pnpm, and yarn` fails with `Error: spawnSync …/node ETIMEDOUT` (the suite runs `scripts/pack-smoke.mjs`, which performs real npm/pnpm/yarn consumer installs).
- Isolation re-run minutes later: `tests/pack/` = 4 files, 10 tests, **all passed** (~60s). Same binary, same checkout.
- The failing run was the one running 143 files in parallel on the slow 9p mount (import phase alone ~1155s aggregate).

## Root-cause hypothesis

Real package-manager installs under heavy parallel filesystem load exceed the suite's spawn timeout; the test is correct but its environment assumption (fast FS, idle machine) does not hold in full-suite/CI conditions.

## Fix directions for triage

Raise the exec timeout for this suite and/or serialise it (vitest `sequence`/pool options), cache consumer installs, or split it into a separate non-blocking job like `npm run pack:smoke` already is in CI (`ci.yml` has a dedicated `pack:smoke` step — the flaky copy is the vitest wrapper duplicating it). Decide whether one of the two should own the gate.
