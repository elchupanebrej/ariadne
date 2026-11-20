# 07: Schema-validate documentation and skill JSON examples

**Status:** ready-for-agent

**What to build:** A deterministic check that parses the fenced JSON examples agents copy from
documentation and skills and validates them against the current Zod contracts. It must reject the
old `{ stage, payload }` submission shape and any example that drifts from the coordinator schema.

**Blocked by:** 01 (the examples must be verified against the green schema suite).

- [ ] The check extracts marked JSON examples from the Metis reference and the `ariadne-thread` skill.
- [ ] `WorkSubmission` examples parse against the current schema, including `request_id`, `run_id`, `run_revision`, `kind`, and `verdicts`.
- [ ] A negative fixture with `{ stage, payload }` fails the check.
- [ ] The check runs in the normal verification path and does not require network access.
