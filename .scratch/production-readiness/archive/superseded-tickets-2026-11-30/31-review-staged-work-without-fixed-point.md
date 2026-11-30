# 31 — Review Staged Work Without a Fixed Point

**What to build:**
The `code-review` skill can review uncommitted work. When no fixed point is supplied it reviews staged changes, falls back to the working tree relative to HEAD when the checkout supports it, and asks only when both are empty. An explicitly supplied fixed point still uses the three-dot merge-base diff. The two-axis Standards/Spec subagents and the smell baseline are unchanged. The fallback respects repositories that document un-cached diffs as unsafe.

**Blocked by:** None (can start immediately).

Status: ready-for-agent

- [ ] No fixed point plus staged changes reviews `git diff --cached`, with the changed-file list as context.
- [ ] No fixed point, no staged changes, and safe un-cached diffs reviews `git diff HEAD`.
- [ ] Both empty asks the user for a fixed point or confirms there is nothing to review.
- [ ] An explicit fixed point still uses `git diff <fixed-point>...HEAD` and `git log <fixed-point>..HEAD --oneline`.
- [ ] In a checkout that documents un-cached diffs as unsafe, the skill does not run one; it asks the user to stage or uses the documented plumbing.
- [ ] The copy the target harness loads is the one edited; if it is a symlink into a third-party plugin, record whether the plugin source was edited or a local override was created.
- [ ] No subagent prompt or smell-baseline changes.
