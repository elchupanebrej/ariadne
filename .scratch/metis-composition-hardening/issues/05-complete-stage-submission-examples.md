# 05: Complete the S03–S09 submission examples in `ariadne-thread`

Status: ready-for-agent

**What to build:** Replace the remaining "look at the source" gaps with copy-pastable
`WorkSubmission` examples for relations, shared core, composition plan, workflow proposals,
trial plans, trial receipts, and selection. Each example must carry the current `request_id`,
`run_id`, `run_revision`, `kind`, and exact `verdicts` keys, and must be validated against a
fixture rather than written from memory.

**Blocked by:** 01 (the examples must be verified against the green schema suite).

- [ ] S03–S09 each have a complete request-to-submission example with exact verdict keys.
- [ ] At least one dry run submits a generated example to `compose submit` and advances the run.
- [ ] No example uses the removed `{ stage, payload }` envelope.
- [ ] The skill and the Metis CLI reference agree on command grammar and storage paths.
