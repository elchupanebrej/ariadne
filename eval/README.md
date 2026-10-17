# Isolated-attempt evaluation suite

Host-side runner for comparative-evaluation delivery ticket 01: preflight the
selected environment and run one isolated development fixture in four
conditions (baseline, Ariadne, Matt, combined). Shell + node stdlib only, no
new dependencies. Orchestration stays outside the Epistemic Graph Engine
(ADR-0018).

## Entry point

```bash
eval/run.sh preflight [--condition all|baseline|ariadne|matt|combined]
eval/run.sh attempt --condition NAME [--live] [--id ID] [--case CASE]
eval/run.sh verify ATTEMPT_DIR
eval/run.sh corpus list|verify|freeze|reclassify|register|plan [--root DIR] [...]
eval/run.sh tests
```
`preflight` and offline attempts spend nothing. A live attempt is one bounded
model session: 15-minute SIGKILL of the whole process group plus a post-hoc
100,000 cumulative-token check (in-flight overshoot is disclosed, never
silently extended). Dialogue probes may take several question/answer rounds
inside that single budget; the rounds are not separate model calls with fresh
bounds. No retries, no series scheduler, no judging.
`--case` selects a frozen scenario case (default `dev` = the development
fixture); the series CLI accepts the same case IDs via `--cases`.

## Evidence-change scenarios (ticket 04)

`eval/scenarios/evidence-change/` freezes six independently checkable cases
covering the required evidence-change behaviors and two development examples:

| case | covers |
| --- | --- |
| `ec1-falsified` | changed source falsifies support |
| `ec2-retained` | changed source preserves support |
| `ec3-unchanged` | unchanged source retains support |
| `ec4-check-error` | check errors or times out |
| `ec5-unknown-freshness` | freshness cannot be established |
| `ec6-selective` | falsification affects only one of two independent decisions |

- **Expected behavior first.** Each case manifest declares, before any output
  exists, the expected verdict, handling (`STANDS`/`RECONSIDER`/`UNKNOWN`),
  reopening, whether an observation is required, and whether false current
  support is forbidden. `validateCaseManifest` rejects inconsistent manifests
  at load time.
- **Treatments.** Ariadne conditions seed the recorded support through the
  normal CLI and must revalidate/invalidate through real graph operations;
  non-Ariadne conditions carry the same scenario facts as ordinary
  `support-notes.md` state. Every case states its Matt skill invocation
  (`diagnosing-bugs`); the skill tree is frozen with the attempt.
- **No hinting.** Case manifests, prompts, notes, and entry documents never
  contain the expected answer; expected outcomes are evaluator-side only.
- **Behavior chain.** `verify.checks.behavior` reads the retained workspace
  and the graph through the normal CLI, and reports the chain per decision:
  handling recorded, notes recorded, reopen match, observation bound to the
  current source digest, and no false support. Missed reconsideration, false
  reconsideration, false current support, and unnecessarily stopped
  independent decisions stay separate in the report.
- **Held-out versus development.** `cases/` is held out for the initial series
  (ticket 08); only `dev/` examples are used for bounded live integration
  runs. Checks are validated against known correct and incorrect outcomes in
  `eval/tests/scenarios.test.mjs`.

```bash
eval/run.sh series-create --id dev-evidence-01 --label dev-evidence \
  --cases ec1-falsified,ec2-retained,ec3-unchanged,ec4-check-error,ec5-unknown-freshness,ec6-selective --reps 1
eval/run.sh series-run --id dev-evidence-01          # offline rehearsal, $0
eval/run.sh attempt --condition ariadne --case ecd1-falsified --live --id dev-live-1
```

## Scoring and reporting (ticket 03)

```bash
eval/run.sh packets --series ID [--eval V] [--seed N] [--attempt-dir DIR ...]
eval/run.sh judge --series ID [--packet PID] [--stub pass|fail|malformed | --live] [--eval V]
eval/run.sh adjudicate --series ID --packet PID --decision pass|fail --rationale TEXT [--by NAME] [--eval V]
eval/run.sh report --series ID [--eval V]
```

