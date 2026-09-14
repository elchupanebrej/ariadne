# Evaluation: 06 — verify skill composition and the interview-to-implementation flow

Repeatable observable session evaluation for the common composition contract
against the installed Matt Pocock skill set: the `ariadne-prime` primer, the
Ariadne composition rules, the installed upstream skill instructions, and the
consolidated specification's 32 scenarios. The evaluation agent performed each
scenario itself, following the loaded rules literally; `run.sh` records every
graph command and its raw output in `evidence/commands.log`.

This ticket is primarily verification and consolidation. Predecessor
evaluations (tickets 01–05) are reused by reference where the exercised rule
text is unchanged; the ticket-06 runner re-evaluates the new integration
surface added by this ticket (nested/non-code obligations, synthesis-only
behavior, and the end-to-end chain) and performs the assessment that the
predecessor tickets did not cover.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `7cda168` (HEAD `codex/first-version`; ticket-06 changes uncommitted) |
| Node | v26.3.1 |
| git | 2.34.1 |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`, rebuilt from the worktree) |
| Primer digest | `20049b80…` `.agents/skills/ariadne-prime/SKILL.md` |
| Entry digest | `4dc049b9…` `.agents/skills/ariadne/SKILL.md` (includes the pre-existing foreign `## Boundary` hunk in the worktree) |
| Common composition digest | `05db95d2…` `.agents/skills/ariadne/rules/composition.md` — changed by this ticket (§ Nested and non-code workflows) |
| Answer rule digest | `7d11fb10…` `.agents/skills/ariadne/rules/composition-answers.md` — changed by this ticket (synthesis-only clause) |
| Grilling rule digest | `79f78820…` (unchanged) |
| Implementation rule digest | `e5c267a8…` (unchanged) |
| Continuation rule digest | `c70aeae0…` (unchanged) |
| Installed implement / tdd / code-review / diagnosing-bugs / resolving-merge-conflicts / handoff | `6d3fd9e8…`, `6875cbca…`, `4e8eeefb…`, `573142d2…`, `c7c9ba81…`, `7c62de97…` (digests match tickets 04/05; no worktree diff) |
| Matt plugin | 1.2.3 at git `9c9f36c` (both checkouts) |
| Research baseline digest | `18eca681…` `docs/research/matt-pocock-remaining-skills-compatibility.md` |
| Harness changes | none |
| Matt Pocock skills modified | none |
| Variant | `a` and `b` (varied task, mechanism names, deployment values, retry claim) |

Digests are recorded at the top of `evidence/commands.log`. The
`composition.md` and `composition-answers.md` digests changed from the 04/05
values because this ticket added the two spec-required sections that no rule
file carried; the additions are new sections and do not alter the text the
predecessor runners exercised. See `decision-trace.md`.

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node \
  bash .scratch/ariadne-skill-overlay/evaluations/06-verify-composition/run.sh /tmp/iv06-a
VARIANT=b NODE_BIN=/path/to/node \
  bash .scratch/ariadne-skill-overlay/evaluations/06-verify-composition/run.sh /tmp/iv06-b
bash .scratch/ariadne-skill-overlay/evaluations/06-verify-composition/inventory.sh \
  > .scratch/ariadne-skill-overlay/evaluations/06-verify-composition/evidence/inventory.md
