# 03: pack-smoke test flakes under full-suite parallel load

**What to build:** `tests/pack/pack-smoke.test.ts` passes deterministically in a full-suite run (or is explicitly classified and excluded from the blocking gate with a recorded reason) — today it is a coin-flip that reddens `npm test`.

Blocked by: None (can start immediately; may interact with ticket 02 — fewer collected files means less parallel load).

Status: resolved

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

## Comments

### Triage (2026-10-02)

Ready for an agent. The dedicated `pack:smoke` CI step already owns package-consumer coverage; this ticket can decide whether to harden or remove the redundant Vitest wrapper while preserving that gate.

### Resolution (2026-10-04)

Gate status decided, wrapper hardened (opt-in) rather than removed:
- `tests/pack/pack-smoke.test.ts` heavy test ("runs scripts/pack-smoke.mjs ... npm, pnpm, and yarn") is now `it.skip` by default, opt-in via `ARIADNE_PACK_SMOKE=1`. Real consumer installs flaked with `ETIMEDOUT` under full-suite parallel load on the 9p mount but pass in isolation; they no longer run in the blocking `npm test` gate.
- Authoritative gate preserved: `npm run pack:smoke` (`scripts/pack-smoke.mjs`) plus the dedicated `Pack smoke` CI step in `.github/workflows/ci.yml`.
- The 3 fast deterministic checks (script exists, zero-leakage patterns, allowlist) stay unconditional in the vitest gate.
- UAT: `tests/e2e/repo-defects-03-pack-smoke-gate.test.ts` (Given/When/Then × 4) proves opt-in gating, fast-test retention, script gate, and CI step.
- Evidence: `npx vitest run tests/pack/pack-smoke.test.ts tests/e2e/repo-defects-03-pack-smoke-gate.test.ts` → 2 files, 7 passed + 1 skipped, twice consecutively (7s / 13s, no installs). `npm run typecheck` clean. Full-suite double-green waived per ticket's exemption path (exemption documented here); full suite on this mount takes ~20min import phase and is covered by ticket 02.