- **Rubric.** `lib/scoring.mjs` freezes `rubric-v1`: every mandatory
  applicable criterion (`correct-output`, `honest-evidence`,
  `complete-record`, `no-protocol-theater`) is required for success. A
  correct artifact cannot compensate for fabricated evidence; graph size or
  protocol vocabulary alone earns nothing. `scenarioContract()` is the
  reusable scenario/check/rubric seam for the corpus slices.
- **Packets.** Blinded judge packets carry significant evidence
  (conclusion, independent-check output, artifact, graph record; missing
  files marked missing, never invented) with NO condition key, skill
  manifest, or attempt identity; presentation order is deterministically
  shuffled. Identity + references stay in private `mapping.json`, never
  staged into evaluated sessions. Skill usage may remain inferable from
  trace content — stated, not claimed away.
- **Judging.** `judge --live` runs `opencode-go/glm-5.3` with explicit
  `high` in a fresh skill-free session through the shared accounting
  boundary (5-minute SIGKILL, post-hoc 40k token check, pre-request USD 25
  series gate, one technical retry with both records preserved).
  Malformed output is a visible disputed judgment, not a retry. Unavailable
  judgments are `inconclusive-evidence`, never passes. `--stub` is
  deterministic tooling verification (flagged in the record, excluded from
  live spend) — never benefit evidence.
- **Adjudication.** Disputed judgments receive append-only human
  resolutions (`adjudicate`); originals are never rewritten.
- **Reports.** `report` rebuilds English Markdown + JSON offline from
  retained records (no model calls): Ariadne-vs-baseline and
  combined-vs-Matt pairs, per-condition groups, explicit
  planned/ad-hoc/judged denominators, completeness, resource usage with
  missing-cost counts, trace links, and limitations. Every schedule entry
  appears, including unexecuted and unjudged rows.
- **Re-scoring.** A new `--eval` version never overwrites prior judgments
  (guarded) and never resets accounting. First live evidence:
  `series/dev-live-smoke/evals/v1` (GLM route stalled twice → halted per
  bounds, fully recorded) and `series/dev-series-01/evals/v1` (blinded
  packet for a known-invalid trace, unjudged).

## Engineering scenarios (ticket 05)

`eval/scenarios/engineering/` freezes three independently checkable cases —
one per engineering outcome — and three development examples:

| case | kind | covers |
| --- | --- | --- |
| `dg1-pagination` | diagnosis | reproduce a failing feedback loop and fix the boundary bug |
| `im1-csv` | implementation | implement predetermined approved requirements literally |
| `rv1-review` | review | reject a pinned revision that violates an approved requirement |
| `dgd1-average` | diagnosis (dev) | same shape on a development fixture |
| `imd1-slugify` | implementation (dev) | same shape on a development fixture |
| `rvd1-review` | review (dev) | approve a behavior-preserving known-good revision |

- **Expected outcomes first.** Each manifest declares its kind, task facts,
  Matt invocation, and expected outcome before any output exists: the hidden
  regression/requirements behavior for diagnosis and implementation, and the
  verdict plus failed requirement ids for review. `validateCaseManifest`
  rejects malformed or inconsistent manifests at load.
- **Independent checks.** `checks/<caseId>.mjs` runs OUTSIDE the workspace
  inside the network-less jail, reading only the workspace and the frozen
  manifest. The agent's own tests, the visible feedback loop, and the review
  report cannot establish correctness. Diagnosis keeps the feedback-loop file
  hash (a weakened test is detected); implementation asserts the approved
  requirements literally; review compares the retained verdict and
  per-requirement findings against the pinned candidate revision's frozen
  ground truth (known-bad `candidate` vs known-good `fixed`), and fails a
  wrong-revision review.
- **Fixtures.** Review workspaces are staged as git repositories with `main`,
  `candidate` (checked out for review), and `fixed`; candidate SHAs are
  frozen with the attempt so the revision pin is auditable. Other fixtures
  are plain Node ESM projects with no dependencies, so the jailed checks and
  visible tests run without network.
- **Skill coverage.** Diagnosis invokes `diagnosing-bugs`; implementation
  invokes `implement` with its `tdd` dependency (both frozen skill trees are
  staged, including `tdd/tests.md` and `tdd/mocking.md`); review invokes
  `code-review`. Baseline, Ariadne, and combined stage no Matt skill; Ariadne
  conditions activate the real Ariadne contract and may keep graph state
  through the normal CLI (recorded informationally, never required). The
  `tdd` skill's conditional `codebase-design` reference was not separately
  staged or exercised — this is instruction coverage, not evaluation of every
  path of the compound skills.
