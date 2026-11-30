# 31: Exercise release preflight on every PR

**What to build:** Make the release preflight evidence path run in pull-request CI, not only on tag day. Linux Node 26 packs the package, runs the preflight with a clearly synthetic passing benchmark summary, and writes preflight evidence; a Linux-only end-to-end test covers the same function with a real tarball.

**Blocked by:** 29-restore-verification-contract (the CI step runs after `npm test`; the suite must be green for the step to execute).

Status: resolved

- [x] Pull-request CI on Linux Node 26 packs the package and writes `EVD-RELEASE-PRE.json` from the synthetic benchmark fixture.
- [x] The synthetic fixture is not uploaded as release evidence.
- [x] The end-to-end test passes on Linux and is skipped elsewhere.
- [x] The end-to-end test asserts the tarball's canonical skills match the Skill Bundle and that `docs/metis-cli.md` is allowed.
- [x] A regression test asserts the CI workflow still wires the preflight step.
