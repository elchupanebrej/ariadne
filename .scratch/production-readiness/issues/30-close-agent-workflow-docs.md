# 30: Close agent workflow documentation gaps

**What to build:** Make the agent-facing workflow docs complete: repo-wide search skips generated `.scratch` evidence, reviewing uncommitted work uses staged diffs instead of asking for a fixed point, and a bare ticket number resolves to a single open ticket only when unambiguous.

**Blocked by:** None (can start immediately).

Status: resolved

- [x] Repo-wide search guidance excludes generated `.scratch` evidence.
- [x] The documented pre-edit untracked-file check keeps the narrow `src tests docs` pathspec; `.scratch` is not scanned wholesale.
- [x] The docs note that `.scratch/*/evidence/**` is generated and untracked.
- [x] The git workflow docs tell the reviewer to stage changes and use `git diff --cached`; a fixed point is requested only when the index is empty.
- [x] The issue tracker has a bare-number resolution rule: read every matching `<NN>-*` file, use it only when exactly one is not resolved or wontfix, otherwise ask.