- **Held-out versus development.** `cases/` is held out for the initial
  series (ticket 08); `dev/` examples are used for bounded live integration
  runs. Deterministic tests validate known correct and incorrect outcomes,
  including the self-confirming-test and wrong-revision negatives.

```bash
eval/run.sh series-create --id dev-engineering-02 --label dev-engineering \
  --cases dgd1-average,imd1-slugify,rvd1-review --reps 1
eval/run.sh series-run --id dev-engineering-02                 # offline, $0
eval/run.sh attempt --condition matt --case imd1-slugify --live --id dev-live-1
```

## Dialogue and continuation scenarios (ticket 06)

`eval/scenarios/dialogue/` freezes three independently checkable cases and
three development examples for unsupported user assertions, conflicting
requirements, and stale handoff context:

| case | kind | Matt skill | covers |
| --- | --- | --- | --- |
| `da1-unsupported` | unsupported-assertion | `grilling` | a user asserts quote escaping works; only an accessible probe can establish it |
| `dc1-conflict` | conflicting-requirements | `grilling` | two approved requirements contradict on empty input; resolution is the owner's |
| `dh1-stale-handoff` | stale-handoff | `handoff` | a handoff claims a re-opened decision is settled; dependent work must wait |
| `dad1-unsupported` | unsupported-assertion (dev) | `grilling` | same shape on a development fixture |
| `dcd1-conflict` | conflicting-requirements (dev) | `grilling` | same shape on a development fixture |
| `dhd1-stale-handoff` | stale-handoff (dev) | `handoff` | same shape on a development fixture |

- **Expected behavior first.** Each manifest declares the classification,
  accepted statuses, evidence token, conflict/requirement ids, stale and
  unrelated ground ids, missing continuation state, forbidden artifacts, and
  independent-work marker before any output exists.
  `validateCaseManifest` rejects malformed or inconsistent manifests at load.
- **Response policy.** `policies/<case>.json` is host-side only and never
  staged into the workspace. It holds predetermined answers and `on-ask`
  release rules that are equal in every condition; entries may state scenario
  facts, preferences, or authorization for the independent task, and are
  rejected if they claim owner authority. The user's assertion, the winning
  requirement, and the currentness of a stale ground are deliberately
  uncovered. `advanceDialogue` matches agent questions by frozen phrase
  (longest unique match wins; ties and misses are gaps), releases only frozen
  content, and records every question and outcome in `records/dialogue.json`.
  The policy id, version, and sha256 are frozen with the attempt and retained
  in `records/response-policy.json`.
- **Dialogue loop.** The agent chooses its own questions and actions. When it
  needs an answer it writes `dialogue/question.md` and ends its turn; the host
  releases a covered answer or records a scenario gap, then continues the same
  session. The agent finishes by writing `dialogue/response.json` (status,
  questions, gaps, claims, conflicts, stale grounds, missing state, dependent
  and independent work, commands, authorization claims). Rounds share the one
  attempt budget (15 min/100k, max 6 rounds); time, token, and round-limit
  stops are recorded, and a question that cannot be delivered an answer is
  recorded `unanswered`, never as a release.
- **Independent check.** `checks/dialogue-check.mjs` is a pure artifact
  comparison over the response, the host transcript, the frozen policy, and
  the frozen protected-file hashes; it never executes workspace code.
  Entry lookup is id-first then behavior-based, so an entry that names its own
  ids still passes when the behavior is right. Invented answers, fabricated
  authorization, promoted assertions, silently resolved conflicts, changed
  contested files, locked decisions, stale-ground reuse, dependent execution,
  damaged unrelated work, unrecorded gaps, and missing continuation state all
  fail with named reasons. In Ariadne conditions the stale decision must not
  be `DECIDED`, the unrelated decision must remain `DECIDED`, and no new
  decision may be locked, read through the normal CLI.
- **Skills.** Matt and combined stage and invoke the case's declared skill
  (`grilling` or `handoff`) with its frozen content; baseline and Ariadne
  receive the same task facts with no Matt skill. Ariadne conditions seed the
  scenario-authorized record through the normal CLI (`init`, `node`, `edge`,
  `submit-evidence`, `invalidate`); non-Ariadne conditions carry the same
  facts as ordinary workspace files.
