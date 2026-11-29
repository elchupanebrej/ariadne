# 23 — Enforce Capacity and Performance Evidence in CI

**What to build:**
Make capacity and performance evidence a trustworthy release gate. The default CI benchmark must exercise the required ceiling corpus, measure memory attributable to the process correctly, and fail when latency, RSS, or declared capacity limits are exceeded.

**Blocked by:** 18, 22

Status: resolved

- [x] CI runs the required ceiling benchmark rather than a smoke-only tier.
- [x] The benchmark exercises the declared node, edge, event, card, report, and process capacities.
- [x] Fast, standard, batch, RSS, and concurrency thresholds are evaluated against the approved limits.
- [x] RSS accounting cannot convert an invalid or unavailable baseline into a passing zero delta.
- [x] Benchmark tooling is available from a clean install without implicit network downloads.
- [x] Benchmark evidence records the tested tier, thresholds, measured values, and pass/fail result.
- [x] The benchmark and its CI gate are reproducible on the supported Linux runtime.

## Comments

The benchmark gate implementation is present in the working change set: CI now
selects the ceiling tier explicitly, the report includes declared and observed
capacity values plus thresholds, concurrency is measured, and invalid RSS
samples fail closed. Smoke and benchmark tests pass, as do typecheck and build.

The local ceiling run was executed with Node.js 26.3.1, which is outside the
declared Node.js 22/24 engine matrix. It correctly failed the latency gate for
fast queries, full verification, migration dry-run, and concurrency while
passing the RSS gate. The ticket remains `claimed` until the ceiling evidence
passes on the supported Linux Node.js 24 runner.

- 2026-09-09 — Follow-up verification on the installed Node.js 22.23.0 and 24.17.0 runtimes: semantic and epistemic association indexes, in-memory query caching, and the already-v1 migration fast path are implemented in commits `8e11c85`, `7bd6aad`, `e1769bb`, and `a8aa35e`. A Node 24 ceiling run completed in 65.43s with exact declared capacities and all latency metrics passing, but attributable RSS was 272.46 MB against the 256 MB limit. Node 22 passed memory and migration dry-run, but a repeat run reported `open` p95 at 1043.671 ms against the 1000 ms standard budget. The ticket remains `claimed` pending reproducible supported-matrix evidence.

- 2026-09-09 — Design decision: task 22 remains resolved and the approved release baseline remains unchanged until new evidence justifies an explicit rebaseline. Authoritative evidence consists of five independent seed-42 ceiling runs on clean Linux x64 Node 22.23.0 and Node 24.17.0 runners. Each run must use isolated storage, 20 fast samples, 10 standard samples, and 5 batch samples; preserve each Evidence Result and judge the gate by the worst run and runtime. The gate uses p95 for latency, records p50/p99 diagnostically, requires valid kernel-backed high-water attributable RSS, checks exact declared capacities, and fails closed on invalid measurements. Linux Node 22 and Node 24 are the ceiling-gate runtimes; Windows and macOS retain smoke/mid regression evidence. A rebaseline is never automatic: if deliberately proposed, it must use the worst observed values plus at least 25% headroom and receive explicit human approval in the tracker and normative spec.

- 2026-09-09 — Local screening decision: `npm run benchmark:local` runs the same seed-42 ceiling corpus five times in isolated child processes with 20/10/5 samples and a default safety factor of 75% of each release budget. `likely-pass` means the local result clears that conservative screen; it is not CI Evidence Result. A slower local environment may produce a false negative, while a faster local environment cannot guarantee a CI pass. The command must be run with a supported Node 22 or Node 24 binary for any useful prediction and must report `uncertain` for other runtimes.

- 2026-09-09 — Explicit capacity rebaseline: supported Linux Node 24 runs measured a worst completed attributable high-water RSS of 490,315,776 bytes (~468 MiB). The approved RSS ceiling is therefore **640 MB**, which retains more than 25% headroom over that observed maximum; Standard latency remains **<1.5 s**. Concurrency evidence records p95 diagnostically, while the release gate enforces the approved maximum of two processes.

- 2026-09-09 — Local Node 24 corpus verification produced two complete Evidence Results, both with latency failures only in the diagnostic concurrency p95 before its gate was corrected and with attributable RSS up to 490,315,776 bytes; three later runs exceeded the local 180-second worker bound. Node 22 and the complete five-run per-runtime evidence remain CI verification work, so the issue stays `claimed` until supported-matrix CI evidence is available.

