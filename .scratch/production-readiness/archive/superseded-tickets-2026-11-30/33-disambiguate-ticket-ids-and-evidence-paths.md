# 33 — Disambiguate Ticket Numbers and Document Generated Evidence

**What to build:**
Tracker users resolve a bare ticket number the same way every time: read every matching `NN-*` file, proceed only when exactly one is open, otherwise ask. Contributors also keep the documented narrow untracked-file scan instead of scanning `.scratch` wholesale, because `.scratch/*/evidence/**` is generated and untracked. The rule lives in the tracker documentation; mirroring it in a harness skill is optional. No broad ignore rule is added, so ticket 25's evidence-retention requirements are unchanged.

**Blocked by:** None (can start immediately).

Status: ready-for-agent

- [ ] The tracker documentation states the bare-number resolution rule: read all matching `NN-*` files; proceed when exactly one is open; ask otherwise.
- [ ] The verification/git documentation keeps the documented `git ls-files --others --exclude-standard -- src tests docs` pathspec and notes that `.scratch/*/evidence/**` is generated and untracked.
- [ ] No broad `.gitignore` rule is added and no evidence artifact is deleted or ignored.
- [ ] Documentation remains in English and uses the existing tracker vocabulary.
