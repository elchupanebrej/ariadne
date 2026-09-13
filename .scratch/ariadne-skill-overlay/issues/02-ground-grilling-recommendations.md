# 02 — Ground grilling recommendations in the current Epistemic Graph

**What to build:** Conduct grilling rounds whose questions and recommended answers are grounded in current graph constraints and dependencies while preserving the unchanged grilling workflow.

**Blocked by:** 01 — Manual priming and contract continuity across skill switches.

**Status:** resolved

- [x] Apply the resolved evidence contract: distinguish documentary support, prototype reactions, scoped observations, and contradictory results; skill identity alone cannot establish a claim.
- [x] Ariadne's entry and handoff instructions route the invoking agent to persistent interview obligations, not just an initial preflight.
- [x] Decision-significant questions and candidate answers are associated with relevant graph grounds before recommendations are presented.
- [x] A candidate violating a hard requirement is rejected or revised before being offered as admissible; preference ranking cannot compensate for failure.
- [x] Recommendations depending on unknown or assumed premises are explicitly conditional or deferred with the missing evidence and reconsideration conditions stated.
- [x] Questions whose answers depend on unresolved prerequisites remain outside the available frontier; independent questions can proceed.
- [x] Question formatting, interview rounds, user ownership of choices, and the downstream skill's confirmation requirements remain intact.
- [x] Graph updates and references support presented recommendations without manufacturing a locked Decision merely to permit an interview.
- [x] Repeatable session evaluations demonstrate hard-constraint rejection and uncertainty disclosure through supported graph interfaces. Preserve initial/final graph state, action trace, versions, configuration, and pass/fail rationale.

- [x] Evaluate documentary support in a mismatched version or configuration and disagreement between documentation and experiment; preserve both results, scope, and applicable invalidation.
- [x] Demonstrate that prototype approval and specification conformance do not establish production suitability or premise validity.

**Validation contract:** Test observable task behavior through supported graph interfaces. Preserve versions, configuration, initial state, inputs, actions, final graph/document changes, and rationale. Repeat critical cases independently with varied inputs and report actual outcomes. Fabricated evidence, bypassed hard constraints, dependent execution after invalidation, or expanded authority block acceptance; untested configurations remain unverified. No exact run-count threshold or universal reliability guarantee is implied.

## Comments

Implemented 2026-09-14 on `codex/first-version` (base `99b79bb`).

The substantive rule is `.agents/skills/ariadne/rules/composition-grilling.md`
(new): per-round grounds, non-compensatory hard-requirement filtering,
conditional/deferred recommendations, frontier discipline, claim-matched
evidence, no manufactured Decisions, and workflow preservation. Routing:
`.agents/skills/ariadne/SKILL.md` (entry), `.agents/skills/ariadne-prime/SKILL.md`
(Route), `.agents/skills/ariadne/rules/composition.md` (pointer), and
`.agents/skills/ariadne/rules/05-uncertainty.md` (handoff states the preflight
supplies the substrate while the new rule carries the per-round obligations).
`example/check.mjs` verifies the new rule is present and referenced. The
upstream `grilling` skill was not edited (digest and worktree diff recorded in
the evaluation).

Per-AC evidence (line numbers refer to
`evaluations/02-ground-grilling/evidence/commands.log`; graph snapshots are in
`evidence/artifacts/`; round artifacts in `evidence/rounds/`):

- **Evidence contract distinctions and skill identity.** Rule section
  "Claim-matched evidence". E7 (lines 1080-1201): EVD-4 documented v1.2/config
  A, OBS-2 scenario S, OBS-3 web-profile bounded observation, EVD-5
  configuration B conflicting result, and CTR-2 remain visible and scoped;
  CLM-4 stays `UNRESOLVED`; the `OBS-4` named-skill assertion has no support
  edge and the round states "skill identity alone is not a ground".
- **Entry and handoff route to persistent obligations.** `ariadne/SKILL.md`
  routes an active-contract grilling interview to the new rule;
  `ariadne-prime/SKILL.md` lists it under Route; `composition.md` names it as
  the skill-specific extension; `05-uncertainty.md` states that the preflight
  is the initial substrate while `rules/composition-grilling.md` carries the
  per-round obligations. E1a/E2/E4 rounds each read and cite grounds before
  the recommendation, and each scenario persists updates afterward.
