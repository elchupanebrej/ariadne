# 02 — `ariadne edge add` does not list the valid relations in the error or the help

**What does not work:** the `ariadne` CLI rejects unknown edge relation names with `Invalid edge relation: <rel>`, a message that does not enumerate the valid relations; the relation dictionary appears nowhere in the help or docs. Discoverability requires reading the sources.

**Blocked by:** None — can start immediately.

**Status:** resolved

## Details

- **Reproduction:** `ariadne edge add X raises Y` → `Error: Invalid edge relation: raises` (originally src/cli/commands/edge.ts:57, src/graph/epistemic-graph.ts:293; after the 744d40c CLI parsing consolidation: `edge list --relation` at src/cli/commands/edge.ts:62, `edge add`/`remove` via src/graph/epistemic-graph.ts:408,452 — all three sites use the `unknownEdgeRelation` helper).
- **Actual dictionary — 12 relations** (corrects the original report, which claimed only `depends_on` and `references` are accepted): supports, contradicts, depends_on, derived_from, answers, tests, falsifies, invalidates, satisfies, violates, supersedes, references (src/core/schemas/edges.ts:5), plus the aliases `depends-on`/`dependsOn`/`derived-from`/`derivedFrom`.
- **Why the original reporter's brute force gave a false result:** besides the relation-name check there is an endpoint contract (EDGE_ENDPOINT_CONTRACTS, src/core/schemas/edges.ts:81) — a valid relation name with an incompatible pair of node types is rejected with a *different* message. From FRAME to FRAME, supports, contradicts, depends_on, derived_from, supersedes and references all work.
- **Impact correction:** "FRAME raises UNK" is expressible — `depends_on` is allowed for FRAME→UNK; `raises` is simply not in the dictionary.
- **Proposed fix:** include `EDGE_TYPES.join(", ")` in the `Invalid edge relation` message and in the `ariadne edge add --help` usage. Extending the dictionary (`raises`, etc.) is a separate decision, not part of this defect.

## Acceptance criteria

- [x] `ariadne edge add X <unknown-rel> Y` prints the list of valid relations
- [x] The relation dictionary is visible in the help of the `edge add` subcommand
- [x] An endpoint-contract violation is distinguishable from an unknown relation-name error

## Comments

- Transferred from succubus `.scratch/ariadne-cli-defects/issues/02-edge-add-ne-perechislyaet-dopustimye-svyazi.md` after validation (2026-09-03): the discoverability core was confirmed, but the facts about the relation dictionary and "FRAME→UNK inexpressibility" were wrong — corrected here. Status raised to ready-for-agent.
- Fixed in commit ac93927: `unknownEdgeRelation` helper built from `EDGE_TYPES` used at all three throw sites (`edge add`/`remove` via epistemic-graph, `edge list --relation`); relation list added to `edge add --help`; endpoint-contract path untouched and remains a distinct error.
- Claimed (2026-09-08): verifying the earlier fix against the current CLI, focused tests, typecheck, build, and full suite before resolving this ticket.
- Implementation and verification (2026-09-08): extended the existing `EDGE_TYPE_HINT` from the canonical `EDGE_TYPES` list with the four aliases accepted by `canonicalEdgeRelation`; unknown-relation diagnostics and `edge add --help` now enumerate both sets. Added regression coverage for alias discoverability and for distinguishing an endpoint-contract violation from an unknown relation. Focused edge tests pass (7/7), subcommand-help tests pass (48/48), typechecking passes, and the production build passes. The full suite reports 879 passed and 2 unrelated failures.
- Re-verification against current code (2026-09-16, branch codex/first-version): the later refactors (744d40c CLI parsing consolidation, 614a106 node-types source of truth, bcb3bc3 edgeKey disposition) did NOT break the fix. `EDGE_TYPE_HINT` is still at src/core/schemas/edges.ts:43-44, derived from the canonical `EDGE_TYPES` (src/core/schemas/edges.ts:5) plus the four aliases; `unknownEdgeRelation` (edges.ts:45-46) is still used at all three throw sites (`edge add`/`remove` via src/graph/epistemic-graph.ts:408,452; `edge list --relation` via src/cli/commands/edge.ts:62); `EDGE_ADD_HELP` (src/cli/commands/edge.ts:85) still embeds the hint. Built CLI (`npm run build`) verified: `edge add X raises Y` → `Error: [INVARIANT_VIOLATION] Invalid edge relation: raises. Valid edge relations: supports, contradicts, depends_on, derived_from, answers, tests, falsifies, invalidates, satisfies, violates, supersedes, references; aliases: depends-on, dependsOn, derived-from, derivedFrom` (12 relations + 4 aliases); `edge add --help` prints the same list; `edge list --relation raises` and `edge remove X raises Y` print the same hint; `edge add FRAME-a answers FRAME-b` → `answers edges have an invalid source/target node type` (no `Invalid edge relation` text — distinguishable), while the valid control `edge add FRAME-a supports FRAME-b` succeeds. No source change required, no new tests needed (existing regression coverage in tests/cli/edge.test.ts holds). Checks: `npm run typecheck` clean; `tests/cli/edge.test.ts` + `tests/cli/subcommand-help.test.ts` 60/60 pass (subcommand-help alone 52/52); the 2 formerly-blocking files (`tests/core/errors.test.ts`, `tests/e2e/mode-d.test.ts`) pass together 23/23. Full suite still shows failures under load (run: 12 files / 7 tests failed) but every one is unrelated and passes in isolation where re-checked (`subcommand-help` 52/52; `engine-only-imports` + `node-types-source-of-truth` 5/5); the rest are 15s timeouts in heavy-IO suites (harness effect-safety, format-migration, merge-integration fresh clone, acceptance-scenarios Mode D, pack-smoke ETIMEDOUT spawning npm/pnpm/yarn) and `eval/tests/*.mjs` collection errors — none touch edge-relation handling.

## Verification blocker

RESOLVED 2026-09-16: all three acceptance criteria hold against the current built CLI with no source change (see Comments). The 2026-09-08 full-suite gate failures are gone — both formerly-blocking files (`tests/core/errors.test.ts`, `tests/e2e/mode-d.test.ts`) pass (23/23 in isolation). Remaining full-suite failures are load-dependent/flaky and in unrelated areas (harness/migration/merge/pack/eval-`.mjs` collection), each re-checked passing in isolation where assertion-based; none touch edge-relation handling.
