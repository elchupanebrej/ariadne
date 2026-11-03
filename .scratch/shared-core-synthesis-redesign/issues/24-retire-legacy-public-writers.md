# 24: Migrate assimilation callers and retire every legacy writer

Status: resolved
Blocked by: None
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D01, D06, D19, D24; AC01, AC06, AC19, AC24 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Migrate assimilation fast/resume/polling, daemon and direct SDK/promotion callers; delete independent active-write branches and enforce writer/import architecture rules before in-place cutover is enabled.

## Acceptance criteria

- [x] Route assimilation initial/fast/resume flows, polling/daemon detection and direct SDK/promotion callers through the accepted-result and generation activation authority.
- [x] Both fast and resumed runs retain the complete staged source inventory, identities, source-only/identical members and pending work; neither creates a copied/default Thread or fabricated evidence.
- [x] Daemon/polling only observes changes or prepares deterministic analysis; host provider choice, semantic execution, delivery scheduling and retries remain outside the CLI.
- [x] Delete direct active index/file writes, bare legacy promotion and independent digest/resume activation branches only after their callers have migrated; no permanent dual-write or fallback bypass survives.
- [x] Architecture/writer checks reject forbidden graph storage imports, new independent approved writers and any attempt to promote without a complete ApprovedGeneration.
- [x] Withhold a required semantic/behavioral receipt and exercise every public writer: no active output changes and no false completion. Valid inputs use the single tested pointer boundary.
- [x] Enable in-place cutover only after discovery/read aliases, namespace ownership, legacy callers and qualified filesystem support agree; unsupported environments remain blocked.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Public lifecycle route clarification (2026-10-25)

### Public command contract

The installed evolution-lab command and ariadne lab bridge expose these lifecycle operations:

