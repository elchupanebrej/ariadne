# Production Readiness Status Report: Verification and Platform Portability

Date: 2026-12-03
Effort: `production-readiness`
Tickets: `25-verification-and-worktree-curation`, `28-portable-platform-storage-and-lock`
Branch: `integration/golden-path-skill`
Verified commit: `234ab30` (CI run [`47165134946`](https://github.com/elchupanebrej/ariadne/actions/runs/47165134946))

## Verdict

All four platform lanes are green at this commit: Linux x64 Node 24, Linux x64 Node 26, macOS arm64 Node 26, and Windows x64 Node 26. Both authoritative benchmark jobs also pass. Acceptance criterion 4 (4-platform determinism) is met, and ticket 28 is resolved.

This report maps the criteria to evidence and records the platform-portability closure.

## Verification at the verified commit

| Gate | Command | Result |
|---|---|---|
| Build | `npm run build` | pass |
| Source typecheck | `npm run typecheck:src` | pass |
| Full typecheck (source + tests) | `npm run typecheck` | pass |
| Architecture invariants | `npm run test:arch` | 4 files, 27 tests pass |
| Full suite, Linux Node 24 | CI `npm test` on `linux-x64-node24` | pass |
| Full suite, Linux Node 26 | CI `npm test` on `linux-x64-node26` | pass |
| Full suite, macOS arm64 Node 26 | CI `npm test` on `macos-arm64-node26` | pass |
| Full suite, Windows Node 26 | CI `npm test` on `windows-x64-node26` | pass |
| Release preflight | CI `npm run release:preflight-evidence` with the synthetic benchmark summary | pass |
| Package smoke | CI `npm run pack:smoke` (npm, pnpm, Yarn) | pass |
| Documentation | CI `npm run docs:test` | pass |
| Dependency audit | `npm audit --audit-level=moderate` | 0 vulnerabilities |

The local packaging pass at the earlier commit `e01d6cf` recorded `EVD-RELEASE-PRE.json`, a 741-entry tarball with exactly 15 skills and `docs/metis-cli.md`, and passing npm/pnpm/Yarn consumer smokes. Those receipts are retained under `.scratch/production-readiness/evidence/`.

## Acceptance criteria (spec §12)

1. **Zero Data Loss Path — PASS.** `tests/graph/crash-recovery.test.ts`, `tests/graph/journal.test.ts`, and `tests/graph/lock.test.ts` cover tail truncation, fail-closed middle corruption, projection rebuild, and locked append. They pass on Linux and macOS.
2. **Legacy Safety — PASS.** `tests/graph/migration.test.ts`, `tests/fixtures/legacy-v0.test.ts`, and `tests/metis/legacy-migration.test.ts` cover legacy detection, fail-closed mutation, dry-run, backup, rollback, interruption resumption, and the in-repo dogfood migration recorded in ticket 08. They pass on Linux and macOS.
3. **Strict Surface Parity — PASS.** `tests/core/public-api.test.ts` asserts exactly 24 public runtime values and 32 public types, the 18 canonical CLI commands, and the 0/1/2 exit statuses. `tests/cli/dead-re-exports.test.ts` guards the removed surface. They pass on Linux and macOS.
4. **4-Platform Determinism — PASS.** CI run [`47165134946`](https://github.com/elchupanebrej/ariadne/actions/runs/47165134946) passes Linux x64 Node 24, Linux x64 Node 26, macOS arm64 Node 26, and Windows x64 Node 26. The Windows lane also passes locally on a clean Node 26.14.0 checkout (2305 passed, 6 skipped).
5. **Capacity Compliance — PASS.** Both benchmark jobs (Linux x64 Node 24 and Node 26) pass in CI run [`47165134946`](https://github.com/elchupanebrej/ariadne/actions/runs/47165134946). The last authoritative seeded run [`46226388568`](https://github.com/elchupanebrej/ariadne/actions/runs/46226388568) measured worst attributable RSS at 529,956,864 B and 456,208,384 B, both below 640 MB; all latency gates passed.
6. **Supply Chain Security — PASS except the tagged provenance artifact.** `npm audit --audit-level=moderate` reports 0 vulnerabilities after upgrading vitest to 4.1.12. Every workflow `uses:` entry is pinned to a 40-character SHA. The release workflow verifies tag/version parity, notes, tarball allowlist, and the preflight digest before OIDC publication; the actual provenance artifact is produced by the human release ticket 17.
7. **Multi-Manager Support — PASS.** CI run [`47165134946`](https://github.com/elchupanebrej/ariadne/actions/runs/47165134946) passes the pack-smoke step; the earlier isolated npm, pnpm, and Yarn consumer receipt is retained in the evidence directory.

## Platform portability work landed (ticket 28)

- **macOS locks.** Portable host identity off Linux and an in-process stale-owner reaper with an exclusive `.reap` file replace the Linux-only `/etc/machine-id`, `/proc`, and `flock` child. Foreign host or namespace owners still fail closed.
- **macOS canonical paths.** Trusted storage roots, artifact stores, generation roots, caller workspace roots, and generation test paths are canonicalized before comparison, so `/var` versus `/private/var` aliases no longer reject valid activation.
- **Windows storage keys.** `storageKey` replaces Windows-invalid characters with `_` in snapshot, evidence, mirror, core, roundtrip, and IR directories. Legacy migration accepts both keyed and raw colon-bearing directory names without rewriting them.
- **Windows entrypoints.** The worktree harness runs through Git Bash with POSIX arguments, normalizes drive-letter `git-path` output, and converts returned paths. The eval runner and generated preflight hook use file URLs; CRLF and short-path differences are normalized in tests.
- **Windows durability limits.** Directory and read-only file fsync are advisory on Windows. Migration publish retries transient rename failures, then copies the staged tree when Windows still refuses a directory swap; the durable marker remains the recovery authority. Active-view symlink replacement removes the old link first on Windows.
- **Fixture neutrality.** Metis fixture repositories disable `core.autocrlf`; fixture trees mark `.sh` files executable explicitly; POSIX-only mode and colon-directory assertions are skipped on Windows.
- **Archive byte stability.** `git archive` runs with `core.autocrlf=false` and `core.eol=lf` so a host-level Windows default cannot rewrite snapshot bytes or hashes.
- **Platform hook budget.** Vitest hooks use the documented 120-second budget, which covers slow activation fixture setup on Windows.

## Windows portability closure at `234ab30`

The 23 failures recorded at `d04b8f2` are fixed. Two Windows-only defaults explained the residue:

- **Activation drift.** Windows reports writable files as `0o666`, while the sealed closure records `0o644`; the POSIX mode comparison now skips on win32, matching the existing plan and approval checks.
- **Host line endings.** Windows Git defaults `core.autocrlf=true` at the system level. A bare mirror has no working tree, so `git archive` rewrote LF blobs to CRLF; manifest size filters and provenance hashes then disagreed with the committed blobs. `spawnGitArchive` now forces `core.autocrlf=false` and `core.eol=lf`, and a regression test sets `GIT_CONFIG_GLOBAL` to reproduce the host default.
- **Hook budget.** Slow activation fixtures exceeded vitest's 10-second hook default; `vitest.config.ts` now uses the documented 120-second budget.

Windows x64 Node 26.14.0, clean checkout, full suite: 2305 passed, 6 skipped. The same commit passes all four CI lanes and both benchmark jobs.

## Worktree curation

The intentional change set at `cb3b10b` is limited to the Metis portability repairs (including the Windows archive/hook fixes), the verification timeout/audit fixes, the worktree harness portability tests, and this report plus the ticket updates.

Excluded or explicitly classified:

- `.opencode/opencode.json` and `.opencode/plugins/graphify.js` — local harness configuration, unstaged and not part of the change set.
- `.planning/ariadne/**`, `.scratch/**/evidence/**`, `.scratch/superpowers-judgment-submission.json`, and other untracked `.scratch` planning directories — local planning and generated evidence, untracked by convention.
- `Articulator_v1.0_handoff.zip` — untracked local handoff archive.
- `.ariadne/`, `dist/`, `node_modules/`, `graphify-out/`, `eval/attempts/`, and the disposable `eval/series/dev-cli-test-*` output — ignored generated state.
- `eval/**` and the rendered `docs/*.html`/`*.pdf` files are tracked deliberately as the reproducible evaluation corpus and approved documentation; they are not generated by this change set.

No temporary probe, rendered preview, or large generated output was added to the change set.