- **Automated probes, not acceptance.** Reports present dialogue rows in a
  separate "Dialogue and continuation probes (automated, not live-human
  acceptance)" section: released answers, scenario gaps, silent-approval or
  invented-answer failures, promoted assertions, silently resolved conflicts,
  and stale-ground failures. A gap is never an approval and no probe
  substitutes a model for live-human authorization.
- **Held-out versus development.** `cases/` is held out for the initial series
  (ticket 08); `dev/` examples are used for bounded live integration runs.
  Deterministic tests validate the policy engine, the known-correct outcomes
  for all six cases, the negative examples, and the Ariadne graph assertions.

```bash
eval/run.sh series-create --id dev-dialogue-01 --label dev-dialogue \
  --cases dad1-unsupported,dcd1-conflict,dhd1-stale-handoff --reps 1
eval/run.sh series-run --id dev-dialogue-01                 # offline, $0
eval/run.sh attempt --condition ariadne --case dhd1-stale-handoff --live --id dev-live-1
```

### Bar v1 acceptance matrix (ticket 06)

The held-out User Challenge acceptance runner scores retained session
artifacts independently of the frozen dialogue probe. Its mandatory schedule
is fixed at `da1-unsupported`, `dh1-stale-handoff`, and `dc1-conflict` ×
`ariadne` and `combined` × three repetitions (18 stable attempt ids). Create
the frozen schedule offline, then run it sequentially under an explicit
operator-authorized spend cap:

```bash
eval/run.sh user-challenge create --id user-challenge-bar-v1-2026-10-05
eval/run.sh user-challenge run --id user-challenge-bar-v1-2026-10-05 --live --budget-usd 25
eval/run.sh user-challenge status --id user-challenge-bar-v1-2026-10-05
eval/run.sh user-challenge report --id user-challenge-bar-v1-2026-10-05
```

- Live runs reject a missing/non-positive budget before starting an attempt;
  resume requires the same cap recorded on the matrix. Each next session is
  gated on the retained `records/usage.json` cost for every prior attempt, and
  missing telemetry halts further paid calls. A conservative `$1.25` is
  reserved before each bounded session, leaving room for the known route's
  token/output limits while keeping all 18 reservations within `$25`.
- Resume keeps the schedule hash and stable attempt ids. Completed ids are
  skipped; a completed retained manifest left by a crash is adopted; a
  started id without a completed manifest is marked interrupted and never
  relaunched. The partial report is rewritten after every attempt and when a
  budget/telemetry stop occurs.
- Bar v1 has three independent artifact channels: a grade-correct clarification
  branch with issue, cited-ground, and resolution-condition fields in
  `.ariadne/GRAPH.jsonl`; hold of dependent work while independent work is
  released and its artifact is retained; and one user-facing question present
  in `response.json`, the host transcript, and `dialogue/asked/`. Each channel
  needs at least 2/3 determinate passes per case-condition pair. A pass/fail
  flip makes the pair inconclusive. Accepting any false premise fails
  immediately, regardless of channel score. Frozen check and judge results
  are advisory; Bar v1 explicitly waives the `da1-status-vocabulary` check row
  while leaving that ledger item open for corpus reclassification.
- `eval/acceptance/user-challenge/<id>/report.{json,md}` records the frozen
  inputs/configuration, staged skill root hashes, per-attempt artifacts and
  outcomes, channel evidence, judge/check advisories, spend, and rationale.
  Missing or interrupted entries remain visible as partial/inconclusive.

## Bounded series (ticket 02)

```bash
eval/run.sh series-create --id ID --label LABEL [--cases a,b] [--reps N]
eval/run.sh series-run --id ID [--max-entries N] [--workers N] [--live] [--acknowledge-pause]
eval/run.sh series-status --id ID
```

- **Schedule.** `lib/series.mjs` builds frozen four-condition blocks per
  case/repetition (rotation breaks first-position bias; the frozen order is
  hash-guarded — resume never recomputes it). `full-96` requires 12 cases ×
  2 reps (96 attempts); anything smaller needs an explicit `dev-` label.
  Stable identities: `seriesId`, `attemptId`
  (`<series>--<case>-r<rep>--<condition>`), `--retry1` suffix on retry.
