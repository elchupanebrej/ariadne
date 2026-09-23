# 01: Deterministic Product Context Collector CLI

**What to build:** A fast, production-ready CLI script `scripts/extract-product-context.mjs` and its automated unit/integration test suite. When an engineer or agent runs `node scripts/extract-product-context.mjs [options]`, it inspects the current repository's Git history and codebase state with zero external network or LLM dependencies, emitting a validated `ProductContextBundle` JSON bundle in sub-second time.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

## Acceptance criteria

- [ ] `scripts/extract-product-context.mjs` is executable via Node.js and supports `--workspace`, `--since`, `--until`, `--limit`, and `--output` flags.
- [ ] Extracts Git commits using the ASCII delimiter protocol (`0x1e` record separator, `0x1f` unit separator) to ensure zero corruption from arbitrary commit message text.
- [ ] Applies pathspec subtree exclusions (`node_modules`, `dist`, lockfiles) to prevent diffstat performance stalls on large trees.
- [ ] Implements the 4-tier semantic relevance classification (`CRITICAL`, `SIGNIFICANT`, `SUPPORTING`, `NOISE`), filtering out noise from the retained commits.
- [ ] Integrates with `graphify-out/graph.json` when present to extract architectural communities and degree-ranked god nodes, filtering out file hubs and built-in noise labels.
- [ ] Gracefully degrades when `graphify-out/` is absent, extracting subsystems, entrypoints, and test suites via filesystem and manifest scanning.
- [ ] Verifies Git ancestry using `git merge-base --is-ancestor`; exits with code `2` (`DIVERGED_HISTORY`) when incremental ancestry is broken.
- [ ] Emits a validated `ProductContextBundle` JSON conforming to the schema defined in `spec.md`.
- [ ] Automated tests in `tests/tools/extract-product-context.test.ts` pass cleanly (`npm test`).
