# evo-evidence-prep — Summary (ticket 27)

Public deterministic CLI path that opens both pinned Framework Snapshots and yields a
complete, stable, provenance-bound evidence set + completeness manifest.

## What was built

- `src/evolution-lab/evidence/prepare.ts` (new): pure deterministic `prepareEvidence()`.
  Every tracked snapshot file becomes either an evidence chunk (file classified into a
  discovered unit) or a byte-identical source-owned remainder slice
  (`scope: "source-owned"`). Excluded snapshot files are carried into the manifest with
  their snapshot reason. Content hashes are re-verified against the sealed snapshot
  manifest, byte conservation (`chunks + remainder == snapshot total_bytes`) is enforced,
  and `shared_extension_pool` is always empty at this stage (extensions are ticket 30).
  Chunk/slice ids derive only from slug + commit + path + content hash, so repeated
  preparation yields identical identities and content. No model, no semantic judgment.
- `src/evolution-lab/cli/prepare.ts` (new): `evolution-lab prepare --repo <id> [--commit <sha>]`.
  Resolves the pinned default, reads the sealed `source.tar`, runs discovery + evidence
  preparation, persists `.harness-lab/evidence/<framework_id>/<sha>/{evidence.json,evidence-manifest.json}`,
  and returns the standard JSON envelope. No classifier option exists on this path.
- Wiring: `cli/runner.ts` (help + dispatch), `cli/index.ts`, `evolution-lab/index.ts`,
  `ingestion/storage.ts` (`resolveEvidenceDirectory/BundlePath/ManifestPath`).
- Pins recorded: `registry/reference-frameworks.ts` now carries
  `mattpocock-skills@49dd158d1076134a641b33efb035946536778336` and
  `backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5`; `sync`/`discover`/`prepare`
  default to them and envelopes record the immutable revision.

## Acceptance mapping (ticket 27)

1. Pins recorded — default registry asserts both SHAs; live `sync` resolved
   `pinned:<sha>` for both repos.
2. Completeness manifest — `evidence-manifest.json` lists every tracked file as
   `evidence-chunk` | `preserved-remainder` | `excluded(reason)` and every discovered unit
   as `in-scope` with chunk linkage; live runs: 190/190 and 169/169 files accounted.
3. Stable chunks — chunk carries revision + sha256 + repository provenance; repeat runs
   return the same `evidence_sha256` (`886fcefc…` skills, `c3670b7b…` pstack).
4. Remainder — unclassified/binary content byte-identical, `scope: "source-owned"`,
   `shared_extension_pool: []` (live: 100 and 70 slices; byte sums exact).
5. Deterministic CLI, no model — `prepare` has no classifier/model path; tests cover
   completeness, stability, remainder conservation, and argument errors.

## Verification

- New `tests/evolution-lab/evidence-preparation.test.ts`: 3/3 green (pins, full
  prepare cycle on a local git fixture, error paths).
- Neighbors green: `registry`, `snapshot-ingestion`, `analyze-cli`, `decomposition`,
  `cli`, `cli-integration` (16/16 after `npm run build` for the binary-path test),
  `cli/contract`, `cli/evidence-ingest` (28/28), `npm run test:arch` (2/2).
- Live E2E (network available; both pins `cat-file -e` verified, /tmp scratch only):
  `sync` + `prepare` for both pinned snapshots, re-prepare stable, byte conservation exact.
- One collateral fix: `tests/evolution-lab/snapshot-ingestion.test.ts` reuses the
  `mattpocock-skills` entry against a local fixture URL, so it now clears the (no longer
  applicable) upstream pin. `daemon.test.ts` uses the same entry in-memory only — unaffected.

## Scope notes

- `src/evolution-lab/` evidence path + focused tests only; no decomposition judgments,
  comparison, reconstruction, or model paths (tickets 28+). `src/cli/commands/lab.ts`
  needed no change (pass-through). `bin/`/`dist/` are build outputs (ignored, not committed).
- Tickets 23/26/27 markdown files are absent from this worktree (base predates them);
  specs were read from the main checkout read-only — no files copied in.