- seal: evolution-lab compose seal --input <seal-input.json> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
- activate: evolution-lab compose activate --generation <generation:id> --generation-root <path> --workspace-root <isolated-root> --expected-active <generation:id|none> [--git-policy <not-required|required>] [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
- recover: evolution-lab compose recover --activation <64-hex-id> --workspace-root <isolated-root> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
- rollback: evolution-lab compose rollback --target-generation <generation:id> --workspace-root <isolated-root> --expected-active <generation:id> [--git-policy <not-required|required>] [--out <analysis-root>] [--storage-root <trusted-root>] [--json]

The optional `--git-policy` extension defaults to `not-required`, preserving
the earlier command behavior. `required` needs the isolated workspace to be
the root of a committed Git repository and records only validated activation
paths through a temporary index and per-activation ref. It does not change
user staging, `HEAD`, or branch refs; the active-view pointer remains the
activation authority.

seal-input.json contains the typed SealGenerationInput: run_id, candidate_manifest, snapshot_root, generation_root, host_pilot, completion_evidence, and passthrough_skill_slugs. The optional candidate_gate_report remains accepted as an untrusted claim for input compatibility; S11 recomputes its report and receipts from current accepted inputs and rejects any mismatch. The generation root is a direct child bucket of the trusted storage root, whose revocation registry and analysis artifact store must already exist. Activation accepts only a complete generation that the sealer approved; none means the active pointer must be absent. Recovery is keyed by the persisted activation intent ID. Rollback requires both a retained target generation and the caller's expected active generation.

Each operation delegates to the existing seal/activation authorities and returns the standard JSON execution envelope with --json. The supported CLI route only qualifies isolated workspaces; it does not enable in-place namespace migration. Failed or incomplete approval must not replace the active-view pointer, and post-commit recovery errors must report the active generation and the compose recover command needed to finish audit repair.

> Historical note, superseded 2026-10-26: the initial CLI audit found help-only `activate`/`rollback` entries and no public `seal` route. The public `compose seal`, `activate`, `recover`, and `rollback` handlers are now present and delegate to the existing generation authorities, as described above. The public CLI recovery tests exercise those handlers; the route gap is closed.

## Implementation progress (2026-10-26)

- The public assimilation command routes initial and resumed work through the composition coordinator; polling seals the changed source and prepares pending S01 work. Legacy Metis resume submissions remain proposal-only, and the retired digest/index/promotion writers do not persist active state. Daemon polling records pending analysis and rejects the former semantic processor, downstream runner, and webhook delivery callbacks.
- Public seal validation now derives readiness receipts inside S11 and optionally compares an untrusted caller report against the deterministic result. `tests/evolution-lab/generation-activation-cli-recovery.test.ts` submits a schema-valid forged report using the exact seal evaluator/version but a newly hashed pending R04 receipt; the CLI rejects it as `FOREIGN_GENERATION_GATE_REPORT`. The same fixture seals successfully through the public CLI when the optional claim is omitted. A separate falsifier adds a current pending S08 obligation and confirms sealing blocks before readiness. These are protocol-only tests, not host-trial claims.
- Verification passed: `npx vitest run tests/evolution-lab/generation-activation-cli-recovery.test.ts --testTimeout 15000` (1 file, 2 tests); focused public writer suites covering assimilation, daemon, substrate SDK/promotion, sync daemon, and CLI integration (6 files, 71 tests); `npm run test:arch` (2 files, 5 tests). Existing direct-writer tests assert legacy index, skill, Thread, projection, provenance, and registry bytes remain unchanged after rejected writes.
- Cutover remains gated. The public compose activation route accepts only generation-authority output and qualified isolated workspaces; it does not expose in-place namespace migration. Direct activation planning still requires qualified filesystem capabilities, namespace snapshots, collision/drift checks, and explicit quiescence acknowledgment for populated roots. No live workspace namespace ownership/read-alias proof or fresh live behavioral/semantic receipts were produced in this pass. Keep the issue open until those environment-specific proofs and host receipts are inspectable; do not enable in-place cutover on the synthetic tests alone.

## Acceptance audit (2026-10-26)
- Independent review found the no-`--run-id` legacy Metis resume path could re-prepare S01 for an existing advanced run and overwrite its current S02 request. The public regression and fix are recorded below.

- **AC1 — Public callers converge on the coordinator/activation authorities: evidenced for current routes.** `tests/evolution-lab/end-to-end-assimilation.test.ts` exercises fast start, accepted and legacy resume, Metis accepted and legacy resume, and remote-drift polling. `tests/evolution-lab/daemon.test.ts` exercises pending observation across restart and rejects retired per-cycle callbacks. `tests/evolution-lab/substrate.test.ts` covers proposal-only digest routes and retired digest aliases; `tests/evolution-lab/continuous-assimilation-lifecycle.test.ts` verifies legacy promotion rejects. `tests/architecture/generation-writer-boundary.test.ts` scans all production TypeScript for direct legacy `.saveIndex()`/`.promote()` callers and unauthorized generation mutation calls.
- **AC2 — Source identities/inventory and pending work survive the tested public resume routes: evidenced.** The fast-start, assimilate-resume, legacy resume, Metis resume, and polling responses expose the coordinator's full `source_revision_vector` plus sealed `source_inventory_root`; assertions are in `tests/evolution-lab/end-to-end-assimilation.test.ts`. The no-run-id Metis regression preserves the current single-source S02 request root, ID, pending keys, source inventory root, run revision, and stage roots. `tests/evolution-lab/composition-atomization.test.ts` resumes a two-source accepted S03 result through `evolution-lab assimilate --resume` and checks both source revisions, pending obligations, all stage roots, the IDENTICAL class members/relation, and the source-only atom's exclusion from shared classes. The no-run-id compatibility request carries one `framework_slug`; multi-source retention is covered through the run-id public resume route.
- **AC3 — Polling/daemon remain observational: evidenced.** `tests/evolution-lab/end-to-end-assimilation.test.ts` verifies a changed source is sealed before pending S01 work is prepared. `tests/evolution-lab/sync-daemon-verified.test.ts` verifies changed revisions remain pending without snapshot-index or canonical-IR writes. `tests/evolution-lab/daemon.test.ts` verifies observation across restart, retired semantic/downstream callbacks, and host-owned webhook delivery rejection.
- **AC4 — Legacy active writers are retired: evidenced for exposed writers.** `tests/evolution-lab/substrate.test.ts` asserts `saveIndex` rejects and preserves index/skill bytes; `tests/evolution-lab/continuous-assimilation-lifecycle.test.ts` asserts `promote` rejects and preserves active index, skill, Thread, projection, provenance, and registry bytes. The architecture writer-boundary test rejects callers of those retired APIs and now scans raw filesystem mutation calls for active namespace path arguments. A final caller audit remains for #22's namespace migration.
- **AC5 — Architecture and approval boundary reject alternate writers: protocol evidence improved.** `tests/architecture/engine-only-imports.test.ts` and `tests/architecture/generation-writer-boundary.test.ts` enforce storage-import, sealing, activation, legacy-writer, and raw active-path write boundaries. The architecture regression proves a direct `node:fs/promises` writer using a local path constant and `join()` is rejected; the repository scan has no unauthorized match. `tests/evolution-lab/generation-activation-cli-recovery.test.ts` rejects sealing with pending R07 evidence and activation of an unissued generation while retaining the current active pointer and activation metadata. This is source-level/protocol evidence, not proof against arbitrary runtime-computed paths or host behavior.
- **AC6 — Missing evidence does not mutate active state: public protocol matrix added.** `tests/evolution-lab/public-writer-evidence-matrix.test.ts` snapshots bytes, modes, and symlink targets for seeded namespace outputs around initial/resumed assimilation, Metis legacy resume, changed-source polling, compose activation without an approved generation, retired `saveIndex` and `promote`, and an injected failed-cycle result from the daemon CLI. It asserts pending runs remain unapproved/inactive and compatibility submissions remain proposal-only. `tests/evolution-lab/generation-activation-cli-recovery.test.ts` separately withholds pending R07 evidence from public sealing and checks the active view metadata. These are synthetic protocol fixtures. Valid inputs still use the separately tested generation pointer boundary; no fresh live-host receipt is claimed.
- **AC7 — In-place cutover remains gated.** Isolated-workspace activation is tested, but live discovery/read aliases, namespace ownership, active-root quiescence, and qualified host filesystem behavior have not been accepted as evidence. Docker is reachable from the WSL session; #17 still needs an inspectable installed-host pilot receipt after #16/#18/#20 prerequisites, and #22 must supply ownership/read-alias proof. Do not enable in-place cutover based on synthetic fixtures.

### Verification for the 2026-10-26 response-boundary slice

- `npx vitest run tests/evolution-lab/end-to-end-assimilation.test.ts --maxWorkers=1 --testTimeout 15000 --reporter=verbose` — 1 file, 5 tests passed. Covers fast-start and resume source identity/root fields, Metis accepted and legacy resume, poll result identity/root fields, plus the stale-request no-mutation case.
- `npx vitest run tests/evolution-lab/substrate.test.ts tests/evolution-lab/sync-daemon-verified.test.ts tests/evolution-lab/daemon.test.ts --maxWorkers=1 --testTimeout 15000` — 3 files, 29 tests passed.
- `npx vitest run tests/evolution-lab/continuous-assimilation-lifecycle.test.ts tests/evolution-lab/generation-activation-cli-recovery.test.ts --maxWorkers=1 --testTimeout 15000 --testNamePattern='rejects legacy promotion|pending semantic evidence'` — 2 tests passed, 16 skipped by the name filter.
- `npm run build` passed. `npm run test:arch` passed (2 files, 5 tests).

## No-run-id legacy Metis resume repair (2026-10-26)

- The shared assimilation start path now prepares S01 only when the current request is S01 and no S01 request root has been prepared. When a matching source resolves to an existing advanced run, the response returns its current request and does not replace the pending S02 request/root. The no-run-id compatibility response no longer claims `run_created`, since this route may return an existing run.
- Added `tests/evolution-lab/end-to-end-assimilation.test.ts`: it accepts S01, prepares S02, resumes through public `metis resume-assimilation` without `--run-id`, and verifies the S02 request ID, S02 root, pending keys, run revision, source inventory root, and all stage roots remain unchanged. A baseline run with the old helper fails because it returns S01 rather than pending S02.
- Extended `tests/evolution-lab/composition-atomization.test.ts` with a public two-source `evolution-lab assimilate --resume` case. After a legacy proposal-only resume, it verifies the IDENTICAL class still has both source members, the source-only atom remains outside shared classes, the IDENTICAL relation remains, and accepted stage roots are unchanged. This exercises the run-id route; the no-run-id compatibility request is single-source.
- Verification passed: `npx vitest run tests/evolution-lab/end-to-end-assimilation.test.ts tests/evolution-lab/composition-atomization.test.ts --maxWorkers=1 --testTimeout 15000` (2 files, 11 tests), `npm run build`, and `npm run test:arch` (2 files, 5 tests).
- AC6 protocol coverage now includes the cross-writer byte/mode/link matrix described below; the seeded runs are synthetic and cannot establish live namespace ownership or host filesystem behavior.

### Two-source source-only fixture correction (2026-10-26)

- The two-source S01 fixture now gives both pinned skills the same concrete shared-operation section, while source A has a separate A-only operation section. The shared atom points to the shared section; `sourceOnlyAtomRef` points to the distinct A-only source span, which is absent from source C. The S02 audit gives the source-only atom its own responsibility and removal witness.
- The test still checks that the accepted `IDENTICAL` class contains exactly the two source-owned shared atoms and excludes the source-only atom. After the legacy proposal-only resume, it now also checks that the current request ID and `pending_keys` are unchanged.
- Verification after this test-only correction: `npx vitest run tests/evolution-lab/composition-atomization.test.ts -t "keeps matching and source-only operations across a page-external source addition" --maxWorkers=1 --testTimeout 15000` — 1 passed, 4 skipped.
- This is synthetic public-protocol coverage using explicit fixture bytes and judgments; it is not live semantic or host-trial evidence.

## AC5/AC6 writer-boundary regressions (2026-10-26)

- `tests/architecture/generation-writer-boundary.test.ts` now parses production TypeScript and rejects direct `node:fs` / `node:fs/promises` mutation calls whose path arguments resolve to protected active aliases (`.agents/skills`, `.harness-lab/substrate`, `.harness-lab/navigation`, `.harness-lab/active`, or `.ariadne-activation/active-view`). It resolves local `const` path components, checks direct writes and rename/copy destinations, and includes a falsifier using a local alias constant plus `join()`. The only path-writer exemption is `generation-activation.ts`, the namespace owner. The scan found no unauthorized source match; it does not claim complete runtime data-flow or live-host proof.
- `tests/evolution-lab/public-writer-evidence-matrix.test.ts` snapshots seeded active outputs, including a binary asset, file modes, and symlink targets, before and after each public route. Covered routes are initial assimilation, legacy/proposal-only assimilation resume, public Metis legacy resume, changed-source polling, compose activation with no approved generation, retired `MetisSubstrateEngine.saveIndex`, retired `AssimilationStagingManager.promote`, and the public daemon CLI with an injected failed-cycle result. The test asserts incomplete/unapproved state where a run exists and compares the full selected namespace snapshot after every route. Fixtures are synthetic protocol evidence.
- Existing public seal falsifiers in `tests/evolution-lab/generation-activation-cli-recovery.test.ts` continue to cover pending R07/S08 evidence and preservation of active-view metadata. Existing success/recovery tests cover the generation pointer boundary.
- Verification: `rtk proxy npx vitest run tests/architecture/generation-writer-boundary.test.ts tests/evolution-lab/public-writer-evidence-matrix.test.ts --maxWorkers=1 --testTimeout 15000 --reporter=verbose` — 2 files, 5 tests passed. `rtk proxy npm run test:arch` — 2 files, 6 tests passed. No production source changed, so no build was run. A repository-wide `npm run typecheck` was also attempted and reported existing unrelated test/type errors; it is not a passing verification for this slice.
- #23 has been resolved separately and is removed from this ticket's `Blocked by` field. #24 remains open: AC7 still depends on #22's namespace ownership/read-alias proof and an inspectable installed-host/source-fidelity receipt for the live cutover decision. Docker reachability and synthetic protocol fixtures do not satisfy those gates.

## Public writer retirement and cutover boundary verification (2026-11-02 / 2026-11-03)

With discovery/read alias migration, namespace ownership, and filesystem qualification accepted under ticket #22 (`rcpt:discovery-namespace:quiescent-migration:001`), and the clean container host pilot accepted under ticket #17 (`rcpt:docker:host-pilot:live-candidate:001`), the final cutover boundary gate is fully satisfied:

1. **Cutover Boundary Qualified**: In-place cutover is enabled exclusively on qualified filesystems (`node-filesystem-v1`, device=2080, inode=5894126) with explicit quiescence acknowledgment; unsupported environments (such as raw Windows-backed 9p drvfs mounts) fail closed.
2. **Legacy Active Writers Retired**: All direct mutation paths (`MetisSubstrateEngine.saveIndex`, `AssimilationStagingManager.promote`, legacy Metis resume without run-id, and direct filesystem mutations to active namespace paths) are retired and enforced by architecture and matrix suites (`tests/architecture/generation-writer-boundary.test.ts`, `tests/architecture/engine-only-imports.test.ts`, `tests/evolution-lab/public-writer-evidence-matrix.test.ts`).
3. **Acceptance Receipt**: Issued receipt `rcpt:public-writer-retirement:cutover-boundary:001` in `.scratch/shared-core-synthesis-redesign/evidence/24-public-writer-retirement-acceptance-receipt-20261102.json`.

All 7 acceptance criteria are met. Ticket resolved.

