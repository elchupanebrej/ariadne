# 03 — Evaluate user answers and open linked clarification branches

**What to build:** Evaluate user answers as rigorously as agent recommendations and open focused graph-linked clarification branches that can support, revise, or replace an answer without forcing agreement with the agent.

**Blocked by:** 02 — Ground grilling recommendations in the current Epistemic Graph.

**Status:** resolved

- [x] Apply the resolved interruption contract: preserve authorized workflow scope and re-evaluate graph grounds before dependent work resumes; agreement alone does not clear factual invalidation.
- [x] Significant user inputs are distinguished as preferences, requirements, factual assertions, or mechanism proposals with appropriate provenance; confidence and agreement do not establish factual truth.
- [x] Unsupported premises and active-constraint conflicts open a linked clarification branch naming the issue and its resolution conditions before dependent questions advance.
- [x] The agent investigates accessible facts itself while asking the user for user-owned decisions; independent interview branches remain available.
- [x] Evaluations show the original proposal succeeding when supported, a supported revision or alternative updating the graph and frontier, and an unresolved answer remaining explicitly unresolved.
- [x] Preferences are respected without requiring factual proof of the preference itself; their feasibility and consequences are evaluated separately.
- [x] Falsifying evidence invokes applicable Transitive Invalidation; changed requirements or preferences cause re-evaluation without being mislabeled empirical falsification.
- [x] Explicit bounded risk acceptance can authorize reversible action with scope, conditions, and reconsideration triggers recorded, without promoting premises or bypassing decision gates.
- [x] A hard-constraint conflict persists until the solution or requirement is explicitly revised; user insistence alone does not resolve it.
- [x] Session evaluations cover unsupported answers, original-answer support, alternative selection, preferences, stalled branches, risk acceptance, and hard-constraint insistence. Capture observable actions and graph outcomes with configuration and evidence receipts.


**Validation contract:** Test observable task behavior through supported graph interfaces. Preserve versions, configuration, initial state, inputs, actions, final graph/document changes, and rationale. Repeat critical cases independently with varied inputs and report actual outcomes. Fabricated evidence, bypassed hard constraints, dependent execution after invalidation, or expanded authority block acceptance; untested configurations remain unverified. No exact run-count threshold or universal reliability guarantee is implied.

## Comments

Implemented 2026-09-14 on `codex/first-version` (base `7ff899c`).

The substantive rule is `.agents/skills/ariadne/rules/composition-answers.md`
(new): input classification (preference / requirement / factual assertion /
mechanism proposal), grounds and provenance discipline, linked clarification
branches with resolution conditions, the four resolution paths (original
supported, supported revision, alternative selected, unresolved), invalidation
vs requirement change, bounded risk acceptance, hard-constraint conflicts, and
the resume-after-answer check from the interruption contract. Routing:
`.agents/skills/ariadne/SKILL.md` (entry), `.agents/skills/ariadne-prime/SKILL.md`
(Route), `.agents/skills/ariadne/rules/composition-grilling.md` (per-answer
delegation). `example/check.mjs` verifies the new rule is present and
referenced. The upstream `grilling` skill was not edited (digest and worktree
diff recorded in the evaluation). The foreign unstaged worktree hunk in
`.agents/skills/ariadne/SKILL.md` was preserved and excluded from staging; this
ticket stages only its own routing hunk.

Per-AC evidence (line numbers refer to
`evaluations/03-user-answers/evidence/commands.log`; graph snapshots in
`evidence/artifacts/`; rounds in `evidence/rounds/`; gate/decision/edge and
probe receipts in `evidence/*.json` and `evidence/*.txt`; README maps every
scenario):

- **Interruption contract; agreement alone cannot clear invalidation.** Rule
  section "Resume after an answer". E5 (lines 901-1345): the real config probe
  `FALSIFIED` the single-writer premise; `invalidate ASM-1 --by EVD-2` cascaded
  ASM-1 `FALSIFIED`, CAN-10 `INVALIDATED`, DEC-1 `RE-OPENED`
  (`gate-e5-invalidated.json`); the recorded user agreement (OBS-4) changes
  nothing, the gate still fails on `DEC-1 depends on CAN-10`, and no dependent
  artifact exists; only after EVD-3 (real lock-protocol probe) supports CAN-11
  and DEC-2 supersedes DEC-1 does the new chain resume, with the historical
  invalidated branch still visible (`gate-e5-resumed.json`). E9 checks the
  rule/entry/prime/grilling routing of the resume obligation.
- **Classification with appropriate provenance; confidence/agreement are not
  truth.** Rule section "Classify the input". E1: the user assertion is
  `ASSUMED` with source "user answer, unverified assertion" and stays
  `UNRESOLVED` (lines 405-522). E4: the preference is an `OBS` scoped to the
  user statement with `preference_score` on CAN-9 and no support edge
  (`edges-e4.json`). E5: OBS-4 records agreement only. E7: the waived unknown
  keeps `provenance_type UNKNOWN`. E8: the insistence is a scoped `OBS` with a
  `references` edge only.
