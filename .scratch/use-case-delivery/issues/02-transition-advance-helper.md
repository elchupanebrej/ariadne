# 02: Atomic Transition Progression Helper

**What to build:** Add a first-class CLI command `ariadne transition advance <TRANS-id> --to <STATE> --receipt <payload>` that validates 6-state lifecycle progression (`PROPOSED` -> `EXPANDED` -> `DUAL_RUNNING` -> `MIGRATING` -> `CONTRACTED` -> `RETIRED`), enforces retirement predicates and verification receipts, and atomically updates the graph without manual JSON manipulation.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `ariadne transition advance` rejects invalid state transitions (e.g. attempting to skip from `PROPOSED` directly to `CONTRACTED`).
- [ ] Transitioning to `RETIRED` requires a verified empirical evidence receipt matching `cleanup_verification_test`.
- [ ] The command atomically updates `lifecycle_state` and appends transition receipts to the node history.
- [ ] Automated CLI tests cover valid progressions and reject unverified transitions.
