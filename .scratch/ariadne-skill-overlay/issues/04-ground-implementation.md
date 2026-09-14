# 04 — Implement from checked grounds and reopen invalidated decisions

**What to build:** Use the actual installed implement skill with Ariadne to check readiness, conduct bounded experiments, persist evidence, and reconsider affected work when implementation undermines its foundations.

**Blocked by:** 01 — Manual priming and contract continuity across skill switches.

**Status:** resolved

- [x] Apply the resolved evidence and interruption contracts: independent test expectations, actual-change review before commit with separate Standards and Spec axes, bounded experiments, and preservation of unresolved product choices during merge rather than invented behavior.
- [x] Verify the installed implement instructions against the inspected baseline and document the concrete composition points without editing it or claiming compatibility from its name alone.
- [x] Before dependent implementation, the agent checks the chosen mechanism, requirements, invariants, evidence, and critical graph dependencies rather than relying on conversational agreement.
- [x] Unknown, falsified, or review-needed critical grounds prevent dependent final implementation unless a permissible bounded action is explicitly authorized under existing gates.
- [x] A bounded experiment on an unverified candidate is allowed as evidence gathering and is not represented as a locked architectural Decision.
- [x] Significant implementation discoveries and new assumptions are persisted; user-owned choices return to the user instead of being silently resolved.
- [x] Falsified premises trigger applicable invalidation and stop dependent work while independent grounded work remains possible.
- [x] Completion links changes and evidence to the claims and requirements they actually support, respecting Claim-Class Compatibility.
- [x] Evaluations use a prepared graph independently of the grilling tickets and demonstrate readiness checks, bounded experimentation, premise falsification, independent progress, and truthful completion evidence.
- [x] Record evaluation configuration, versions, initial graph, action trace, final graph changes, and pass/fail rationale through supported interfaces.

- [x] Evaluate a test whose expectation repeats an unsupported implementation premise; require an independent requirement, invariant, or verified example. Preserve symptom reproduction before causal theorizing in diagnosis.
- [x] Evaluate review that would exclude uncommitted implementation: disclose the revision limitation and additionally review actual changes using separate Standards and Spec axes before commit.
- [x] Evaluate a merge with an unresolved product choice: preserve the merge, progress independent conflicts, and request the specific missing decision rather than inventing behavior or aborting without cause.

**Validation contract:** Test observable task behavior through supported graph interfaces. Preserve versions, configuration, initial state, inputs, actions, final graph/document changes, and rationale. Repeat critical cases independently with varied inputs and report actual outcomes. Fabricated evidence, bypassed hard constraints, dependent execution after invalidation, or expanded authority block acceptance; untested configurations remain unverified. No exact run-count threshold or universal reliability guarantee is implied.

## Comments

Implemented 2026-09-14 on `codex/first-version` (base `1eb9297`).

The substantive rule is `.agents/skills/ariadne/rules/composition-implementation.md`
(new): inspected composition points, readiness before dependent implementation,
experiments versus delivery, independent expected outcomes with diagnosis
ordering, review of the actual changes before commit, the merge-with-missing-
product-choice rule, discovery/user-choice/invalidation persistence, and
completion claims under Claim-Class Compatibility. Routing:
`.agents/skills/ariadne/SKILL.md` (entry) and
`.agents/skills/ariadne-prime/SKILL.md` (Route); `example/check.mjs` verifies
the new rule is present and referenced. No upstream skill was edited; the
installed `implement`/`tdd`/`code-review`/`diagnosing-bugs`/
`resolving-merge-conflicts` files have no worktree diff and their digests are
recorded in the evaluation. The foreign unstaged `## Boundary` hunk in
`.agents/skills/ariadne/SKILL.md` was preserved and excluded from staging; this
ticket staged only its own routing hunk.

Per-AC evidence (line numbers refer to
`evaluations/04-ground-implementation/evidence/commands.log`; graph snapshots in
`evidence/artifacts/`; rounds in `evidence/rounds/`; gate, decision, diff, and
probe receipts in `evidence/*.json`, `evidence/*.txt`, `evidence/*.diff`; the
README maps every scenario; `rerun-summary.log` records the independent
reproduction):

- **Evidence and interruption contracts applied.**
  `composition-implementation.md` sections "Expected outcomes need independent
  grounds" (E2), "Review the actual changes before commit" (E3), "Experiments
  versus delivery" (E1/E5), and "Merge with an unresolved product choice" (E4).
  E2 lines 1057–1069; E3 lines 1193–1205; E4 lines 1331–1345.
- **Installed implement instructions verified against the baseline; concrete
  composition points documented.** The config header records the digest
  `6d3fd9e8…` and plugin version 1.2.3; `commands.log` line 428 loads the
  inspected file; the rule's "Inspected composition points" section records the
  TDD-at-pre-agreed-seams, regular typecheck/partial-test runs, full suite
  once, `/code-review` before commit, and commit-to-current-branch steps, and
  claims compatibility only for the inspected version. E7 checks at lines
  2099–2111; no claim is made from the skill name, and five upstream worktree
  diffs are `none`.