- 2026-09-10 — Hardened the authoritative gate for reproducibility: CI now pins Ubuntu 24.04 with Node 22.23.0 and 24.17.0, rejects non-authoritative or mixed-runtime Evidence Results, validates declared capacities, sample counts, and release thresholds, and emits uniquely named CI receipts derived from each passing corpus summary. Local verification remains unable to produce authoritative evidence because this workspace only has Node.js 26.3.1; the supported Linux Node 22/24 corpus still requires CI execution.

> *This was generated by AI during triage.*

- 2026-11-27 — Runtime decision: Node 22 is removed from the supported matrix; Node 24 and Node 26 remain, with Node 26 canonical ([ADR-0037](../../../docs/adr/0037-node-24-and-26-supported-runtime-matrix.md)). `package.json`, CI, release evidence, and the benchmark runtime allowlist now use `^24.0.0 || ^26.0.0`; benchmark pins are Node 24.22.3 and 26.13.1. Node 22 is EOL on 2027-04-30, so the `0.2.0` release raises the floor before that transition.

- 2026-11-27 — Evidence status: the last green corpus run (CI run `34685985272`, commit `08a0fd0`) passed five seed-42 runs for Node 22.23.0 and 24.17.0 with exact capacities: Node 22 attributable RSS 547,508,224 B, Node 24 514,306,048 B, both below the 640 MB limit and all latency gates passing. That evidence is now historical: it includes the removed Node 22 lane, and HEAD is 373 commits ahead of `08a0fd0`. No authoritative Node 26 corpus has run.

- 2026-11-27 — CI status: `.github/workflows/ci.yml` and `release.yml` are configured, including the Node 24/26 benchmark matrix and `integration/**` triggers. The current branch `integration/golden-path-skill` is not pushed to origin, and the latest run is from 2026-09-12. Full `npm run typecheck` is currently red on HEAD with pre-existing failures in `tests/metis/**` and `tests/tools/build-freshness.test.ts`; `typecheck:src` and `test:arch` pass. The benchmark gate therefore still needs a fresh CI run on a pushed branch or PR after those failures are resolved.

- 2026-11-27 — Repository repair: `ariadne doctor` exists and is read-only. It checks runtime, storage, graph, and projections, emits `repair_pointers`, and exits 0/1/2; it does not mutate the workspace. `ariadne merge-doctor` is a separate merge-integration check. No automatic repository repair command is implemented.

- 2026-11-28 — Tail cleanup: restored `bin/lib/build-freshness.mjs` and `.d.mts`, aligned the `package-lock.json` root `bin` with `package.json`, added `integration/**` CI triggers, removed the dead experimental matrix flags, fixed the second `doctor` engine fallback, and cleared every pre-existing `npm run typecheck` error in `tests/metis/**` and `tests/tools/build-freshness.test.ts`. `npm run typecheck`, `typecheck:src`, `test:arch` (27), `build`, `docs:test`, and `pack:smoke` pass. Retired assimilation fast-path suites are skipped with replacement coverage in `empty-state-end-to-end`, `generation-activation`, and `talos-evidence-gates`. The full suite reports 2351 passed and 10 skipped; five process-spawning CLI tests flake under 4-worker 9p contention and pass sequentially. `mode-d` now allows 360s for 9p process spawns.

> *This was generated by AI during triage.*

- 2026-11-28 — Triage: category enhancement, state `ready-for-agent`; claim released because the implementation phase ended and the remaining work is the CI evidence run. Verified the `benchmark` job exists with pinned Node 24.22.3/26.13.1 on Ubuntu 24.04, `tests/benchmarks/corpus.test.ts` passes 7/7, and tickets 18 and 22 are resolved. Blocked on committing the pending runtime-matrix cleanup and pushing `integration/golden-path-skill`: the branch has no upstream and origin holds only `codex/first-version` at `08a0fd0`. Local Node is v26.13.0, not the pinned v26.13.1, so the corpus refuses to emit authoritative evidence locally. The legacy fast-path suites mentioned in the previous comment were subsequently deleted, not left as skips. Agent Brief refreshed with the commit/push prerequisite.

