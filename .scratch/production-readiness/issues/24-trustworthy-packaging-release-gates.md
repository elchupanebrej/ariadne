# 24 — Make Packaging and Release Gates Trustworthy

**What to build:**
Make the package and release workflow enforce the production contract before publication and provide verifiable provenance afterward. The workflow must be self-contained, supply-chain hardened, and consistent with the package surface, benchmark evidence, and clean-consumer behavior.

**Blocked by:** 21-public-api-contract, 22-cli-contract-and-exit-semantics, 23-capacity-performance-ci-gates

Status: resolved

- [x] Required release notes exist and are checked before publication.
- [x] Workflow actions are pinned to immutable commit SHAs.
- [x] Publication uses the approved OIDC trusted-publishing flow without relying on a long-lived npm token.
- [x] All required build, typecheck, test, benchmark, tarball, and clean-consumer gates run before publication.
- [x] The tarball contains only the approved production allowlist and includes the canonical skills.
- [x] Post-publication checks verify registry availability, dist-tag assignment, CLI execution, and signature evidence.
- [x] The release evidence bundle is complete, reproducible, and attached to the release.

## Implementation Details

- `scripts/write-release-preflight-evidence.mjs` now derives the tarball allowlist and required skill files from the `package.json` `files` surface instead of a hardcoded four-skill list. The previous list rejected the real tarball: it required the four external companion skills, omitted `docs/metis-cli.md`, and ignored the fifteen bundled Ariadne skills.
- Preflight evidence verifies the release notes through `verifyReleaseNotes` and records the notes digest, rather than asserting the gate without checking it.
- `.github/workflows/release.yml` publishes the exact tarball verified by the preflight job. The publish job downloads `release-preflight`, checks the tarball SHA-256 against `EVD-RELEASE-PRE.json`, and publishes that file. The previous workflow repacked the repository after verification, so the verified digest and the published artifact could diverge.
- `scripts/assemble-release-evidence.mjs` now fails unless the bundle contains the provenance, release-notes, changelog, digest, and tarball artifacts, unless the digest file matches the single tarball, and unless the attached notes match the preflight notes digest. Re-running assembly on the same inputs is byte-identical.
- `tests/release/release-gates.test.ts` covers verified-tarball publication; `tests/release/release-evidence.test.ts` covers the package surface allowlist and evidence completeness/reproducibility.

## Verification

- `npx vitest run tests/release --testTimeout 15000` — 11 passed.
- `npm run typecheck` — passed.
- `npm run test:arch` — 27 passed.
- `npm run pack:smoke` — all npm, pnpm, and yarn clean-consumer checks passed.
- `node scripts/write-release-preflight-evidence.mjs --tarball <packed 0.2.0 tarball> --benchmark-summary <passing summary>` — passed with all 15 canonical skills and `docs/metis-cli.md` in the allowlist.
- Full suite: 2363 passed, 1 skipped; one pre-existing failure in `tests/e2e/verification-recipes-and-stale-status-flips.test.ts` expects the phrase "process exhaustion and spawn timeouts" in `AGENTS.md` at HEAD (unrelated to this ticket).
