# 32: Align the production-readiness spec with the shipped Skill Bundle

**What to build:** Bring the production-readiness spec in line with the shipped package surface: fifteen Ariadne-authored skills plus the Metis CLI reference, with `ariadne` and `ariadne-prime` as entry-point skills. A test compares the spec's tarball allowlist with the Skill Bundle so the drift cannot return. Ticket 27 records that its two-skill decision is superseded.

**Blocked by:** None (can start immediately).

Status: resolved

- [x] The spec's scope, packaged-skills section, tarball allowlist, packaging stage, and status note describe fifteen bundled skills and the Metis CLI reference.
- [x] The spec uses "entry-point skills" for `ariadne` and `ariadne-prime`, not "two canonical skills".
- [x] The packaging stage's engine range matches `package.json` (`^24.0.0 || ^26.0.0`).
- [x] The zero-leakage prose uses the actual source/test/workflow paths (`tests/`, not `test/`).
- [x] The spec parity test fails if the allowlist diverges from the Skill Bundle.
- [x] Ticket 27 has a comment recording the supersession.