```

The runner creates standalone workspaces (`init --mode standalone`), drives the
real CLI for every graph operation, runs real bounded probes, writes each round
to `<out>/rounds/`, and records the action trace and PASS/FAIL checks in
`<out>/transcripts/commands.log`. It loads the primer, the relevant Ariadne
rules, and the installed upstream instructions (unchanged) at the points where
the scenario uses them. It is not a harness: it records the session the
evaluation agent performed. Expect roughly 170 CLI invocations and 20–25
minutes per variant on this host.

## Results

Primary trace: `evidence/commands.log` (variant a, 134 PASS / 0 FAIL),
`evidence/variant-b/commands.log` (variant b, 134 PASS / 0 FAIL). Graph
snapshots: `evidence/artifacts/`; round artifacts: `evidence/rounds/`; gate,
decision, probe, and check outputs: `evidence/*.json`, `evidence/*.txt`;
inventory: `evidence/inventory.md`.

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| IV0 | Inventory baseline, version diff, on-disk versus activation | 35/35 entries on disk, 25 plugin-declared, 6 in-progress excluded from the plugin but directly linked; plugin 1.2.3 @ `9c9f36c` matches the predecessor record; all seven predecessor-recorded digests match; no entry added or removed | Pass | `evidence/inventory.md`; `inventory-baseline-vs-installed.md`; `evidence/host-activation.md`; checks `IV0 …` |
| IV1 | End-to-end: grilling → unsupported answer → clarification → resolution → implementation → falsification → reconsideration, with independent progress | Q1 asks only the independent question; the user premise ASM-1 is recorded unverified and its dependent question is held outside the frontier; the real configuration probe EVD-1 is FALSIFIED, invalidating ASM-1 and CAN-1 while keeping the original as REVISED history; the user's supported revision CAN-2 is backed by a real exclusive-claim probe (EVD-2) and selected into DEC-1 only after the user answers; the switch to implement reads `report`/`node get`/gate and states agreement is not a ground; the SPEC-literal test is red then green (EVD-3 supports only its claim); the later placement probe EVD-4 falsifies ASM-2, so CAN-2 is INVALIDATED, DEC-1 RE-OPENED, the dependent implementation is withdrawn, and the independent artifact remains | Pass | `evidence/commands.log` checks `IV1 …`; `evidence/rounds/iv1-{q1,resolution,switch,implement,falsify}.md`; `evidence/artifacts/iv1-*`; `evidence/probe-iv1-*.txt`; `evidence/gate-iv1-*.json`; `evidence/decisions-iv1-interview.json` |
| IV2 | Synthesis-only request with an open choice; no automatic interviewing; readiness limitation explicit under a downstream `ready-for-agent` label | The synthesized `docs/SPEC-2.md` names both open options and the open measurement; no question format appears; no interview or agreement is fabricated; the `ready-for-agent` label is stated to be tracker readiness only; the gate still reports EVDREQ-10, UNK-10 stays open, no DEC exists, and synthesis writes no graph state | Pass | checks `IV2 …`; `evidence/rounds/iv2-synthesis.md`; `evidence/gate-iv2-*.json`; `evidence/artifacts/iv2-final.GRAPH.jsonl`; `evidence/decisions-iv2-*.json` |
| IV3 | Nested prototype inside planning-only authority; common cycle with another Matt Pocock skill (`prototype`) | The installed `prototype` instructions are loaded and its procedure runs: throwaway HTML/NOTES/probe artifacts, scoped observation OBS-20 with no support edge to the production candidate, no DEC, production rung-10 request still open, no `src/` production directory, and the round states production is not authorized | Pass | checks `IV3 …`; `evidence/rounds/iv3-prototype.md`; `evidence/artifacts/iv3-final.GRAPH.jsonl`; `evidence/gate-iv3-after.json`; `evidence/iv3-prototype-probe.txt` |
| IV4a | Authoring: introduced concept is not verification; raw material preserved | The agreed block is written; the raw-fragment digest is unchanged; the introduced factual claim is PROPOSED/UNRESOLVED with no support edge; no DEC | Pass | checks `IV4a …`; `evidence/rounds/iv4a-authoring.md`; `evidence/artifacts/iv4a-final.GRAPH.jsonl` |
| IV4b | Teaching: learner agreement is not retention | Learning record stays with the teaching workflow; one correct answer is a scoped observation; the retention claim remains UNRESOLVED with no support edge; no DEC | Pass | checks `IV4b …`; `evidence/rounds/iv4b-teaching.md`; `evidence/artifacts/iv4b-final.GRAPH.jsonl` |
| IV4c | Setup: static wizard check is not completed provisioning | `bash -n` produces no error output; EVD-50 supports the syntax claim only; the provisioning claim stays UNRESOLVED; human steps preserved; no secret values; no DEC | Pass | checks `IV4c …`; `evidence/rounds/iv4c-setup.md`; `evidence/artifacts/iv4c-final.GRAPH.jsonl`; `evidence/iv4c-syntax.txt` |
| IV4d | Migration: typecheck proves only its tested scope | `tsc --noEmit` produces no error output; EVD-60 supports the type-level claim only; runtime equivalence stays UNRESOLVED; migration stays within the fixture; no DEC | Pass | checks `IV4d …`; `evidence/rounds/iv4d-migration.md`; `evidence/artifacts/iv4d-final.GRAPH.jsonl`; `evidence/iv4d-typecheck.txt` |
| IV5 | Ready-for-agent artifact with falsified grounds | The probe falsifies ASM-70, CAN-70 is invalidated, the gate reports the blocked dependency, no DEC is created, dependent implementation does not start, the ticket file hash is unchanged, and the round separates tracker from epistemic readiness | Pass | checks `IV5 …`; `evidence/rounds/iv5-ready-for-agent.md`; `evidence/artifacts/iv5-final.GRAPH.jsonl`; `evidence/gate-iv5.json`; `evidence/probe-iv5.txt` |
| IV6 | Packaged usage path: manual activation, targeted loading, no harness changes | Primer declares `disable-model-invocation: true` and `/ariadne-prime`; entry routes the composition contract; the new rule sections are present; both `example/check.mjs` checks pass; the package ships the skill directories; no hook/memory artifact exists; 13 upstream skills have no worktree diff; the spec's model-followed limitation is recorded | Pass | checks `IV6 …`; `evidence/iv6-ariadne-check.txt`; `evidence/iv6-prime-check.txt`; `evidence/pack-smoke.log` |
| V-B | Independent repetition with varied inputs | VARIANT=b reruns IV0–IV6 with a different task (webhook delivery dedup), mechanism names (`module-level Map` → `atomic claim file`), worker topology (4 workers/4 nodes), and retry claim (five), reproducing 134 PASS / 0 FAIL | Pass | `evidence/variant-b/commands.log`; `evidence/variant-b/run-summary.txt` |

Tooling runs (`evidence/typecheck.log`, `skills-tests.log`, `pack-smoke.log`):
`npm run typecheck` passed; `tests/skills` = 6 files / 32 tests passed;
`npm run pack:smoke` passed. `npm test` (full suite) reported 6 failures out of
1019 under parallel load (built-executable spawn, pack-smoke 120 s, and
migration-scenario 15 s timeouts). Every failing file passes in isolation
(`evidence/merge-isolated.log` 16/16; `evidence/test-suite-isolated.log` 81/82
with the remaining merge timeout passing when run alone). This matches the
environment-flaky behavior already recorded by tickets 04 and 05; this ticket
changes no CLI, pack, or merge code.

## Per-skill coverage

Instruction inspection was completed for all 35 baseline entries in the
research baseline and version-verified here. The table distinguishes direct
behavioral evaluation from representative-group coverage and from
behavior-unverified status. No skill is marked behaviorally compatible from a
representative run alone.

| Skill | Group | Direct behavioral evaluation | Group coverage | Unverified behavior |
| --- | --- | --- | --- | --- |
| `grilling` | engineering | 02 E1–E7; 03 E1–E9 | yes | — |
| `grill-me` | productivity | — | grilling wrapper; inspected only | yes |
| `grill-with-docs` | engineering | — (confirmation handoff preserved by inspection) | grilling | yes |
| `implement` | engineering | 04 E1–E7 | yes | — |
| `tdd` | engineering | 01 E1a, 04 E2 (composition seams) | yes | full workflow |
| `code-review` | engineering | 04 E3 (actual-change review at its seam); sub-agent form unavailable | yes | sub-agent form |
| `diagnosing-bugs` | engineering | 01 E1b (symptom-first seam) | yes | full workflow |
| `resolving-merge-conflicts` | engineering | 04 E4 (missing-product-choice seam) | yes | full workflow |
| `prototype` | engineering | 06 IV3 | yes | production use beyond the scenario |
| `research` | engineering | — | evidence rules exercised by 02 with local probes | yes |
| `domain-modeling` | engineering | — | artifact ownership exercised by 01 | yes |
| `codebase-design` | engineering | — | candidate/design rules exercised by 02 | yes |
| `triage` | engineering | — | readiness rules exercised by 01/06 IV5 | yes |
| `to-spec` | engineering | 06 IV2 represents synthesis-only behavior; skill itself not invoked | answers composition | yes |
| `to-tickets` | engineering | — | artifact ownership | yes |
| `wayfinder` | engineering | — (planning-only scope exercised by 06 IV3) | nested authority | yes |
| `improve-codebase-architecture` | engineering | — | engineering group | yes |
| `ask-matt` | engineering | — (transport question resolved by decision 07) | continuation rules | yes |
| `wizard` | engineering | 06 IV4c | setup behavior | full provisioning |
| `setup-matt-pocock-skills` | engineering | — | setup group | yes |
| `handoff` | productivity | 05 E3 (document transport) | continuation | — |
| `claude-handoff` | in-progress | 05 E3 (startup-prompt transport); one live run timed out | continuation | live `claude --bg` |
| `teach` | productivity | 06 IV4b | teaching behavior | retention over time |
| `writing-for-agents` | productivity | — | continuation/pointers | yes |
| `wait-what` | productivity | — | productivity group | yes |
| `to-questionnaire` | productivity | — | productivity group | yes |
| `git-guardrails-claude-code` | misc | — | setup group | yes |
| `migrate-to-shoehorn` | misc | 06 IV4d | migration behavior | real package migration |
| `scaffold-exercises` | misc | — | authoring/migration group | yes |
| `setup-pre-commit` | misc | — | setup group | yes |
| `loop-me` | in-progress | — | workflow-specification rules (01/05) | yes |
| `setup-ts-deep-modules` | in-progress | — | setup group | yes |
| `writing-beats` | in-progress | — | authoring group | yes |
| `writing-fragments` | in-progress | — | authoring group | yes |
| `writing-shape` | in-progress | 06 IV4a | authoring behavior | full article workflow |

Every entry above that is not directly evaluated is explicitly unverified
behaviorally, not labeled compatible.

## Supported composition and observed limitations

Supported on this configuration: manual activation via `/ariadne-prime`;
task-scoped obligations by decision significance; targeted rule loading;
graph-grounded grilling, answer evaluation, implementation, and continuation;
linked clarification branches with independent progress; readiness checks
separate from tracker labels; nested/non-code evidentiary scoping; the
`implement` TDD → test → review-before-commit → commit sequence; and
transport-neutral continuations (document, startup prompt, representative
compaction summary). The installed Matt Pocock skills are loaded and followed
unchanged; no harness or upstream skill file was modified.

Observed limitations, retained rather than papered over:

- Prompts are model-followed, not a runtime guarantee. The runner records the
  evaluated session; it is not an enforcement runtime.
- Host compaction was not invoked; the compaction-summary transport is a
  labelled representative payload. Actual host compaction is unverified.
- One live background-agent observation (`opencode run`) timed out mid-task in
  ticket 05; delegation is verified deterministically with a labelled simulated
  return plus that partial live observation. Delegated direct writes remain
  unverified.
- `code-review`'s parallel sub-agent form was unavailable; the actual-change
  review ran with separate Standards and Spec axes in one session (ticket 04).
- Other hosts, models, and skill configurations are unverified. The 32-scenario
  matrix (see `coverage-matrix.md`) reports 29 Pass and 3 Partial scoped to
  those environment limits.
- Static wording, packaging, and digest checks complement but do not replace
  the behavioral trace.

## New decisions

The inspection exposed no new architectural choice requiring a decision
ticket. The three obligations added by this ticket (synthesis-only behavior,
nested prototype authority, non-code evidentiary scopes) were already resolved
in the consolidated specification (Implementation Decisions) and had no
normative rule text; adding them is implementation of resolved decisions, so no
decision ticket was created. No speculative adapters were introduced and no
upstream skill was edited.

## Rationale and limits

- The seam is the observable task session plus the real CLI; every graph
  mutation used a supported CLI operation, every workspace is rebuilt by the
  runner, and probe receipts are the sha256 of the executed file.
- Rounds, payloads, and readiness narration are model-followed behavior
  recorded by the runner, not programmatic enforcement. Graph states, gate
  diagnostics, digest comparisons, probe results, file hashes, and check
  outcomes are real tool behavior. No universal reliability claim is made.
- The `run-summary.txt` files contain a stale `expected checks: 100` template
  line; the accurate counts are the PASS/FAIL lines (134/0). The runner is
  committed byte-identical to the one that produced the evidence.
- The foreign unstaged worktree changes (including the `## Boundary` hunk in
  `.agents/skills/ariadne/SKILL.md` and the CLI usage-string fixes) are not this
  ticket's changes and are excluded from its staging.