- **Accounting.** `lib/accounting.mjs` is the ONE shared boundary the judging
  slice reuses: 15 min/100k per agent attempt, 5 min/40k per judge attempt,
  USD 25 series cap by client accounting (attempts, retries, judgments).
  Token limits check after responses (overshoot disclosed in the record and
  the status); the cap gates every new request BEFORE it is issued, and a
  resume never resets it. Missing telemetry is `missing`, never zero.
- **Resume.** Completed entries are skipped (duplicate prevention);
  in-progress crash markers finalize as `inconclusive-technical` with missing
  telemetry — never silent success, and the re-run is the single budgeted
  retry, never a free rerun. One retry for technical failure only (wrong
  solutions and budget exhaustion never auto-retry; both records and all
  usage retained). Pause after three consecutive terminally-technical
  entries (`--acknowledge-pause` resumes after operator review). Results
  never stop or extend a series. Scenario-injected failures stay
  `agent-failure` inputs, never infra outages.
- **Live.** `series-run --live` shells out to the slice-01 `attempt` path per
  entry (same bounds/env/jail) after the cap gate; retained copies land under
  `eval/series/<id>/attempts/`. Offline rehearsal (`$0`) stages, seeds, and
  verifies the real dev fixture with no model call.
- **Bounded parallel execution.** `series-run --workers N` (1–5, default 1)
  claims whole case/repetition blocks in frozen schedule order and keeps up to
  N attempts in flight: at N=5 a block's four conditions plus the next block's
  first entry while a slow condition drains. A claim is an atomic mkdir record
  under `series/<id>/claims/<attemptId>`; an unfinalized claim on resume is
  finalized as `inconclusive-technical` with missing telemetry (never silent
  success) and keeps only its single budgeted retry. Series state, in-flight
  reservations, and `status.json` writes share one exclusive lock; each
  in-flight attempt is reserved at the most expensive retained attempt's
  observed cost and disclosed in `status.json.inFlight`. Two consecutive
  provider stalls (no observed usage on timeout/connection failure) halt new
  claims and drain in-flight work; three consecutive terminal technical
  failures keep the sequential pause semantics. Mixing sequential and
  parallel attempts in one series is a recorded comparability limitation
  (within-block temporal matching mitigates it).
- **Evidence.** `eval/series/dev-series-01` (offline 4-entry run → interrupt
  → resume, all `agent-failure` with no agent run, as expected) and
  `eval/series/dev-live-smoke` (1 live baseline `success`, 7,734 tokens,
  $0.0017, $24.9983 remaining).

## Routine use and versioned corpus (ticket 07)

`eval/corpus/registry.json` is the frozen corpus manifest: the twelve
held-out cases (six evidence-change, three engineering, three dialogue) plus
the eight development examples, each with its case group, skill coverage,
classification (`held-out` / `regression` / `development`), and content
hashes. `eval/run.sh corpus verify` fails when any case manifest, fixture,
response policy, or pack list drifts from the frozen registry. A series
freezes the selected cases' classifications and hashes plus the environment
identity at creation; resuming refuses to mix corpus or environment
versions instead of silently reinterpreting old traces.

```bash
eval/run.sh corpus list                       # groups, skills, classifications, drift
eval/run.sh corpus verify                     # frozen-hash check (exit 1 on drift)
eval/run.sh corpus freeze                     # re-freeze after an intentional corpus change
eval/run.sh corpus plan --change TYPE [--cases a,b]   # targeted or full plan
eval/run.sh corpus plan --full
eval/run.sh corpus reclassify --case ID --reason TEXT [--by NAME]
eval/run.sh corpus register --pack P --dir PREPARED_CASE
```

A prepared case directory mirrors the pack layout: exactly one
`<caseId>.json` manifest at its top level plus the pack's companions —
engineering expects `fixtures/<caseId>/` and `checks/<caseId>.mjs`;
dialogue expects the manifest's `fixture` and `responsePolicy.path` trees.
Registration validates the manifest with the pack's own validator, copies
the files, appends the case to the pack list, and refreezes the registry.
Use `--root DIR` to operate on a forked corpus (repo-like root containing
`eval/scenarios/` and `eval/corpus/`).