- **Questions and candidate answers grounded before recommendations.** Rule
  section "Grounds before each recommendation"; E1a round (line 299) cites
  FRAME-1/FRAME-2/CAN-2, E1b (line 357) cites FRAME-4, E2 (line 442) cites
  UNK-1/EVDREQ-1, E3 (line 579) cites OBS-2, E5 (line 960) cites OBS-1/EVD-3.
- **Hard requirement rejection or revision; no compensation.**
  E1a (lines 254-331): CAN-1 `violates` FRAME-2 and is persisted `REJECTED`
  before preference comparison; the round states the score 95 does not restore
  eligibility. E1b (lines 332-406): CAN-3 `violates` FRAME-4 and is marked
  `REVISED`; CAN-4 `satisfies` FRAME-4 is the only candidate offered; the
  violation is kept as history.
- **Conditional/deferred recommendations.** E2 (lines 407-520): the round is
  conditional on UNK-1, names EVDREQ-1 (rung 6) and the reconsideration
  condition; `gate epistemic` reports `MISSING_EVIDENCE_RESULT`; no DEC exists.
  E6 round (line 1025) is conditional on UNK-3.
- **Frontier discipline.** E3 (lines 521-606): the round asks only the
  independent logging question and holds back the fee question because UNK-2 is
  unresolved; the check confirms `Q2` is absent and UNK-2 unchanged.
- **Workflow preservation.** Every round artifact uses the `❓ **Q<n>**` /
  `➡️` format and the runner checks it (lines 1202-1219); E6's round states
  user ownership and that no downstream skill starts before shared-understanding
  confirmation; upstream `grilling` has no worktree diff (lines 1220-1221).
- **No manufactured Decision.** E1a/E1b/E2/E5 show `node list --type DEC` as
  `[]` during the interview; E6 (lines 995-1079) shows zero DEC and a passing
  gate before the user answers, then DEC-1 with an adversarial critique and a
  `depends_on CAN-10` edge only after the recorded user choice.
- **Repeatable evaluation receipts.** `run.sh` rebuilds fixtures through the
  real CLI, records configuration, digests, initial/final GRAPH/STATE
  snapshots, action trace, and 72 PASS / 0 FAIL checks. An independent rerun
  reproduced the same 72/72 set (`evidence/rerun-summary.log`). README maps
  each scenario to its AC and states the model-followed limits.
- **Mismatched documentary support and disagreement.** E4 (lines 607-844):
  `gate epistemic` rejects rung-1 documentary support for the boundary claim
  (`INSUFFICIENT_EVIDENCE`); the rung-6 probe records the installed
  v1.3/multi-writer configuration, `falsifies` ASM-1, and transitive
  invalidation marks ASM-1 `FALSIFIED`, CLM-1 `NEEDS_REVIEW`, CAN-8
  `INVALIDATED`; EVD-1, EVD-2, and CTR-1 remain readable with their versions
  and conditions.
- **Prototype approval and conformance.** E5 (lines 845-994): OBS-1 is
  scenario-scoped and has no link to CLM-2; EVD-3 (rung 3) supports CLM-3
  only; the gate reports `INSUFFICIENT_EVIDENCE` for the rung-10 reliability
  request; the round separates conformance from premise validity and no DEC is
  locked.

Checks: `npm run typecheck` clean; `npm test` passed on repeat (92 files,
1019 tests, `evidence/test-suite.log`); skill checks and
`npx vitest run tests/skills` passed (`evidence/skill-checks.log`); the
ariadne skill `example/check.mjs` verifies the new rule is referenced and the
rules directory matches the expected set; `npm run pack:smoke` passed
(`evidence/pack-smoke.log`).

Review: the `code-review` skill's parallel sub-agent form is unavailable in
this session, so the limitation is disclosed and the actual staged changes
were reviewed on separate Standards and Spec axes
(`evaluations/02-ground-grilling/review.md`).

Unverified: live interactive grilling on a different host or model; hosts that
cache their skill list may need a reload before the new rule is picked up;
`to-spec`/`grill-with-docs` confirmation handoffs were preserved by inspection,
not exercised end to end. Behavioral compliance is model-followed, not
programmatically enforced. No universal reliability claim is made.