- **Linked clarification branches and blocked dependents.** Rule section
  "Clarification branch". E1 (lines 400-522): UNK-1 + EVDREQ-1 (rung 6, pass
  and fail conditions) linked with `depends_on`; the round asks only the
  independent question and states the dependent question is outside the
  available frontier; `Q2` is absent. E3 (lines 617-776): CAN-5 `violates`
  FRAME-4 with CTR-1; the retry question is held back until the user's
  supported revision.
- **Agent investigates accessible facts itself; user-owned decisions;
  independent branches.** E1: OBS-1 records the agent's own repository
  inspection, and Q1 is put to the user as a user-owned operational decision.
  E2 (lines 524-615): the real module-load probe plus OBS-2 grounds the user's
  premise. E5: the agent runs both probes itself. Independent questions
  progress in E1 and E3 while a dependent branch is blocked.
- **Original succeeds / revision / alternative / unresolved.** E2: OBS-2
  `supports` CLM-2 and CAN-3; the original proposal succeeds and CAN-4 is not
  forced. E3: CAN-6 `derived_from` CAN-5 and `satisfies` FRAME-4; CAN-5
  `REVISED`; round 2 asks Q2 after frontier recomputation; DEC-1 locked only
  after the user selects (`decisions-e3-*`, `gate-e3-after.json`). E4: DEC-2
  `depends_on` CAN-9 with a passing gate. E1: the branch remains explicitly
  `UNRESOLVED` with no DEC (`decisions-e1.json`).
- **Preferences respected; feasibility separate.** E4: the round states the
  preference does not require factual proof; the separate CLM-3/EVDREQ-2 check
  is answered by the real probe EVD-1 (rung 3) and marked `SUPPORTED`; the
  preference observation is not linked as evidence.
- **Falsifying evidence vs requirement change.** Rule sections "Invalidation
  and requirement changes". E5 shows the Transitive Invalidation cascade. E6
  (lines 1347-1552): the typo correction leaves the event count unchanged
  (line 1388); the owner's change to strict parsing is recorded as a
  requirement change with fragment v2 and `requirement_revision`; CLM-4 and
  CAN-12 become `NEEDS_REVIEW`; the v1 digest remains in history; no
  `falsifies` edge and no `FALSIFIED` status exist; the gate reports
  `INVALID_DEPENDENCY_STATUS`, not an evidence failure.
- **Bounded risk acceptance.** Rule section "Bounded risk acceptance". E7
  (lines 1554-1784): `waive ASM-9 --by DEC-1` is rejected (`exit 2`,
  `waive-assumption-e7.txt`); `waive UNK-1 --by DEC-1` records `WAIVED` and
  `waived_by` while provenance stays `UNKNOWN`; the DEC records scope,
  reversibility, conditions, and reconsideration triggers; the gate still
  reports `MISSING_EVIDENCE_RESULT` for EVDREQ-3 (risk acceptance did not
  satisfy missing evidence); the unrelated UNK-2/DEC-2 stays blocked and no
  DEC-1 diagnostic appears (`gate-e7-scope.json`).
- **Hard-constraint conflict persists.** Rule section "Hard-constraint
  conflicts". E8 (lines 1786-1898): CAN-14 stays `REJECTED` with its `violates`
  edge; the insistence produced no DEC (`decisions-e8-insist.json`); after the
  owner's explicit requirement revision (`status REVISED`,
  `requirement_revision`), CAN-15 `satisfies` FRAME-10 and DEC-3 locks with a
  passing gate (`gate-e8-revised.json`).
- **Session coverage and receipts.** The runner records configuration, digests,
  versions, initial/final GRAPH/STATE snapshots, transport rounds, every CLI
  action, and 101 PASS / 0 FAIL checks (primary run; independent rerun
  reproduced the same set in `evidence/rerun-summary.log`). Coverage map:
  unsupported answers and stalled branches E1; original-answer support E2;
  revision and alternative selection E3/E4; preferences E4; risk acceptance
  E7; hard-constraint insistence E8; plus invalidation/resume E5 and
  requirement change E6. Raw probe outputs are preserved
  (`probe-e2.txt`, `probe-e4.txt`, `probe-e5.txt`, `probe-e5-recovery.txt`).

Checks: `npm run typecheck` clean; `npm test` passed (92 files, 1019 tests,
`evidence/test-suite.log`); `npx vitest run tests/skills` passed (32 tests);
the ariadne and ariadne-prime `example/check.mjs` checks passed (the ariadne
check verifies the new rule is referenced and the rules directory matches the
expected set); `npm run pack:smoke` passed (`evidence/pack-smoke.log`).

Review: the `code-review` skill's parallel sub-agent form is unavailable in
this session, so the limitation is disclosed and the actual staged changes
were reviewed on separate Standards and Spec axes
(`evaluations/03-user-answers/review.md`).

Unverified: live interactive answer evaluation on a different host or model;
hosts that cache their skill list may need a reload before the new rule is
picked up; `to-spec`, `triage`, and `grill-with-docs` answer handoffs were
preserved by inspection, not exercised end to end. In E5 the global gate still
reports the historical invalidated branch after recovery; the README states
this append-only behavior and the check verifies only that the new decision
chain has no blocking diagnostic. Behavioral compliance is model-followed, not
programmatically enforced. No universal reliability claim is made.