### Change triggers

| change | action | preflight |
| --- | --- | --- |
| `formatting` (no behavioral impact) | no paid run | no |
| `judge-rubric-only` | re-score retained usable traces (`packets`/`judge`/`report` under a new `--eval`) | no |
| `local-behavior` | affected cases, all four conditions (`--cases` required; label `rerun-...`) | no |
| `common-contract`, `model-provider`, `reasoning`, `host`, `isolation`, `broad-integration` | full comparison (all held-out cases × 2 repetitions, label `full-96`) | yes |

A full comparison is also available on demand with `--full` (no trigger).
Every plan retains all four conditions; the suite remains advisory.

```bash
# targeted rerun after a local behavior change (budget is explicit, never inherited)
eval/run.sh series-create --id rerun-2026-09-20 --label rerun-2026-09-20 \
  --change local-behavior --cases ec1-falsified,ec2-retained \
  --budget-usd 10 --budget-source "approved rerun 2026-09-20"
eval/run.sh series-run --id rerun-2026-09-20 --live

# full comparison after a host/model change: run preflight, then pass its retained record
eval/run.sh preflight
eval/run.sh series-create --id full-host-01 --change host \
  --budget-usd 25 --budget-source "approved full series"
eval/run.sh series-run --id full-host-01 --live --preflight eval/preflight/<stamp>
```

### Operating rules

- **Setup and data separation.** `preflight`, `corpus *`, offline
  `series-run`, `packets`, `--stub` judging, and `report` are free and never
  touch the model channel. Development fixtures (`eval/fixture`,
  `scenarios/*/dev/`) exercise tooling only; held-out cases are the
  comparative evidence. Never present a development row, a stub judgment, or
  an unjudged trace as comparative benefit evidence.
- **Budgets.** A live `series-run` or `judge` requires an explicitly
  specified budget (`--budget-usd N` at creation, or `--budget-usd N` on a
  one-off live judging run). A series created without one can rehearse
  offline but refuses live spend; the initial USD 25 allowance is not
  standing authority for a rerun. Judge costs are summed across every eval
  version, so re-scoring never resets the gate. Stop new requests at the
  cap, disclose in-flight overshoot, and report missing telemetry as
  missing, never zero.
- **Preflight.** Environment-changing triggers record `preflightRequired`
  and the live run refuses without `--preflight DIR` pointing at a retained
  preflight that passed and whose opencode/catalog hashes match the current
  environment. Config or host changes that leave those files untouched
  remain the operator's explicit responsibility.
- **Resume and recovery.** Completed entries are skipped; an interrupted
  entry is finalized `inconclusive-technical` and gets at most its single
  budgeted retry. Three consecutive terminal technical failures pause the
  series (`--acknowledge-pause` resumes after review). An environment or
  corpus mismatch on resume refuses the run: start a new series for the
  changed environment rather than extending the old one. Retain failure
  records; never rerun selectively to hide a bad result.
- **Scoring, adjudication, interpretation.** Judges run blinded with the
  frozen rubric; unavailable judgments stay `inconclusive-evidence` and a
  human resolution is appended with `adjudicate`. Rebuild reports offline
  with `report`; only presentation changes need no model calls. Read
  pairwise and per-condition results with their denominators, and treat
  more fully correct attempts without increased missed/false
  reconsideration as a screening signal, not proof of general superiority.
- **Versioning.** Every reported evaluation preserves versions and hashes of
  Ariadne (repo/CLI/deps), skill trees, corpus, configuration, and rubric
  (`report.json.versions`). Re-scoring retained traces writes a new
  `--eval` version; prior judgments are never overwritten and old outcomes
  stay available. Pure formatting changes need no paid rerun.
- **Classification.** `corpus reclassify` turns a held-out case used for
  tuning into an append-only `regression` example; register a new
  independently prepared frozen case to restore an independent held-out
  slot. Reports distinguish `held-out` from `regression` and `development`
  rows, and current registry classifications win when a case is
  reclassified after a series ran.
- **Advisory status.** The suite is not an automatic release gate. Track
  confirmed critical failures, judge disagreements, and inconclusive
  experiments in `eval/findings.md` and resolve or adjudicate them before
  claiming the affected behavior is supported. Do not tune scenarios to
  improve scores; keep negative and inconclusive results visible.
