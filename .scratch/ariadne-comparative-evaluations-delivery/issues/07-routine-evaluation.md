# 07 — Support routine reruns and versioned corpus use

**What to build:** The maintainer can select affected scenarios or a full comparison, re-score retained traces, and distinguish regression examples from independent held-out cases using a documented repeatable workflow.

**Blocked by:** 04 — Evaluate six evidence-change scenarios; 05 — Evaluate diagnosis, implementation, and review scenarios; 06 — Evaluate scripted dialogue and stale continuation scenarios.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Assemble the twelve-case corpus with explicit case groups, skill coverage, development/held-out/regression classifications, and frozen manifests.
- [x] Allow an operator to select affected cases while retaining all four conditions, or request a full comparison. Document triggers: local behavior changes versus common-contract, model/provider, reasoning, host, isolation, or broad integration changes.
- [x] Require preflight when the relevant environment changes and detect incompatible resumed manifests instead of silently mixing versions.
- [x] Preserve versions and hashes of Ariadne, skill resources, corpus, configuration, and rubric. Re-scoring produces new evaluation records linked to retained traces; old outcomes remain available.
- [x] Support reclassification of a case used for tuning as a regression example and registration of a new independently prepared frozen case. Reports distinguish those categories.
- [x] Keep the initial suite advisory. Document how to track confirmed critical failures, judge disagreements, and inconclusive experiments before making behavior-support claims.
- [x] Make paid reruns require an explicitly specified budget; do not inherit unlimited authority from the initial USD 25 threshold. Offline report rebuilding remains free of model calls.
- [x] Provide an operator guide covering setup, development versus evaluation data, commands, resume, scoring, human adjudication, interpretation, failure recovery, and separately budgeted follow-up tasks.
- [x] Verify targeted selection, all-condition preservation, manifest mismatch handling, immutable re-scoring, and corpus-category reporting through public operations without requiring a new full paid series.

## Scope and handoff

Pure formatting changes do not require paid reruns. This slice makes the accepted routine-use policy executable and documented; it does not create an automatic release gate or execute future research experiments.

## Execution note (2026-09-20)

Built the routine-use slice inside the existing suite contract; no `src/`
changes, no new dependencies, no second graph seam, $0 live spend.

- **Corpus.** `eval/corpus/registry.json` freezes the twelve held-out cases
  (six evidence-change, three engineering, three dialogue) plus eight
  development examples with case group, skill coverage, classification, and
  sha256 for the manifest, fixture/template, dialogue policy, and per-case
  check (`lib/corpus.mjs`). `corpus list|verify|freeze|reclassify|register`
  expose it; `corpus verify` fails on any drift.
- **Selection and triggers.** `lib/routine.mjs` freezes the change-trigger
  policy (formatting = no run; judge/rubric-only = re-score; local behavior
  = affected cases; common-contract/model-provider/reasoning/host/isolation/
  broad integration = preflight + full comparison). `corpus plan` and
  `series-create --change|--full` execute it; every schedule still holds all
  four conditions, enforced by the existing balanced-block builder (smaller
  runs must carry `dev-` or targeted `rerun-` labels).
- **Guards.** Series creation freezes the selected cases' hashes and the
  environment identity (opencode, catalog, CLI, repo head, node). Resume
  refuses corpus or environment drift instead of mixing versions; live runs
  require an explicit `--budget-usd` and (for environment triggers) a passing
  retained preflight whose recorded opencode/catalog hashes match;
  `judge --live` requires an explicit budget and sums judge costs across all
  eval versions; `attempt --verify` refuses a case whose manifest changed
  since the attempt.
- **Versioning and categories.** Reports carry a `versions` block (Ariadne
  CLI/deps/repo, skills, corpus, configuration, rubric) plus corpus
  categories (`held-out` / `regression` / `development`) with planned versus
  executed rows. Re-scoring writes a new `--eval` version; old judgments are
  never rewritten. `corpus reclassify` is append-only, `corpus register`
  installs a prepared case and refreezes the registry, and the current
  registry classification wins in reports so a tuned case is never presented
  as independent held-out evidence.
- **Docs and status.** The README operator guide covers setup, dev versus
  evaluation data, commands, resume, scoring, adjudication, interpretation,
  failure recovery, and separately budgeted follow-ups; `eval/findings.md`
  is the advisory findings ledger for confirmed critical failures, judge
  disagreements, and inconclusive experiments.
- **Deterministic evidence.** `eval/tests/routine.test.mjs` (15 tests) and
  `eval/tests/routine-cli.test.mjs` (4 public-operation tests: targeted
  plan/creation with all four conditions, tampered-manifest refuse,
  no-budget live refuse, no-preflight live refuse, immutable v1/v2
  re-scoring, category reporting, forked-root reclassify/register) run
  offline with stub judging. No live call was made; no held-out attempt was
  executed. The one existing test wording update in `engineering.test.mjs`
  reflects the new `class=` field in report rows.
- **Limits.** Preflight identity comparison catches binary/catalog drift
  only; preflight timing and config/host changes remain the operator's
  explicit responsibility. Category counts include unexecuted planned rows
  and show executed separately. The initial USD 25 allowance remains
  unchanged and unauthorised for future paid series.
