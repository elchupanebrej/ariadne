# 07: Schema-validate documentation and skill JSON examples

Status: resolved

**What to build:** A deterministic check that parses the fenced JSON examples agents copy from
documentation and skills and validates them against the current Zod contracts. It must reject the
old `{ stage, payload }` submission shape and any example that drifts from the coordinator schema.

**Blocked by:** 01 (the examples must be verified against the green schema suite).

- [x] The check extracts marked JSON examples from the Metis reference and the `ariadne-thread` skill.
- [x] `WorkSubmission` examples parse against the current schema, including `request_id`, `run_id`, `run_revision`, `kind`, and `verdicts`.
- [x] A negative fixture with `{ stage, payload }` fails the check.
- [x] The check runs in the normal verification path and does not require network access.

## Comments

Resolved on branch `metis-07` from base `d2a0372`.

- Ticket 05's `tests/metis/composition-submission-examples.test.ts` already covered the S03–S09
  schema and `compose submit` assertions, so this ticket extended it instead of adding a second
  extractor.
- `docs/metis-cli.md`'s registry example is now marked (`metis-example: registry`) and parsed with
  `FrameworkRegistryConfigSchema`. The reference has no submission fences — it explicitly defers
  copy-pastable submissions to `ariadne-thread` — so the marked reference example exercises the
  schema it actually documents.
- `EXAMPLE_CONTRACTS` is the test-local map from each marked block to its schema and to the test
  that validates past the envelope. A marker without an entry, a duplicate marker, or an entry
  declared for the wrong source fails before the envelope can pass silently.
- The negative test writes a temporary markdown file containing a marked `{ stage, payload }`
  block and feeds it through the same `checkDocumentedExamples` path; it rejects.
- The file is a normal vitest test (`npm test` picks up `tests/metis/`), reads local files only,
  and makes no network calls. The existing real-CLI case still uses the gitignored
  `.ariadne/metis/snapshots` fixture; the schema checks do not.
- Verification: `npm run build`, `npm run typecheck:src`, `npm run test:arch` (26/26), focused test
  (8/8).

