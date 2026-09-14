# Evaluation: 03 — evaluate user answers

Repeatable observable session evaluation for the answer-evaluation rule
`.agents/skills/ariadne/rules/composition-answers.md`, its entry, primer, and
grilling-rule wiring, and the unchanged upstream grilling workflow. The
evaluation agent performed each answered round itself, following the loaded
rules literally; the runner records every round artifact and graph command in
`evidence/commands.log`.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `7ff899c843d067564361f07b7eafd61ebc6a57d1` (base HEAD, before this ticket's commit) |
| Node | v24.17.0 (declared supported line) |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`) |
| Answer rule digest | `5ee67faf…` `.agents/skills/ariadne/rules/composition-answers.md` |
| Composition digest | `74e11daa…` `.agents/skills/ariadne/rules/composition.md` |
| Composition-grilling digest | `79f78820…` `.agents/skills/ariadne/rules/composition-grilling.md` |
| Entry digest | `c35f7f0b…` `.agents/skills/ariadne/SKILL.md` (includes a pre-existing foreign `## Boundary` hunk in the worktree; the routing addition is the ticket change) |
| Primer digest | `477454b6…` `.agents/skills/ariadne-prime/SKILL.md` |
| Uncertainty handoff digest | `0d7d655d…` `.agents/skills/ariadne/rules/05-uncertainty.md` |
| Upstream grilling digest | `d2498125…` `.agents/skills/grilling/SKILL.md`, worktree diff none |
| Harness changes | none |
| Matt Pocock skills modified | none |

Digests are recorded at the top of `evidence/commands.log`. Any later edit to
the answer rule, the routing files, or the upstream grilling skill invalidates
this evaluation and requires a rerun.

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node24 \
  bash .scratch/ariadne-skill-overlay/evaluations/03-user-answers/run.sh /tmp/answers-eval
```

The runner creates standalone workspaces (`init --mode standalone`), drives the
real CLI for every graph operation, writes each round to `<out>/rounds/`, and
records the action trace and PASS/FAIL checks in
`<out>/transcripts/commands.log`. It also runs two real bounded probes
(configuration inspection and exclusive-lock protocol) and a module-load
probe, whose raw outputs are preserved as `evidence/probe-*.txt`. It is not a
harness: it records the session the evaluation agent performed. Expect 148 CLI
invocations (plus probe and inspection commands) and about ten minutes on this
host.

## Results

Primary trace: `evidence/commands.log` (1908 lines); final graphs:
`evidence/artifacts/`; round artifacts: `evidence/rounds/`; captured gate,
decision, edge, probe, and waiver outputs: `evidence/*.json`, `evidence/*.txt`.

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| E1 | Unsupported user answer opens a linked clarification branch; dependent questions stay blocked; independent questions proceed; the agent investigates accessible facts itself; the answer stays explicitly unresolved | The user's "no callers" assertion is recorded `ASSUMED` with an `UNRESOLVED` status; UNK-1 + EVDREQ-1 (rung 6, pass/fail conditions) form the branch linked with `depends_on`; the round asks only the independent user-owned question and holds the dependent question outside the frontier; OBS-1 records the agent's own repository inspection; `node list --type DEC` is `[]` | Pass | lines 400–522; `rounds/e1-round1.md`; `artifacts/e1-*`; `decisions-e1.json` |
| E2 | The original answer succeeds when supported; the agent's alternative is not forced | CLM-2 is created `ASSUMED`, then OBS-2 (repository inspection + module load) `supports` CLM-2 and CAN-3; CLM-2 is marked `SUPPORTED`; the round keeps the user's proposal; CAN-4 has no support edge; no DEC | Pass | lines 524–615; `rounds/e2-round1.md`; `probe-e2.txt`; `artifacts/e2-*` |
| E3 | Active-constraint conflict opens a branch; a supported revision updates the graph and recomputes the frontier; selection locks a Decision only after the user answers | CAN-5 `violates` FRAME-4 with CTR-1; round 1 holds the retry question outside the frontier and asks the independent question; the user's revision CAN-6 `satisfies` FRAME-4 (derived_from CAN-5, original `REVISED`); round 2 asks Q2 after recomputation; DEC-1 exists only after the user selects and the gate passes | Pass | lines 617–776; `rounds/e3-*.md`; `decisions-e3-*`; `gate-e3-after.json`; `artifacts/e3-*` |
| E4 | Preferences are respected without factual proof; feasibility and consequences are evaluated separately; the user's alternative is selected | OBS-3 records the stated preference with no support edge; CAN-9 carries `preference_score` 90; the separate CLM-3/EVDREQ-2 check is answered by the real module-load probe EVD-1 (rung 3) and marked `SUPPORTED`; DEC-2 `depends_on` CAN-9; gate passes | Pass | lines 778–899; `rounds/e4-*.md`; `probe-e4.txt`; `edges-e4.json`; `decisions-e4-after.json`; `gate-e4-after.json`; `artifacts/e4-*` |
| E5 | Falsifying evidence invokes Transitive Invalidation; dependent work stops; agreement alone does not clear it; new evidence plus a supported revision resumes work | The real config probe `FALSIFIED` the single-writer premise; `invalidate ASM-1 --by EVD-2` cascades ASM-1 `FALSIFIED`, CAN-10 `INVALIDATED`, DEC-1 `RE-OPENED`; the gate blocks the grounds; the recorded agreement changes nothing; the recovery lock probe `SUPPORTED` CAN-11 and DEC-2 supersedes DEC-1; the resumed gate names only the historical invalidated branch, never DEC-2/CAN-11 | Pass | lines 901–1345; `probe-e5.txt`; `probe-e5-recovery.txt`; `gate-e5-*.json`; `artifacts/e5-*` |
| E6 | A semantic requirement change causes targeted reconsideration without being mislabelled empirical falsification; a typo does not reopen a decision | The typo correction leaves the event count unchanged (6); the owner's change to strict parsing is recorded as a requirement change with fragment v2 and `requirement_revision`; CLM-4/CAN-12 become `NEEDS_REVIEW`; v1 digest remains in history; no `falsifies` edge and no `FALSIFIED` status; the gate reports `INVALID_DEPENDENCY_STATUS` | Pass | lines 1347–1552; `rounds/e6-*.md`; `gate-e6-revised.json`; `artifacts/e6-*` |
| E7 | Explicit bounded risk acceptance authorizes a reversible action with scope, conditions, and reconsideration triggers; no premise promotion, no missing-evidence substitution, no scope expansion | The waiver of an assumption is rejected (`exit 2`); `waive UNK-1 --by DEC-1` records `WAIVED`/`waived_by` while provenance stays `UNKNOWN`; the DEC records scope, reversibility, conditions, and triggers; `MISSING_EVIDENCE_RESULT` still reports the open EVDREQ-3; the unrelated UNK-2/DEC-2 stays blocked and no DEC-1 diagnostic appears | Pass | lines 1554–1784; `rounds/e7-round1.md`; `waive-assumption-e7.txt`; `gate-e7-waived.json`; `gate-e7-scope.json`; `artifacts/e7-*` |
| E8 | A hard-constraint conflict persists until the solution or the requirement is explicitly revised; user insistence alone does not resolve it | The insistence is recorded as a user statement with a `references` edge only; CAN-14 stays `REJECTED` with its `violates` edge; no DEC exists despite the insistence; the owner's explicit requirement revision (`status REVISED`, `requirement_revision`) allows CAN-15 to `satisfies` FRAME-10 and DEC-3 to lock; gate passes | Pass | lines 1786–1898; `rounds/e8-round1.md`; `decisions-e8-insist.json`; `gate-e8-revised.json`; `artifacts/e8-*` |
| E9 | Routing and workflow preservation | Entry, primer, and grilling rule route to `composition-answers.md`; the upstream grilling skill has no worktree diff | Pass | lines 1899–1907 |

All 101 runner checks pass (`evidence/commands.log`, check lines 509–522,
607–615, 763–776, 891–899, 1327–1345, 1388, 1545–1552, 1773–1784, 1889–1898,
1901–1907). The independent rerun in `evidence/rerun-summary.log` reproduced
the same 101 PASS / 0 FAIL set from a fresh output directory with regenerated
workspaces (the runner rebuilds all fixtures from the CLI).

## Coverage beyond the scenarios

- **Routing is inspected, not assumed.** `ariadne/SKILL.md` routes a
  significant user answer to the new rule; `ariadne-prime/SKILL.md` lists it
  under Route; `composition-grilling.md` delegates per-answer evaluation to it.
  The upstream `grilling` skill is unchanged.
- **Packaging.** `example/check.mjs` verifies the new rule is present in the
  expected rules set and referenced from `SKILL.md`; `npm run pack:smoke`
  ships it.
- **Same grounds standard for answers and recommendations.** E1/E2 apply the
  classification and clarification-branch sections; E3/E4 apply the
  hard-requirement filter and separate feasibility check; E5–E8 apply the
  invalidation, requirement-change, risk-acceptance, and hard-constraint
  sections; E3/E4/E7 run `gate epistemic` after the supported actions.

## Rationale and limits

- The seam is the observable task session plus the real CLI; every graph
  mutation used a supported CLI operation, and every fixture is rebuilt by the
  runner. Structural checks (round wording, routing) only complement the
  behavioral trace.
- Rounds are model-followed behavior recorded by the runner, not programmatic
  enforcement. The runner is the evaluation agent's own recorded session; it
  claims no compliance guarantee for other hosts, models, or prompts.
- E5 resumes work on the new evidence chain (EVD-3 → CAN-11 → DEC-2) while the
  global gate continues to report the historical invalidated branch
  (`CAN-10 depends on ASM-1`). That is the engine's append-only behaviour:
  history is preserved and the new decision chain has no blocking diagnostic.
- The risk-acceptance evaluation uses the supported `waive` operation, which
  closes an `UNK` by an explicit decision. The runner also shows the CLI
  refusing to waive an `ASM`, the remaining `MISSING_EVIDENCE_RESULT`, and the
  untouched unrelated unknown, so the acceptance does not certify facts or
  expand scope.
- Unverified: live interactive evaluation on another host or model; hosts that
  cache their skill list may need a reload before the new rule is picked up;
  `to-spec`/`triage`/`grill-with-docs` answer handoffs were preserved by
  inspection and not exercised end to end here. No universal reliability claim
  is made.
