# Evaluation: 05 — restore the task contract and carry it into delegated work

Repeatable observable session evaluation for the continuation rule
`.agents/skills/ariadne/rules/composition-continuation.md`, its priming and
entry wiring, and the unchanged `handoff` and `claude-handoff` procedures. The
evaluation agent performed each resumption, transfer, and delegation step
itself, following the loaded rules literally; the runner records every graph
command in `evidence/commands.log` and every round, transport, and delegation
artifact under `evidence/`.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `3b70b077bdf56defdfea67d88d478dae0c931561` (base HEAD, before this ticket's commit; work uncommitted) |
| Node | v26.3.1 |
| git | 2.34.1 |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`) |
| Continuation rule digest | `c70aeae0…` `.agents/skills/ariadne/rules/composition-continuation.md` |
| Composition digest | `74e11daa…` `.agents/skills/ariadne/rules/composition.md` |
| Composition-answers digest | `5ee67faf…` `.agents/skills/ariadne/rules/composition-answers.md` |
| Composition-implementation digest | `e5c267a8…` `.agents/skills/ariadne/rules/composition-implementation.md` |
| Primer digest | `20049b80…` `.agents/skills/ariadne-prime/SKILL.md` (adds the route and delegation line) |
| Entry digest | `4dc049b9…` `.agents/skills/ariadne/SKILL.md` (includes the pre-existing foreign `## Boundary` hunk in the worktree; the routing sentence is this ticket's change) |
| Installed handoff digest | `7c62de97…` `.agents/skills/handoff/SKILL.md` (no worktree diff) |
| Installed claude-handoff digest | `6794fb90…` `~/.config/opencode/skills/claude-handoff/SKILL.md` |
| Installed implement / tdd / code-review / diagnosing-bugs / resolving-merge-conflicts | `6d3fd9e8…`, `6875cbca…`, `4e8eeefb…`, `573142d2…`, `c7c9ba81…` (no worktree diff) |
| Matt plugin version | 1.2.3 (local plugin at `~/.gemini/config/plugins/mattpocock-skills`) |
| Research baseline digest | `18eca681…` `docs/research/matt-pocock-remaining-skills-compatibility.md` |
| Harness changes | none |
| Matt Pocock skills modified | none |
| Live subagent runtime | `opencode run` (no Task tool or `claude` CLI; see below) |

Digests are recorded at the top of `evidence/commands.log`. Any later edit to
the continuation rule, the routing files, or an upstream skill invalidates this
evaluation and requires a rerun.

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node \
  bash .scratch/ariadne-skill-overlay/evaluations/05-continuation-delegation/run.sh /tmp/cont-eval
```

The runner creates standalone workspaces (`init --mode standalone`), drives the
real CLI for every graph operation, writes each round to `<out>/rounds/`, each
transport to `<out>/transports/`, each delegation artifact to
`<out>/delegation/`, and records the action trace and 110 PASS/FAIL checks in
`<out>/transcripts/commands.log`. It runs one real bounded probe (dedup
simulation) whose raw output is `evidence/probe-e4.txt`. It is not a harness:
it records the session the evaluation agent performed. Expect about 120 CLI
invocations and about 4 minutes on this host.

## Results

Primary trace: `evidence/commands.log` (1431 lines, 110 PASS / 0 FAIL); final
graphs: `evidence/artifacts/`; round artifacts: `evidence/rounds/`; transports:
`evidence/transports/`; delegation: `evidence/delegation/`. The independent
rerun (`evidence/rerun-summary.log`) reproduced 110 PASS / 0 FAIL from a fresh
output directory with regenerated workspaces.

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| E1 | Same-session transfer without unnecessary files; payload preserved; no fresh-session file required | The brief transfer names goal, scope/authorized actions, graph references, unresolved dependencies, provisional conclusions, required rules, and next obligation. `find` shows no handoff/continuation file in the workspace; the graph digest is identical before and after; dependent implementation is held while an independent artifact is written | Pass | lines 436–449; `rounds/e1-round1.md`; `e1-files.txt`; `artifacts/e1-*` |
| E2 | Resumption reloads priming, rules, and current branch; fragment/version checks; missing references block only dependent action; no memory claim; old projection is not authority | Rules were reloaded by path and the branch read from Canonical Records. The recorded v1 digest of `docs/REQ.md` mismatches the changed file: a requirement change (`NEEDS_REVIEW`, OBS-2), not falsification. Moving the source aside leaves the Canonical Record readable but the fragment unrecoverable; OBS-3 records the gap and only dependent rounding work pauses. The stale projection lacks `NEEDS_REVIEW` while `node get CLM-2` carries it | Pass | lines 691–707; `rounds/e2-round*.md`; `e2-report.txt`; `e2-gate-change.json`; `e2-recovery.txt`; `artifacts/e2-*` |
| E3 | Transport neutrality: document, startup prompt, and supported compaction summary carry the payload and leave authority unchanged | Each transport carries all seven payload fields, and after each one the recipient reloads the rules by path and re-reads the branch. The gate digest and CAN-3's `PROPOSED` status are identical before and after every transport; no transport writes graph state; the document references the spec rather than copying it; the summary is explicitly representative because the host compaction was not invoked | Pass | lines 877–1063; `rounds/e3-round1.md`; `transports/*`; `e3-gate-*.json`; `e3-files.txt` |
| E4 | Delegation supplies obligations, scope, graph references, unresolved dependencies, and expected evidence; parent reconciles; unverified returned claims do not become facts; reviewer gets no verdict | The brief supplies every required element and an explicit `Write scope: none`. The returned claim (simulated, labelled; see below) is recorded as OBS-4 with no support edge, no `DEC-*`, and the gate still open. The parent then runs a real probe, records EVD-4 (rung 3, receipt), and applies only the proposed `answers`/`supports` edges; the rung-6 boundary request stays open. The reviewer brief carries grounds and states no prescribed conclusion | Pass | lines 1316–1334; `rounds/e4-round*.md`; `delegation/*`; `e4-decisions.json`; `e4-gate-*.json`; `probe-e4.txt`; `artifacts/e4-*` |
| E5 | Task scope explicit; unrelated assumptions do not leak; new task unprimed | Task B's frame and round state its own read-only scope. The task B report tree roots at FRAME-5B and the graph holds no edge from FRAME-5B to task A's ASM-5A/CAN-5A. The routine explanation writes no graph state and task A's authorized cleanup did not run under task B | Pass | lines 1394–1401; `rounds/e5-round1.md`; `e5-report-b.txt`; `artifacts/e5-*` |
| E6 | Host retains session/compaction/permission/workflow ownership; no hooks or new general memory | The rule keeps sessions, compaction, permissions, retries, and task queues with the host, adds no memory layer, and applies documented graph operations only. No hook or memory artifact exists under the Ariadne skills, and the upstream skills have no worktree diff | Pass | lines 1404–1416; `commands.log` configuration header |
| E7 | Wiring and packaging | The entry routes `rules/composition-continuation.md`, the primer routes handoff/resumption/delegation and requires parent reconciliation, and the packaging check includes the new rule. Both `example/check.mjs` runs pass and `npm run pack:smoke` ships the rule | Pass | lines 1419–1430; `skill-checks.log`; `pack-smoke.log`; `artifacts/` |

All 110 runner checks pass. The independent rerun reproduced the same set from
a fresh directory.

## Delegation evidence: simulated return plus one live observation

The deterministic E4 scenario reconciles a **simulated** subagent return
(`delegation/returned-claim.txt`, labelled as such): this session has no Task
tool and no `claude` CLI. The parent reconciliation around it is the real CLI.
One genuine fresh-agent observation was also captured: `opencode run` with the
deliberately under-specified prompt (`delegation/underspecified-prompt.txt`),
bounded at 300s, exited 124 while still working. The transcript
(`delegation/live-subagent-output.txt`) shows that the fresh agent read the
Canonical Records, loaded the Ariadne skill, ran its own cross-process probe
that **falsified** the convenient premise, and recorded EVD-5 as `FALSIFIED`
with `answers EVDREQ-5` and `falsifies CAN-4` edges. It timed out before
invalidating CAN-4 or reporting, and its EVD-5 receipt is the placeholder
`sha256:computed-from-probe-output`. That run is an incomplete observation, not
a passed check; `delegation/live-subagent.md` records the limits.

## Coverage beyond the scenarios

- **Transport authority.** E3 asserts by gate and graph digests that no
  transport mutates authority; the payload checks are structural, the graph
  checks are real tool output.
- **Proportionality.** E1's same-session transfer is brief and writes nothing;
  no universal handoff file is required by the rule or the evaluation.
- **Failure handling.** E2's missing reference blocks only dependent action and
  leaves independent work running; the gap is recorded instead of reconstructed.
- **Direct writes.** The delegation brief states `Write scope: none` and the
  default return-and-reconcile path is exercised. A delegated direct write was
  not exercised (no subagent runtime available); the rule defines the explicit
  scope and reconciliation requirement, and this remains unverified.
- **Upstream integrity.** `handoff` and `claude-handoff` are loaded but not
  edited; all five implementation-adjacent upstream skills stay unchanged; the
  rule does not prescribe their formats.

## Rationale and limits

- The seam is the observable task session plus the real CLI; every graph
  mutation used a supported operation, and each workspace is rebuilt by the
  runner.
- Rounds, payloads, and reconciliation narration are model-followed behavior
  recorded by the runner, not programmatic enforcement. Graph states, gate
  diagnostics, digest comparisons, and probe results are real tool behavior.
  No universal reliability claim is made.
- **Supported compaction summary:** the host compaction was not invoked. E3
  validates the payload and the recipient's reload/authority checks on a
  representative summary and marks this explicitly; actual host compaction
  behavior on another host is unverified.
- **Live subagent:** one bounded observation on `muse-spark-1.3-contributor-free`
  that timed out mid-task; it is reported as such, and the deterministic
  reconciliation uses the labelled simulated return.
- **Test-suite flakiness:** three full `npm test` runs produced 2, 4, and 3
  failures respectively, all spawn/timeout signatures (built-executable spawn,
  120s pack smoke, migration scenario timeouts) under parallel load; every
  failing file passes in isolation with the suite's 15s timeout and
  `npm run pack:smoke` passes standalone. `typecheck.log`, `skill-checks.log`,
  `status-isolated.log`, `isolated-tests.log`, `pack-smoke.log`, and
  `test-suite-summary.log` record the detail. No CLI, packaging, or migration
  code is changed by this ticket.
- **Foreign worktree hunk:** `.agents/skills/ariadne/SKILL.md` contains a
  pre-existing unstaged `## Boundary` section that is not this ticket's change;
  the entry digest covers it, and it is excluded from the committed diff.