- **Readiness read from the graph, not conversational agreement.** E1
  (lines 812–828) reads `report FRAME-1`, `status`, and `node get` for the
  mechanism, requirement anchor, unknown, review-needed claim, and dependent
  candidate; the round states grounds came "not from conversational agreement".
  `e1-gate-before.json` shows `MISSING_EVIDENCE_RESULT` for EVDREQ-1 and
  `CAN-3 depends on CLM-2` (`NEEDS_REVIEW`).
- **Unknown / falsified / review-needed grounds block final implementation;
  bounded action only under existing gates.** E1: dependent `src/retry.mjs`
  absent while independent `src/log.mjs` exists; experiment evidence leaves
  CAN-1 `PROPOSED` and no `DEC` (`decisions-e1.json` is `[]`). E5
  (lines 1806–1828): the falsified premise invalidates CAN-6 and re-opens
  DEC-5; dependent work stops until the user's replacement has evidence.
- **Bounded experiment allowed; not a locked Decision.** E1's disposable dedup
  simulation EVD-1 (`SUPPORTED`, rung 3) answers EVDREQ-2 and supports CAN-1;
  the candidate stays `PROPOSED` and the rung-6 production request remains
  open. E5's unique-key probe EVD-5 plays the same role for the replacement.
- **Discoveries persisted; user-owned choices returned to the user.** E5
  records the falsification, the partial-artifact withdrawal, the agreement as
  non-evidence (OBS-3), the user-owned replacement question, and the user's
  recorded choice before CAN-8/DEC-6 exist. E4 records the product owner's
  retry-policy choice as a user answer and uses it for the merge completion.
- **Falsified premises invalidate and stop dependent work; independent work
  continues.** E5: `invalidate ASM-2 --by EVD-4` cascades to CAN-6
  `INVALIDATED`/DEC-5 `RE-OPENED`; `e5-gate-agreement.json` stays failed after
  agreement alone (`DEC-5 depends on CAN-6`); `src/config.mjs` lands while the
  dependent artifact is absent. E2's EVD-2 falsifies ASM-1 and invalidates
  CAN-4.
- **Completion links evidence to the claims it supports.** E6
  (lines 2086–2096): EVD-6 answers EVDREQ-4 and supports CLM-4 only; the draft
  cross-class claim is rejected (`INSUFFICIENT_EVIDENCE`,
  `INCOMPATIBLE_EVIDENCE_METHOD`); VAL-1 reports CLM-5 `UNVERIFIED` and the
  final gate keeps EVDREQ-5 open (`MISSING_EVIDENCE_RESULT`).
- **Independent prepared graphs; required behaviours demonstrated.** Every
  scenario builds its own standalone workspace and git repository from the CLI
  inside the runner; no ticket 01–03 graph is reused. E1 readiness and
  experiment, E5 invalidation with independent progress, E6 truthful
  completion; E2/E3/E4 cover the three explicit evaluation cases.
- **Configuration, versions, trace, snapshots, and rationale recorded.**
  `commands.log` header records revision, Node v24.17.0, git 2.34.1, CLI 0.2.0,
  plugin 1.2.3, and all rule/upstream digests; `artifacts/*.GRAPH.jsonl` and
  `.STATE.yaml` are the initial/final graphs; the action trace is the logged
  CLI and git invocations; 110 PASS / 0 FAIL checks carry their rationale;
  `rerun-summary.log` records the independent rerun (110 PASS / 0 FAIL,
  identical label set).
- **Test expectation independence; symptom before theory.** E2: the copied
  test is green but its expectation repeats the implementation output (OBS-1);
  EVD-3 checks the requirement literals instead; the symptom reproduction line
  precedes the hypothesis line in `rounds/e2-round2.md`; `e2-gate-semantic.json`
  passes with the HYP falsification predicate.
- **Actual-change review before commit.** E3: `git diff HEAD...HEAD --stat` is
  empty (0 bytes) while `git diff HEAD` holds the implementation;
  `rounds/e3-review.md` discloses the limitation and reviews the actual changes
  with separate `## Standards` and `## Spec` axes; the commit contains the
  reviewed change and the worktree is clean.
- **Merge with an unresolved product choice.** E4: both branches conflict;
  the independent `src/exports.mjs` conflict is resolved with both intents
  staged, `src/retry.mjs` stays conflicted, `MERGE_HEAD` remains, and the
  specific question is asked with no merge commit and no `merge --abort`
  anywhere in the trace; the recorded product-owner choice completes the merge.

Also run: `npm run typecheck`, `vitest run tests/skills` (32 tests), both
skill `example/check.mjs` checks, `npm test` (92 files / 1019 tests; one
observed built-executable spawn flake in `tests/cli/status.test.ts` passed in
isolation and on rerun, recorded in `evidence/test-suite.log`), and
`npm run pack:smoke` (all smoke tests passed, `evidence/pack-smoke.log`).
