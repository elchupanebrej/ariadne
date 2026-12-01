# Production Readiness Status Report: Verification and Platform Portability

Date: 2026-12-02
Effort: `production-readiness`
Tickets: `25-verification-and-worktree-curation`, `28-portable-platform-storage-and-lock`
Branch: `integration/golden-path-skill`
Verified commit: `d04b8f2` (CI run [`46755614135`](https://github.com/elchupanebrej/ariadne/actions/runs/46755614135))

## Verdict

The Linux Node 24 and Node 26 lanes and the macOS arm64 Node 26 lane are green at this commit. The Windows Node 26 lane still fails 23 tests across 12 files. Acceptance criterion 4 (4-platform determinism) is therefore not met, and ticket 25 remains blocked on ticket 28.

This report maps the criteria to evidence and records the remaining Windows failures so the next change can finish the lane.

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
| Full suite, Windows Node 26 | CI `npm test` on `windows-x64-node26` | **fail: 23 tests / 12 files** |
| Release preflight | CI `npm run release:preflight-evidence` with the synthetic benchmark summary | not run (matrix gate failed) |
| Package smoke | CI `npm run pack:smoke` (npm, pnpm, Yarn) | not run (matrix gate failed) |
| Documentation | CI `npm run docs:test` | not run (matrix gate failed) |
| Dependency audit | `npm audit --audit-level=moderate` | 0 vulnerabilities |

The local packaging pass at the earlier commit `e01d6cf` recorded `EVD-RELEASE-PRE.json`, a 741-entry tarball with exactly 15 skills and `docs/metis-cli.md`, and passing npm/pnpm/Yarn consumer smokes. Those receipts are retained under `.scratch/production-readiness/evidence/`.

## Acceptance criteria (spec §12)

1. **Zero Data Loss Path — PASS.** `tests/graph/crash-recovery.test.ts`, `tests/graph/journal.test.ts`, and `tests/graph/lock.test.ts` cover tail truncation, fail-closed middle corruption, projection rebuild, and locked append. They pass on Linux and macOS.
2. **Legacy Safety — PASS.** `tests/graph/migration.test.ts`, `tests/fixtures/legacy-v0.test.ts`, and `tests/metis/legacy-migration.test.ts` cover legacy detection, fail-closed mutation, dry-run, backup, rollback, interruption resumption, and the in-repo dogfood migration recorded in ticket 08. They pass on Linux and macOS.
3. **Strict Surface Parity — PASS.** `tests/core/public-api.test.ts` asserts exactly 24 public runtime values and 32 public types, the 18 canonical CLI commands, and the 0/1/2 exit statuses. `tests/cli/dead-re-exports.test.ts` guards the removed surface. They pass on Linux and macOS.
4. **4-Platform Determinism — FAIL.** Linux x64 Node 24/26 and macOS arm64 Node 26 pass. Windows x64 Node 26 fails the 23 tests listed below.
5. **Capacity Compliance — PASS for the last authoritative run.** Run [`46226388568`](https://github.com/elchupanebrej/ariadne/actions/runs/46226388568) passed five seed-42 runs on Node 24.22.3 and Node 26.13.1. Worst attributable RSS: 529,956,864 B and 456,208,384 B, both below 640 MB; all latency gates passed. The benchmark job did not run at `d04b8f2` because the Windows lane failed the matrix gate.
6. **Supply Chain Security — PASS except the tagged provenance artifact.** `npm audit --audit-level=moderate` reports 0 vulnerabilities after upgrading vitest to 4.1.12. Every workflow `uses:` entry is pinned to a 40-character SHA. The release workflow verifies tag/version parity, notes, tarball allowlist, and the preflight digest before OIDC publication; the actual provenance artifact is produced by the human release ticket 17.
7. **Multi-Manager Support — PASS at the last packaging run.** The packed tarball installs and runs in isolated npm, pnpm, and Yarn consumers; the receipt is retained in the evidence directory. The CI pack-smoke step did not run at `d04b8f2` because the matrix gate failed.

## Platform portability work landed (ticket 28)

- **macOS locks.** Portable host identity off Linux and an in-process stale-owner reaper with an exclusive `.reap` file replace the Linux-only `/etc/machine-id`, `/proc`, and `flock` child. Foreign host or namespace owners still fail closed.
- **macOS canonical paths.** Trusted storage roots, artifact stores, generation roots, caller workspace roots, and generation test paths are canonicalized before comparison, so `/var` versus `/private/var` aliases no longer reject valid activation.
- **Windows storage keys.** `storageKey` replaces Windows-invalid characters with `_` in snapshot, evidence, mirror, core, roundtrip, and IR directories. Legacy migration accepts both keyed and raw colon-bearing directory names without rewriting them.
- **Windows entrypoints.** The worktree harness runs through Git Bash with POSIX arguments, normalizes drive-letter `git-path` output, and converts returned paths. The eval runner and generated preflight hook use file URLs; CRLF and short-path differences are normalized in tests.
- **Windows durability limits.** Directory and read-only file fsync are advisory on Windows. Migration publish retries transient rename failures, then copies the staged tree when Windows still refuses a directory swap; the durable marker remains the recovery authority. Active-view symlink replacement removes the old link first on Windows.
- **Fixture neutrality.** Metis fixture repositories disable `core.autocrlf`; fixture trees mark `.sh` files executable explicitly; POSIX-only mode and colon-directory assertions are skipped on Windows.

## Remaining Windows failures at `d04b8f2`

`npm test` on `windows-x64-node26` reports 23 failures in 12 files:

- `tests/metis/generation-activation.test.ts` (7) and `tests/metis/held-out-framework.test.ts` (1): activation cannot find `accepted-run.json` in the sealed generation; the sealed closure and the activation view disagree on Windows.
- `tests/metis/generation-activation-cache.test.ts` (1): the same `accepted-run.json` failure.
- `tests/metis/roundtrip-judgment.test.ts` (4): `roundtrip-prepare` exits 1, so the evidence manifest is never written.
- `tests/metis/reconstruct-snapshots.test.ts` (2): the reconstruct command exits 1 and the missing-component diagnostic differs.
- `tests/metis/composition-legacy-migration.test.ts` (1) and `tests/metis/legacy-migration.test.ts` (1): a staging failure is reported as a publish-lock conflict or a snapshot expectation violation instead of the preserved staging path.
- `tests/metis/empty-state-ac-matrix.test.ts` (1), `tests/metis/empty-state-end-to-end.test.ts` (1): the activation CLI fails on Windows.
- `tests/metis/evidence-preparation.test.ts` (1): the source-owned remainder still contains a trailing carriage return.
- `tests/metis/snapshot-ingestion.test.ts` (1): the archived file list differs by one entry.
- `tests/tools/worktree-harness-rebase.test.ts` (2): conflict detection and rebase-abort still do not observe the rebase state.

The next step is to reproduce these on a Windows host, starting with the sealed generation closure (`accepted-run.json`) and the roundtrip prepare command, then the two remaining worktree rebase scenarios.

## Worktree curation

The intentional change set at `d04b8f2` is limited to the Metis portability repairs, the verification timeout/audit fixes, the worktree harness portability tests, and this report plus the ticket updates.

Excluded or explicitly classified:

- `.opencode/opencode.json` and `.opencode/plugins/graphify.js` — local harness configuration, unstaged and not part of the change set.
- `.planning/ariadne/**`, `.scratch/**/evidence/**`, `.scratch/superpowers-judgment-submission.json`, and other untracked `.scratch` planning directories — local planning and generated evidence, untracked by convention.
- `Articulator_v1.0_handoff.zip` — untracked local handoff archive.
- `.ariadne/`, `dist/`, `node_modules/`, `graphify-out/`, `eval/attempts/`, and the disposable `eval/series/dev-cli-test-*` output — ignored generated state.
- `eval/**` and the rendered `docs/*.html`/`*.pdf` files are tracked deliberately as the reproducible evaluation corpus and approved documentation; they are not generated by this change set.

No temporary probe, rendered preview, or large generated output was added to the change set.