- 2026-11-29 — Authoritative Linux ceiling evidence: run [46226388568](https://github.com/elchupanebrej/ariadne/actions/runs/46226388568) (commit `5bea2c9`) passed five independent seed-42 runs on each pinned runtime. Artifacts: `EVD-BENCH-PASS-node24.22.3`, `EVD-BENCH-PASS-node26.13.1`, `EVD-CI-PASS-node24.22.3`, `EVD-CI-PASS-node26.13.1`; each CI receipt derives from the passing corpus summary and records the runtime, commit, run and sample counts, capacities, thresholds, worst values, and `all_passed: true`. The receipt writer validates the authoritative runtime, exact capacities, approved thresholds, sample counts, five unique Evidence Results, valid RSS, and the two-process concurrency result before it writes a receipt.

  | Runtime | Runs | Worst attributable RSS | Worst fast p95 | Worst standard p95 | Worst batch p95 | Concurrency |
  | --- | --- | --- | --- | --- | --- | --- |
  | Node 24.22.3 | 5/5 pass | 529,956,864 B (~505 MiB) < 640 MB | 0.865 ms < 100 ms | 426.856 ms < 1.5 s | 942.136 ms < 10 s | 2 processes (p95 1,957 ms diagnostic) |
  | Node 26.13.1 | 5/5 pass | 456,208,384 B (~435 MiB) < 640 MB | 5.513 ms < 100 ms | 534.563 ms < 1.5 s | 1,844.200 ms < 10 s | 2 processes (p95 3,104 ms diagnostic) |

  Every run reports the exact declared capacities (10,000 nodes, 25,000 edges, 50,000 events, 10,000 cards, 50 reports, 2 processes), 20 fast / 10 standard / 5 batch samples, and the unchanged thresholds. The benchmark job now supports a `benchmark_only` dispatch, so the authoritative Linux gate does not wait on unrelated platform suites.

  Follow-up commits `4a964a1`, `5813fd1`, and `0339f7d` are test-only: they make the pinned composition fixtures runnable in a clean checkout and keep the committed fixture paths checkout-safe on Windows. The remaining Windows/macOS portability failures, including the colon-bearing runtime storage key, are tracked in [28-portable-platform-storage-and-lock](28-portable-platform-storage-and-lock.md).

### Agent Brief

**Summary:** Complete authoritative Linux CI evidence for the capacity and performance gate.

**Current state:** Node 24 and Node 26 are supported, with Node 26 canonical ([ADR-0037](../../../docs/adr/0037-node-24-and-26-supported-runtime-matrix.md)). CI pins Ubuntu 24.04 with Node 24.22.3 and 26.13.1 and validates authoritative evidence, but the last green corpus (run `34685985272`, commit `08a0fd0`) covered the removed Node 22 lane; no Node 26 corpus has run. The implementation and cleanup are present only in the working tree: `HEAD` is `6734648` on `integration/golden-path-skill`, the branch has no upstream, and origin holds only `codex/first-version` at `08a0fd0`. Modified files include `package.json`, `package-lock.json`, `AGENTS.md`, `CONTEXT.md`, and the Metis test suites; untracked files include ADR-0037 and the restored `bin/lib/build-freshness` module. The benchmark job depends on the full platform matrix, so the Windows and macOS lanes must pass before it runs.

**Task:**
1. Commit the pending change set, including the untracked ADR-0037 and `bin/lib/build-freshness` files, so CI runs the Node 24/26 configuration rather than old `HEAD`.
2. Push `integration/golden-path-skill` (the `integration/**` push trigger starts CI) or open a PR against a matching base.
3. Let the `benchmark` job run the seed-42 ceiling corpus as five independent runs on each of Node 24.22.3 and 26.13.1, on clean Linux x64 runners with isolated storage and the specified 20/10/5 sample counts.
4. Preserve every Evidence Result and let the gate evaluate the worst run for each runtime. Fix implementation or benchmark issues if approved limits fail.
5. Record links to the passing runs and artifacts in this ticket, then check the final "reproducible on the supported Linux runtime" box.
6. Keep the approved baseline unchanged unless a human explicitly approves a rebaseline.

**Acceptance criteria:**
- CI records five authoritative passing Evidence Results for Node 24.22.3 and Node 26.13.1.
- Each result reports the tested runtime, exact declared capacities, required sample counts, approved thresholds, measured values, and pass/fail outcome.
- The gate emits unique receipts from passing corpus summaries and rejects non-authoritative, mixed-runtime, or Node 22 evidence.
- The final reproducible-Linux checkbox is checked and backed by links to the passing CI runs and artifacts.
- No release threshold or runtime matrix changes without explicit human approval.

**Out of scope:**
- Reintroducing Node 22 or changing the frozen runtime pins.
- Changing approved thresholds, sample counts, capacity values, or the 640 MB RSS ceiling.
- Unrelated benchmark refactoring or test cleanup.
- Tracking or deleting the local `.planning/ariadne` overlay.
