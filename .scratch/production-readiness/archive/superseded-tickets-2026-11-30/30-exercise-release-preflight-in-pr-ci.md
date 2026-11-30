# 30 — Exercise Release Preflight in Pull-Request CI

**What to build:**
The Linux Node 26 CI lane packs a real tarball and runs the release preflight against a checked-in passing benchmark-summary fixture, so tarball allowlist and release-notes drift fail in pull-request CI rather than only on tag day. The step needs no publish or OIDC permissions, and the fixture is test-only and never attached to a release.

**Blocked by:** None (can start immediately).

Status: ready-for-agent

- [ ] PR CI on Linux Node 26 packs a tarball and runs `npm run release:preflight-evidence` with a checked-in passing `capacity-performance-summary` fixture.
- [ ] A tarball whose contents diverge from `package.json#files` fails the CI step; a package surface that diverges from `SKILL_BUNDLE` remains caught by the canonical-skills test.
- [ ] The fixture is clearly test-only, lives outside the packaged files, and is never used as release evidence.
- [ ] A regression test asserts the CI workflow still wires the preflight step.
- [ ] `npm run pack:smoke` and `tests/release` stay green.
