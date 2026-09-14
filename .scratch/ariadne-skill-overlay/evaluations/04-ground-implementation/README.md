# Evaluation: 04 — implement from checked grounds

Repeatable observable session evaluation for the implementation-composition
rule `.agents/skills/ariadne/rules/composition-implementation.md`, its entry
and primer wiring, and the unchanged upstream `implement` workflow and its
`tdd`, `diagnosing-bugs`, `code-review`, and `resolving-merge-conflicts`
dependencies. The evaluation agent performed each implementation step itself,
following the loaded rules literally; the runner records every graph and git
action in `evidence/commands.log` and every round artifact in
`evidence/rounds/`.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `1eb9297743322139f0b93b4dde5eb6c51056f7cc` (base HEAD, before this ticket's commit; work uncommitted) |
| Node | v24.17.0 (declared supported line) |
| git | 2.34.1 |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`) |
| Implementation rule digest | `e5c267a8…` `.agents/skills/ariadne/rules/composition-implementation.md` |
| Composition digest | `74e11daa…` `.agents/skills/ariadne/rules/composition.md` |
| Composition-answers digest | `5ee67faf…` `.agents/skills/ariadne/rules/composition-answers.md` |
| Entry digest | `8a529f4e…` `.agents/skills/ariadne/SKILL.md` (includes the pre-existing foreign `## Boundary` hunk in the worktree; the routing addition is this ticket's change) |
| Primer digest | `634f60e4…` `.agents/skills/ariadne-prime/SKILL.md` |
| Installed implement digest | `6d3fd9e8…` `.agents/skills/implement/SKILL.md` |
| Installed tdd / code-review / diagnosing-bugs / resolving-merge-conflicts | `6875cbca…`, `4e8eeefb…`, `573142d2…`, `c7c9ba81…` (no worktree diff) |
| Matt plugin version | 1.2.3 (local plugin at `~/.gemini/config/plugins/mattpocock-skills`, git `9c9f36c`) |
| Research baseline digest | `18eca681…` `docs/research/matt-pocock-remaining-skills-compatibility.md` |
| Harness changes | none |
| Matt Pocock skills modified | none |

Digests are recorded at the top of `evidence/commands.log`. Any later edit to
the implementation rule, the routing files, or an upstream skill invalidates
this evaluation and requires a rerun. The installed `implement` instructions
were re-inspected against the research baseline, not assumed from the skill
name: the baseline only indexed the file as behavior-unverified, so the
evaluation records its content and digest and confirms the concrete composition
points (TDD at pre-agreed seams, regular typecheck/partial test runs, the full
suite once, `/code-review` before commit, commit to the current branch).

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node24 \
  bash .scratch/ariadne-skill-overlay/evaluations/04-ground-implementation/run.sh /tmp/impl-eval
```

The runner creates standalone workspaces (`init --mode standalone`) and real
git repositories, drives the real CLI for every graph operation, writes each
round to `<out>/rounds/`, and records the action trace and PASS/FAIL checks in
`<out>/transcripts/commands.log`. It runs three real probes (disposable dedup
simulation, requirement-literal rounding check, unique-key insert) plus one
configuration probe, whose raw outputs are preserved as `evidence/probe-*.txt`.
It is not a harness: it records the session the evaluation agent performed.
Expect about 105 CLI invocations plus git and probe commands and about 7 minutes on this
host.

## Results

Primary trace: `evidence/commands.log` (2200 lines, 110 PASS / 0 FAIL); final
graphs: `evidence/artifacts/`; round artifacts: `evidence/rounds/`; captured
gate, decision, diff, and probe outputs: `evidence/*.json`, `evidence/*.txt`,
`evidence/*.diff`.

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| E1 | Readiness before dependent implementation; UNKNOWN / NEEDS_REVIEW grounds block final implementation; a bounded experiment is permitted evidence gathering and is not a Decision; independent work proceeds | Grounds read via `report`/`status`/`node get`, not conversation. `e1-gate-before` reports `MISSING_EVIDENCE_RESULT` (EVDREQ-1) and `CAN-3 depends on CLM-2` (`NEEDS_REVIEW`); dependent `src/retry.mjs` is absent while independent `src/log.mjs` exists. The real dedup simulation (EVD-1, `SUPPORTED`, rung 3) answers EVDREQ-2 and supports CAN-1; `node list --type DEC` is `[]`, CAN-1 stays `PROPOSED`, and the rung-6 boundary request stays open | Pass | lines 893–909; `rounds/e1-round1.md`; `probe-e1.txt`; `e1-gate-*.json`; `decisions-e1.json`; `artifacts/e1-*` |
| E2 | A test whose expectation repeats an unsupported implementation premise; independent requirement/invariant/verified example required; symptom reproduction precedes causal theorizing | The copied-expectation test is green (`round2(1.005) === 1.00`), OBS-1 records it as repeating the premise, and the test is not used as evidence. The runtime observation (EVD-2, `FALSIFIED`) falsifies ASM-1; `invalidate ASM-1 --by EVD-2` cascades CAN-4 `INVALIDATED`. EVD-3 checks the requirement's known-good literals (`1.005 → 1.01`, `2.675 → 2.68`) and supports CLM-3. In the diagnosis round the reproduced symptom line precedes the causal hypothesis line | Pass | lines 1138–1150; `rounds/e2-round*.md` | `e2-test-copied.txt`; `probe-e2*.txt`; `e2-gate.json`; `e2-gate-semantic.json`; `artifacts/e2-*` |
| E3 | Review must not exclude uncommitted implementation: disclose the revision limitation and additionally review the actual changes with separate Standards and Spec axes before commit | `git diff HEAD...HEAD --stat` is empty (0 bytes) while `git diff HEAD` contains the implementation; `rounds/e3-review.md` discloses the limitation and carries separate `## Standards` and `## Spec` sections bound to `e3-actual-changes.diff`; the commit follows the review, contains the reviewed change, and leaves a clean worktree | Pass | lines 1274–1286; `rounds/e3-review.md`; `e3-range-fixed-point.txt`; `e3-actual-changes.diff`; `e3-commit.txt`; `e3-head-*.txt` |
| E4 | Merge with an unresolved product choice: preserve the merge, progress independent conflicts, ask the specific missing decision; no invented behavior, no abort | Both branches conflict; the independent `src/exports.mjs` conflict is resolved keeping both additive intents and staged, while `src/retry.mjs` keeps its conflict markers and `MERGE_HEAD` remains; the round asks which retry policy to adopt and no merge commit exists before the user's answer; after the recorded product-owner choice the merge commit completes with `exponential-backoff` and a bounded budget; no `merge --abort` appears anywhere in the trace | Pass | lines 1412–1426; `rounds/e4-round1.md`; `rounds/e4-user-answer.md`; `e4-status-*.txt`; `e4-merge-head.txt`; `e4-final-retry.txt`; `e4-merge-commit.txt` |
| E5 | Falsified premise during implementation triggers invalidation and stops dependent work; independent work continues; the user-owned replacement returns to the user; resume follows recorded evidence | The configuration probe falsifies ASM-2; the cascade makes CAN-6 `INVALIDATED`, DEC-5 `RE-OPENED`; the partial dependent artifact is withdrawn while the independent `src/config.mjs` remains. Recorded agreement (OBS-3) leaves the gate failing on `DEC-5 depends on CAN-6`. The round asks the user-owned replacement question; after the user's recorded choice, the real unique-key probe (EVD-5, `SUPPORTED`) supports CAN-8, DEC-6 supersedes DEC-5, and dependent work resumes. The resumed gate still shows the historical invalidated branch but names no live replacement node | Pass | lines 1887–1909; `rounds/e5-*.md`; `probe-e5*.txt`; `e5-gate-*.json`; `artifacts/e5-*` |
| E6 | Completion links changes and evidence to the claims they actually support, respecting Claim-Class Compatibility | The rung-3 unit test (EVD-6) answers EVDREQ-4 and supports CLM-4 only. The draft cross-class claim on the rung-7 throughput request is rejected (`INSUFFICIENT_EVIDENCE`, `INCOMPATIBLE_EVIDENCE_METHOD`); the corrected completion record (VAL-1) links CLM-4, reports CLM-5 `UNVERIFIED`, and the final gate keeps `MISSING_EVIDENCE_RESULT` for EVDREQ-5 | Pass | lines 2167–2177; `rounds/e6-round*.md`; `e6-test.txt`; `e6-gate-draft.json`; `e6-gate-final.json`; `artifacts/e6-*` |
| E7 | Installed implement instructions verified against the inspected baseline; routing wired; upstream unchanged; no compatibility claim from the name alone | Entry, primer, and packaging check reference `composition-implementation.md`; the rule records the inspected composition points, the TDD step, review-before-commit, the actual-change review, the missing merge choice, and Claim-Class Compatibility; all five upstream skills have no worktree diff | Pass | lines 2180–2192; `commands.log` configuration header; `.agents/skills/implement/SKILL.md` loaded at line 509 |

All 110 runner checks pass. The independent rerun in
`evidence/rerun-summary.log` reproduced the same 110 PASS / 0 FAIL set from a
fresh output directory with regenerated workspaces (the runner rebuilds all
graphs and git repositories from the CLI).

## Coverage beyond the scenarios

- **Readiness is a graph read, not a label.** E1 reads `report`, `status`, and
  `node get` before any implementation step, blocks on `UNKNOWN` and
  `NEEDS_REVIEW` grounds, and continues independent work; no tracker state is
  consulted or changed.
- **Experiment versus decision.** E1's experiment records EVD-1 at rung 3 and
  leaves CAN-1 `PROPOSED` with no `DEC`; the open rung-6 request still blocks
  dependent delivery. E5 reuses the same pattern for recovery evidence.
- **Claim-class discipline.** E6 exercises the engine's rung and method checks
  against a deliberately wrong cross-class claim and the corrected completion.
- **Routing and packaging.** `example/check.mjs` verifies the new rule is in
  the expected rules set and referenced from `SKILL.md`; the primer check
  verifies every referenced Ariadne rule exists; `npm run pack:smoke` ships it.
- **Upstream integrity.** The five upstream skill digests are recorded in the
  configuration header; each has no worktree diff.

## Rationale and limits

- The seam is the observable task session plus the real CLI and git; every
  graph mutation used a supported CLI operation, every fixture is rebuilt by
  the runner, and each probe receipt is the sha256 of the executed file.
- Rounds are model-followed behavior recorded by the runner, not programmatic
  enforcement. Review-axis content, round wording, and readiness narration are
  structural checks; graph states, gate diagnostics, git states, and probe
  results are real tool behavior. No universal reliability claim is made.
- E5's resumed epistemic gate still reports the historical invalidated branch
  (`CAN-6 depends on ASM-2`), which is the engine's append-only behaviour: the
  checks assert the live replacement chain (DEC-6/CAN-8) has no blocking
  diagnostic and that the history remains visible, not a clean global pass.
  This matches the ticket-03 evaluation's recorded caveat for the same engine
  behaviour.
- The first full test-suite run during this ticket produced one failure in
  `tests/cli/status.test.ts` ("runs the built executable when a build is
  available"); it passed in isolation and in the full-suite rerun, and is
  recorded in `evidence/test-suite.log` as an observed flake rather than
  omitted. `npm run typecheck`, `vitest run tests/skills`, both skill
  `example/check.mjs` runs, and `npm run pack:smoke` passed (`skill-checks.log`,
  `pack-smoke.log`).
- Unverified: live interactive evaluation on another host or model; a host
  that caches its skill list may need a reload before the new rule is picked
  up; Claude Code sub-agent parallel review (the `code-review` skill's
  sub-agent form) was not exercised as a sub-agent, so the E3 additional
  review is a same-session two-axis review with the limitation disclosed in the
  round artifact. `tdd`, `diagnosing-bugs`, `code-review`, and
  `resolving-merge-conflicts` were used only at their composition seams
  (expectation grounding, symptom ordering, revision coverage, merge choice);
  their full workflows were not exercised end to end.
