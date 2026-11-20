# 01: Align the composition suite with the current coordinator contract

Status: ready-for-agent

**What to build:** Make the canonical S00–S09 composition tests pass against the current
`WorkSubmission` contract instead of the older fixture shapes. The suite must prove real
behavior: atomization, source-unit coverage, basis audit, relations, shared core, composition
plan, workflow proposals, trials, and selection.

**Blocked by:** None (can start immediately).

- [ ] The full `tests/metis` suite passes with the documented worker limit, or every remaining skip is explicitly justified.
- [ ] S01 fixtures submit both skill and `source_unit:*` verdicts with the current span shape.
- [ ] Composition tests build S01 submissions through one shared fixture factory; no per-file copies of the setup drift independently.
- [ ] Every fixture carries the current `request_id`, `run_id`, and `run_revision` and uses the current `kind` names.
- [ ] No assertion is weakened, skipped, or replaced by a smoke check just to silence a schema mismatch.
- [ ] `npm run test:arch` stays green.
