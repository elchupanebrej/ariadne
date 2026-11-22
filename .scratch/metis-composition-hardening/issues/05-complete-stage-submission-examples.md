# 05: Complete the S03–S09 submission examples in `ariadne-thread`

Status: resolved

**What to build:** Replace the remaining "look at the source" gaps with copy-pastable
`WorkSubmission` examples for relations, shared core, composition plan, workflow proposals,
trial plans, trial receipts, and selection. Each example must carry the current `request_id`,
`run_id`, `run_revision`, `kind`, and exact `verdicts` keys, and must be validated against a
fixture rather than written from memory.

**Blocked by:** 01 (the examples must be verified against the green schema suite).

- [x] S03–S09 each have a complete request-to-submission example with exact verdict keys.
- [x] At least one dry run submits a generated example to `compose submit` and advances the run.
- [x] No example uses the removed `{ stage, payload }` envelope.
- [x] The skill and the Metis CLI reference agree on command grammar and storage paths.

## Comments

Resolved on branch `metis-05`.

- `.agents/skills/ariadne-thread/SKILL.md` now carries marked, copy-pastable examples for
  S03 relations, S03 shared core, S04 composition plan, S07 workflow proposals, S08 trial plans,
  S08 trial receipts, and S09 selection (default and HITL). The stale S09 body was replaced; the
  current keys are `default_candidate_id`, `profile_rationales`, `source_contributions` with
  `practice_ids`, `alternative_rationales`, and `product_decision`.
- `tests/metis/composition-submission-examples.test.ts` extracts the marked JSON, substitutes
  deterministic placeholders, parses every example through `WorkSubmissionSchema`, checks exact
  `kind`/`verdicts` keys, rejects the legacy `{ stage, payload }` shape, compiles and validates the
  S07 graph, freezes the S08 plan, parses S08 receipts with `ExecutionReceiptSchema` /
  `QualitativeReceiptSchema`, and validates both S09 selection shapes.
- Executed through the real `compose submit` CLI on a fixture built by the shared factory:
  S03 relations (scope complete), S03 shared core (advanced), and S04 composition plan (advanced to
  S05). S07, S08, and S09 are schema/pure-validator checked only: a live S08 chain needs host
  executions and independent qualitative receipts.
- `docs/metis-cli.md` now uses `--storage-root` (not `--storage`) and matches the skill's command
  grammar, including `--out`, `rebase`, `eval-summary`, and trusted-root flags. No example or
  reference uses `stage`/`payload`.