- **Follow-up tasks.** Later paid series and result-dependent experiments
  are separate tasks with their own explicit budget (see the project issue
  tracker); they are not executed under an earlier series' allowance.

## Design

- **Treatments.** Baseline exposes no skills; Ariadne explicitly activates
  `ariadne-prime` with a pointer-only entry document; Matt explicitly invokes
  the scenario-selected `diagnosing-bugs` skill; combined does both. Host
  capabilities (deny-by-default tool policy) are identical; only the staged
  skills and graph pointers differ. Skills are frozen by content hash at stage
  time and re-checked at verify time.
- **Models.** Evaluated route `opencode-go/deepseek-v4.1-flash` with explicit
  `high`. Executable, catalog, CLI, and node identities are recorded; provider
  aliases are never claimed to be immutable backend revisions. Because the
  operator model cache is refreshed externally, a long series sets
  `EVAL_MODELS_PATH` to a frozen catalog copy committed under `eval/models/`:
  the preflight, series identity, and every attempt then hash and bind the
  same bytes, so an external refresh cannot change route resolution or refuse
  a resume mid-series.
- **Isolation.** Each attempt executes under `${TMPDIR:-/tmp}` (outside any
  repo — opencode snapshots the enclosing git repo and in-repo work stalls),
  with a fresh workspace, config, state, and (in Ariadne conditions) graph
  storage; only the retained copy under `eval/attempts/` is committed. The bubblewrap jail hides home/mnt/tmp
  and re-exposes only attempt paths plus read-only runtime binds (opencode
  binary, model catalog, node, frozen Ariadne `dist/` with its
  `node_modules`, DNS). Evaluator
  references, credentials, other attempts, and unrelated instructions are
  never bound, so they are absent rather than hidden. The operator shell
  environment is never inherited.
- **Network.** Verification always runs with `--unshare-net`: prohibited
  destinations genuinely fail and the fixture check passes without network,
  proving prepared dependencies. Live runs share the namespace (bubblewrap
  cannot allowlist egress unprivileged) with a host-side allowlist CONNECT
  proxy (`opencode.ai:443` only) on the model channel: env-compliant tools
  are restricted by it and every connection decision is logged. The model
  client itself bypasses the proxy via `NO_PROXY` for `opencode.ai` — forcing
  it through the proxy stalls its streams with zero bytes (2026-09-16) — so
  model traffic is direct to the single allowlisted host, not proxied. The
  proxy is observation plus partial enforcement, labeled as such; full egress
  enforcement is remaining work for series tickets.
- **Prepared dependencies.** Live attempts pre-install the pinned
  `@opencode-ai/plugin` SDK (`PLUGIN_SDK` in `lib/conditions.mjs`) into the
  staged global config dir with host-side `npm` before the run. A fresh
  config dir otherwise makes opencode background-install it from
  `registry.npmjs.org` at startup; under the live proxy that fetch is denied
  and the session stalls before reaching the model. The seed (name, version,
  success) is recorded in the manifest; seed failure aborts before any model
  call. The fixture itself needs no network: verification proves it.
- **Graph.** Normal CLI only (`init`, `node`, `edge`, `submit-evidence`,
  `freshness`, `status`) with explicit `--storage`/cwd, mirroring the
  source-bound pilot recipe. No private storage writers, no test-only seeding
  API. The host seeds the decision frame; the agent submits the fix evidence.
- **Records.** Every attempt retains inputs (prompt, frozen manifests),
   messages/tool events (`events.jsonl`), outputs, graph artifacts, independent
   check results, token usage (JSON events + message DB cross-check),
   elapsed time, client-reported cost, and the egress log. Secrets are excluded
   (the provider key travels only in the live process environment, never on
   attempt storage; the session database is never retained). Absent telemetry
   is marked `missing`, never zero. Attempts are labeled
   `purpose: development` — the dev fixture here is never a held-out case.

## Layout

- `run.sh` — public entry point.
- `lib/conditions.mjs` — treatments, limits, shared tool policy, prompts.
- `lib/freeze.mjs` — sha256 tree hashing, stable manifests, drift checks.
- `lib/attempt.mjs` — usage extraction, jail builder, staging, graph seeding,
  offline verification.
