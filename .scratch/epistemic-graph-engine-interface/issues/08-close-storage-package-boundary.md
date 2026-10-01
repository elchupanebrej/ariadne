# 08: Close the storage package boundary

**What to build:** Storage internals are no longer importable from outside the graph module: every CLI command, test seed, and non-CLI consumer reaches storage only through the public workspace handle and the batch API. No behaviour change for callers; the full suite stays green.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Zero external importers of storage internals (lock/journal/driver/legacy modules) — verifiable by grep
- [ ] `tsc --noEmit` clean and the full test suite green
