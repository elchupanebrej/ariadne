# 02 — Markdown View and Explicit Empty Result

Spec: [Validated Learning Projection](../spec.md)

**What to build:** `ariadne learning <FRAME-id>` renders the validated lessons as Markdown by default, with an explicit summary when nothing qualifies; `--format json` keeps the contract delivered in ticket 01.

Blocked by: 01-json-export-of-validated-decisions

Status: resolved

- [x] Markdown is the default output; `--format json` is unchanged.
- [x] Each lesson renders as a section with decision id and statement in the heading, decision scope and status as metadata, and evidence entries with verdict, rung, and freshness.
- [x] Stale lessons list the changed source paths and state that revalidation is required.
- [x] Zero lessons prints "No validated lessons" plus the summary and exits 0.
- [x] The summary matches the counts in the JSON form.
- [x] Repeated runs over an unchanged graph produce byte-identical Markdown.

## Comments

2026-11-25 — Markdown is now the default `ariadne learning` output; `--format json` keeps the ticket 01 contract. Each lesson renders a heading with the decision id and statement, scope/status/coverage/freshness metadata, evidence entries with verdict, rung, and freshness, and changed source paths plus a revalidation flag for stale support. Zero lessons prints `No validated lessons.` with the summary and exits 0.

Verification:
- `npm run typecheck:src` — passed.
- `npm run test:arch` — 4 files, 26 tests passed.
- `npx vitest run tests/cli/validated-learning.test.ts tests/graph/validated-learning.test.ts --testTimeout 15000` — 2 files, 24 tests passed.
- `npx vitest run tests/cli/contract.test.ts tests/cli/subcommand-help.test.ts tests/cli/coverage.test.ts --testTimeout 15000` — 3 files, 89 tests passed.
