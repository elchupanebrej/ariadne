# 32 — Reconcile Spec Packaging Surface and Enforce It

**What to build:**
The production-readiness specification tells the truth about the shipped package surface: the skills declared by `SKILL_BUNDLE` (currently fifteen), plus `docs/metis-cli.md`, `README.md`, `LICENSE`, and `dist`. The stale “exactly two skills” claims in section 1.2, the packaged-skills section, the tarball allowlist, the packaging stage, and the status appendix are corrected; the two canonical entrypoint skills are distinguished from the routed operation skills; and the packaging stage's engine range matches the current package manifest. A test compares the spec's tarball allowlist with `SKILL_BUNDLE` and `package.json#files`, so the next drift fails a build. This supersedes the incomplete amendment recorded in `27-skills-packaging-parity.md`.

**Blocked by:** None (can start immediately).

Status: ready-for-agent

- [ ] Every place the spec states the bundled-skill inventory describes the full `SKILL_BUNDLE`; the two canonical entrypoint skills are distinguished from the routed operation skills.
- [ ] The tarball allowlist includes every `SKILL_BUNDLE` skill and `docs/metis-cli.md`, and still excludes external companion skills.
- [ ] The packaging stage's engine range matches `package.json` (`^24.0.0 || ^26.0.0`).
- [ ] The zero-leakage prose uses the actual source/test/workflow paths.
- [ ] A test fails if the spec allowlist and `SKILL_BUNDLE`/`package.json#files` diverge in either direction.
- [ ] `npm run typecheck` and the release/skills tests pass.