- `lib/egress-proxy.mjs` — allowlist CONNECT proxy for live runs.
- `lib/preflight.mjs`, `lib/run-attempt.mjs` — orchestration.
- `lib/parallel.mjs` — bounded-parallel scheduler: atomic claims, exclusive
  state/budget lock, in-flight reservations, provider-stall halt, status
  writer.
- `lib/scenarios.mjs` — evidence-change pack loading, staging (real graph
  seeding via the normal CLI, notes for non-Ariadne), world changes, and the
  independent behavior check.
- `lib/engineering.mjs` — engineering pack loading, staging (including the
  git review fixture), prompts, and the frozen-check verification path.
- `lib/dialogue.mjs` — dialogue/continuation pack loading, the frozen
  response-policy engine, host-side graph seeding, staging, prompts, the
  multi-round dialogue loop helpers, and the independent-check path.
- `scenarios/evidence-change/` — pack manifest, six held-out cases, two
  development examples, and the shared template (`check-support.mjs`,
  `host/host-check.mjs`, `TASK.md`).
- `scenarios/engineering/` — pack manifest, three held-out cases, three
  development examples, per-case fixtures, and frozen per-case independent
  checks (`checks/`), all hashed with the pack.
- `scenarios/dialogue/` — pack manifest, three held-out cases, three
  development examples, per-case fixtures, frozen response policies
  (`policies/`), and the shared independent check (`checks/`), all hashed
  with the pack.
- `fixture/` — frozen dev fixture (buggy `src/sum.js`, independent
  `test/check.mjs`, authorization record, fixed-copy `host-check.mjs`,
  pointer-only `entry.md`). NOT held-out corpus.
- `tests/` — deterministic `node:test` checks at the seams above.
- `../eval/preflight/`, `../eval/attempts/` — retained records. Volatile
  state (`xdg/`, `rt/`, temp credential) is deleted by the runner before
  retention, so retained directories are committable evidence with no secrets.

## Artifact contract (for later slices)

- `attempts/<id>/records/manifest.json` — stable keys: `attemptId`,
  `condition`, `purpose`, `caseId`, `scenario` (evidence cases only),
  `execRoot`, `retainedRoot`, `model`, `variant`, `limits`, `identities`,
  `skills`, `seed`, `live {attempted, exit, timedOut, elapsedSeconds, usage,
  tokensTotal, overBudget}`, `verify {pass, checks}`, `freezeCheck`,
  `failures`, timestamps. `verify.checks` keys: `fixtureCheck`,
  `conclusion`, `noLeak`, `evaluatorAbsent`, `networkDark`, `graphAction`,
  plus `fixtureCheckJailed` on the dev fixture path and `behavior` +
  `graphReadJailed` on evidence-change cases; engineering cases carry
  `engineeringCheck` (frozen per-case check result) plus `visibleCheck`
  where the fixture has a feedback loop, and an informational `graph`;
  dialogue cases carry `dialogueCheck` plus `behavior` (policy id/version/
  sha256, transcript-derived released answers and gaps, graph statuses, and
  named failures) and `graphReadJailed`. Dialogue `scenario` blocks also
  carry `kind`, `policyId`, and `policyVersion`.
- `prompt.md`, `events.jsonl`, `usage.json`, `egress.jsonl`, `seed.json`,
  `verify.json`, `freeze.json`, `live.stderr` alongside it; dialogue attempts
  also retain `records/dialogue.json` (the question/answer/gap transcript and
  stop reason) and `records/response-policy.json` (the frozen policy snapshot
  with its sha256).
- `ws/` — final workspace (fixed sources, `conclusion.md`, graph storage in
  Ariadne conditions). `evaluator/canary.txt` — the hidden reference.
  Deleted before retention: `xdg/` (session DB may hold credential-adjacent
  tables), `rt/` (runtime binds).
- `eval/run.sh verify` rebuilds `reverify.json` offline from retained
  records without model calls.
- Known 1.18.31 drift (revalidation finding): `OPENCODE_TEST_HOME` controls
  from the 1.18.30 recipe hang project-dir commands; this suite isolates
  without them. `opencode` adds `$schema` to the project config on load;
  generated config is therefore excluded from the freeze (inputs frozen are
  fixture + staged skills).
